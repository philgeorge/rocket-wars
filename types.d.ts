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
    slot?: number | null; // Base slot (null if eliminated or not placed)
    turret: import('./src/core/players.js').TurretState | null; // Null if eliminated or not placed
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
    lockedActions: Record<string, import('./src/core/rounds.js').LockedAction>;
    cpuPlans: Record<string, import('./src/core/rounds.js').CpuPlan>;

    // Who is playing, and how CPU players think (see src/core/cpu.js)
    players: Record<string, { kind: 'human' | 'cpu'; name: string; level?: number }>;
    difficulty: number;
    cpuMemory: Record<string, import('./src/core/cpu.js').CpuMemory>;

    // Teleport state management
    teleportMode: boolean; // True while the human is choosing where to teleport
    
    // Dynamic player data (player1, player2, etc.)
    [key: `player${number}`]: PlayerState;
  }
  
  interface PlayerData {
    id?: string; // Player identifier (player1, player2, etc.)
    name: string; // User-entered name
    kind?: 'human' | 'cpu'; // Who controls this player
    color?: string; // Player color
    team?: string; // Team identifier for colors
    slot?: number | null; // Base slot chosen
    basePosition?: { x: number; y: number }; // Calculated base center position
    health?: number; // Player health
    turret?: TurretContainer | null; // Turret object reference
  }
  
  // UI Panel interfaces
  interface EnvironmentPanel extends Phaser.GameObjects.Container {
    updateDisplay: (gameState: GameState, now?: number, shownRound?: number | null) => void;
    updateTimer: (gameState: GameState, now?: number) => void;
    updateTeleportButton: (enabled: boolean, choosing: boolean) => void;
    textElements: any;
    teleportButton: any;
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
  
  // Custom Turret interface extending Phaser Container
  interface TurretContainer extends Phaser.GameObjects.Container {
    // Turret component references
    base: Phaser.GameObjects.Graphics;
    turretBody: Phaser.GameObjects.Graphics;
    cracks: Phaser.GameObjects.Graphics;
    barrel: Phaser.GameObjects.Graphics;
    team: string;
    
    // Aiming state properties
    isAiming: boolean;
    aimingLine: Phaser.GameObjects.Graphics | null;
    currentPower: number;
    aimTooltip: (Phaser.GameObjects.Container & { text?: Phaser.GameObjects.Text }) | null;
    tooltipTimer: Phaser.Time.TimerEvent | null;
    // The last shot locked in (angle in radians), shown as a ghost line while aiming
    lastShot: { angle: number; power: number } | null;
    ghostLine: Phaser.GameObjects.Graphics | null;
    // Added to the pointer while drag aiming, so the aim starts from the previous one
    dragOffset: { x: number; y: number } | null;
    
    // Keyboard aiming state properties
    isKeyboardAiming: boolean;
    keyboardAngle: number;
    keyboardPower: number;
    keyHoldState?: {
        leftHeld: boolean;
        rightHeld: boolean;
        upHeld: boolean;
        downHeld: boolean;
        leftHoldTime: number;
        rightHoldTime: number;
        upHoldTime: number;
        downHoldTime: number;
        lastUpdateTime: number;
    };
    
    // Responsive aiming distances (calculated once when aiming starts)
    minDistance: number;
    maxDistance: number;
    
    // Player data properties (added when turret is placed on base)
    playerName?: string;
    playerId?: string;
    playerData?: any;
    
    // Custom methods
    createOrUpdateTooltip(angle: number, power: number, mouseX: number, mouseY: number): void;
    hideTooltip(delayMs?: number, fadeMs?: number): void;
    lockTooltipPosition(): void;
    setGunAngle(angleInDegrees: number): number;
    getGunTipPosition(): { x: number; y: number };
    startAiming(): void;
    startKeyboardAiming(): void;
    drawAimingLineAndTooltip(angle: number, power: number, isKeyboardMode?: boolean): void;
    updateAim(worldX: number, worldY: number): void;
    startDragAim(worldX: number, worldY: number): void;
    drawGhostLine(): void;
    aimLineEnds(angle: number, power: number): { tipX: number; tipY: number; endX: number; endY: number };
    stopAiming(): { angle: number; power: number };
    updateHealthDisplay(healthPercent: number): void;
  }
  
  // The scene the panels are drawn in
  interface UiScene extends Phaser.Scene {
    environmentPanel?: EnvironmentPanel;
    playerStatsPanel?: PlayerStatsPanel;
    aimingInstructionsPanel?: Phaser.GameObjects.Container;
  }

  // The game scene, with everything we add to it. Add new fields here.
  interface Scene extends Phaser.Scene {
    // Game state and lifecycle
    gameState?: GameState;
    gameEnded?: boolean;
    playerData?: PlayerData[];

    // Game objects and landscape
    turrets?: TurretContainer[];
    currentPlayerTurret?: TurretContainer | null; // The turret being aimed
    terrain?: import('./src/core/terrain.js').Terrain; // The ground as shown on screen
    landscapeGraphics?: Phaser.GameObjects.Graphics;
    groundMoves?: import('./src/landscape.js').GroundMove[]; // Ground still settling
    skyTween?: Phaser.Tweens.Tween | null;

    // The UI scene, which owns the panels (see src/ui/uiScene.js)
    ui?: UiScene;

    // What the panels show while a round plays out, which lags behind the game state
    shownHealth?: Record<string, number> | null;
    shownPoints?: Record<string, number> | null;
    shownRound?: number | null;

    // The human's last shot, drawn as a dotted line
    lastShotPath?: Phaser.GameObjects.Graphics | null;
    lastShotFrom?: { x: number; y: number } | null;

    // Teleporting
    teleportMarker?: TurretContainer | null; // Shows where the human will land
    activeBaseSelectionCleanup?: (() => void) | null;
    enterTeleportMode?: () => boolean;
    exitTeleportMode?: () => boolean;
    isTeleportMode?: () => boolean;

    // Camera and input
    cameraControls?: any;
    onShoot?: (turret: TurretContainer, shootData: { angle: number; power: number }) => void;
    startPlayerAiming?: (isKeyboardMode: boolean) => boolean;
    stopAimingAndShoot?: (isKeyboardMode: boolean) => void;
  }
}

// Export empty object to make this a module
export {};
