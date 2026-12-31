// Global type declarations for Phaser.js
// This file helps VS Code understand Phaser types when using the CDN version

/// <reference types="phaser" />

// Make Phaser available globally
declare global {
  const Phaser: typeof import('phaser');
  
  // Game state interfaces
  interface WindState {
    current: number; // Current wind value (-100 to +100)
    variation: number; // Wind variation percentage (0-100%)
  }
  
  interface PlayerState {
    health: number; // Player health (0-100)
    points: number; // Points scored so far (see src/core/scoring.js)
    kills: number; // Number of kills
    deaths: number; // Number of deaths
    specialShots: import('./src/core/bonusItems.js').SpecialShot[]; // Loaded, one used per shot fired, in this order
    twoShots: number; // How many rounds they can fire twice in
    freeTeleports: number; // How many teleports they have that leave them their shot
    slot?: number | null; // Base slot (null if eliminated or not placed)
    base: import('./src/core/players.js').PlacedBase | null; // Null if eliminated or not placed
  }
  
  interface GameState {
    // Environment settings
    wind: WindState;
    gravity: number;
    numPlayers: number;
    
    // Rounds
    currentRound: number;
    maxRounds: number;
    playersAlive: number[]; // Array of player numbers still in the game

    // Plan-then-resolve rounds (see src/core/rounds.js)
    phase: 'planning' | 'resolving' | null;
    planningStartTime: number | null;
    planningTimeLimit: number; // Seconds
    lockedActions: Record<string, import('./src/core/rounds.js').LockedAction[]>;
    finishedPlanning: string[]; // Players who finished planning without using everything they could
    cpuPlans: Record<string, import('./src/core/rounds.js').CpuPlan>;

    // Who is playing, and how CPU players think (see src/core/cpu.js)
    players: Record<string, { kind: 'human' | 'cpu'; name: string; level?: number }>;
    difficulty: number;
    cpuMemory: Record<string, import('./src/core/cpu.js').CpuMemory>;

    // Bonus items (see src/core/bonusItems.js)
    bonusItems: number; // How many balloons there are at once
    balloons: import('./src/core/bonusItems.js').Balloon[];
    wonBalloons: import('./src/core/bonusItems.js').Balloon[]; // Won this round
    nextBalloonId: number;
    leaderTeleports: string[]; // Who won a bonus this round that teleports the leader

    // Teleport state management
    teleportMode: boolean; // True while the human is choosing where to teleport
    
    // Dynamic player data (player1, player2, etc.)
    [key: `player${number}`]: PlayerState;
  }
  
  interface PlayerData {
    name: string; // User-entered name
    team?: string; // Player key, for their colour
  }
  
  // UI Panel interfaces
  interface EnvironmentPanel extends Phaser.GameObjects.Container {
    updateDisplay: (gameState: GameState, now?: number, shownRound?: number | null) => void;
    updateTimer: (gameState: GameState, now?: number) => void;
    textElements: any;
    panelHeight: number;
  }
  
  interface PlayerStatsPanel extends Phaser.GameObjects.Container {
    updateDisplay: (gameState: GameState, shownHealth?: Record<string, number> | null, shownPoints?: Record<string, number> | null) => void;
    drawHealthBar: (element: any, health: number, tint?: number) => void;
    updateSize: (width: number, height: number) => void;
    panelWidth: number;
    panelHeight: number;
    place: () => void; // Called when the window changes size (see keepPlaced in src/ui/uiScene.js)
    playerElements: any[];
    barWidth: number;
  }
  
  // A player's base on screen (see src/base.js)
  interface BaseSprite extends Phaser.GameObjects.Container {
    // Its parts
    hull: Phaser.GameObjects.Graphics;
    gunMount: Phaser.GameObjects.Graphics;
    cracks: Phaser.GameObjects.Graphics;
    barrel: Phaser.GameObjects.Graphics;
    team: string;
    
    // Where the human is aiming, and their last shot (see src/aiming.js)
    aim: import('./src/core/aim.js').Aim;
    lastShot: import('./src/core/aim.js').Aim | null;
    
    // Player data properties (added when the base is placed)
    playerName?: string;
    playerId?: string;
    playerData?: any;
    
    // Custom methods
    setGunAngle(angleInDegrees: number): number;
    getGunTipPosition(): { x: number; y: number };
    updateHealthDisplay(healthPercent: number): void;
  }
  
  interface ActionPanel extends Phaser.GameObjects.Container {
    // choosing: picking where to teleport, so it offers to cancel; special: the next shot, if it
    // isn't a normal one; left: what they can still do this round
    showActions: (state: { choosing: boolean; special: import('./src/core/bonusItems.js').SpecialShot | null; left: import('./src/core/rounds.js').ActionsLeft }) => void;
    updateDisplay: (aim: import('./src/core/aim.js').Aim) => void;
    updateSize: (width: number, height: number) => void;
  }

  // The angle and power, in large numbers, while dragging the aim
  interface AimReadout extends Phaser.GameObjects.Container {
    updateDisplay: (aim: import('./src/core/aim.js').Aim) => void;
    showChanging: (changing: import('./src/core/aim.js').AimPart) => void;
    updateSize: (width: number, height: number) => void;
  }

  // Buttons for test mode (see src/testMode.js)
  interface TestPanel extends Phaser.GameObjects.Container {
    showPaused: (isPaused: boolean) => void;
    updateSize: (width: number, height: number) => void;
  }

  // Buttons for watching rounds again (see src/roundReplay.js)
  interface ReplayPanel extends Phaser.GameObjects.Container {
    showPlace: (hasPrevious: boolean, hasNext: boolean) => void;
    updateSize: (width: number, height: number) => void;
  }

  // The scene the panels are drawn in
  interface UiScene extends Phaser.Scene {
    environmentPanel?: EnvironmentPanel;
    playerStatsPanel?: PlayerStatsPanel;
    actionPanel?: ActionPanel;
    aimReadout?: AimReadout;
    testPanel?: TestPanel;
    replayPanel?: ReplayPanel;
    soundButton?: Phaser.GameObjects.Container;
  }

  // The game scene, with everything we add to it. Add new fields here.
  interface Scene extends Phaser.Scene {
    // Game state and lifecycle
    gameState?: GameState;
    gameEnded?: boolean;
    playerData?: PlayerData[];

    // Game objects and landscape
    bases?: BaseSprite[];
    aim?: import('./src/aiming.js').AimState; // The human's aiming this round
    terrain?: import('./src/core/terrain.js').Terrain; // The ground as shown on screen
    landscapeGraphics?: Phaser.GameObjects.Graphics;
    groundMoves?: import('./src/landscape.js').GroundMove[]; // Ground still settling
    skyTween?: Phaser.Tweens.Tween | null;
    balloonSprites?: Map<number, Phaser.GameObjects.Container>; // Bonus item balloons, by id

    // The UI scene, which owns the panels (see src/ui/uiScene.js)
    ui?: UiScene;

    // What the panels show while a round plays out, which lags behind the game state
    shownHealth?: Record<string, number> | null;
    shownPoints?: Record<string, number> | null;
    shownRound?: number | null;
    roundBanner?: Phaser.GameObjects.Container; // The latest round summary

    // The human's last shot, drawn as a dotted line
    lastShotPath?: Phaser.GameObjects.Graphics | null;
    lastShotFrom?: { x: number; y: number } | null;
    lastShots?: Array<{ playerKey: string; path: Array<{ x: number; y: number }> }> | null;

    // Teleporting
    teleportMarker?: BaseSprite | null; // Shows where the human will land
    activeBaseSelectionCleanup?: (() => void) | null;
    enterTeleportMode?: () => boolean;
    exitTeleportMode?: () => boolean;
    isTeleportMode?: () => boolean;

    // Seconds left on the planning clock at the last frame, for the sound it makes
    secondsLeft?: number;

    // Test mode, if it is on (see src/testMode.js)
    testMode?: { isPaused: boolean; lastTime: number };

    // Camera and input
    safeArea?: import('./src/safeArea.js').SafeArea; // Edges of the screen the panels keep out of
    cameraControls?: any;
    keyHoldState?: Record<string, any>; // How long arrow keys have been held
  }
}

// Export empty object to make this a module
export {};
