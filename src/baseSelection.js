// baseSelection.js
// Choosing where bases go: everyone's first ones, and where the human teleports to.

import { createBaseSprite } from './base.js';
import { createBaseSelectionPanel, hideBaseSelectionPanel } from './ui/index.js';
import { alivePlayerKeys, humanPlayerKey, isCpuPlayer, placeBase } from './core/players.js';
import { info, trace, error as logError } from './logger.js';
import { listFreeSlots, slotAtX, basePositionForSlot } from './core/terrain.js';
import { chooseBaseSlot } from './core/cpu.js';
import { drawLandscape } from './landscape.js';
import { playSound } from './sound.js';

/**
 * The slots that living players' bases are in.
 * @param {GameState} gameState
 * @param {string|null} [exceptKey] - A player to leave out
 * @returns {number[]}
 */
function occupiedSlots(gameState, exceptKey = null) {
    return alivePlayerKeys(gameState).filter(key => key !== exceptKey)
        .flatMap(key => gameState[key].slot ?? []);
}

/**
 * Place everyone's first base: the human chooses theirs, then the CPU players' all appear together.
 * @param {Scene} scene
 * @returns {Promise<BaseSprite[]>} Everyone's bases
 */
export async function initializeBaseSelection(scene) {
    /** How long the human's new base is shown before the others appear, in milliseconds. */
    const BASE_PAUSE_MS = 500;
    /** How loud the others appearing is, next to the human's: a little under half as loud to the ear. */
    const OTHERS_VOLUME = 0.3;

    const { gameState, terrain } = scene;
    /** @type {BaseSprite[]} */
    const bases = [];

    /** @param {string} key @param {number} slot */
    function addBase(key, slot) {
        // Also levels the ground, to meet the base where the preview showed it
        const { x, y } = placeBase(gameState, key, terrain, slot);
        bases.push(createBaseSprite(scene, x, y, key));
        info(`🎯 ${gameState.players[key].name}'s base is in slot ${slot}`);
    }

    // The human chooses first, with every slot still free
    const human = humanPlayerKey(gameState);
    const chosen = await new Promise(resolve => {
        startSinglePlayerSlotSelection(scene, human, listFreeSlots(terrain), { onBaseSelected: resolve });
    });
    addBase(human, chosen);
    playSound('teleportArmed');
    drawLandscape(scene);
    await new Promise(resolve => scene.time.delayedCall(BASE_PAUSE_MS, resolve));

    for (const key of alivePlayerKeys(gameState).filter(key => isCpuPlayer(gameState, key))) {
        const slot = chooseBaseSlot(terrain, occupiedSlots(gameState));
        if (slot === -1) logError(`❌ No free slot for ${key}'s base`);
        else addBase(key, slot);
    }
    playSound('teleportArmed', { volume: OTHERS_VOLUME });
    drawLandscape(scene);
    return bases;
}

/**
 * Let one player choose a slot for their base
 * @param {Scene} scene
 * @param {string} playerKey
 * @param {number[]} availableSlots
 * @param {{ onBaseSelected: (slot: number) => void, onCancelled?: () => void }} callbacks
 * @param {boolean} isTeleportMode
 */
