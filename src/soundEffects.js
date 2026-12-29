// soundEffects.js
// How each sound is made, from oscillators and noise: there are no sound files. sound.js decides
// when they can play. See docs/features/SoundEffects.md.

/**
 * Where, when and how to play a sound.
 * @typedef {Object} Playing
 * @property {BaseAudioContext} ctx
 * @property {AudioNode} out
 * @property {number} at - When it starts, on the audio context's clock
 * @property {number} [volume] - 1 is normal
 * @property {number} [pitch] - Multiplies every frequency
 * @property {number} [stretch] - Multiplies how long each part of it lasts
 */

/** How much deeper, longer and louder a heavy shot's launch and explosion are. */
export const HEAVY_SOUND = { pitch: 0.7, stretch: 1.35, volume: 1.3 };

/** A soft note that rings on under the next. */
const GENTLE = /** @type {const} */ ({ type: 'triangle', time: 0.35, vol: 0.32 });

/** The notes for locking in an action: quick, and an octave apart. */
const ARMED = { low: 392, middle: 587, high: 784, step: 0.067, time: 0.147 };

/** @type {{ ctx: BaseAudioContext, buffer: AudioBuffer }|null} */
let noise = null;

/**
 * Two seconds of noise, made the first time it's needed.
 * @param {BaseAudioContext} ctx
 * @returns {AudioBuffer}
 */
function noiseFor(ctx) {
    if (noise?.ctx !== ctx) {
        const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        noise = { ctx, buffer };
    }
    return noise.buffer;
}

/**
 * A volume that rises from almost nothing, then dies away.
 * @param {Playing} to
 * @param {{ start: number, rise: number, fall: number, vol: number }} shape
 * @returns {GainNode}
 */
function swell({ ctx, out }, { start, rise, fall, vol }) {
    const gain = connectGain(ctx, out);
    gain.gain.setValueAtTime(vol * 0.05, start);
    gain.gain.exponentialRampToValueAtTime(vol, start + rise);
    gain.gain.exponentialRampToValueAtTime(vol * 0.01, start + rise + fall);
    gain.gain.linearRampToValueAtTime(0, start + rise + fall + 0.02);
    return gain;
}

/**
 * @param {BaseAudioContext} ctx
 * @param {AudioNode} out
 * @returns {GainNode}
 */
function connectGain(ctx, out) {
    const gain = ctx.createGain();
    gain.connect(out);
    return gain;
}

/** How long a sound with a sharp start takes to reach full volume, in seconds: any less clicks. */
const ATTACK = 0.004;

/**
 * A note that slides between two pitches.
 * @param {Playing} to
 * @param {{ type?: OscillatorType, from: number, end?: number, time: number, vol: number, delay?: number }} note
 */
function tone(to, { type = 'square', from, end = from, time, vol, delay = 0 }) {
    const { ctx, at, volume = 1, pitch = 1, stretch = 1 } = to;
    const start = at + delay;
    const fall = time * stretch;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from * pitch, start);
    osc.frequency.exponentialRampToValueAtTime(end * pitch, start + fall);
    osc.connect(swell(to, { start, rise: ATTACK, fall, vol: vol * volume }));
    osc.start(start);
    osc.stop(start + ATTACK + fall + 0.03);
}

/**
 * Noise through a filter that slides between two pitches, by way of a peak if it has a slow start.
 * @param {Playing} to
 * @param {{ filter?: BiquadFilterType, q?: number, from: number, peak?: number, end?: number, rise?: number, time: number, vol: number, delay?: number }} burst
 */
function burst(to, { filter = 'lowpass', q = 1, from, peak = from, end = from, rise = ATTACK, time, vol, delay = 0 }) {
    const { ctx, at, volume = 1, pitch = 1, stretch = 1 } = to;
    const start = at + delay;
    const top = start + rise * stretch;
    const fall = time * stretch;
    const source = ctx.createBufferSource();
    source.buffer = noiseFor(ctx);
    source.loop = true;
    const shape = ctx.createBiquadFilter();
    shape.type = filter;
    shape.Q.value = q;
    shape.frequency.setValueAtTime(from * pitch, start);
    shape.frequency.exponentialRampToValueAtTime(peak * pitch, top);
    shape.frequency.exponentialRampToValueAtTime(end * pitch, top + fall);
    source.connect(shape).connect(swell(to, { start, rise: rise * stretch, fall, vol: vol * volume }));
    // Starting anywhere in the noise, so that no two are quite the same
    source.start(start, Math.random());
    source.stop(top + fall + 0.03);
}

