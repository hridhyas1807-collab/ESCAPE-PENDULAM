import Phaser from 'phaser';
import { PendulumDef } from '../types';

export interface PendulumReleaseVelocity {
  vxMatter: number;
  vyMatter: number;
  speedPxPerSec: number;
}

export class Pendulum {
  public readonly id: string;
  public readonly anchorX: number;
  public readonly anchorY: number;
  public readonly length: number;
  public readonly grabRadius: number;

  public angle: number;
  public angularVelocity: number;
  public isAttached = false;

  private readonly gravityPx = 1520; // px/s^2 for snappy, joyful arc feel
  private readonly idleDamping = 0.25;
  private readonly activeDamping = 0.06;
  private readonly pumpAccelPx = 1150;
  private readonly maxAngularSpeed = 4.6; // rad/s

  private scene: Phaser.Scene;
  private gfx: Phaser.GameObjects.Graphics;
  private anchorRing: Phaser.GameObjects.Arc;
  private orbGlowOuter: Phaser.GameObjects.Arc;
  private orbCore: Phaser.GameObjects.Arc;
  private rangeRing: Phaser.GameObjects.Arc;
  private promptText: Phaser.GameObjects.Text;

  private trailPoints: Array<{ x: number; y: number; alpha: number }> = [];
  private pulsePhase = 0;

  constructor(scene: Phaser.Scene, def: PendulumDef) {
    this.scene = scene;
    this.id = def.id;
    this.anchorX = def.anchorX;
    this.anchorY = def.anchorY;
    this.length = def.length;
    this.grabRadius = def.grabRadius ?? 130;

    this.angle = def.initialAngle ?? 0;
    this.angularVelocity = def.initialAngularVelocity ?? 0;

    this.gfx = scene.add.graphics().setDepth(14);

    // Ornate anchor ring
    this.anchorRing = scene.add
      .circle(this.anchorX, this.anchorY, 14, 0x0f172a, 1)
      .setStrokeStyle(3, 0x38bdf8, 0.9)
      .setDepth(16);

    // Grab proximity ring
    this.rangeRing = scene.add
      .circle(this.getOrbX(), this.getOrbY(), this.grabRadius, 0x22d3ee, 0.06)
      .setStrokeStyle(1.5, 0x22d3ee, 0.28)
      .setDepth(12);

    // Glowing orb layers
    this.orbGlowOuter = scene.add
      .circle(this.getOrbX(), this.getOrbY(), 34, 0x06b6d4, 0.24)
      .setDepth(15);

    this.orbCore = scene.add
      .circle(this.getOrbX(), this.getOrbY(), 14, 0x67e8f9, 1)
      .setStrokeStyle(2.5, 0xffffff, 0.9)
      .setDepth(17);

    // World-space prompt badge when player is within grab range
    this.promptText = scene.add
      .text(this.getOrbX(), this.getOrbY() - 44, '[E] GRAB', {
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#ecfeff',
        backgroundColor: '#082f49',
        padding: { x: 7, y: 3 },
      })
      .setOrigin(0.5)
      .setDepth(30)
      .setVisible(false);
  }

  public getOrbX(): number {
    return this.anchorX + this.length * Math.sin(this.angle);
  }

  public getOrbY(): number {
    return this.anchorY + this.length * Math.cos(this.angle);
  }

  public getTangentUnit(): { x: number; y: number } {
    return {
      x: Math.cos(this.angle),
      y: -Math.sin(this.angle),
    };
  }

  /**
   * Distance from player center to orb (or lower chain segment so mid-air grabs feel generous)
   */
  public getGrabDistance(px: number, py: number): number {
    const ox = this.getOrbX();
    const oy = this.getOrbY();
    const orbDist = Phaser.Math.Distance.Between(px, py, ox, oy);

    // Also measure distance to the lower 55% of the chain
    const midX = this.anchorX + this.length * 0.6 * Math.sin(this.angle);
    const midY = this.anchorY + this.length * 0.6 * Math.cos(this.angle);
    const segDist = this.pointToSegmentDistance(px, py, midX, midY, ox, oy);

    return Math.min(orbDist, segDist + 14);
  }

  public isPlayerInRange(px: number, py: number): boolean {
    return this.getGrabDistance(px, py) <= this.grabRadius;
  }

