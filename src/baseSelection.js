// baseSelection.js
// Base selection stage logic for Rocket Wars

import { createGunTurret } from './turret.js';
import { createBaseSelectionPanel, hideBaseSelectionPanel, positionBaseSelectionPanel } from './ui/index.js';
import { humanPlayerKey } from './core/players.js';
import { info, trace, warn, error as logError } from './logger.js';
import { levelPad, listFreeSlots, slotAtX, turretPositionForSlot } from './core/terrain.js';
import { chooseBaseSlot } from './core/cpu.js';
import { drawLandscape } from './landscape.js';

/**
 * Base selection stage state management
 * @typedef {Object} SetupState
 * @property {number} currentPlayerIndex - Current player being processed (0-based)
 * @property {PlayerData[]} players - Array of player data objects
 * @property {number[]} availableBases - Array of unused flat base indices
 * @property {boolean} isComplete - Whether all players have completed base selection
 */

/**
 * Initialize base selection for multiple players (full game setup)
 * @param {Scene} scene - The Phaser scene instance
 * @param {Object} gameConfig - Game configuration object
 * @returns {Promise<{players: PlayerData[], turrets: any[]}>} Promise that resolves with player selection data and created turrets
 */
export function initializeBaseSelection(scene, gameConfig) {
    info('🎮 Starting Phaser-based base selection stage...');
    
    // Camera controls remain enabled since we're using Phaser panels now
    trace('🎮 Camera controls remain enabled for base selection');
    
    return new Promise((resolve) => {
        // Initialize player data structures
        const players = [];
        for (let i = 1; i <= gameConfig.numPlayers; i++) {
            const playerKey = `player${i}`;
            /** @type {PlayerData} */
            const playerData = {
                id: playerKey,
                name: gameConfig.playerNames?.[playerKey] || `Player ${i}`, // Use name from game config
                kind: gameConfig.players?.[i - 1]?.kind ?? 'human',
                team: playerKey,
                slot: null,
                health: 100,
                turret: null
            };
            players.push(playerData);
        }
        
        trace('🎮 Player data initialized with names from game config:', players.map(p => ({ id: p.id, name: p.name })));
        
        // Initialize base selection logic (no need to create panel upfront)
        startBaseSelection(scene, players, resolve);
    });
}

/**
 * Start the base selection process using Phaser panels
 * @param {Scene} scene - The Phaser scene with custom properties
 * @param {PlayerData[]} players - Array of player data
 * @param {Function} resolve - Promise resolve function
 */
function startBaseSelection(scene, players, resolve) {
    const CPU_BASE_PAUSE_MS = 700;

    const terrain = scene.terrain;
    let currentPlayerIndex = 0;
    let availableSlots = listFreeSlots(terrain);
    const setupTurrets = [];
    
    const occupiedSlots = () => players.filter(p => p.slot !== null && p.slot !== undefined).map(p => p.slot);

    function placeBase(player, slot, position) {
        info(`🎯 Player ${player.name} selected slot ${slot}`);
        player.slot = slot;
        player.basePosition = position;
        // The preview already showed the turret at this height: now level the ground to meet it
        levelPad(terrain, slot);
        drawLandscape(scene);
        const turret = createGunTurret(scene, position.x, position.y, player.team);
        player.turret = turret;
        setupTurrets.push(turret);
        trace(`🏭 Placed turret for ${player.name} at slot ${slot} (${position.x}, ${position.y})`);
        availableSlots = listFreeSlots(terrain, occupiedSlots());

        // Move to next player or complete setup
        currentPlayerIndex++;
        if (currentPlayerIndex < players.length) {
            showBaseSelection(currentPlayerIndex);
        } else {
            completeSetup();
        }
    }

    /**
     * A CPU chooses its base: pan the camera there, pause so the player sees it, then place it.
     * @param {PlayerData} player
     */
    function placeCpuBase(player) {
        /** How long the camera takes to pan to a CPU's base, and how long it then shows it, in milliseconds. */
        const CPU_BASE_PAN_MS = 600;

        const slot = chooseBaseSlot(terrain, occupiedSlots());
        if (slot === -1) {
            logError(`❌ No free slot for ${player.name}'s base`);
            return;
        }
        const position = turretPositionForSlot(terrain, slot);
        const panel = createBaseSelectionPanel(scene, player, true);
        scene.cameras.main.pan(position.x, position.y, CPU_BASE_PAN_MS, 'Power2');
        scene.time.delayedCall(CPU_BASE_PAN_MS, () => {
            placeBase(player, slot, position);
            // Keep the panel up a moment so the new base is seen
            scene.time.delayedCall(CPU_BASE_PAUSE_MS, () => panel.destroy());
        });
    }

    function showBaseSelection(playerIndex) {
        const player = players[playerIndex];
        
        info(`🎯 Starting base selection for ${player.name} (${playerIndex + 1}/${players.length})`);

        if (player.kind === 'cpu') {
            // Wait a moment after the previous base appears before the CPU chooses
            scene.time.delayedCall(currentPlayerIndex === 0 ? 0 : CPU_BASE_PAUSE_MS, () => placeCpuBase(player));
            return;
        }
        
        // Use the shared single-player base selection logic
        startSinglePlayerSlotSelection(scene, player, terrain, availableSlots, {
            onBaseSelected: (slot, position) => placeBase(player, slot, position),
            onCancelled: () => {
                warn('🚫 Base selection cancelled - this should not happen in initial setup');
                // In initial setup, cancellation shouldn't happen, but we could handle it
            }
        }, false);
    }
    
    function completeSetup() {
        info('🎯 Phaser-based base selection complete!', players);
        trace('🏭 Turrets created during base selection:', setupTurrets.length);
        
        // Resolve the promise with player data and existing turrets
        resolve({ players: players, turrets: setupTurrets });
    }
    
    // Handle window resize for panel positioning (shared logic will handle this)
    
    // Start with first player
    showBaseSelection(0);
}