/** @param {Playing} to */
function pop(to) {
    burst(to, { filter: 'bandpass', from: 1500, end: 700, time: 0.06, vol: 0.9 });
}

/**
 * Every sound, by name. Times are in seconds and pitches in hertz.
 * @satisfies {Record<string, (to: Playing, size?: number) => void>}
 */
export const SOUND_EFFECTS = {
    /** Armed, as the player locks in a shot. @param {Playing} to */
    armed: to => [ARMED.low, ARMED.middle, ARMED.high].forEach((from, i) => tone(to, { ...GENTLE, from, delay: i * ARMED.step, time: ARMED.time })),
    /** Teleport armed: the same without the middle note, as they lock in a teleport. @param {Playing} to */
    teleportArmed: to => [ARMED.low, ARMED.high].forEach((from, i) => tone(to, { ...GENTLE, from, delay: i * 2 * ARMED.step, time: ARMED.time })),

    /** Whoosh. @param {Playing} to */
    launch: to => burst(to, { filter: 'bandpass', q: 1.1, from: 240, peak: 1350, end: 300, rise: 0.12, time: 0.75, vol: 1.6 }),

    /** Rumble. @param {Playing} to @param {number} [size] - Of the explosion, 0 to 1 */
    ground: (to, size = 0.5) => {
        burst(to, { from: 1500, end: 90, time: 0.45 + 0.6 * size, vol: 0.75 });
        tone(to, { type: 'sine', from: 130, end: 38, time: 0.4 + 0.3 * size, vol: 0.5 });
    },

    /** Deep crack. @param {Playing} to */
    hit: to => {
        burst(to, { filter: 'bandpass', from: 900, end: 500, time: 0.1, vol: 1.2 });
        tone(to, { from: 190, end: 34, time: 0.45, vol: 0.4 });
        burst(to, { from: 1800, end: 90, time: 0.9, vol: 1.3 });
    },

    /** Power down. @param {Playing} to */
    destroyed: to => [523, 415, 330, 262, 196, 131].forEach((from, i) => tone(to, { ...GENTLE, from, delay: i * 0.1 })),

    pop,

    /** Pop and chime. @param {Playing} to */
    balloon: to => {
        pop(to);
        tone(to, { type: 'sine', from: 880, time: 0.3, vol: 0.28, delay: 0.07 });
        tone(to, { type: 'sine', from: 1319, time: 0.5, vol: 0.28, delay: 0.17 });
    },

    /** Soft slide. @param {Playing} to */
    drain: to => tone(to, { type: 'triangle', from: 495, end: 92, time: 0.9, vol: 0.45 }),

    /** Crackle, as a cluster shot splits. @param {Playing} to */
    split: to => [1700, 2050, 2400].forEach((from, i) => burst(to, { filter: 'bandpass', from, end: 900, time: 0.08, vol: 1.9, delay: i * 0.07 })),

    /** Shimmer. @param {Playing} to */
    teleport: to => [784, 1175, 988, 1480, 1319, 1976].forEach((from, i) => tone(to, { type: 'triangle', from, time: 0.14, vol: 0.2, delay: i * 0.06 })),

    /** The planning clock running low. @param {Playing} to */
    tick: to => tone(to, { type: 'sine', from: 950, end: 700, time: 0.06, vol: 0.28 }),
    /** @param {Playing} to */
    tock: to => tone(to, { type: 'sine', from: 640, end: 470, time: 0.06, vol: 0.28 }),
    /** Ting. @param {Playing} to */
    timeUp: to => tone(to, { ...GENTLE, from: 1047, time: 0.9 }),

    /** Blip, as each point is added in the results. This is the last one: they start an octave lower. @param {Playing} to */
    count: to => tone(to, { type: 'sine', from: 880, time: 0.06, vol: 0.17 }),
    /** Brrrr, as the players change places in the results: a low note that flutters. @param {Playing} to */
    shuffle: to => {
        const FLUTTERS = 18;
        for (let i = 0; i < FLUTTERS; i++) {
            // Swelling, then dying away
            const vol = 0.36 * Math.sin(Math.PI * (i + 1) / (FLUTTERS + 1));
            const flutter = { time: 0.055, delay: i * 0.045 };
            tone(to, { ...flutter, type: 'triangle', from: 147, vol });
            // Phones can hardly play a note that low, so they need a higher one to hear it by
            tone(to, { ...flutter, type: 'sine', from: 588, vol: vol * 0.3 });
        }
    },

    /** Gentle. @param {Playing} to */
    winner: to => [392, 523, 659, 784].forEach((from, i) => tone(to, { ...GENTLE, from, delay: i * 0.17, time: i === 3 ? 0.9 : GENTLE.time }))
};

