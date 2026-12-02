import Phaser from 'phaser';
import {
  GameSettings,
  HudSnapshot,
  LevelCompletionResult,
  LevelDefinition,
  PlayerAnimState,
  TouchInputState,
} from './types';
import { getLevelById } from './levels/levels';
import { Pendulum } from './physics/Pendulum';
import { soundEngine } from './audio/soundEngine';

export interface GameEngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onPauseRequested: () => void;
  onLevelComplete: (result: LevelCompletionResult) => void;
  onGameOver: (hud: HudSnapshot) => void;
}

interface RuntimePlatform {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  prevX: number;
  prevY: number;
  dx: number;
  dy: number;
  body: MatterJS.BodyType;
  visual: Phaser.GameObjects.Container;
  moving?: {
    axis: 'x' | 'y';
    min: number;
    max: number;
    speed: number;
    dir: 1 | -1;
  };
}

interface RuntimeLaser {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  onDurationMs: number;
  offDurationMs: number;
  phaseOffsetMs: number;
  gfx: Phaser.GameObjects.Graphics;
  isOn: boolean;
  isTelegraphing: boolean;
}

interface RuntimeTrap {
  x: number;
  y: number;
  axis: 'x' | 'y';
  min: number;
  max: number;
  speed: number;
  dir: 1 | -1;
  radius: number;
  container: Phaser.GameObjects.Container;
  bladeGfx: Phaser.GameObjects.Graphics;
}

interface RuntimeCollectible {
  id: string;
  x: number;
  y: number;
  value: number;
  collected: boolean;
  container: Phaser.GameObjects.Container;
  phase: number;
}

interface RuntimeCheckpoint {
  id: string;
  x: number;
  y: number;
  activated: boolean;
  pillarGfx: Phaser.GameObjects.Graphics;
  beaconOrb: Phaser.GameObjects.Arc;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: number;
  gravity: number;
}

export interface HudExtendedSnapshot extends HudSnapshot {
  shields: number;
  maxShields: number;
}

class PendulumEscapeScene extends Phaser.Scene {
  private level!: LevelDefinition;
  private callbacks!: GameEngineCallbacks;
  private settings!: GameSettings;
  private touchInput!: TouchInputState;

  private playerBody!: MatterJS.BodyType;
  private playerContainer!: Phaser.GameObjects.Container;
  private playerGfx!: Phaser.GameObjects.Graphics;
  private playerTrailGfx!: Phaser.GameObjects.Graphics;
  private cloakHistory: Array<{ x: number; y: number }> = [];
  private airTrail: Array<{ x: number; y: number; alpha: number }> = [];

  private platforms: RuntimePlatform[] = [];
  private pendulums: Pendulum[] = [];
  private lasers: RuntimeLaser[] = [];
  private movingTraps: RuntimeTrap[] = [];
  private collectibles: RuntimeCollectible[] = [];
  private checkpoints: RuntimeCheckpoint[] = [];

  private particleGfx!: Phaser.GameObjects.Graphics;
  private particles: Particle[] = [];
  private ambientDust: Array<{
    x: number;
    y: number;
    r: number;
    speedX: number;
    speedY: number;
    alpha: number;
    color: number;
  }> = [];
  private ambientDustGfx!: Phaser.GameObjects.Graphics;

  private exitPortalContainer!: Phaser.GameObjects.Container;
  private exitOuterRing!: Phaser.GameObjects.Graphics;
  private exitInnerRing!: Phaser.GameObjects.Graphics;

  private keys!: {
    left: Phaser.Input.Keyboard.Key;
    right: Phaser.Input.Keyboard.Key;
    a: Phaser.Input.Keyboard.Key;
    d: Phaser.Input.Keyboard.Key;
    space: Phaser.Input.Keyboard.Key;
    up: Phaser.Input.Keyboard.Key;
    w: Phaser.Input.Keyboard.Key;
    e: Phaser.Input.Keyboard.Key;
    esc: Phaser.Input.Keyboard.Key;
  };

  private activePendulum: Pendulum | null = null;
  private attachLerp = 1;
  private grabCooldownMs = 0;
  private swingWhooshCooldownMs = 0;

  private facing: 1 | -1 = 1;
  private animState: PlayerAnimState = 'idle';
  private animTimer = 0;
  private landSquashTimer = 0;
  private releaseGlowTimer = 0;
  private hitstopMs = 0;

  private isGrounded = false;
  private wasGrounded = false;
  private coyoteTimerMs = 0;
  private jumpBufferMs = 0;

  private respawnX = 140;
  private respawnY = 475;
  private isDead = false;
  private isVictory = false;
  private isPausedInternal = false;

  private elapsedMs = 0;
  private score = 0;
  private coresCollected = 0;
  private deaths = 0;
  private shields = 5;
  private readonly maxShields = 5;
  private checkpointReached = false;

  private hudEmitTimer = 0;
  private scaleSquashX = 1;
  private scaleSquashY = 1;

  private initialData: {
    levelId: number;
    callbacks: GameEngineCallbacks;
    settings: GameSettings;
    touchInput: TouchInputState;
  };

  constructor(initialData: {
    levelId: number;
    callbacks: GameEngineCallbacks;
    settings: GameSettings;
    touchInput: TouchInputState;
  }) {
    super({ key: 'PendulumEscapeScene' });
    this.initialData = initialData;
  }

  public init(data?: {
    levelId: number;
    callbacks: GameEngineCallbacks;
    settings: GameSettings;
    touchInput: TouchInputState;
  }): void {
    const cfg = data && data.levelId ? data : this.initialData;
    this.initialData = cfg;
    this.level = getLevelById(cfg.levelId);
    this.callbacks = cfg.callbacks;
    this.settings = cfg.settings;
    this.touchInput = cfg.touchInput;

    // Reset state cleanly
    this.platforms = [];
    this.pendulums = [];
    this.lasers = [];
    this.movingTraps = [];
    this.collectibles = [];
    this.checkpoints = [];
    this.particles = [];
    this.ambientDust = [];
    this.cloakHistory = [];
    this.airTrail = [];

    this.activePendulum = null;
    this.attachLerp = 1;
    this.grabCooldownMs = 0;
    this.swingWhooshCooldownMs = 0;
    this.facing = 1;
    this.animState = 'idle';
    this.animTimer = 0;
    this.landSquashTimer = 0;
    this.releaseGlowTimer = 0;
    this.hitstopMs = 0;
    this.isGrounded = false;
    this.wasGrounded = false;
    this.coyoteTimerMs = 0;
    this.jumpBufferMs = 0;

    this.respawnX = this.level.spawn.x;
    this.respawnY = this.level.spawn.y;
    this.isDead = false;
    this.isVictory = false;
    this.isPausedInternal = false;

    this.elapsedMs = 0;
    this.score = 0;
    this.coresCollected = 0;
    this.deaths = 0;
    this.shields = this.maxShields;
    this.checkpointReached = false;
    this.hudEmitTimer = 0;
    this.scaleSquashX = 1;
    this.scaleSquashY = 1;
  }

  public create(): void {
    this.matter.world.setBounds(
      0,
      -200,
      this.level.worldWidth,
      this.level.worldHeight + 300,
      64,
      true,
      true,
      false,
      false
    );
    this.matter.world.setGravity(0, 1.65);

    this.buildParallaxEnvironment();
    this.buildPlatforms();
    this.buildSpikes();
    this.buildLasers();
    this.buildMovingTraps();
    this.buildCheckpoints();
    this.buildCollectibles();
    this.buildPendulums();
    this.buildExitPortal();
    this.buildWorldHints();
    this.buildPlayer();

    this.particleGfx = this.add.graphics().setDepth(32);
    this.ambientDustGfx = this.add.graphics().setDepth(8);
    this.initAmbientDust();

    this.setupCamera();
    this.setupInput();

    this.scale.on('resize', this.handleResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off('resize', this.handleResize, this);
    });
    this.handleResize();

