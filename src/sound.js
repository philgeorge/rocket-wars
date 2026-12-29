// sound.js
// Plays the sound effects, if the player has turned sound on. This is the only code that touches the
// browser's audio. soundEffects.js has the sounds themselves. See docs/features/SoundEffects.md.

import { GRAVITY } from './core/settings.js';
import { flightConditions, simulateShot, STEP_SECONDS } from './core/trajectory.js';
import { info, warn } from './logger.js';
import { WHISTLE_SECONDS, whistleState } from './replayPlan.js';
import { createOutput, HEAVY_SOUND, SETTLE_SECONDS, SOUND_EFFECTS, startWhistle, whistlePitch, whistleVolume } from './soundEffects.js';
import { loadGameConfig, saveGameConfig } from './storage.js';

/** How long everything takes to fade when it is cut off. */
const FADE_MS = 100;

let isOn = false;

/** One for the whole visit, made once sound is on and the player has clicked, tapped or pressed a key. @type {AudioContext|null} */
let context = null;
/** @type {AudioNode|null} */
let output = null;
/** What sounds play through, replaced to cut them all off. @type {GainNode|null} */
let playing = null;

/** The missiles whistling now, by whatever the caller knows each one by. @type {Map<object, import('./soundEffects.js').Whistle>} */
const whistles = new Map();

/**
 * Load the player's choice, and get ready to play. Call once.
 */
export function setUpSound() {
    isOn = loadGameConfig().sound;
    // Browsers only allow sound once the player has done something, and can pause it again later. On a
    // touch screen it is letting go that counts.
    for (const type of ['pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(type, resume, true);
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) resume();
        else pause();
    });
}

/** @returns {boolean} */
export function isSoundOn() {
    return isOn;
}

/**
 * Turn sound on or off, and remember it. Call it as the player presses something.
 * @param {boolean} on
 * @returns {Promise<void>} Resolves once sounds can play, if it was turned on
 */
async function setSoundOn(on) {
    info(`🔊 Sound ${on ? 'on' : 'off'}`);
    isOn = on;
    saveGameConfig({ ...loadGameConfig(), sound: on });
    if (on) await resume();
    else pause();
}

/** Turn sound off if it is on, or on if it is off. */
export function toggleSound() {
    return setSoundOn(!isOn);
}

/** Start the browser's audio, or carry on with it. */
async function resume() {
    if (!isOn || document.hidden || context?.state === 'running') return;
    try {
        if (!context) {
            context = new AudioContext();
            output = createOutput(context);
        }
        await context.resume();
    } catch (error) {
        warn('Could not start sound:', error);
    }
}

/** Stop all sound, then the browser's audio once it has faded. */
function pause() {
    stopAllSound();
    setTimeout(() => {
        if (!isOn || document.hidden) context?.suspend();
    }, FADE_MS);
}

/**
 * Where to play a sound from now, or null if none can play. Sounds asked for before the browser
 * allows any are left out, as they would all play at once when it did.
 * @returns {import('./soundEffects.js').Playing|null}
 */
function nowPlaying() {
    if (!isOn || !output || context?.state !== 'running') return null;
    if (!playing) {
        playing = context.createGain();
        playing.connect(output);
    }
    return { ctx: context, out: playing, at: Math.max(context.currentTime + 0.01, SETTLE_SECONDS) };
}

/**
 * Play a sound, if sound is on.
 * @param {import('./soundEffects.js').SoundName} name
 * @param {{ volume?: number, delay?: number, size?: number, pitch?: number, isHeavy?: boolean }} [options] - volume: 1 is
 *   normal; delay: in seconds; size: of an explosion, 0 to 1; pitch: multiplies its
 *   pitches; isHeavy: from a heavy shot
 */
export function playSound(name, { volume = 1, delay = 0, size, pitch = 1, isHeavy = false } = {}) {
    const to = nowPlaying();
    if (!to) return;
    const change = isHeavy ? HEAVY_SOUND : { volume: 1, pitch: 1 };
    SOUND_EFFECTS[name]({ ...to, ...change, at: to.at + delay, volume: volume * change.volume, pitch: pitch * change.pitch }, size);
}

/**
 * Keep a missile whistling as it is about to land. Call it every frame until stopWhistle.
 * @param {object} missile
 * @param {{ height: number, progress: number, seconds: number }} state - From whistleState in replayPlan.js
 * @param {number} volume - 1 is normal
 */
export function whistle(missile, { height, progress, seconds }, volume) {
    const to = nowPlaying();
    if (!to) return;
    const pitch = whistlePitch(height);
    if (!whistles.has(missile)) whistles.set(missile, startWhistle(to, pitch));
    whistles.get(missile)?.update(pitch, whistleVolume(progress, seconds) * volume, to.at);
}

/**
 * Stop a missile whistling, as it lands.
 * @param {object} missile
 */
export function stopWhistle(missile) {
    whistles.get(missile)?.stop(context?.currentTime ?? 0);
    whistles.delete(missile);
}

/**
 * Cut off everything that is playing or about to.
 */
export function stopAllSound() {
    for (const missile of [...whistles.keys()]) stopWhistle(missile);
    if (!playing || !context) return;
    const old = playing;
    playing = null;
    // Too quick to notice, but cutting it dead would click
    old.gain.setTargetAtTime(0, context.currentTime, 0.01);
    setTimeout(() => old.disconnect(), FADE_MS);
}

/**
 * Play a sample for the player to check their volume with: a normal shot landing on a base.
 */
export function playSample() {
    playFlight({ degrees: 48, power: 0.5 });
}

/**
 * Play a shot landing on a base, without the quiet middle of its flight.
 * @param {{ degrees: number, power: number, climb?: number }} shot - degrees: above the horizontal; climb: how
 *   much higher the base is, in world pixels, if the shot hits it on the way up
 */
export function playFlight({ degrees, power, climb = 0 }) {
    /** When the whistle starts, unless the flight is too short to wait that long. */
    const WHISTLE_AT = 0.3;
    const UPDATES = 60;

    const to = nowPlaying();
    if (!to) return;
    const shot = { x: 0, y: 0, angle: -degrees * Math.PI / 180, power };
    let { path = [] } = simulateShot(shot, flightConditions(GRAVITY, 0), { terrain: null, bases: [], width: Infinity, height: 0 }, { recordPath: true });
    if (climb) path = path.slice(0, path.findIndex(({ y }) => y <= -climb) + 1);
    const flightSeconds = (path.length - 1) * STEP_SECONDS;
    const whistleSeconds = Math.min(WHISTLE_SECONDS, flightSeconds);
    const whistleAt = to.at + Math.min(WHISTLE_AT, flightSeconds - whistleSeconds);
    const landsAt = whistleAt + whistleSeconds;

    SOUND_EFFECTS.launch(to);
    /** @type {import('./soundEffects.js').Whistle|null} */
    let whistling = null;
    for (let i = 0; i <= UPDATES; i++) {
        const secondsLeft = (1 - i / UPDATES) * whistleSeconds;
        const state = whistleState(path, secondsLeft);
        if (!state) continue;
        const pitch = whistlePitch(state.height);
        whistling ??= startWhistle({ ...to, at: whistleAt }, pitch);
        whistling.update(pitch, whistleVolume(state.progress, state.seconds), landsAt - secondsLeft);
    }
    whistling?.stop(landsAt);
    SOUND_EFFECTS.hit({ ...to, at: landsAt });
}