/** @typedef {keyof typeof SOUND_EFFECTS} SoundName */

/**
 * Pitch of a missile's whistle, in hertz. An octave for every 220 pixels, and half that once
 * it is high, so it is never shrill.
 * @param {number} height - Above the lowest it is while whistling, in world pixels
 * @returns {number}
 */
export function whistlePitch(height) {
    const LOWEST = 620;
    const HIGH = 340;

    return LOWEST * 2 ** (Math.min(HIGH, Math.max(0, height)) / 220 + Math.max(0, height - HIGH) / 440);
}

/**
 * How loud a whistle is part way through. A full length one rises slowly at first, as a steady rise sounds
 * loud too soon. A shorter one rises more steadily, or most of it wouldn't be heard.
 * @param {number} progress - 0 as it starts, 1 at the end
 * @param {number} seconds - How long it lasts
 * @returns {number}
 */
export function whistleVolume(progress, seconds) {
    return 0.2 * Math.max(0, Math.min(1, progress)) ** Math.max(1, 1.5 * seconds);
}

/**
 * How loud something the camera isn't on is. It sounds half as loud as normal right beside what the camera
 * is on, and fades to a fifth as loud far away, so there is always a hint of it.
 * @param {number} distance - From the middle of the screen, in world pixels
 * @returns {number} A volume, where 1 is normal
 */
export function distantVolume(distance) {
    const NEAREST = 0.5;
    const FURTHEST = 0.2;
    /** As quiet as it gets from this far away. */
    const FAR = 2000;

    const loudness = NEAREST + (FURTHEST - NEAREST) * Math.min(1, distance / FAR);
    // Something only sounds half as loud at about a third of the volume (10 decibels less)
    return loudness ** (Math.log2(10) / 2);
}

/**
 * A whistle, silent until it is updated.
 * @typedef {{ update: (pitch: number, volume: number, at: number) => void, stop: (at: number) => void }} Whistle
 */

/**
 * Start a whistle.
 * @param {Playing} to
 * @param {number} pitch
 * @returns {Whistle}
 */
export function startWhistle({ ctx, out, at }, pitch) {
    /** How gradually it follows each change, so that it glides from frame to frame. */
    const PITCH_GLIDE = 0.015;
    const VOLUME_GLIDE = 0.03;
    /** A pure note, with a little of the one an octave above. */
    const PARTS = /** @type {const} */ ([{ type: 'sine', times: 1, level: 1 }, { type: 'triangle', times: 2.01, level: 0.18 }]);

    const gain = connectGain(ctx, out);
    gain.gain.value = 0;
    const parts = PARTS.map(({ type, times, level }) => {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = pitch * times;
        const partGain = connectGain(ctx, gain);
        partGain.gain.value = level;
        osc.connect(partGain);
        osc.start(at);
        return { osc, times };
    });
    return {
        update(newPitch, volume, when) {
            for (const { osc, times } of parts) osc.frequency.setTargetAtTime(newPitch * times, when, PITCH_GLIDE);
            gain.gain.setTargetAtTime(volume, when, VOLUME_GLIDE);
        },
        stop(when) {
            gain.gain.setTargetAtTime(0, when, 0.008);
            for (const { osc } of parts) osc.stop(when + 0.06);
        }
    };
}

/**
 * What every sound goes through on its way out, which keeps several at once from distorting. It
 * makes sounds too quiet for the first SETTLE_SECONDS after the context starts.
 * @param {BaseAudioContext} ctx
 * @returns {AudioNode} To connect sounds to
 */
export function createOutput(ctx) {
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.2;
    // The limiter lets the first instant of a loud sound through, so round that off too
    const rounder = ctx.createWaveShaper();
    rounder.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 2));
    const level = ctx.createGain();
    level.gain.value = 0.5;
    limiter.connect(level).connect(rounder).connect(ctx.destination);
    return limiter;
}

/** How long the output takes to settle once the context starts, in seconds. */
export const SETTLE_SECONDS = 0.2;
