// uiScene.js
// A Phaser scene for the panels, which runs on top of the game scene. It has its own camera, so
// the panels never scroll, zoom or shake with the game.
//
// The game scene reaches it as `scene.ui`, and calls the functions in src/ui with it. The UI
// never reaches back into the game scene: anything the player does on a panel is passed on
// through a callback given when the panel was created.

/** Phaser's name for the UI scene. */
export const UI_SCENE_KEY = 'ui';

/** Settings for the UI scene, which go after the game scene's in the game config so it's on top. */
export const uiSceneConfig = {
    key: UI_SCENE_KEY,
    /** @this {Phaser.Scene} */
    create() {
        // Let the game scene see the pointer even over a button. Otherwise dragging the map or an
        // aim across a button would freeze, and letting go there would be missed.
        // Clicks the UI has dealt with are stopped with input.stopPropagation() instead.
        this.input.setGlobalTopOnly(false);

        // Keep panels where they belong when the window changes size
        const onResize = () => {
            for (const object of this.children.list) /** @type {any} */ (object).place?.();
        };
        this.scale.on('resize', onResize);
        this.events.once('shutdown', () => this.scale.off('resize', onResize));
    }
};

/**
 * Start the UI scene over a game scene, as `scene.ui`.
 * @param {Scene} scene - The game scene
 * @returns {Promise<void>} Resolves when it's ready for panels to be added
 */
export function launchUiScene(scene) {
    const ui = scene.scene.get(UI_SCENE_KEY);
    return new Promise(resolve => {
        ui.events.once('create', () => {
            scene.ui = ui;
            resolve();
        });
        scene.scene.launch(UI_SCENE_KEY);
    });
}

/**
 * How far down the screen the top panels reach, whichever is taller.
 * @param {UiScene} ui - The UI scene
 * @returns {number}
 */
export function topPanelsBottom(ui) {
    return Math.max(...[ui.environmentPanel, ui.playerStatsPanel].map((/** @type {any} */ panel) => (panel ? panel.y + panel.panelHeight : 0)));
}

/**
 * Put a panel in its place now, and again whenever the window changes size.
 * @param {Phaser.Scene} ui - The UI scene
 * @param {Phaser.GameObjects.Container} panel
 * @param {(width: number, height: number) => void} position - Positions the panel for a screen size
 */
export function keepPlaced(ui, panel, position) {
    const place = () => position(ui.scale.width, ui.scale.height);
    /** @type {any} */ (panel).place = place;
    place();
}
