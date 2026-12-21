// sky.js
// Tints the sky (the main camera's background) to show which phase the game is in:
// a faint blue while players place their bases, the usual dark grey while planning,
// and a faint red while the round plays back.

/** How long the sky takes to change colour, in milliseconds. At module level because it's a
 * parameter default, which can't see constants declared inside the function. */
const SKY_FADE_MS = 600;

/**
 * Fade the sky to the colour for a phase.
 * @param {Phaser.Scene & {skyTween?: Phaser.Tweens.Tween|null}} scene
 * @param {'placement'|'planning'|'playback'} phase
 * @param {number} [durationMs] - 0 to change at once
 */
export function setSky(scene, phase, durationMs = SKY_FADE_MS) {
    /** Sky colour for each phase. */
    const SKY_COLOURS = {
        placement: 0x1a2232,
        planning: 0x222222,
        playback: 0x2e1c1c
    };

    const camera = scene.cameras.main;
    const from = Phaser.Display.Color.ValueToColor(camera.backgroundColor.color);
    const to = Phaser.Display.Color.ValueToColor(SKY_COLOURS[phase]);

    scene.skyTween?.stop();
    scene.skyTween = null;
    if (durationMs <= 0) {
        camera.setBackgroundColor(SKY_COLOURS[phase]);
        return;
    }
    scene.skyTween = scene.tweens.addCounter({
        from: 0,
        to: 100,
        duration: durationMs,
        ease: 'Sine.easeInOut',
        onUpdate: tween => {
            const colour = Phaser.Display.Color.Interpolate.ColorWithColor(from, to, 100, tween.getValue() ?? 0);
            camera.setBackgroundColor(Phaser.Display.Color.GetColor(colour.r, colour.g, colour.b));
        }
    });
}
