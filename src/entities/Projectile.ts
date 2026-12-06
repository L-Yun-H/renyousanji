// ============================================================
// Projectile —— 投射物（对象池复用）
// 职责：fire 初始化（位置/纹理/速度/追踪）、updateProjectile（追踪转向 + 寿命）、
//       registerHit（穿透记账）、deactivate（回池）。
// 契约：docs/03-接口契约.md §3.3
// 边界：伤害与命中结算在 CombatSystem.handleProjectileHit；本类只做记账与飞行。
// ============================================================

import Phaser from 'phaser';
import type { AreaSpec, ProjectileSpec, Tag } from '../types';
import { angleDiff, clamp } from '../utils/MathUtils';
import { TEX } from '../utils/TextureFactory';
import type { Enemy } from './Enemy';
import type { GameScene } from '../scenes/GameScene';

/** 默认寿命（毫秒），来自 docs/03 ProjectileSpec.lifeMs 默认值 */
const DEFAULT_LIFE_MS = 2000;
/** 默认命中判定半径（像素） */
const DEFAULT_RADIUS = 10;
/** 单帧最大追踪步长（秒），防止掉帧后瞬转 */
const MAX_TURN_STEP_SEC = 0.1;
/** 投射物深度偏移（02 §9：y + 2；RenderSortSystem 每帧会覆盖） */
const DEPTH_OFFSET = 2;

/**
 * 投射物。由 GameScene 的 physics group 池化创建，`fire` 复用、`deactivate` 回池，不 destroy。
 */
export class Projectile extends Phaser.Physics.Arcade.Image {
  spec: ProjectileSpec | null = null;
  damage = 0;
  tags: Tag[] = [];
  pierceLeft = 0;
  hits = new Set<Enemy>(); // 已命中敌人，防止重复
  expiresAt = 0;
  homingTarget: Enemy | null = null;
  homingTurnRate = 0;

  /** 上一帧 clockSec（用于无 dt 参数时反推追踪步长） */
  private lastClockSec = -1;
  /** 场景引用（契约构造签名为 Phaser.Scene；运行时即 GameScene，用于 onExpireSpawnArea） */
  private readonly gs: GameScene;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y, TEX.proj.poop);
    this.gs = scene as GameScene;
    this.setOrigin(0.5, 0.5);
  }

  /** 从对象池复用并初始化（位置/纹理/速度/朝向/追踪） */
  fire(spec: ProjectileSpec, clockSec: number): void {
    this.spec = spec;
    this.damage = spec.damage;
    this.tags = spec.tags ? spec.tags.slice() : [];
    this.pierceLeft = Math.max(0, spec.pierce ?? 0);
    this.hits.clear();
    this.lastClockSec = clockSec;

    const lifeMs = spec.lifeMs ?? DEFAULT_LIFE_MS;
    this.expiresAt = clockSec + lifeMs / 1000;

    // 视觉
    this.setTexture(spec.texture);
    this.setScale(spec.scale ?? 1);
    this.setAlpha(1);
    if (spec.tint !== undefined) this.setTint(spec.tint);
    else this.clearTint();

    // 位置 + 距离
    this.setPosition(spec.x, spec.y);
    this.setActive(true);
    this.setVisible(true);
    this.setDepth(spec.y + DEPTH_OFFSET);

    const radius = Math.max(1, spec.radius ?? DEFAULT_RADIUS);
    const body = this.body as Phaser.Physics.Arcade.Body | null;
    if (body) {
      body.enable = true;
      body.reset(spec.x, spec.y);
      body.setCircle(radius, this.width / 2 - radius, this.height / 2 - radius);
      body.setAllowGravity(false);
      body.setCollideWorldBounds(false);
    }

    // 追踪目标（spec.homing.target 或 spec.target）
    this.homingTarget = spec.homing ? (spec.homing.target as Enemy) : null;
    this.homingTurnRate = spec.homing ? Math.max(0, spec.homing.turnRate) : 0;

    this.launch(spec);
  }

  /** 计算初始朝向与速度 */
  private launch(spec: ProjectileSpec): void {
    let angle = spec.angle;
    if (angle === undefined) {
      const aim = this.homingTarget ?? (spec.target as Enemy | null | undefined);
      angle =
        aim && aim.active
          ? Math.atan2(aim.y - this.y, aim.x - this.x)
          : 0;
    }
    this.setRotation(angle);
    this.setVelocity(Math.cos(angle) * spec.speed, Math.sin(angle) * spec.speed);
  }

  /** 追踪转向 + 寿命（过期回池；onExpireSpawnArea 在当前位置生成） */
  updateProjectile(clockSec: number): void {
    const spec = this.spec;
    if (!this.active || !spec) return;

    const turnStep = this.lastClockSec < 0 ? 0 : clamp(clockSec - this.lastClockSec, 0, MAX_TURN_STEP_SEC);
    this.lastClockSec = clockSec;

    const body = this.body as Phaser.Physics.Arcade.Body | null;
    // 追踪：向目标角度按 turnRate 限速转向，速度大小保持不变
    if (this.homingTarget && this.homingTarget.active && body) {
      const current = Math.atan2(body.velocity.y, body.velocity.x);
      const desired = Math.atan2(this.homingTarget.y - this.y, this.homingTarget.x - this.x);
      const maxTurn = this.homingTurnRate * turnStep;
      const next = current + clamp(angleDiff(current, desired), -maxTurn, maxTurn);
      const speed = Math.hypot(body.velocity.x, body.velocity.y) || spec.speed;
      this.setRotation(next);
      this.setVelocity(Math.cos(next) * speed, Math.sin(next) * speed);
    }

    this.setDepth(this.y + DEPTH_OFFSET);

    if (clockSec >= this.expiresAt) {
      const area = spec.onExpireSpawnArea;
      if (area) this.spawnExpireArea(area);
      this.deactivate();
    }
  }

  /** 记录命中并扣穿透；true = 还能继续飞 */
  registerHit(enemy: Enemy): boolean {
    if (!this.active) return false;
    this.hits.add(enemy);
    if (this.pierceLeft > 0) {
      this.pierceLeft -= 1;
      return true;
    }
    this.deactivate();
    return false;
  }

  /**
   * 回池：body.enable=false, active=false, visible=false；不 destroy（保持池有效）。
   * 注意：spec/tags/damage 保留到下次 fire 覆盖 —— CombatSystem.handleProjectileHit
   * 可能在 registerHit 之后仍读取本发数据。
   */
  deactivate(): void {
    const body = this.body as Phaser.Physics.Arcade.Body | null;
    if (body) {
      body.velocity.set(0, 0);
      body.enable = false;
    }
    this.setActive(false);
    this.setVisible(false);
    this.lastClockSec = -1;
  }

  /** 到期区域：以投射物当前位置生成（覆盖 spec 中的静态坐标） */
  private spawnExpireArea(area: AreaSpec): void {
    if (typeof this.gs.spawnArea !== 'function') return;
    this.gs.spawnArea({ ...area, x: this.x, y: this.y });
  }
}