function startSinglePlayerSlotSelection(scene, playerKey, availableSlots, callbacks, isTeleportMode = false) {
    const { terrain } = scene;
    const { name } = scene.gameState.players[playerKey];
    // Track the currently highlighted slot (by mouse/keyboard)
    let highlightedSlot = -1;
    let currentPanel = createBaseSelectionPanel(scene.ui, { name, team: playerKey }, isTeleportMode);
    let previewBase = null;
    let isSelectionActive = true;
    const keyboardHandlers = [];
    // Input listeners we must remove on cleanup
    let pointerMoveHandler = null;
    let pointerDownHandler = null;
    let pointerUpHandler = null;
    // Hold-to-repeat timers for keyboard navigation
    let leftHoldTimer = null;
    let rightHoldTimer = null;
    // Track held direction keys (to avoid center auto-preview while navigating by keys)
    let leftHeld = false;
    let rightHeld = false;
    // Watcher for camera center movement (e.g., trackpad panning)
    let centerWatchTimer = null;
    // Block center preview while keyboard-driven camera pan is in progress
    let keyboardPanActive = false;
    // Short-lived suppression window to prevent center-preview right after keyboard nav
    let suppressCenterUntil = 0;
    const bumpSuppress = (ms = 250) => { suppressCenterUntil = Math.max(suppressCenterUntil, Date.now() + ms); };
    // Remember the previous cursor; we'll dynamically set during hover
    const prevCursor = scene.game?.canvas?.style?.cursor || '';

    scene.activeBaseSelectionCleanup = cleanup;

    // A first base has to be chosen, so only a teleport can be cancelled
    if (isTeleportMode) {
        const escKey = scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
        escKey.on('down', () => {
            if (!isSelectionActive) return;
            isSelectionActive = false;
            cleanup();
            callbacks.onCancelled?.();
        });
        keyboardHandlers.push(escKey);
    }

    setupPointerTracking();
    setupKeyboardHandlers();
    // Start with the base nearest the screen centre selected, so Enter works straight away
    // (previously nothing was selected until the player scrolled or pressed an arrow key)
    selectNearestToCentre();

    function selectNearestToCentre() {
        if (availableSlots.length === 0) return;
        const centerX = scene.cameras.main.midPoint.x;
        let bestIdx = availableSlots[0];
        let bestDist = Infinity;
        for (const idx of availableSlots) {
            const d = Math.abs(basePositionForSlot(terrain, idx).x - centerX);
            if (d < bestDist) { bestDist = d; bestIdx = idx; }
        }
        highlightedSlot = bestIdx;
        clearPreview();
        createPreview(bestIdx);
    }

    function clearHighlight() {
        highlightedSlot = -1;
        clearPreview();
    }

    function setupPointerTracking() {
        const cam = scene.cameras.main;
        const availableSet = new Set(availableSlots);
        function updateHighlightToIndex(idx) {
            if (!isSelectionActive) return;
            // Over an occupied or invalid spot: keep the last valid selection so Enter still works
            if (idx === -1 || !availableSet.has(idx)) return;
            // Pointer moves fire constantly: only rebuild the preview when the slot actually changes
            if (idx === highlightedSlot && previewBase) return;
            highlightedSlot = idx;
            // update preview base only
            clearPreview();
            createPreview(idx);
        }
        // Track down position to detect drags vs taps and compute hover cursor/preview
        let downX = 0, downY = 0;
        let dragging = false;
        const DRAG_THRESHOLD = 10; // pixels
        const ACCEPT_RADIUS = 35; // around base preview position

        pointerMoveHandler = (pointer) => {
            if (!isSelectionActive) return;
            // While navigating with keyboard or during keyboard pan, don't let pointer override selection
            if (leftHeld || rightHeld || keyboardPanActive) return;
            // Convert to world coords
            const worldX = pointer.worldX ?? (pointer.x + cam.scrollX);
            const worldY = pointer.worldY ?? (pointer.y + cam.scrollY);
            // Determine if this is a drag
            if (downX !== 0 || downY !== 0) {
                const moved = Math.hypot((pointer.worldX ?? (pointer.x + cam.scrollX)) - downX, (pointer.worldY ?? (pointer.y + cam.scrollY)) - downY);
                dragging = moved > DRAG_THRESHOLD;
            }
            if (dragging) {
                // While dragging (scrolling), preview the center slot
                const centerX = cam.midPoint.x;
                const cIdx = slotAtX(terrain, centerX);
                if (cIdx !== -1 && availableSet.has(cIdx) && Date.now() >= suppressCenterUntil) {
                    if (highlightedSlot !== cIdx) {
                        trace(`👁️ Drag preview -> center slot ${cIdx}`);
                        highlightedSlot = cIdx;
                        clearPreview();
                        createPreview(cIdx);
                    }
                }
                // No selectable slot at the centre: keep the last valid selection
            } else {
                const idx = slotAtX(terrain, worldX);
                updateHighlightToIndex(idx);
            }
            // Update cursor only when actually over a selectable spot near base position
            if (scene.input?.setDefaultCursor) {
                const idxForCursor = slotAtX(terrain, worldX);
                if (idxForCursor !== -1 && availableSet.has(idxForCursor)) {
                    const pos = basePositionForSlot(terrain, idxForCursor);
                    const dist = Math.hypot(worldX - pos.x, worldY - pos.y);
                    if (dist <= ACCEPT_RADIUS) {
                        scene.input.setDefaultCursor('pointer');
                    } else {
                        scene.input.setDefaultCursor('default');
                    }
                } else {
                    scene.input.setDefaultCursor('default');
                }
            }
        };
        scene.input.on('pointermove', pointerMoveHandler);

        pointerDownHandler = (pointer) => {
            if (!isSelectionActive) return;
            bumpSuppress(150);
            // record world coordinates to detect drag distances
            downX = pointer.worldX ?? (pointer.x + cam.scrollX);
            downY = pointer.worldY ?? (pointer.y + cam.scrollY);
            dragging = false;
        };
        pointerUpHandler = (pointer) => {
            if (!isSelectionActive) return;
            bumpSuppress(150);
            const upX = pointer.worldX ?? (pointer.x + cam.scrollX);
            const upY = pointer.worldY ?? (pointer.y + cam.scrollY);
            // If pointer moved too much, treat as drag/scroll: do not place
            if (Math.hypot(upX - downX, upY - downY) > DRAG_THRESHOLD) {
                trace('🖱️ Drag detected during base selection; not placing base');
                dragging = false;
                return;
            }
            // Determine slot at tap X and validate availability
            const idx = slotAtX(terrain, upX);
            if (idx === -1 || !availableSet.has(idx)) {
                trace(`🚫 Tap at x=${upX.toFixed(1)} did not hit an available slot`);
                return;
            }
            const pos = basePositionForSlot(terrain, idx);
            // Require tap near where base would be drawn
            const dist = Math.hypot(upX - pos.x, upY - pos.y);
            if (dist <= ACCEPT_RADIUS) {
                finalize(idx);
            } else {
                trace(`🚫 Tap (${upX.toFixed(1)},${upY.toFixed(1)}) too far from base position (${pos.x.toFixed(1)},${pos.y.toFixed(1)}) (d=${dist.toFixed(1)})`);
            }
        };
        scene.input.on('pointerdown', pointerDownHandler);
        scene.input.on('pointerup', pointerUpHandler);

        // Also watch camera center changes (trackpad panning) to refresh preview
        let lastCenterX = cam.midPoint.x;
        centerWatchTimer = scene.time.addEvent({
            delay: 100,
            loop: true,
            callback: () => {
                if (!isSelectionActive) return;
                const cx = cam.midPoint.x;
                if (Math.abs(cx - lastCenterX) > 1 && !leftHeld && !rightHeld && !keyboardPanActive && Date.now() >= suppressCenterUntil) {
                    const idx = slotAtX(terrain, cx);
                    if (idx !== -1 && availableSet.has(idx)) {
                        if (highlightedSlot !== idx) {
                            trace(`👁️ Center preview -> slot ${idx}`);
                            highlightedSlot = idx;
                            clearPreview();
                            createPreview(idx);
                        }
                    }
                    // No selectable slot at the centre: keep the last valid selection
                    lastCenterX = cx;
                }
            }
        });
    }

    function setupKeyboardHandlers() {
        const kb = scene.input.keyboard;
        // Left/Right arrows and A/D keys move selection across available slots
        const leftKey = kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT);
        const rightKey = kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT);
        const aKey = kb.addKey(Phaser.Input.Keyboard.KeyCodes.A);
        const dKey = kb.addKey(Phaser.Input.Keyboard.KeyCodes.D);
        const stepLeft = () => { if (isSelectionActive) stepSelection(-1); };
        const stepRight = () => { if (isSelectionActive) stepSelection(1); };
        // Helpers to check if any of the keys for a direction are currently held
        const isLeftDown = () => leftKey.isDown || aKey.isDown;
        const isRightDown = () => rightKey.isDown || dKey.isDown;
        // Start/stop repeat timers
        const startLeftHold = () => {
            if (leftHoldTimer) return;
            // Initial delay before fast repeat
            leftHoldTimer = scene.time.addEvent({
                delay: 250,
                callback: () => {
                    if (!isSelectionActive || !isLeftDown()) { stopLeftHold(); return; }
                    // Start fast repeat
                    stopLeftHold();
                    leftHoldTimer = scene.time.addEvent({
                        delay: 120,
                        loop: true,
                        callback: () => {
                            if (!isSelectionActive || !isLeftDown()) { stopLeftHold(); return; }
                            stepLeft();
                        }
                    });
                }
            });
        };
        const startRightHold = () => {
            if (rightHoldTimer) return;
            rightHoldTimer = scene.time.addEvent({
                delay: 250,
                callback: () => {
                    if (!isSelectionActive || !isRightDown()) { stopRightHold(); return; }
                    stopRightHold();
                    rightHoldTimer = scene.time.addEvent({
                        delay: 120,
                        loop: true,
                        callback: () => {
                            if (!isSelectionActive || !isRightDown()) { stopRightHold(); return; }
                            stepRight();
                        }
                    });
                }
            });
        };
        const stopLeftHold = () => { if (leftHoldTimer) { leftHoldTimer.remove(); leftHoldTimer = null; } };
        const stopRightHold = () => { if (rightHoldTimer) { rightHoldTimer.remove(); rightHoldTimer = null; } };

        // Single-step on initial key down
        leftKey.on('down', () => { leftHeld = true; bumpSuppress(250); stepLeft(); startLeftHold(); });
        aKey.on('down', () => { leftHeld = true; bumpSuppress(250); stepLeft(); startLeftHold(); });
        rightKey.on('down', () => { rightHeld = true; bumpSuppress(250); stepRight(); startRightHold(); });
        dKey.on('down', () => { rightHeld = true; bumpSuppress(250); stepRight(); startRightHold(); });
        // Stop repeat when all keys for that direction are released
        leftKey.on('up', () => { leftHeld = false; if (!isLeftDown()) stopLeftHold(); });
        aKey.on('up', () => { leftHeld = false; if (!isLeftDown()) stopLeftHold(); });
        rightKey.on('up', () => { rightHeld = false; if (!isRightDown()) stopRightHold(); });
        dKey.on('up', () => { rightHeld = false; if (!isRightDown()) stopRightHold(); });
        const enterKey = kb.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER);
        enterKey.on('down', () => { if (isSelectionActive) confirm(); });
        keyboardHandlers.push(leftKey, rightKey, aKey, dKey, enterKey);
    }

    function stepSelection(dir) {
        // Something is always selected, from when choosing starts
        const curPos = availableSlots.indexOf(highlightedSlot);
        const nextPos = (curPos + (dir < 0 ? -1 : 1) + availableSlots.length) % availableSlots.length;
        highlightedSlot = availableSlots[nextPos];
        const pos = basePositionForSlot(terrain, highlightedSlot);
        const cam = scene.cameras.main;
        keyboardPanActive = true;
        // Suppress center-preview for the duration of the pan (and a bit after)
        bumpSuppress(750);
        trace(`⌨️ Keyboard pan to slot ${highlightedSlot} at x=${pos.x.toFixed(1)}`);
        cam.pan(pos.x, pos.y, 500, 'Power2');
        if (cam && cam.once) {
            cam.once('camerapancomplete', () => {
                keyboardPanActive = false;
                // Small extra window after completion in case of late center delta
                bumpSuppress(150);
                trace('⌨️ Keyboard pan complete');
            });
        }
        // Safety clear in case the event isn't fired
        scene.time.delayedCall(520, () => { keyboardPanActive = false; bumpSuppress(150); });
        clearPreview();
        createPreview(highlightedSlot);
    }

    function confirm() {
        if (highlightedSlot === -1) { trace('⌨️ No slot selected'); return; }
        info(`⌨️ Player ${name} confirmed slot ${highlightedSlot}`);
        clearPreview();
        finalize(highlightedSlot);
    }

    function createPreview(idx) {
        const pos = basePositionForSlot(terrain, idx);
        previewBase = createBaseSprite(scene, pos.x, pos.y, playerKey);
        previewBase.setAlpha(0.5);
        previewBase.disableInteractive();
        previewBase.setDepth(900);
        trace(`👁️ Showing preview base at slot ${idx} (${pos.x.toFixed(1)}, ${pos.y.toFixed(1)})`);
    }

    function clearPreview() { if (previewBase) { previewBase.destroy(); previewBase = null; } }

    function finalize(idx) {
        if (!isSelectionActive) return;
        isSelectionActive = false;
        cleanup();
        callbacks.onBaseSelected(idx);
    }

    function cleanup() {
        clearHighlight();
        clearPreview();
        if (leftHoldTimer) { leftHoldTimer.remove(); leftHoldTimer = null; }
        if (rightHoldTimer) { rightHoldTimer.remove(); rightHoldTimer = null; }
        if (centerWatchTimer) { centerWatchTimer.remove(); centerWatchTimer = null; }
        keyboardHandlers.forEach(k => k?.destroy?.());
        if (pointerMoveHandler) scene.input.off('pointermove', pointerMoveHandler);
        if (pointerDownHandler) scene.input.off('pointerdown', pointerDownHandler);
        if (pointerUpHandler) scene.input.off('pointerup', pointerUpHandler);
        if (currentPanel) { hideBaseSelectionPanel(currentPanel); currentPanel = null; }
        scene.activeBaseSelectionCleanup = null;
        // Restore previous cursor
        if (scene && scene.game && scene.game.canvas) {
            scene.game.canvas.style.cursor = prevCursor || 'default';
        }
    }
}

/**
 * Let the human choose where to teleport to.
 * @param {Scene} scene
 * @param {GameState} gameState
 * @returns {Promise<number>} The slot chosen. Rejects if they cancel.
 */
export function initializeTeleportBaseSelection(scene, gameState) {
    info('🔄 Starting teleport base selection...');
    return new Promise((resolve, reject) => {
        const key = humanPlayerKey(gameState);
        // They are moving out, so they can go right beside their own base, but not where it is
        const availableSlots = listFreeSlots(scene.terrain, occupiedSlots(gameState, key)).filter(slot => slot !== gameState[key].slot);
        if (availableSlots.length === 0) {
            reject(new Error('No available slots for teleportation'));
            return;
        }
        startSinglePlayerSlotSelection(scene, key, availableSlots, {
            onBaseSelected: resolve,
            onCancelled: () => reject(new Error('Teleport cancelled by user'))
        }, true);
    });
}