/**
 * Let one player choose a slot for their base
 * @param {Scene} scene
 * @param {PlayerData} player
 * @param {import('./core/terrain.js').Terrain} terrain
 * @param {number[]} availableSlots
 * @param {{onBaseSelected:Function,onCancelled:Function}} callbacks
 * @param {boolean} isTeleportMode
 */
function startSinglePlayerSlotSelection(scene, player, terrain, availableSlots, callbacks, isTeleportMode = false) {
    // Track the currently highlighted slot (by mouse/keyboard)
    let highlightedSlot = -1;
    let currentPanel = createBaseSelectionPanel(scene, player);
    positionBaseSelectionPanel(currentPanel, scene.cameras.main.width, isTeleportMode);
    let previewTurret = null;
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

    const resizeHandler = () => {
        if (currentPanel && isSelectionActive) {
            positionBaseSelectionPanel(currentPanel, scene.cameras.main.width, isTeleportMode);
        }
    };
    window.addEventListener('resize', resizeHandler);

    scene.activeBaseSelectionCleanup = cleanup;

    const escKey = scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
    escKey.on('down', () => {
        if (!isSelectionActive) return;
        isSelectionActive = false;
        cleanup();
        callbacks.onCancelled();
    });
    keyboardHandlers.push(escKey);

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
            const d = Math.abs(turretPositionForSlot(terrain, idx).x - centerX);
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
            if (idx === highlightedSlot && previewTurret) return;
            highlightedSlot = idx;
            // update preview turret only
            clearPreview();
            createPreview(idx);
        }
        // Track down position to detect drags vs taps and compute hover cursor/preview
        let downX = 0, downY = 0;
        let dragging = false;
        const DRAG_THRESHOLD = 10; // pixels
        const ACCEPT_RADIUS = 35; // around turret preview position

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
            // Update cursor only when actually over a selectable spot near turret position
            if (scene.input?.setDefaultCursor) {
                const idxForCursor = slotAtX(terrain, worldX);
                if (idxForCursor !== -1 && availableSet.has(idxForCursor)) {
                    const pos = turretPositionForSlot(terrain, idxForCursor);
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
                trace('🖱️ Drag detected during base selection; not placing turret');
                dragging = false;
                return;
            }
            // Determine slot at tap X and validate availability
            const idx = slotAtX(terrain, upX);
            if (idx === -1 || !availableSet.has(idx)) {
                trace(`🚫 Tap at x=${upX.toFixed(1)} did not hit an available slot`);
                return;
            }
            const pos = turretPositionForSlot(terrain, idx);
            // Require tap near where turret would be drawn
            const dist = Math.hypot(upX - pos.x, upY - pos.y);
            if (dist <= ACCEPT_RADIUS) {
                finalize(idx);
            } else {
                trace(`🚫 Tap (${upX.toFixed(1)},${upY.toFixed(1)}) too far from turret position (${pos.x.toFixed(1)},${pos.y.toFixed(1)}) (d=${dist.toFixed(1)})`);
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
        if (availableSlots.length === 0) return;
        // If nothing selected yet, pick nearest to camera center
        if (highlightedSlot === -1) {
            const cam = scene.cameras.main;
            const centerX = cam.midPoint.x;
            let bestIdx = availableSlots[0];
            let bestDist = Math.abs(turretPositionForSlot(terrain, bestIdx).x - centerX);
            for (const idx of availableSlots) {
                const d = Math.abs(turretPositionForSlot(terrain, idx).x - centerX);
                if (d < bestDist) { bestDist = d; bestIdx = idx; }
            }
            highlightedSlot = bestIdx;
        } else {
            const curPos = availableSlots.findIndex(i => i === highlightedSlot);
            const nextPos = (curPos + (dir < 0 ? -1 : 1) + availableSlots.length) % availableSlots.length;
            highlightedSlot = availableSlots[nextPos];
        }
        const pos = turretPositionForSlot(terrain, highlightedSlot);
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
        info(`⌨️ Player ${player.name} confirmed slot ${highlightedSlot}`);
        clearPreview();
        finalize(highlightedSlot);
    }

    function createPreview(idx) {
        const pos = turretPositionForSlot(terrain, idx);
        previewTurret = createGunTurret(scene, pos.x, pos.y, player.team);
        previewTurret.setAlpha(0.5);
        previewTurret.disableInteractive();
        previewTurret.setDepth(900);
        trace(`👁️ Showing preview turret at slot ${idx} (${pos.x.toFixed(1)}, ${pos.y.toFixed(1)})`);
    }

    function clearPreview() { if (previewTurret) { previewTurret.destroy(); previewTurret = null; } }

    function finalize(idx) {
        if (!isSelectionActive) return;
        isSelectionActive = false;
        const pos = turretPositionForSlot(terrain, idx);
        cleanup();
        callbacks.onBaseSelected(idx, pos);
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
        window.removeEventListener('resize', resizeHandler);
        if (currentPanel) { hideBaseSelectionPanel(currentPanel); currentPanel = null; }
        scene.activeBaseSelectionCleanup = null;
        // Restore previous cursor
        if (scene && scene.game && scene.game.canvas) {
            scene.game.canvas.style.cursor = prevCursor || 'default';
        }
    }
}