  /**
   * Attaches the player, preserving incoming Matter velocity into angular momentum.
   */
  public attachPlayer(
    playerX: number,
    playerY: number,
    vxMatter: number,
    vyMatter: number
  ): void {
    this.isAttached = true;

    // Align pendulum angle smoothly toward player's current angle relative to anchor
    const dx = playerX - this.anchorX;
    const dy = Math.max(20, playerY - this.anchorY);
    const rawAngle = Math.atan2(dx, dy);
    this.angle = Phaser.Math.Clamp(rawAngle, -1.4, 1.4);

    // Convert Matter velocity (px per 16.67ms frame) -> px/s
    const vxPx = vxMatter * 60;
    const vyPx = vyMatter * 60;
    const tangent = this.getTangentUnit();
    const tangentialSpeed = vxPx * tangent.x + vyPx * tangent.y;

    // Preserve momentum + blend existing pendulum swing so grabbing feels kinetic
    const incomingOmega = tangentialSpeed / this.length;
    const blended = incomingOmega * 0.92 + this.angularVelocity * 0.28;

    // Ensure at least a subtle gentle swing even if grabbed from standstill
    this.angularVelocity = Phaser.Math.Clamp(
      Math.abs(blended) < 0.35 ? (vxPx >= 0 ? 0.65 : -0.65) : blended,
      -this.maxAngularSpeed,
      this.maxAngularSpeed
    );
  }

  /**
   * Releases the player and returns exact preserved tangential Matter velocity.
   */
  public releasePlayer(): PendulumReleaseVelocity {
    this.isAttached = false;
    const tangent = this.getTangentUnit();

    // Tangential speed in px/s with a subtle 1.1x kinetic launch synergy
    const tangentialSpeed = this.angularVelocity * this.length * 1.1;
    const vxPx = tangentialSpeed * tangent.x;
    const vyPx = tangentialSpeed * tangent.y;

    // Convert px/s back to Matter velocity (px/frame @ 60fps)
    let vxMatter = vxPx / 60;
    let vyMatter = vyPx / 60;

    // Slight upward hop assist if releasing near the bottom with horizontal speed so flat releases still clear gaps
    if (vyMatter > -1.5 && Math.abs(vxMatter) > 3.2) {
      vyMatter -= 2.4;
    }

    return {
      vxMatter,
      vyMatter,
      speedPxPerSec: Math.hypot(vxPx, vyPx),
    };
  }

  /**
   * Steps pendulum differential equation and updates visual chain/orb/trails.
   * Returns current tangential speed ratio (0..1) for audio/FX.
   */
  public update(
    dtSec: number,
    inputDir: -1 | 0 | 1,
    playerX: number,
    playerY: number,
    canShowPrompt: boolean
  ): number {
    const dt = Math.min(dtSec, 0.04);
    this.pulsePhase += dt * 4.2;

    // Gravity torque: alpha = -(g / L) * sin(theta)
    let alpha = -(this.gravityPx / this.length) * Math.sin(this.angle);

    if (this.isAttached) {
      // Player pumping force along horizontal direction
      if (inputDir !== 0) {
        const directionalFactor = Math.max(0.4, Math.cos(this.angle));
        alpha += (inputDir * this.pumpAccelPx * directionalFactor) / this.length;
      }
      alpha -= this.activeDamping * this.angularVelocity;
    } else {
      // Idle gentle oscillation keeps the world alive
      alpha -= this.idleDamping * this.angularVelocity;
      if (Math.abs(this.angle) < 0.04 && Math.abs(this.angularVelocity) < 0.08) {
        this.angularVelocity += Math.sin(this.pulsePhase * 0.45) * 0.015;
      }
    }

    this.angularVelocity = Phaser.Math.Clamp(
      this.angularVelocity + alpha * dt,
      -this.maxAngularSpeed,
      this.maxAngularSpeed
    );
    this.angle += this.angularVelocity * dt;

    // Soft angular ceiling at +-82 deg so chain never flips overhead unnaturally
    const maxAngle = 1.43;
    if (this.angle > maxAngle) {
      this.angle = maxAngle;
      this.angularVelocity *= -0.35;
    } else if (this.angle < -maxAngle) {
      this.angle = -maxAngle;
      this.angularVelocity *= -0.35;
    }

    const ox = this.getOrbX();
    const oy = this.getOrbY();

    // Update trail when moving fast or attached
    const speedRatio = Math.min(
      1,
      Math.abs(this.angularVelocity * this.length) / 680
    );
    if (this.isAttached || speedRatio > 0.28) {
      this.trailPoints.push({ x: ox, y: oy, alpha: this.isAttached ? 0.85 : 0.4 });
      if (this.trailPoints.length > 16) {
        this.trailPoints.shift();
      }
    }
    for (let i = this.trailPoints.length - 1; i >= 0; i--) {
      this.trailPoints[i].alpha -= dt * 2.6;
      if (this.trailPoints[i].alpha <= 0) {
        this.trailPoints.splice(i, 1);
      }
    }

    this.render(ox, oy, playerX, playerY, canShowPrompt, speedRatio);
    return speedRatio;
  }

