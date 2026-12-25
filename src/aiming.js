// aiming.js
// The human's aim while planning: a line from their turret that they drag, or move with the arrow
// keys, as often as they like. Letting go only sets it; firing is separate (see fireAim in
// roundFlow.js). The aim carries over from round to round on the turret.

import { aimToPoint, clampAim, DEFAULT_AIM, distanceToLine, pointToAim } from './core/aim.js';
import { humanPlayerKey } from './core/players.js';
import { actionsLeft } from './core/rounds.js';
import { turretPositionForSlot } from './core/terrain.js';
import { canHumanAct, humanTurret } from './humanPlayer.js';
import { info } from './logger.js';

/** Length of the gun barrel, where the aiming line starts, in pixels. */
const BARREL_LENGTH = 25;

/** How far above the turret's centre the barrel pivots, in pixels. */
const PIVOT_HEIGHT = 5;

/** How close to the turret or its line a press has to be to move the aim, in pixels. */
const GRAB_DISTANCE = 30;

/** How far the pointer moves before a press becomes a drag, in pixels. */
const DRAG_THRESHOLD = 4;

/**
 * @typedef {Object} AimState
 * @property {boolean} isSet - The human has aimed this round, with any input. The arrow keys then adjust
 *   the aim (rather than moving the camera), and Enter fires it, as does running out of time.
 * @property {number} firedAt - Clock time of the last shot, to tell a double press
 * @property {AimDrag|null} drag - The drag in progress
 * @property {Phaser.GameObjects.Graphics} line
 * @property {string} drawn - What is drawn now, to redraw only on changes
 */

/**
 * @typedef {Object} AimDrag
 * @property {number} pointerId
 * @property {number} x - Pointer's screen position when the drag started
 * @property {number} y
 * @property {{x: number, y: number}} point - End of the aiming line then, relative to the pivot
 * @property {boolean} onTurret - The press was on the turret itself
 * @property {boolean} moved - It has moved far enough to be a drag
 */

/**
 * Get ready for a new round's aiming.
 * @param {Scene} scene
 */
export function resetAim(scene) {
    scene.aim ??= { isSet: false, firedAt: -Infinity, drag: null, line: scene.add.graphics(), drawn: '' };
    Object.assign(scene.aim, { isSet: false, drag: null });
}

/**
 * The human's turret if they can aim now, or null.
 * @param {Scene} scene
 * @returns {TurretContainer|null}
 */
function aimingTurret(scene) {
    if (!scene.aim || !canHumanAct(scene) || scene.gameState.teleportMode) return null;
    const turret = humanTurret(scene);
    return turret && actionsLeft(scene.gameState, turret.team).shots > 0 ? turret : null;
}

/**
 * The colour of an aiming line: yellow for low power through to red for high.
 * @param {number} power
 * @returns {number}
 */
function powerColour(power) {
    const { ValueToColor, Interpolate, GetColor } = Phaser.Display.Color;
    const { r, g, b } = Interpolate.ColorWithColor(ValueToColor(0xffff00), ValueToColor(0xff4444), 100, Math.floor(power * 100));
    return GetColor(r, g, b);
}

/**
 * Draw an aiming line.
 * @param {Phaser.GameObjects.Graphics} line
 * @param {{x: number, y: number}} from - The turret's centre
 * @param {import('./core/aim.js').Aim} aim
 * @param {import('./core/aim.js').AimReach} reach
 * @param {number} alpha
 */
function drawAim(line, { x, y }, aim, reach, alpha) {
    const pivotY = y - PIVOT_HEIGHT;
    const end = aimToPoint(aim, reach);
    line.lineStyle(3, powerColour(aim.power), alpha);
    line.lineBetween(x + Math.cos(aim.angle) * BARREL_LENGTH, pivotY + Math.sin(aim.angle) * BARREL_LENGTH, x + end.x, pivotY + end.y);
}

/**
 * How far the aiming line reaches, to suit the screen size.
 * @param {Scene} scene
 * @returns {import('./core/aim.js').AimReach}
 */
function aimReach(scene) {
    const { width, height } = scene.cameras.main;
    const screenSize = Math.min(width, height);
    return {
        min: BARREL_LENGTH + Math.max(40, screenSize * 0.05),
        max: BARREL_LENGTH + Math.max(120, screenSize * 0.3)
    };
}

/**
 * Change the aim.
 * @param {Scene} scene
 * @param {TurretContainer} turret
 * @param {import('./core/aim.js').Aim} aim
 */
function setAim(scene, turret, aim) {
    turret.aim = clampAim(aim);
    scene.aim.isSet = true;
}

/**
 * Called every frame: show the aiming line while the human can aim, and the action panel while they
 * can fire or teleport.
 * @param {Scene} scene
 */
