// main.js
// Entry point for Rocket Wars game logic

import { setupLandscape, updateLandscape } from './landscape.js';
import { createEnvironmentPanel, createPlayerStatsPanel, createActionPanel, createAimReadout, createSoundButton, fitUi, launchUiScene, uiSceneConfig } from './ui/index.js';
import { createGameState } from './core/gameState.js';
import { updateAiming } from './aiming.js';
import { setUpTestMode, updateTestMode } from './testMode.js';
import { startRounds, updateRoundFlow, pressFire, enterTeleportMode, exitTeleportMode, isTeleportMode, toggleTeleportMode } from './roundFlow.js';
import { startReplay } from './roundReplay.js';
import { updateGameUI } from './ui/updateUI.js';
import { initializeGameSetup, showSetupPage } from './gameSetup.js';
import { readSafeArea } from './safeArea.js';
import { setSky } from './sky.js';
import { initializeBaseSelection } from './baseSelection.js';
import { WORLD_HEIGHT } from './constants.js';
import { worldWidthFor } from './core/worldSize.js';
import { fitCamera, setupCameraAndInput, updateKeyboardCamera, setupWorldBounds } from './camera.js';
import { logDeviceInfo } from './deviceDetection.js';
import { info, error } from './logger.js';
import { setFrameDelta } from './frameTime.js';
import { isSoundOn, toggleSound } from './sound.js';

// Game configuration and world dimensions will be set from form
let gameConfig = null;
let WORLD_WIDTH = 3000; // Default value, will be recalculated
let gameInstance = null; // Track the Phaser.Game instance for teardown on restart

// Initialize game setup and wait for form submission
initializeGameSetup().then((config) => {
    useConfig(config);
    startGame();

    // After first start, enable event-driven restarts
    window.addEventListener('rocketwars:restart-to-setup', () => {
        info('🔄 Restart requested: tearing down game and showing setup form');
        try {
            if (gameInstance) {
                releaseGraphicsContextOnDestroy(gameInstance);
                gameInstance.destroy(true);
                gameInstance = null;
            }
        } catch {
            // Non-fatal
        }
        // Show setup UI
        showSetupPage();
    });

    window.addEventListener('rocketwars:start-game', (ev) => {
        // Ignore if a game is already running
        if (gameInstance) {
            return;
        }
        const detail = /** @type {CustomEvent} */ (ev).detail || {};
        if (detail && typeof detail === 'object') {
            useConfig(detail);
            startGame();
        }
    });
});

/**
 * Use a game's settings, or the last game's rounds to watch again, and work out how wide its world is.
 * @param {any} config - From the setup form
 */
function useConfig(config) {
    gameConfig = config;
    if (config.replay) {
        WORLD_WIDTH = config.replay.rounds[0].start.terrain.width;
        return;
    }
    WORLD_WIDTH = worldWidthFor(config.numPlayers, config.gravity);
    info(`World width calculated: ${WORLD_WIDTH} pixels for ${config.numPlayers} players`);
    info(`Gravity set to: ${config.gravity} (effective: ${config.gravity * 5} pixels/sec²)`);
}

/**
 * The size of the game container, which is the whole page. Sizing the canvas to this avoids the browser
 * scaling it to fit. The panels keep clear of the phone's camera by themselves (see safeArea.js).
 * Falls back to the window size if the container is hidden or not yet laid out.
 * In full screen it is never more than the screen: Chrome on Android can go on allowing for the address
 * bar it has just hidden, which would put the bottom panels off the screen.
 * @returns {{width: number, height: number}}
 */
function getGameViewportSize() {
    const container = document.getElementById('game-container');
    if (container && container.clientWidth > 0 && container.clientHeight > 0) {
        const { clientWidth: width, clientHeight: height } = container;
        if (!document.fullscreenElement) return { width, height };
        return { width: Math.min(width, window.screen.width), height: Math.min(height, window.screen.height) };
    }
    return { width: window.innerWidth, height: window.innerHeight };
}

/**
 * Once a game has finished tearing down, release its WebGL context straight away.
 * Browsers limit how many contexts a page can hold (mobile Safari especially), and
 * Phaser does not release it on destroy, so repeated restarts would otherwise pile them up.
 * @param {Phaser.Game} game - The game being destroyed
 */
function releaseGraphicsContextOnDestroy(game) {
    const renderer = /** @type {any} */ (game.renderer);
    const gl = renderer && renderer.gl;
    if (!gl) {
        return; // Canvas renderer: nothing to release
    }
    game.events.once('destroy', () => {
        // Defer until Phaser has finished its own renderer cleanup
        setTimeout(() => {
            const loseContext = gl.getExtension('WEBGL_lose_context');
            if (loseContext) {
                loseContext.loseContext();
            }
        }, 0);
    });
}

/**
 * Start the Phaser game with the configured parameters
 */
function startGame() {
    // Log device detection info for debugging and optimization
    logDeviceInfo();
    
    // Size the game to the space actually available inside the container
    const initialSize = getGameViewportSize();

    // Create Phaser game config with form parameters
    const config = {
        type: Phaser.AUTO,
        width: initialSize.width,
        height: initialSize.height,
        backgroundColor: '#222',
        parent: 'game-container',
        // The UI scene is second, so it's drawn over the game and gets clicks first
        scene: [{ key: 'game', preload, create, update }, uiSceneConfig],
        physics: {
            default: 'arcade',
            arcade: {
                // Only used for the world bounds: projectiles fly with core/trajectory.js,
                // which steps at a fixed rate so shots land the same at any frame rate.
                fixedStep: false,
                debug: false
            }
        },
        scale: {
            mode: Phaser.Scale.NONE,
            // It fills its container, so centring it could only push it to one side
            autoCenter: Phaser.Scale.NO_CENTER
        },
        // Our own sounds don't use Phaser's (see sound.js)
        audio: { noAudio: true },
        input: {
            touch: {
                // Enable multi-touch gestures
                capture: true
            }
        }
    };

    // Start the game
    gameInstance = new Phaser.Game(config);
}