  private render(
    ox: number,
    oy: number,
    playerX: number,
    playerY: number,
    canShowPrompt: boolean,
    speedRatio: number
  ): void {
    this.gfx.clear();

    // 1. Draw swing trail ribbon
    if (this.trailPoints.length > 1) {
      for (let i = 1; i < this.trailPoints.length; i++) {
        const p0 = this.trailPoints[i - 1];
        const p1 = this.trailPoints[i];
        const frac = i / this.trailPoints.length;
        this.gfx.lineStyle(
          2 + frac * (this.isAttached ? 10 : 5),
          0x22d3ee,
          Math.max(0, p1.alpha * 0.55)
        );
        this.gfx.beginPath();
        this.gfx.moveTo(p0.x, p0.y);
        this.gfx.lineTo(p1.x, p1.y);
        this.gfx.strokePath();
      }
    }

    // 2. Draw metallic chain links from anchor to orb
    const linkCount = Math.max(8, Math.floor(this.length / 18));
    const dx = ox - this.anchorX;
    const dy = oy - this.anchorY;
    const perpX = -dy / this.length;
    const perpY = dx / this.length;

    // Subtle glowing energy core conduit inside the chain
    this.gfx.lineStyle(
      this.isAttached ? 4 : 2.5,
      0x06b6d4,
      this.isAttached ? 0.65 : 0.3
    );
    this.gfx.beginPath();
    this.gfx.moveTo(this.anchorX, this.anchorY);
    this.gfx.lineTo(ox, oy);
    this.gfx.strokePath();

    for (let i = 0; i < linkCount; i++) {
      const t0 = i / linkCount;
      const t1 = (i + 0.85) / linkCount;
      const x0 = this.anchorX + dx * t0;
      const y0 = this.anchorY + dy * t0;
      const x1 = this.anchorX + dx * t1;
      const y1 = this.anchorY + dy * t1;

      const isOdd = i % 2 === 1;
      const w = isOdd ? 3.5 : 2.0;

      // Outer metallic stroke
      this.gfx.lineStyle(w + 2, 0x0f172a, 0.95);
      this.gfx.beginPath();
      this.gfx.moveTo(x0, y0);
      this.gfx.lineTo(x1, y1);
      this.gfx.strokePath();

      // Specular metallic highlight
      this.gfx.lineStyle(w, isOdd ? 0x94a3b8 : 0x64748b, 0.95);
      this.gfx.beginPath();
      this.gfx.moveTo(x0 + perpX * 0.8, y0 + perpY * 0.8);
      this.gfx.lineTo(x1 + perpX * 0.8, y1 + perpY * 0.8);
      this.gfx.strokePath();
    }

    // 3. Anchor bracket decoration
    this.gfx.fillStyle(0x1e293b, 1);
    this.gfx.fillRoundedRect(this.anchorX - 18, this.anchorY - 14, 36, 16, 4);
    this.gfx.lineStyle(2, 0x38bdf8, 0.7);
    this.gfx.strokeRoundedRect(this.anchorX - 18, this.anchorY - 14, 36, 16, 4);
    this.anchorRing.setPosition(this.anchorX, this.anchorY);

    // 4. Orb + proximity ring
    const pulse = 1 + Math.sin(this.pulsePhase) * 0.08 + speedRatio * 0.14;
    this.orbGlowOuter.setPosition(ox, oy);
    this.orbGlowOuter.setScale(this.isAttached ? pulse * 1.25 : pulse);
    this.orbGlowOuter.setFillStyle(
      this.isAttached ? 0x22d3ee : 0x06b6d4,
      this.isAttached ? 0.38 : 0.22
    );

    this.orbCore.setPosition(ox, oy);
    this.orbCore.setScale(this.isAttached ? 1.15 : 1);

    const inRange = canShowPrompt && this.isPlayerInRange(playerX, playerY);
    this.rangeRing.setPosition(ox, oy);
    this.rangeRing.setVisible(!this.isAttached);
    if (inRange) {
      this.rangeRing.setFillStyle(0x22d3ee, 0.14);
      this.rangeRing.setStrokeStyle(2, 0x67e8f9, 0.75);
      this.promptText.setPosition(ox, oy - 48);
      this.promptText.setVisible(true);
    } else {
      this.rangeRing.setFillStyle(0x22d3ee, 0.04);
      this.rangeRing.setStrokeStyle(1.2, 0x22d3ee, 0.18);
      this.promptText.setVisible(false);
    }
  }

  private pointToSegmentDistance(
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

  public destroy(): void {
    this.gfx.destroy();
    this.anchorRing.destroy();
    this.orbGlowOuter.destroy();
    this.orbCore.destroy();
    this.rangeRing.destroy();
    this.promptText.destroy();
  }
}