export function updateAiming(scene) {
    if (!scene.aim) return;
    const { line } = scene.aim;
    const turret = aimingTurret(scene);
    const { actionPanel: panel, aimReadout } = scene.ui;
    line.setVisible(!!turret);
    // While choosing where to teleport, the panel stays up to cancel it
    const canAct = canHumanAct(scene);
    panel.setVisible(canAct);
    if (canAct) {
        const { gameState } = scene;
        const key = humanPlayerKey(gameState);
        const left = actionsLeft(gameState, key);
        panel.showActions({ choosing: gameState.teleportMode, special: gameState[key].specialShots[left.shotNumber - 1] ?? null, left });
    }
    aimReadout.setVisible(!!turret && isMovingAim(scene));
    if (!turret) {
        scene.aim.drag = null;
        scene.aim.drawn = '';
        return;
    }

    /** How faded the line of a shot already fired this round is. */
    const FIRED_ALPHA = 0.35;

    const { angle, power } = turret.aim;
    const reach = aimReach(scene);
    const fired = (scene.gameState.lockedActions[turret.team] ?? []).flatMap(action => (action.type === 'fire' ? [action] : []));
    const drawn = [angle, power, turret.x, turret.y, reach.min, reach.max, fired.length].join();
    if (drawn === scene.aim.drawn) return;
    scene.aim.drawn = drawn;

    line.clear();
    for (const shot of fired) drawAim(line, turretPositionForSlot(scene.terrain, shot.fromSlot), shot, reach, FIRED_ALPHA);
    drawAim(line, turret, turret.aim, reach, 0.9);
    turret.setGunAngle(Phaser.Math.RadToDeg(angle));
    panel.updateDisplay(turret.aim);
    aimReadout.updateDisplay(turret.aim);
}

/**
 * Start dragging the aim, if the pointer is on the turret or its aiming line.
 * @param {Scene} scene
 * @param {Phaser.Input.Pointer} pointer
 * @returns {boolean} True if it was
 */
export function startAimDrag(scene, pointer) {
    const turret = aimingTurret(scene);
    if (!turret) return false;
    const point = aimToPoint(turret.aim, aimReach(scene));
    const pressed = { x: pointer.worldX - turret.x, y: pointer.worldY - turret.y + PIVOT_HEIGHT };
    const pivot = { x: 0, y: 0 };
    if (distanceToLine(pressed, pivot, point) > GRAB_DISTANCE) return false;

    // The camera may still be moving to the turret at the start of the round
    scene.cameras.main.panEffect.reset();
    scene.aim.drag = {
        pointerId: pointer.id, x: pointer.x, y: pointer.y, point,
        onTurret: distanceToLine(pressed, pivot, pivot) <= GRAB_DISTANCE, moved: false
    };
    return true;
}

/**
 * Whether the human is dragging the aim.
 * @param {Scene} scene
 * @returns {boolean}
 */
export function isDraggingAim(scene) {
    return !!scene.aim?.drag;
}

/**
 * Whether the human has moved the aim in the drag in progress, rather than only pressing on it.
 * @param {Scene} scene
 * @returns {boolean}
 */
export function isMovingAim(scene) {
    return !!scene.aim?.drag?.moved;
}

/**
 * Move the aim with the pointer. The end of the line moves as far as the pointer does, wherever on
 * the line or turret it was picked up, so every drag carries on from the last.
 * @param {Scene} scene
 * @param {Phaser.Input.Pointer} pointer
 */
export function moveAimDrag(scene, pointer) {
    const { drag } = scene.aim;
    const turret = aimingTurret(scene);
    // Another finger doesn't move it
    if (!drag || !turret || pointer.id !== drag.pointerId) return;
    // Let go outside the window
    if (!pointer.isDown) {
        scene.aim.drag = null;
        return;
    }
    const dx = pointer.x - drag.x;
    const dy = pointer.y - drag.y;
    drag.moved ||= Math.hypot(dx, dy) >= DRAG_THRESHOLD;
    if (drag.moved) setAim(scene, turret, pointToAim({ x: drag.point.x + dx, y: drag.point.y + dy }, aimReach(scene)));
}

/**
 * Let go of the aim, leaving it where it is. A press on the turret without dragging goes back to
 * the last shot's aim.
 * @param {Scene} scene
 * @param {Phaser.Input.Pointer} pointer
 */
export function endAimDrag(scene, pointer) {
    const drag = scene.aim?.drag;
    if (!drag || pointer.id !== drag.pointerId) return;
    scene.aim.drag = null;
    const turret = aimingTurret(scene);
    if (turret && drag.onTurret && !drag.moved) {
        info('↩️ Aim set back to the last shot');
        setAim(scene, turret, turret.lastShot ?? DEFAULT_AIM);
    }
}

/**
 * Start aiming with the arrow keys, from wherever the aim is now.
 * @param {Scene} scene
 */
export function startKeyboardAim(scene) {
    if (!aimingTurret(scene)) return;
    info('⌨️ Aiming with the keyboard');
    scene.aim.isSet = true;
}

/**
 * Whether the arrow keys adjust the aim: once it has been set by dragging or with the keyboard.
 * @param {Scene} scene
 * @returns {boolean}
 */
export function arrowKeysAim(scene) {
    return !!scene.aim?.isSet && !!aimingTurret(scene);
}

/**
 * Move the aim by a number of degrees and an amount of power.
 * @param {Scene} scene
 * @param {number} degrees - Positive is clockwise (to the right)
 * @param {number} power
 */
export function nudgeAim(scene, degrees, power) {
    const turret = aimingTurret(scene);
    if (!turret) return;
    setAim(scene, turret, { angle: turret.aim.angle + degrees * Math.PI / 180, power: turret.aim.power + power });
}

/**
 * Stop aiming, so that running out of time won't fire. The aim stays where it is.
 * @param {Scene} scene
 */
export function cancelAim(scene) {
    if (scene.aim) Object.assign(scene.aim, { isSet: false, drag: null });
}