/**
 * Initialize base selection for teleportation (single player)
 * @param {Scene} scene - The Phaser scene instance with custom properties
 * @param {GameState} gameState - Current game state
 * @returns {Promise<{slot: number, basePosition: Object}>} Promise that resolves with selected base data
 */
export function initializeTeleportBaseSelection(scene, gameState) {
    info('🔄 Starting teleport base selection...');
    return new Promise((resolve, reject) => {
        const terrain = scene.terrain;
        const currentPlayerKey = humanPlayerKey(gameState);
        const currentPlayerNum = Number(currentPlayerKey.replace('player', ''));
        const playerName = scene.playerData?.[currentPlayerNum - 1]?.name || `Player ${currentPlayerNum}`;
        /** @type {PlayerData} */
        const mockPlayer = { id: currentPlayerKey, name: playerName, team: currentPlayerKey, slot: null, health: 100, turret: null };
        const occupied = [];
        for (let i = 1; i <= gameState.numPlayers; i++) {
            const pKey = `player${i}`; const ps = gameState[pKey];
            if (pKey === currentPlayerKey) continue; // Moving out, so only their own slot is taken
            if (ps.health <= 0 || !gameState.playersAlive.includes(i)) continue;
            if (ps.slot !== null && ps.slot !== undefined) occupied.push(ps.slot);
        }
        const availableSlots = listFreeSlots(terrain, occupied).filter(slot => slot !== gameState[currentPlayerKey].slot);
        if (availableSlots.length === 0) {
            warn('🚫 No available slots for teleportation');
            return reject(new Error('No available slots for teleportation'));
        }
        startSinglePlayerSlotSelection(scene, mockPlayer, terrain, availableSlots, {
            onBaseSelected: (slot, pos) => { info(`✅ Teleport slot selected: ${slot}`); resolve({ slot, basePosition: { x: pos.x, y: pos.y + 20 } }); },
            onCancelled: () => { info('🚫 Teleport base selection cancelled'); reject(new Error('Teleport cancelled by user')); }
        }, true);
    });
}