/**
 * Preload assets for the game
 * @this {Phaser.Scene}
 */
function preload() {
    // Create a simple 1x1 white pixel texture for particles
    this.add.graphics()
        .fillStyle(0xffffff)
        .fillRect(0, 0, 1, 1)
        .generateTexture('pixel', 1, 1);
}

/**
 * Create the game scene
 * @this {Scene}
 */
function create() {
    // Set up world bounds
    setupWorldBounds(this, WORLD_WIDTH, WORLD_HEIGHT);

    // Handle browser resizes and rotation
    let resizeTimeout;
    const handleResize = () => {
        clearTimeout(resizeTimeout);
        resizeTimeout = setTimeout(() => {
            const { width: newWidth, height: newHeight } = getGameViewportSize();

            // Fit the world's height to it. This comes first, as Phaser resizes the camera with the
            // renderer, and fitCamera needs to know what was in view before.
            const safeArea = readSafeArea();
            fitCamera(this, newWidth, newHeight, safeArea);

            // Resize the game renderer, and move the panels to suit
            this.scale.resize(newWidth, newHeight);
            if (this.ui) fitUi(this.ui, safeArea);
        }, 100); // Throttle resize events
    };

    // Initial resize to fit container
    handleResize();

    // Listen for window resize events
    window.addEventListener('resize', handleResize);
    // The space for the game can change without one, as when the address bar goes on entering full screen
    const containerObserver = new window.ResizeObserver(handleResize);
    const container = document.getElementById('game-container');
    if (container) containerObserver.observe(container);
    document.addEventListener('fullscreenchange', handleResize);
    // Turning a phone right over keeps the same size, but moves its camera to the other side
    window.addEventListener('orientationchange', handleResize);
    // Ensure we remove the listener when the scene shuts down (on game destroy)
    const stopListening = () => {
        clearTimeout(resizeTimeout);
        containerObserver.disconnect();
        document.removeEventListener('fullscreenchange', handleResize);
        window.removeEventListener('resize', handleResize);
        window.removeEventListener('orientationchange', handleResize);
    };
    this.events.once('shutdown', stopListening);
    this.events.once('destroy', stopListening);

    // Set up world landscape (generation, drawing, and boundaries)
    const { replay } = gameConfig;
    setupLandscape(this, WORLD_WIDTH, WORLD_HEIGHT, replay?.rounds[0].start.terrain);
    fitCamera(this, this.scale.width, this.scale.height, readSafeArea());
    // Start at the left-hand end of the world, rather than in the space past it
    const { main: camera } = this.cameras;
    camera.centerOnX((camera.width / 2 - this.safeArea.left) / camera.zoom);

    // Set up camera controls and input BEFORE player setup so scrolling works during setup
    this.cameraControls = setupCameraAndInput(this, () => pressFire(this));

    if (replay) {
        launchUiScene(this).then(() => startReplay(this, replay)).catch(err => error('❌ Replay failed:', err));
        return;
    }

    this.gameState = createGameState(gameConfig);
    info('🎮 Game state initialized:', this.gameState);

    // Start base selection stage instead of immediately placing bases
    info('🎮 Starting base selection stage...');
    setSky(this, 'placement', 0);
    launchUiScene(this).then(() => initializeBaseSelection(this)).then((bases) => {
        info('✅ Base selection complete, starting combat phase...');
        // Only set now, as the keys for playing start working once there are bases
        this.bases = bases;
        const playerData = Object.values(this.gameState.players).map(({ name }) => ({ name }));
        this.playerData = playerData;

        // Add teleport management functions to scene for easy access
        /** @type {any} */ (this).enterTeleportMode = () => enterTeleportMode(this);
        /** @type {any} */ (this).exitTeleportMode = () => exitTeleportMode(this);
        /** @type {any} */ (this).isTeleportMode = () => isTeleportMode(this);
        
        const ui = this.ui;
        ui.environmentPanel = createEnvironmentPanel(ui, this.gameState);
        ui.playerStatsPanel = createPlayerStatsPanel(ui, this.gameState, playerData, ui.environmentPanel);
        ui.soundButton = createSoundButton(ui, { isOn: isSoundOn, onToggle: toggleSound });

        ui.actionPanel = createActionPanel(ui, { onFire: () => pressFire(this), onTeleport: () => toggleTeleportMode(this) });
        ui.aimReadout = createAimReadout(ui);
        setUpTestMode(this);

        // Initialize panel displays (single centralized call)
        updateGameUI(this, this.gameState);

        startRounds(this);

        info('🚀 Combat phase ready!');
    }).catch((err) => {
        error('❌ Player setup failed:', err);
    });
}

/**
 * Update the game scene
 * @param {number} time - Current game time in ms
 * @param {number} delta - Milliseconds since the previous frame
 * @this {Scene}
 */
function update(time, delta) {
    // Record frame timing so per-frame tuning behaves the same at any refresh rate
    setFrameDelta(delta);

    // Sink ground that explosions have dug away
    updateLandscape(this);

    updateTestMode(this);

    // Lock in CPUs and start the resolution when planning is over
    updateRoundFlow(this);

    // Show the aim while the human can move it
    updateAiming(this);

    // Planning countdown
    if (this.ui?.environmentPanel && this.gameState) {
        this.ui.environmentPanel.updateTimer(this.gameState, this.time.now);
    }

    // Handle keyboard camera movement
    updateKeyboardCamera(this);
}
