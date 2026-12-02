export type GameScreen =
  | 'TITLE'
  | 'LEVEL_SELECT'
  | 'HOW_TO_PLAY'
  | 'SETTINGS'
  | 'LEADERBOARD'
  | 'PROFILE'
  | 'PLAYING';

export type PlayOverlay = 'NONE' | 'PAUSED' | 'VICTORY' | 'GAME_OVER';

export type PlayerAnimState =
  | 'idle'
  | 'run'
  | 'jump'
  | 'fall'
  | 'grab'
  | 'swing'
  | 'release'
  | 'land'
  | 'death'
  | 'victory';

export interface PlatformDef {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  style?: 'stone' | 'ruin' | 'obsidian' | 'sanctum';
  moving?: {
    axis: 'x' | 'y';
    min: number;
    max: number;
    speed: number;
  };
}

export interface PendulumDef {
  id: string;
  anchorX: number;
  anchorY: number;
  length: number;
  initialAngle?: number;
  initialAngularVelocity?: number;
  grabRadius?: number;
}

export interface SpikeHazardDef {
  id: string;
  x: number;
  y: number; // Surface Y where base of spikes rests
  width: number;
  height?: number;
}

export interface LaserHazardDef {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  onDurationMs: number;
  offDurationMs: number;
  phaseOffsetMs?: number;
}

export interface MovingTrapDef {
  id: string;
  x: number;
  y: number;
  axis: 'x' | 'y';
  min: number;
  max: number;
  speed: number;
  radius: number;
}

export interface CollectibleDef {
  id: string;
  x: number;
  y: number;
  value?: number;
}

export interface CheckpointDef {
  id: string;
  x: number;
  y: number; // Surface Y
}

export interface WorldHintDef {
  x: number;
  y: number;
  title: string;
  keyLabel: string;
}

export interface LevelTheme {
  skyTop: number;
  skyBottom: number;
  fogColor: number;
  accentHex: string;
  accentNum: number;
  secondaryNum: number;
  stonePrimary: number;
  stoneHighlight: number;
  runeColor: number;
}

export interface LevelDefinition {
  id: number;
  code: string;
  name: string;
  subtitle: string;
  description: string;
  difficulty: 'Initiation' | 'Moderate' | 'Perilous';
  thumbnail: string;
  parTimeSec: number;
  worldWidth: number;
  worldHeight: number;
  deathY: number;
  spawn: { x: number; y: number };
  exit: { x: number; y: number };
  theme: LevelTheme;
  platforms: PlatformDef[];
  pendulums: PendulumDef[];
  spikes: SpikeHazardDef[];
  lasers: LaserHazardDef[];
  movingTraps: MovingTrapDef[];
  collectibles: CollectibleDef[];
  checkpoints: CheckpointDef[];
  hints?: WorldHintDef[];
}

export interface HudSnapshot {
  levelId: number;
  levelName: string;
  elapsedMs: number;
  score: number;
  coresCollected: number;
  totalCores: number;
  deaths: number;
  shields: number;
  maxShields: number;
  animState: PlayerAnimState;
  canGrab: boolean;
  isSwinging: boolean;
  swingSpeedRatio: number;
  checkpointReached: boolean;
}

export interface LevelCompletionResult {
  levelId: number;
  levelName: string;
  timeMs: number;
  score: number;
  coresCollected: number;
  totalCores: number;
  deaths: number;
  stars: number;
  isNewBest: boolean;
}

export interface LevelRecord {
  unlocked: boolean;
  completed: boolean;
  bestScore: number;
  bestTimeMs: number | null;
  stars: number;
  bestCores: number;
}

export interface GameSettings {
  masterVolume: number;
  sfxVolume: number;
  musicVolume: number;
  muted: boolean;
  screenShake: boolean;
  touchControls: 'auto' | 'always' | 'off';
}

export interface LeaderboardEntry {
  id: string;
  playerName: string;
  uid: string;
  levelId: number;
  levelName: string;
  score: number;
  timeMs: number;
  stars: number;
  coresCollected: number;
  totalCores: number;
  recordedAt: string;
  source: 'local' | 'cloud';
}

export interface PlayerProfile {
  uid: string;
  displayName: string;
  isGuest: boolean;
  email?: string;
  totalScore: number;
  totalStars: number;
  levels: Record<number, LevelRecord>;
  settings: GameSettings;
}

export interface TouchInputState {
  left: boolean;
  right: boolean;
  jumpJustPressed: boolean;
  grabJustPressed: boolean;
}