    soundEngine.playRespawn();
    this.spawnBurst(this.respawnX, this.respawnY, 0x22d3ee, 18, 170);
    this.emitHud();
  }

  private handleResize(): void {
    const cam = this.cameras?.main;
    if (!cam) return;
    const w = this.scale.width;
    const h = this.scale.height;
    const zoom = Phaser.Math.Clamp(Math.min(w / 1180, h / 680), 0.62, 1.32);
    cam.setZoom(zoom);
  }

  private setupCamera(): void {
    const cam = this.cameras.main;
    cam.setBounds(0, 0, this.level.worldWidth, this.level.worldHeight);
    cam.startFollow(this.playerContainer, true, 0.11, 0.11);
    cam.setFollowOffset(-80, 20);
  }

  private setupInput(): void {
    const kb = this.input.keyboard!;
    this.keys = {
      left: kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
      right: kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
      a: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      d: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      space: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
      up: kb.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
      w: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      e: kb.addKey(Phaser.Input.Keyboard.KeyCodes.E),
      esc: kb.addKey(Phaser.Input.Keyboard.KeyCodes.ESC),
    };
  }

  private buildParallaxEnvironment(): void {
    const w = this.level.worldWidth;
    const h = this.level.worldHeight;
    const theme = this.level.theme;

    // 1. Deep Sky Gradient Backdrop
    const sky = this.add.graphics().setScrollFactor(0).setDepth(0);
    sky.fillGradientStyle(
      theme.skyTop,
      theme.skyTop,
      theme.skyBottom,
      theme.skyBottom,
      1
    );
    sky.fillRect(-400, -400, 3200, 2200);

    // Subtle glowing radial moon/energy rift far behind
    const moon = this.add
      .circle(460, 180, 170, theme.secondaryNum, 0.08)
      .setScrollFactor(0.05)
      .setDepth(1);
    this.add
      .circle(460, 180, 95, theme.accentNum, 0.07)
      .setScrollFactor(0.05)
      .setDepth(1);
    void moon;

    // 2. Distant Colossal Ancient Ruins Silhouettes (scrollFactor 0.18)
    const farGfx = this.add.graphics().setScrollFactor(0.18).setDepth(2);
    farGfx.fillStyle(0x091020, 0.85);
    for (let x = -100; x < w * 0.45; x += 240) {
      const towerH = 260 + ((x * 37) % 180);
      farGfx.fillRect(x, h - towerH, 110, towerH + 120);
      // Ruined crown notches
      farGfx.fillRect(x + 12, h - towerH - 36, 28, 36);
      farGfx.fillRect(x + 68, h - towerH - 22, 26, 22);

      // Faint distant glowing rune slit
      farGfx.fillStyle(theme.accentNum, 0.18);
      farGfx.fillRect(x + 48, h - towerH + 45, 6, 48);
      farGfx.fillStyle(0x091020, 0.85);
    }

    // 3. Mid-ground Aqueduct Arches & Hanging Chains (scrollFactor 0.4)
    const midGfx = this.add.graphics().setScrollFactor(0.4).setDepth(4);
    for (let x = 60; x < w * 0.65; x += 340) {
      midGfx.fillStyle(0x0d1629, 0.88);
      midGfx.fillRect(x, 120, 44, h);
      midGfx.fillRect(x + 210, 160, 40, h);
      // Arch bridge
      midGfx.fillRect(x, 120, 250, 34);
      // Glowing accent line
      midGfx.fillStyle(theme.runeColor, 0.22);
      midGfx.fillRect(x + 16, 175, 4, 90);
      // Silhouette hanging chain
      midGfx.lineStyle(2, 0x1e293b, 0.8);
      midGfx.beginPath();
      midGfx.moveTo(x + 125, 154);
      midGfx.lineTo(x + 125, 340);
      midGfx.strokePath();
    }

    // 4. Atmospheric Abyss Fog Layers
    const fogGfx = this.add.graphics().setScrollFactor(0.6).setDepth(6);
    fogGfx.fillGradientStyle(
      theme.fogColor,
      theme.fogColor,
      theme.skyTop,
      theme.skyTop,
      0.0,
      0.0,
      0.55,
      0.75
    );
    fogGfx.fillRect(0, h - 290, w, 340);
  }

  private initAmbientDust(): void {
    const count = 75;
    for (let i = 0; i < count; i++) {
      this.ambientDust.push({
        x: Math.random() * this.level.worldWidth,
        y: Math.random() * this.level.worldHeight,
        r: 1.2 + Math.random() * 2.4,
        speedX: -8 + Math.random() * 16,
        speedY: -18 - Math.random() * 16,
        alpha: 0.25 + Math.random() * 0.45,
        color:
          i % 3 === 0
            ? this.level.theme.secondaryNum
            : this.level.theme.accentNum,
      });
    }
  }

  private buildPlatforms(): void {
    const theme = this.level.theme;
    for (const def of this.level.platforms) {
      const body = this.matter.add.rectangle(def.x, def.y, def.width, def.height, {
        isStatic: true,
        friction: 0,
        frictionStatic: 0,
        restitution: 0,
        label: 'platform',
      });

      const container = this.add.container(def.x, def.y).setDepth(11);
      const gfx = this.add.graphics();

      const hw = def.width / 2;
      const hh = def.height / 2;

      // Drop shadow beneath platform
      gfx.fillStyle(0x020617, 0.55);
      gfx.fillRoundedRect(-hw + 4, -hh + 8, def.width, def.height + 6, 8);

      // Main carved stone body
      const mainColor =
        def.style === 'obsidian'
          ? 0x1a1523
          : def.style === 'sanctum'
            ? 0x16243b
            : theme.stonePrimary;
      gfx.fillStyle(mainColor, 1);
      gfx.fillRoundedRect(-hw, -hh, def.width, def.height, 6);

      // Top beveled stone slab
      gfx.fillStyle(theme.stoneHighlight, 1);
      gfx.fillRoundedRect(-hw, -hh, def.width, 10, { tl: 6, tr: 6, bl: 2, br: 2 });

      // Masonry vertical block seams
      gfx.lineStyle(1.5, 0x090f1d, 0.75);
      for (let bx = -hw + 48; bx < hw - 20; bx += 52) {
        gfx.beginPath();
        gfx.moveTo(bx, -hh + 10);
        gfx.lineTo(bx, hh);
        gfx.strokePath();
      }

      // Glowing ancient rune trim along top edge & underside
      const runeTint = def.moving
        ? 0x22d3ee
        : def.style === 'obsidian'
          ? 0xf43f5e
          : theme.runeColor;

      gfx.lineStyle(2, runeTint, def.moving ? 0.85 : 0.45);
      gfx.strokeRoundedRect(-hw + 1, -hh + 1, def.width - 2, def.height - 2, 6);

      // Moving platform thruster accents
      if (def.moving) {
        gfx.fillStyle(0x22d3ee, 0.9);
        gfx.fillCircle(-hw + 14, 0, 4);
        gfx.fillCircle(hw - 14, 0, 4);
        gfx.fillStyle(0x22d3ee, 0.28);
        gfx.fillRect(-hw + 24, hh - 5, def.width - 48, 3);
      } else {
        // Subtle rune glyphs etched into stone
        gfx.fillStyle(runeTint, 0.35);
        for (let rx = -hw + 28; rx < hw - 24; rx += 64) {
          gfx.fillRect(rx, 0, 12, 3);
          gfx.fillRect(rx + 4, -4, 4, 11);
        }
      }

      container.add(gfx);

      this.platforms.push({
        id: def.id,
        x: def.x,
        y: def.y,
        width: def.width,
        height: def.height,
        prevX: def.x,
        prevY: def.y,
        dx: 0,
        dy: 0,
        body,
        visual: container,
        moving: def.moving
          ? {
              ...def.moving,
              dir: 1,
            }
          : undefined,
      });
    }
  }

  private buildSpikes(): void {
    const gfx = this.add.graphics().setDepth(13);
    for (const s of this.level.spikes) {
      const h = s.height ?? 22;
      const toothW = 14;
      const count = Math.max(2, Math.floor(s.width / toothW));
      const startX = s.x - (count * toothW) / 2;

      // Red hazard glow beneath spikes
      gfx.fillStyle(0xef4444, 0.22);
      gfx.fillRect(startX - 4, s.y - h - 4, count * toothW + 8, h + 6);

      for (let i = 0; i < count; i++) {
        const sx = startX + i * toothW;
        // Dark metallic blade
        gfx.fillStyle(0x334155, 1);
        gfx.fillTriangle(sx, s.y, sx + toothW / 2, s.y - h, sx + toothW, s.y);
        // Crimson glowing tip
        gfx.fillStyle(0xf43f5e, 0.95);
        gfx.fillTriangle(
          sx + 2.5,
          s.y - h * 0.35,
          sx + toothW / 2,
          s.y - h,
          sx + toothW - 2.5,
          s.y - h * 0.35
        );
      }

      // Base plate
      gfx.fillStyle(0x0f172a, 1);
      gfx.fillRect(startX - 2, s.y - 4, count * toothW + 4, 6);
    }
  }

  private buildLasers(): void {
    for (const l of this.level.lasers) {
      const gfx = this.add.graphics().setDepth(18);
      // Emitter pylons
      const pylonGfx = this.add.graphics().setDepth(19);
      pylonGfx.fillStyle(0x1e293b, 1);
      pylonGfx.fillCircle(l.x1, l.y1, 9);
      pylonGfx.fillCircle(l.x2, l.y2, 9);
      pylonGfx.lineStyle(2, 0xf43f5e, 0.9);
      pylonGfx.strokeCircle(l.x1, l.y1, 9);
      pylonGfx.strokeCircle(l.x2, l.y2, 9);

      this.lasers.push({
        ...l,
        phaseOffsetMs: l.phaseOffsetMs ?? 0,
        gfx,
        isOn: false,
        isTelegraphing: false,
      });
    }
  }

  private buildMovingTraps(): void {
    for (const t of this.level.movingTraps) {
      // Draw subtle patrol rail track behind trap
      const trackGfx = this.add.graphics().setDepth(9);
      trackGfx.lineStyle(3, 0x334155, 0.5);
      trackGfx.beginPath();
      if (t.axis === 'x') {
        trackGfx.moveTo(t.min, t.y);
        trackGfx.lineTo(t.max, t.y);
      } else {
        trackGfx.moveTo(t.x, t.min);
        trackGfx.lineTo(t.x, t.max);
      }
      trackGfx.strokePath();

      const container = this.add.container(t.x, t.y).setDepth(20);
      const bladeGfx = this.add.graphics();
      const r = t.radius;

      // Outer plasma glow
      bladeGfx.fillStyle(0xef4444, 0.25);
      bladeGfx.fillCircle(0, 0, r + 9);

      // Saw teeth
      bladeGfx.fillStyle(0x94a3b8, 1);
      const teeth = 8;
      for (let i = 0; i < teeth; i++) {
        const a0 = (i / teeth) * Math.PI * 2;
        const aMid = ((i + 0.5) / teeth) * Math.PI * 2;
        const a1 = ((i + 1) / teeth) * Math.PI * 2;
        bladeGfx.fillTriangle(
          Math.cos(a0) * (r * 0.65),
          Math.sin(a0) * (r * 0.65),
          Math.cos(aMid) * (r + 4),
          Math.sin(aMid) * (r + 4),
          Math.cos(a1) * (r * 0.65),
          Math.sin(a1) * (r * 0.65)
        );
      }

      // Inner dark hub & crimson core
      bladeGfx.fillStyle(0x0f172a, 1);
      bladeGfx.fillCircle(0, 0, r * 0.58);
      bladeGfx.fillStyle(0xf43f5e, 1);
      bladeGfx.fillCircle(0, 0, r * 0.3);

      container.add(bladeGfx);

      this.movingTraps.push({
        ...t,
        dir: 1,
        container,
        bladeGfx,
      });
    }
  }

  private buildCheckpoints(): void {
    for (const cp of this.level.checkpoints) {
      const pillarGfx = this.add.graphics().setDepth(12);
      pillarGfx.fillStyle(0x1e293b, 1);
      pillarGfx.fillRoundedRect(cp.x - 10, cp.y - 54, 20, 54, 4);
      pillarGfx.lineStyle(2, 0x475569, 0.9);
      pillarGfx.strokeRoundedRect(cp.x - 10, cp.y - 54, 20, 54, 4);

      const beaconOrb = this.add
        .circle(cp.x, cp.y - 60, 8, 0x475569, 0.9)
        .setStrokeStyle(2, 0x94a3b8, 0.8)
        .setDepth(13);

      this.checkpoints.push({
        id: cp.id,
        x: cp.x,
        y: cp.y,
        activated: false,
        pillarGfx,
        beaconOrb,
      });
    }
  }

  private buildCollectibles(): void {
    for (let i = 0; i < this.level.collectibles.length; i++) {
      const c = this.level.collectibles[i];
      const container = this.add.container(c.x, c.y).setDepth(16);
      const gfx = this.add.graphics();

      // Outer aura
      gfx.fillStyle(0x22d3ee, 0.2);
      gfx.fillCircle(0, 0, 18);

      // Diamond core
      gfx.fillStyle(0x67e8f9, 1);
      const diamondPts = [
        new Phaser.Math.Vector2(0, -11),
        new Phaser.Math.Vector2(9, 0),
        new Phaser.Math.Vector2(0, 11),
        new Phaser.Math.Vector2(-9, 0),
      ];
      gfx.fillPoints(diamondPts, true);
      gfx.lineStyle(1.5, 0xffffff, 0.9);
      gfx.strokePoints(diamondPts, true);

      container.add(gfx);

      this.collectibles.push({
        id: c.id,
        x: c.x,
        y: c.y,
        value: c.value ?? 150,
        collected: false,
        container,
        phase: i * 0.7,
      });
    }
  }

  private buildPendulums(): void {
    for (const def of this.level.pendulums) {
      this.pendulums.push(new Pendulum(this, def));
    }
  }

  private buildExitPortal(): void {
    const ex = this.level.exit.x;
    const ey = this.level.exit.y;

    this.exitPortalContainer = this.add.container(ex, ey).setDepth(14);

    // Pedestal base
    const baseGfx = this.add.graphics();
    baseGfx.fillStyle(0x0f172a, 1);
    baseGfx.fillRoundedRect(-42, 48, 84, 14, 4);
    baseGfx.lineStyle(2, 0x22d3ee, 0.75);
    baseGfx.strokeRoundedRect(-42, 48, 84, 14, 4);

    // Portal glow backdrop
    const aura = this.add.circle(0, 0, 56, 0x06b6d4, 0.16);
    const innerGlow = this.add.circle(0, 0, 36, 0x8b5cf6, 0.28);

    this.exitOuterRing = this.add.graphics();
    this.exitOuterRing.lineStyle(3.5, 0x22d3ee, 0.95);
    this.exitOuterRing.strokeCircle(0, 0, 44);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      this.exitOuterRing.fillStyle(0x67e8f9, 1);
      this.exitOuterRing.fillCircle(Math.cos(a) * 44, Math.sin(a) * 44, 3.5);
    }

    this.exitInnerRing = this.add.graphics();
    this.exitInnerRing.lineStyle(2.5, 0xc084fc, 0.9);
    this.exitInnerRing.strokeCircle(0, 0, 29);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      this.exitInnerRing.fillStyle(0xe879f9, 1);
      this.exitInnerRing.fillCircle(Math.cos(a) * 29, Math.sin(a) * 29, 3);
    }

    const core = this.add.circle(0, 0, 16, 0xecfeff, 0.92);

    this.exitPortalContainer.add([
      baseGfx,
      aura,
      innerGlow,
      this.exitOuterRing,
      this.exitInnerRing,
      core,
    ]);
  }

  private buildWorldHints(): void {
    if (!this.level.hints) return;
    for (const h of this.level.hints) {
      this.add
        .text(h.x, h.y - 16, h.title, {
          fontFamily: 'Plus Jakarta Sans, sans-serif',
          fontSize: '13px',
          fontStyle: 'bold',
          color: '#cbd5e1',
        })
        .setOrigin(0.5)
        .setDepth(9);

      this.add
        .text(h.x, h.y + 4, h.keyLabel, {
          fontFamily: 'JetBrains Mono, monospace',
          fontSize: '11px',
          fontStyle: 'bold',
          color: '#67e8f9',
          backgroundColor: 'rgba(8, 20, 42, 0.78)',
          padding: { x: 8, y: 4 },
        })
        .setOrigin(0.5)
        .setDepth(9);
    }
  }

  private buildPlayer(): void {
    this.playerBody = this.matter.add.rectangle(
      this.respawnX,
      this.respawnY,
      26,
      40,
      {
        friction: 0,
        frictionStatic: 0,
        frictionAir: 0.008,
        restitution: 0,
        density: 0.002,
        label: 'player',
      }
    );
    this.matter.body.setInertia(this.playerBody, Infinity);

    this.playerTrailGfx = this.add.graphics().setDepth(21);
    this.playerContainer = this.add
      .container(this.respawnX, this.respawnY)
      .setDepth(22);
    this.playerGfx = this.add.graphics();
    this.playerContainer.add(this.playerGfx);

    for (let i = 0; i < 4; i++) {
      this.cloakHistory.push({ x: this.respawnX, y: this.respawnY });
    }
  }

  public setPaused(paused: boolean): void {
    this.isPausedInternal = paused;
    this.matter.world.enabled = !paused;
  }

  public restartLevel(): void {
    this.scene.restart({
      levelId: this.level.id,
      callbacks: this.callbacks,
      settings: this.settings,
      touchInput: this.touchInput,
    });
  }

  public updateSettings(next: GameSettings): void {
    this.settings = next;
  }

  public update(_time: number, rawDelta: number): void {
    if (Phaser.Input.Keyboard.JustDown(this.keys.esc)) {
      if (!this.isDead && !this.isVictory) {
        this.callbacks.onPauseRequested();
      }
    }

    if (this.isPausedInternal) return;

    const dtMs = Math.min(rawDelta, 40);
    const dtSec = dtMs / 1000;

    if (this.hitstopMs > 0) {
      this.hitstopMs -= dtMs;
      return;
    }

    if (!this.isDead && !this.isVictory) {
      this.elapsedMs += dtMs;
    }

    this.animTimer += dtSec;
    this.grabCooldownMs = Math.max(0, this.grabCooldownMs - dtMs);
    this.swingWhooshCooldownMs = Math.max(0, this.swingWhooshCooldownMs - dtMs);
    this.landSquashTimer = Math.max(0, this.landSquashTimer - dtSec);
    this.releaseGlowTimer = Math.max(0, this.releaseGlowTimer - dtSec);

    this.updateMovingPlatforms(dtSec);
    this.updateLasers(this.elapsedMs);
    this.updateMovingTraps(dtSec);
    this.updateCollectibles(dtSec);
    this.updateExitPortal(dtSec);
    this.updateAmbientDust(dtSec);
    this.updateParticles(dtSec);

    if (!this.isDead && !this.isVictory) {
      this.handlePlayerPhysics(dtMs, dtSec);
      this.checkCheckpoints();
      this.checkCollectibles();
      this.checkHazards();
      this.checkExitPortal();
    }

    this.updatePendulums(dtSec);
    this.syncPlayerVisuals(dtSec);

    this.hudEmitTimer += dtMs;
    if (this.hudEmitTimer >= 75) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  }

  private updateMovingPlatforms(dtSec: number): void {
    for (const p of this.platforms) {
      p.prevX = p.x;
      p.prevY = p.y;
      p.dx = 0;
      p.dy = 0;

      if (!p.moving) continue;

      const m = p.moving;
      if (m.axis === 'x') {
        p.x += m.dir * m.speed * dtSec;
        if (p.x >= m.max) {
          p.x = m.max;
          m.dir = -1;
        } else if (p.x <= m.min) {
          p.x = m.min;
          m.dir = 1;
        }
      } else {
        p.y += m.dir * m.speed * dtSec;
        if (p.y >= m.max) {
          p.y = m.max;
          m.dir = -1;
        } else if (p.y <= m.min) {
          p.y = m.min;
          m.dir = 1;
        }
      }

      p.dx = p.x - p.prevX;
      p.dy = p.y - p.prevY;
      this.matter.body.setPosition(p.body, { x: p.x, y: p.y });
      p.visual.setPosition(p.x, p.y);
    }
  }

  private updateLasers(elapsedMs: number): void {
    for (const l of this.lasers) {
      const cycle = l.onDurationMs + l.offDurationMs;
      const t = (elapsedMs + l.phaseOffsetMs) % cycle;
      l.isOn = t < l.onDurationMs;
      l.isTelegraphing = !l.isOn && t > cycle - 380;

      l.gfx.clear();
      if (l.isOn) {
        // Outer glow beam
        l.gfx.lineStyle(12, 0xef4444, 0.28);
        l.gfx.beginPath();
        l.gfx.moveTo(l.x1, l.y1);
        l.gfx.lineTo(l.x2, l.y2);
        l.gfx.strokePath();

        // Core plasma beam
        l.gfx.lineStyle(4, 0xfca5a5, 0.95);
        l.gfx.beginPath();
        l.gfx.moveTo(l.x1, l.y1);
        l.gfx.lineTo(l.x2, l.y2);
        l.gfx.strokePath();
      } else if (l.isTelegraphing) {
        // Clear warning telegraph before firing
        l.gfx.lineStyle(2, 0xf59e0b, 0.75);
        l.gfx.beginPath();
        l.gfx.moveTo(l.x1, l.y1);
        l.gfx.lineTo(l.x2, l.y2);
        l.gfx.strokePath();
      } else {
        // Faint guide line
        l.gfx.lineStyle(1, 0xef4444, 0.14);
        l.gfx.beginPath();
        l.gfx.moveTo(l.x1, l.y1);
        l.gfx.lineTo(l.x2, l.y2);
        l.gfx.strokePath();
      }
    }
  }

  private updateMovingTraps(dtSec: number): void {
    for (const t of this.movingTraps) {
      if (t.axis === 'x') {
        t.x += t.dir * t.speed * dtSec;
        if (t.x >= t.max) {
          t.x = t.max;
          t.dir = -1;
        } else if (t.x <= t.min) {
          t.x = t.min;
          t.dir = 1;
        }
      } else {
        t.y += t.dir * t.speed * dtSec;
        if (t.y >= t.max) {
          t.y = t.max;
          t.dir = -1;
        } else if (t.y <= t.min) {
          t.y = t.min;
          t.dir = 1;
        }
      }
      t.container.setPosition(t.x, t.y);
      t.bladeGfx.rotation += dtSec * 8.5;
    }
  }

  private updateCollectibles(dtSec: number): void {
    for (const c of this.collectibles) {
      if (c.collected) continue;
      c.phase += dtSec * 3.5;
      c.container.y = c.y + Math.sin(c.phase) * 5;
      c.container.scaleX = 0.85 + Math.abs(Math.cos(c.phase * 0.7)) * 0.2;
    }
  }

  private updateExitPortal(dtSec: number): void {
    this.exitOuterRing.rotation += dtSec * 1.4;
    this.exitInnerRing.rotation -= dtSec * 2.2;
  }

  private updateAmbientDust(dtSec: number): void {
    this.ambientDustGfx.clear();
    for (const d of this.ambientDust) {
      d.x += d.speedX * dtSec;
      d.y += d.speedY * dtSec;
      if (d.y < 0) d.y = this.level.worldHeight;
      if (d.x < 0) d.x = this.level.worldWidth;
      if (d.x > this.level.worldWidth) d.x = 0;

      this.ambientDustGfx.fillStyle(d.color, d.alpha);
      this.ambientDustGfx.fillCircle(d.x, d.y, d.r);
    }
  }

  private handlePlayerPhysics(dtMs: number, dtSec: number): void {
    const moveLeft =
      this.keys.left.isDown || this.keys.a.isDown || this.touchInput.left;
    const moveRight =
      this.keys.right.isDown || this.keys.d.isDown || this.touchInput.right;
    const inputDir: -1 | 0 | 1 =
      moveLeft && !moveRight ? -1 : moveRight && !moveLeft ? 1 : 0;

    if (inputDir !== 0) {
      this.facing = inputDir;
    }

    const jumpJustPressed =
      Phaser.Input.Keyboard.JustDown(this.keys.space) ||
      Phaser.Input.Keyboard.JustDown(this.keys.up) ||
      Phaser.Input.Keyboard.JustDown(this.keys.w) ||
      this.consumeTouchJump();

    const grabJustPressed =
      Phaser.Input.Keyboard.JustDown(this.keys.e) || this.consumeTouchGrab();

    // 1. If currently swinging on a pendulum
    if (this.activePendulum) {
      this.attachLerp = Math.min(1, this.attachLerp + dtSec * 11);
      const targetX = this.activePendulum.getOrbX();
      const targetY = this.activePendulum.getOrbY() + 18;
      const curX = this.playerBody.position.x;
      const curY = this.playerBody.position.y;

      const nx = Phaser.Math.Linear(curX, targetX, this.attachLerp);
      const ny = Phaser.Math.Linear(curY, targetY, this.attachLerp);

      this.matter.body.setPosition(this.playerBody, { x: nx, y: ny });
      this.matter.body.setVelocity(this.playerBody, { x: 0, y: 0 });
      this.playerBody.ignoreGravity = true;

      if (Math.abs(this.activePendulum.angularVelocity) > 0.4) {
        this.facing = this.activePendulum.angularVelocity >= 0 ? 1 : -1;
      }

      // Release with E (or Space jump-release)
      if ((grabJustPressed || jumpJustPressed) && this.grabCooldownMs <= 0) {
        const rel = this.activePendulum.releasePlayer();
        this.activePendulum = null;
        this.grabCooldownMs = 200;
        this.playerBody.ignoreGravity = false;

        let vx = rel.vxMatter;
        let vy = rel.vyMatter;
        if (jumpJustPressed && !grabJustPressed) {
          vy -= 3.2; // Extra spring when jump-releasing
        }

        this.matter.body.setVelocity(this.playerBody, { x: vx, y: vy });
        this.animState = 'release';
        this.releaseGlowTimer = 0.65;
        soundEngine.playRelease();

        if (rel.speedPxPerSec > 380) {
          this.score += 50;
          this.spawnBurst(nx, ny, 0x67e8f9, 14, 150);
        } else {
          this.spawnBurst(nx, ny, 0x22d3ee, 8, 95);
        }
      }
      return;
    }

    // 2. Normal platforming & aerial movement
    this.playerBody.ignoreGravity = false;
    const pos = this.playerBody.position;
    const vel = this.playerBody.velocity;

    // Deterministic ground check against platform tops
    let standingPlatform: RuntimePlatform | null = null;
    if (vel.y >= -0.8) {
      const footLeft = pos.x - 11;
      const footRight = pos.x + 11;
      const footTop = pos.y + 16;
      const footBottom = pos.y + 24;

      for (const p of this.platforms) {
        const pLeft = p.x - p.width / 2;
        const pRight = p.x + p.width / 2;
        const pTop = p.y - p.height / 2;
        if (
          footRight > pLeft &&
          footLeft < pRight &&
          footBottom >= pTop &&
          footTop <= pTop + 12
        ) {
          standingPlatform = p;
          break;
        }
      }
    }

    this.wasGrounded = this.isGrounded;
    this.isGrounded = standingPlatform !== null;

    if (this.isGrounded) {
      this.coyoteTimerMs = 120;
      // Carry player smoothly with moving platform
      if (standingPlatform && (standingPlatform.dx !== 0 || standingPlatform.dy !== 0)) {
        this.matter.body.setPosition(this.playerBody, {
          x: pos.x + standingPlatform.dx,
          y: pos.y + standingPlatform.dy,
        });
      }
      if (!this.wasGrounded && vel.y > 2.2) {
        this.landSquashTimer = 0.14;
        this.scaleSquashX = 1.24;
        this.scaleSquashY = 0.78;
        soundEngine.playLand();
        this.spawnBurst(pos.x, pos.y + 20, 0x94a3b8, 7, 70);
      }
    } else {
      this.coyoteTimerMs = Math.max(0, this.coyoteTimerMs - dtMs);
    }

    // Jump buffering
    if (jumpJustPressed) {
      this.jumpBufferMs = 130;
    } else {
      this.jumpBufferMs = Math.max(0, this.jumpBufferMs - dtMs);
    }

    // Horizontal acceleration & crisp air control
    const maxRunSpeed = 5.9;
    if (this.isGrounded) {
      const targetVx = inputDir * maxRunSpeed;
      const nextVx = Phaser.Math.Linear(vel.x, targetVx, inputDir !== 0 ? 0.35 : 0.42);
      this.matter.body.setVelocity(this.playerBody, {
        x: Math.abs(nextVx) < 0.08 && inputDir === 0 ? 0 : nextVx,
        y: vel.y,
      });
    } else {
      // Preserve high horizontal momentum from pendulum releases!
      const currentVx = vel.x;
      if (inputDir !== 0) {
        const accel = 0.36;
        const target = inputDir * maxRunSpeed;
        let nextVx = currentVx;
        if (Math.sign(currentVx) === inputDir && Math.abs(currentVx) > maxRunSpeed) {
          // Keep pendulum momentum with minimal air drag
          nextVx = currentVx * 0.996;
        } else {
          nextVx = Phaser.Math.Clamp(
            currentVx + inputDir * accel,
            Math.min(-maxRunSpeed, currentVx),
            Math.max(maxRunSpeed, currentVx)
          );
          if (Math.abs(currentVx) <= maxRunSpeed) {
            nextVx = Phaser.Math.Linear(currentVx, target, 0.16);
          }
        }
        this.matter.body.setVelocity(this.playerBody, { x: nextVx, y: vel.y });
      }
    }

    // Execute buffered jump if grounded or within coyote window
    if (this.jumpBufferMs > 0 && this.coyoteTimerMs > 0) {
      const latestVel = this.playerBody.velocity;
      this.matter.body.setVelocity(this.playerBody, {
        x: latestVel.x,
        y: -11.4,
      });
      this.isGrounded = false;
      this.coyoteTimerMs = 0;
      this.jumpBufferMs = 0;
      this.scaleSquashX = 0.8;
      this.scaleSquashY = 1.24;
      soundEngine.playJump();
      this.spawnBurst(pos.x, pos.y + 18, 0x22d3ee, 10, 90);
    }

    // Check pendulum grab with E
    if (grabJustPressed && this.grabCooldownMs <= 0) {
      const nearest = this.findNearestPendulumInRange(pos.x, pos.y);
      if (nearest) {
        this.activePendulum = nearest;
        this.attachLerp = 0.35;
        this.grabCooldownMs = 200;
        const v = this.playerBody.velocity;
        nearest.attachPlayer(pos.x, pos.y, v.x, v.y);
        this.animState = 'grab';
        soundEngine.playGrab();
        this.spawnBurst(nearest.getOrbX(), nearest.getOrbY(), 0x67e8f9, 14, 130);
        return;
      }
    }

    // Update animation state
    const finalVel = this.playerBody.velocity;
    if (this.isGrounded) {
      if (this.landSquashTimer > 0) {
        this.animState = 'land';
      } else if (Math.abs(finalVel.x) > 0.45) {
        this.animState = 'run';
      } else {
        this.animState = 'idle';
      }
    } else if (this.releaseGlowTimer > 0 && finalVel.y < 3) {
      this.animState = 'release';
    } else if (finalVel.y < -0.5) {
      this.animState = 'jump';
    } else {
      this.animState = 'fall';
    }
  }

  private consumeTouchJump(): boolean {
    if (this.touchInput.jumpJustPressed) {
      this.touchInput.jumpJustPressed = false;
      return true;
    }
    return false;
  }

  private consumeTouchGrab(): boolean {
    if (this.touchInput.grabJustPressed) {
      this.touchInput.grabJustPressed = false;
      return true;
    }
    return false;
  }

  private findNearestPendulumInRange(px: number, py: number): Pendulum | null {
    let best: Pendulum | null = null;
    let bestDist = Infinity;
    for (const p of this.pendulums) {
      const d = p.getGrabDistance(px, py);
      if (d <= p.grabRadius && d < bestDist) {
        best = p;
        bestDist = d;
      }
    }
    return best;
  }

  private updatePendulums(dtSec: number): void {
    const moveLeft =
      this.keys.left.isDown || this.keys.a.isDown || this.touchInput.left;
    const moveRight =
      this.keys.right.isDown || this.keys.d.isDown || this.touchInput.right;
    const inputDir: -1 | 0 | 1 =
      moveLeft && !moveRight ? -1 : moveRight && !moveLeft ? 1 : 0;

    const px = this.playerBody.position.x;
    const py = this.playerBody.position.y;
    const showPrompt = !this.activePendulum && !this.isDead && !this.isVictory;

    for (const p of this.pendulums) {
      const speedRatio = p.update(dtSec, inputDir, px, py, showPrompt);
      if (p === this.activePendulum) {
        this.animState = 'swing';
        if (
          speedRatio > 0.48 &&
          Math.abs(p.angle) < 0.25 &&
          this.swingWhooshCooldownMs <= 0
        ) {
          soundEngine.playSwingWhoosh(speedRatio);
          this.swingWhooshCooldownMs = 420;
        }
      }
    }
  }

  private checkCheckpoints(): void {
    const px = this.playerBody.position.x;
    const py = this.playerBody.position.y;
    for (const cp of this.checkpoints) {
      if (cp.activated) continue;
      if (Phaser.Math.Distance.Between(px, py, cp.x, cp.y - 24) < 52) {
        cp.activated = true;
        this.respawnX = cp.x;
        this.respawnY = cp.y - 36;
        this.checkpointReached = true;
        this.score += 100;

        cp.beaconOrb.setFillStyle(0x22d3ee, 1);
        cp.beaconOrb.setStrokeStyle(3, 0xffffff, 1);
        soundEngine.playCheckpoint();
        this.spawnBurst(cp.x, cp.y - 58, 0x22d3ee, 20, 140);
      }
    }
  }

  private checkCollectibles(): void {
    const px = this.playerBody.position.x;
    const py = this.playerBody.position.y;
    for (const c of this.collectibles) {
      if (c.collected) continue;
      if (Phaser.Math.Distance.Between(px, py, c.x, c.y) < 34) {
        c.collected = true;
        c.container.setVisible(false);
        this.coresCollected++;
        this.score += c.value;
        soundEngine.playCollect();
        this.spawnBurst(c.x, c.y, 0x67e8f9, 14, 120);
      }
    }
  }

  private checkHazards(): void {
    const px = this.playerBody.position.x;
    const py = this.playerBody.position.y;

    // 1. Abyss fall
    if (py > this.level.deathY) {
      this.triggerDeath();
      return;
    }

    // 2. Spikes
    for (const s of this.level.spikes) {
      const h = s.height ?? 22;
      const hw = s.width / 2 - 4;
      if (
        px + 10 > s.x - hw &&
        px - 10 < s.x + hw &&
        py + 18 > s.y - h + 4 &&
        py - 14 < s.y
      ) {
        this.triggerDeath();
        return;
      }
    }

    // 3. Active Laser beams
    for (const l of this.lasers) {
      if (!l.isOn) continue;
      const dist = this.pointToSegmentDist(px, py, l.x1, l.y1, l.x2, l.y2);
      if (dist < 15) {
        this.triggerDeath();
        return;
      }
    }

    // 4. Moving plasma traps
    for (const t of this.movingTraps) {
      const dist = Phaser.Math.Distance.Between(px, py, t.x, t.y);
      if (dist < t.radius + 11) {
        this.triggerDeath();
        return;
      }
    }
  }

  private checkExitPortal(): void {
    const px = this.playerBody.position.x;
    const py = this.playerBody.position.y;
    const ex = this.level.exit.x;
    const ey = this.level.exit.y;

    if (Phaser.Math.Distance.Between(px, py, ex, ey) < 48) {
      this.triggerVictory();
    }
  }

  private triggerDeath(): void {
    if (this.isDead || this.isVictory) return;
    this.isDead = true;
    this.animState = 'death';

    if (this.activePendulum) {
      this.activePendulum.isAttached = false;
      this.activePendulum = null;
    }

    this.deaths++;
    this.shields = Math.max(0, this.shields - 1);
    this.hitstopMs = 55;

    if (this.settings.screenShake) {
      this.cameras.main.shake(220, 0.012);
    }

    soundEngine.playDeath();
    const pos = this.playerBody.position;
    this.spawnBurst(pos.x, pos.y, 0xf43f5e, 26, 210);
    this.spawnBurst(pos.x, pos.y, 0x22d3ee, 14, 150);

    this.matter.body.setVelocity(this.playerBody, { x: 0, y: 0 });
    this.playerBody.ignoreGravity = true;
    this.playerContainer.setVisible(false);
    this.emitHud();

    if (this.shields <= 0) {
      this.time.delayedCall(680, () => {
        this.callbacks.onGameOver(this.buildHudSnapshot());
      });
    } else {
      this.time.delayedCall(620, () => {
        this.respawnPlayer();
      });
    }
  }

  private respawnPlayer(): void {
    this.isDead = false;
    this.playerBody.ignoreGravity = false;
    this.matter.body.setPosition(this.playerBody, {
      x: this.respawnX,
      y: this.respawnY,
    });
    this.matter.body.setVelocity(this.playerBody, { x: 0, y: 0 });
    this.playerContainer.setPosition(this.respawnX, this.respawnY);
    this.playerContainer.setVisible(true);
    this.airTrail = [];
    this.cloakHistory = Array.from({ length: 4 }, () => ({
      x: this.respawnX,
      y: this.respawnY,
    }));
    this.animState = 'idle';
    soundEngine.playRespawn();
    this.spawnBurst(this.respawnX, this.respawnY, 0x22d3ee, 20, 150);
    this.emitHud();
  }

  private triggerVictory(): void {
    if (this.isVictory || this.isDead) return;
    this.isVictory = true;
    this.animState = 'victory';

    if (this.activePendulum) {
      this.activePendulum.isAttached = false;
      this.activePendulum = null;
    }

    this.playerBody.ignoreGravity = true;
    this.matter.body.setVelocity(this.playerBody, { x: 0, y: 0 });
    soundEngine.playVictory();

    const ex = this.level.exit.x;
    const ey = this.level.exit.y;
    this.spawnBurst(ex, ey, 0x22d3ee, 34, 220);
    this.spawnBurst(ex, ey, 0xa855f7, 22, 180);

    // Smoothly float character into portal center
    this.tweens.add({
      targets: this.playerBody.position,
      x: ex,
      y: ey,
      duration: 500,
      ease: 'Cubic.easeOut',
    });

    const elapsedSec = this.elapsedMs / 1000;
    const baseClearBonus = 1000 * this.level.id;
    const timeBonus = Math.max(
      0,
      Math.round((this.level.parTimeSec - elapsedSec) * 25)
    );
    const shieldBonus = this.shields * 150;
    const finalScore = this.score + baseClearBonus + timeBonus + shieldBonus;
    this.score = finalScore;
    this.emitHud();

    this.time.delayedCall(720, () => {
      this.callbacks.onLevelComplete({
        levelId: this.level.id,
        levelName: this.level.name,
        timeMs: Math.round(this.elapsedMs),
        score: finalScore,
        coresCollected: this.coresCollected,
        totalCores: this.level.collectibles.length,
        deaths: this.deaths,
        stars: 0, // Calculated by saveService
        isNewBest: false,
      });
    });
  }

  private syncPlayerVisuals(dtSec: number): void {
    const pos = this.playerBody.position;
    this.playerContainer.setPosition(pos.x, pos.y);

    // Ease squash & stretch back to 1
    this.scaleSquashX = Phaser.Math.Linear(this.scaleSquashX, 1, dtSec * 14);
    this.scaleSquashY = Phaser.Math.Linear(this.scaleSquashY, 1, dtSec * 14);

    // Subtle swing tilt
    let bodyTilt = 0;
    if (this.activePendulum) {
      bodyTilt = -this.activePendulum.angle * 0.45;
    } else if (!this.isGrounded) {
      bodyTilt = Phaser.Math.Clamp(this.playerBody.velocity.x * 0.025, -0.2, 0.2);
    }

    this.playerContainer.setScale(this.scaleSquashX, this.scaleSquashY);
    this.playerContainer.setRotation(bodyTilt);

    // Cloak trailing points
    this.cloakHistory.unshift({ x: pos.x - this.facing * 6, y: pos.y - 4 });
    if (this.cloakHistory.length > 5) this.cloakHistory.pop();

    // Air release kinetic trail
    const speed = Math.hypot(
      this.playerBody.velocity.x,
      this.playerBody.velocity.y
    );
    if (!this.isDead && (this.releaseGlowTimer > 0 || speed > 6.5 || this.activePendulum)) {
      this.airTrail.push({ x: pos.x, y: pos.y, alpha: 0.75 });
      if (this.airTrail.length > 14) this.airTrail.shift();
    }
    for (let i = this.airTrail.length - 1; i >= 0; i--) {
      this.airTrail[i].alpha -= dtSec * 2.8;
      if (this.airTrail[i].alpha <= 0) this.airTrail.splice(i, 1);
    }

    this.playerTrailGfx.clear();
    for (let i = 1; i < this.airTrail.length; i++) {
      const a = this.airTrail[i - 1];
      const b = this.airTrail[i];
      this.playerTrailGfx.lineStyle(
        (i / this.airTrail.length) * 10,
        0x22d3ee,
        Math.max(0, b.alpha * 0.45)
      );
      this.playerTrailGfx.beginPath();
      this.playerTrailGfx.moveTo(a.x, a.y);
      this.playerTrailGfx.lineTo(b.x, b.y);
      this.playerTrailGfx.strokePath();
    }

    if (!this.isDead) {
      this.drawAdventurer();
    }
  }

  private drawAdventurer(): void {
    const g = this.playerGfx;
    g.clear();

    const dir = this.facing;
    const t = this.animTimer;
    const bob =
      this.animState === 'idle'
        ? Math.sin(t * 3.6) * 1.5
        : this.animState === 'run'
          ? Math.abs(Math.sin(t * 14)) * -2
          : 0;

    // 1. Flowing Cloak / Scarf trailing behind character
    const cloakFlutter =
      this.animState === 'run' || !this.isGrounded
        ? Math.sin(t * 16) * 4
        : Math.sin(t * 3) * 1.5;
    g.fillStyle(0x1e1b4b, 0.95);
    g.fillTriangle(
      -dir * 3,
      -8 + bob,
      -dir * 20,
      2 + cloakFlutter,
      -dir * 13,
      14 + cloakFlutter * 0.6
    );
    g.lineStyle(1.5, 0x38bdf8, 0.65);
    g.beginPath();
    g.moveTo(-dir * 3, -8 + bob);
    g.lineTo(-dir * 20, 2 + cloakFlutter);
    g.strokePath();

    // 2. Tactical Backpack with glowing Cyan Energy Core
    g.fillStyle(0x334155, 1);
    g.fillRoundedRect(dir === 1 ? -13 : 5, -7 + bob, 8, 16, 2);
    g.fillStyle(0x22d3ee, 0.95);
    g.fillRect(dir === 1 ? -11 : 7, -4 + bob, 4, 8);

    // 3. Legs (articulated by animState)
    let leftLegX = -4;
    let rightLegX = 4;
    let leftLegY = 18;
    let rightLegY = 18;

    if (this.animState === 'run') {
      const stride = Math.sin(t * 15) * 8;
      leftLegX = -stride;
      rightLegX = stride;
      leftLegY = 17 - Math.max(0, Math.cos(t * 15)) * 4;
      rightLegY = 17 - Math.max(0, -Math.cos(t * 15)) * 4;
    } else if (this.animState === 'jump' || this.animState === 'release') {
      leftLegX = -5;
      rightLegX = 6;
      leftLegY = 14;
      rightLegY = 17;
    } else if (this.animState === 'swing' || this.animState === 'grab') {
      leftLegX = -dir * 4;
      rightLegX = dir * 2;
      leftLegY = 19;
      rightLegY = 17;
    }

    g.lineStyle(4.5, 0x0f172a, 1);
    g.beginPath();
    g.moveTo(-2, 6 + bob);
    g.lineTo(leftLegX, leftLegY);
    g.moveTo(2, 6 + bob);
    g.lineTo(rightLegX, rightLegY);
    g.strokePath();

    // Glowing boot accents
    g.fillStyle(0x38bdf8, 0.9);
    g.fillCircle(leftLegX, leftLegY, 2.2);
    g.fillCircle(rightLegX, rightLegY, 2.2);

    // 4. Torso Suit
    g.fillStyle(0x1e293b, 1);
    g.fillRoundedRect(-7, -8 + bob, 14, 17, 4);
    g.lineStyle(1.5, 0x38bdf8, 0.5);
    g.strokeRoundedRect(-7, -8 + bob, 14, 17, 4);

    // Chest reactor emblem
    g.fillStyle(0x22d3ee, 1);
    g.fillCircle(dir * 2, -1 + bob, 2.6);

    // 5. Hooded Helmet & Glowing Visor
    g.fillStyle(0x0f172a, 1);
    g.fillCircle(0, -14 + bob, 8.5);
    g.lineStyle(1.8, 0x475569, 0.9);
    g.strokeCircle(0, -14 + bob, 8.5);

    // Hood peak
    g.fillStyle(0x1e293b, 1);
    g.fillTriangle(-dir * 8, -14 + bob, -dir * 2, -23 + bob, dir * 7, -17 + bob);

    // Glowing Cyan Visor Slit
    g.fillStyle(0x67e8f9, 1);
    g.fillRoundedRect(dir === 1 ? 1 : -7, -16 + bob, 6, 3, 1.5);

    // 6. Articulated Arms
    g.lineStyle(3.5, 0x475569, 1);
    g.beginPath();
    if (this.animState === 'swing' || this.animState === 'grab') {
      // Reaching up toward pendulum orb
      g.moveTo(-3, -5 + bob);
      g.lineTo(-2, -21);
      g.moveTo(3, -5 + bob);
      g.lineTo(2, -21);
    } else if (this.animState === 'victory') {
      g.moveTo(-4, -5 + bob);
      g.lineTo(-10, -18 + bob);
      g.moveTo(4, -5 + bob);
      g.lineTo(10, -18 + bob);
    } else {
      const armSwing = this.animState === 'run' ? Math.sin(t * 15) * 6 : 0;
      g.moveTo(dir * 2, -4 + bob);
      g.lineTo(dir * 7 + armSwing, 4 + bob);
    }
    g.strokePath();
  }

  private spawnBurst(
    x: number,
    y: number,
    color: number,
    count: number,
    speed: number
  ): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const mag = speed * (0.35 + Math.random() * 0.75);
      const maxLife = 0.35 + Math.random() * 0.35;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * mag,
        vy: Math.sin(angle) * mag - 25,
        life: maxLife,
        maxLife,
        size: 2 + Math.random() * 3,
        color,
        gravity: 240,
      });
    }
  }

  private updateParticles(dtSec: number): void {
    this.particleGfx.clear();
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dtSec;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dtSec;
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      const alpha = p.life / p.maxLife;
      this.particleGfx.fillStyle(p.color, alpha);
      this.particleGfx.fillCircle(p.x, p.y, p.size * alpha + 0.6);
    }
  }

  private pointToSegmentDist(
    px: number,
    py: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number
  ): number {
    const l2 = (x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1);
    if (l2 === 0) return Phaser.Math.Distance.Between(px, py, x1, y1);
    let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
    t = Math.max(0, Math.min(1, t));
    return Phaser.Math.Distance.Between(
      px,
      py,
      x1 + t * (x2 - x1),
      y1 + t * (y2 - y1)
    );
  }

  private buildHudSnapshot(): HudExtendedSnapshot {
    const pos = this.playerBody.position;
    const near = this.findNearestPendulumInRange(pos.x, pos.y);
    return {
      levelId: this.level.id,
      levelName: this.level.name,
      elapsedMs: this.elapsedMs,
      score: this.score,
      coresCollected: this.coresCollected,
      totalCores: this.level.collectibles.length,
      deaths: this.deaths,
      shields: this.shields,
      maxShields: this.maxShields,
      animState: this.animState,
      canGrab: near !== null && !this.activePendulum,
      isSwinging: this.activePendulum !== null,
      swingSpeedRatio: this.activePendulum
        ? Math.min(
            1,
            Math.abs(
              this.activePendulum.angularVelocity * this.activePendulum.length
            ) / 680
          )
        : 0,
      checkpointReached: this.checkpointReached,
    };
  }

  private emitHud(): void {
    this.callbacks.onHudUpdate(this.buildHudSnapshot());
  }
}

export class PendulumEscapeGame {
  private game: Phaser.Game;
  private scene: PendulumEscapeScene;
  private touchInput: TouchInputState = {
    left: false,
    right: false,
    jumpJustPressed: false,
    grabJustPressed: false,
  };

  constructor(
    parent: HTMLElement,
    levelId: number,
    settings: GameSettings,
    callbacks: GameEngineCallbacks
  ) {
    this.scene = new PendulumEscapeScene({
      levelId,
      callbacks,
      settings,
      touchInput: this.touchInput,
    });

    this.game = new Phaser.Game({
      type: Phaser.AUTO,
      parent,
      width: parent.clientWidth || window.innerWidth,
      height: parent.clientHeight || window.innerHeight,
      backgroundColor: '#050914',
      scale: {
        mode: Phaser.Scale.RESIZE,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      physics: {
        default: 'matter',
        matter: {
          gravity: { x: 0, y: 1.65 },
          enableSleeping: false,
        },
      },
      scene: [this.scene],
      render: {
        antialias: true,
        powerPreference: 'high-performance',
      },
    });
  }

  public setPaused(paused: boolean): void {
    this.scene.setPaused(paused);
  }

  public restartLevel(): void {
    this.scene.restartLevel();
  }

  public loadLevel(
    levelId: number,
    settings: GameSettings,
    callbacks: GameEngineCallbacks
  ): void {
    this.scene.scene.restart({
      levelId,
      callbacks,
      settings,
      touchInput: this.touchInput,
    });
  }

  public updateSettings(settings: GameSettings): void {
    this.scene.updateSettings(settings);
  }

  public setTouchLeft(pressed: boolean): void {
    this.touchInput.left = pressed;
  }

  public setTouchRight(pressed: boolean): void {
    this.touchInput.right = pressed;
  }

  public triggerTouchJump(): void {
    this.touchInput.jumpJustPressed = true;
  }

  public triggerTouchGrab(): void {
    this.touchInput.grabJustPressed = true;
  }

  public clearInputs(): void {
    this.touchInput.left = false;
    this.touchInput.right = false;
    this.touchInput.jumpJustPressed = false;
    this.touchInput.grabJustPressed = false;
  }

  public destroy(): void {
    this.game.destroy(true);
  }
}
