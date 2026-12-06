// ============================================================
// Enemy —— 敌人实体
// 职责：追击 / 蟑螂冲刺 / Boss 召唤与冲锋 / 敌人间分离 / 状态（减速·定身·眩晕·毒）
// 契约：docs/03-接口契约.md §3.2；数值来自 data/enemies.ts 的 EnemyConfig + ELITE
// 边界：只 import type GameScene；Boss 召唤走 scene.spawnEnemyAt；嘲讽读 scene.taunt。
// ============================================================

import Phaser from 'phaser';
import { ELITE, TAG_DURATION } from '../data/balance';
import type { EnemyConfig, EnemyKind, Tag } from '../types';
import { clamp, dist2 } from '../utils/MathUtils';
import { TEX } from '../utils/TextureFactory';
import type { GameScene } from '../scenes/GameScene';

/** 敌人间分离力（像素/秒，按重叠比例缩放；视觉手感常量） */
const SEPARATION_FORCE = 140;
/** Boss 召唤环半径 = 自身半径 × 该比例（视觉/布局常量） */
const SUMMON_RING_RATIO = 2.2;
/** Boss 召唤的小怪种类（docs/04 §7：每 5s 召唤 4 只 fly） */
const BOSS_SUMMON_KIND: EnemyKind = 'fly';
/** 精英视觉 tint（docs/04 §7：金色） */
const ELITE_TINT = 0xffd54f;

/**
 * 敌人。
 * - 原点 (0.5, 1)，body 为圆形 `setCircle(radius, ...)`。
 * - 状态字段供 StatusSystem / CombatSystem 读写（毒伤跳伤由 StatusSystem 统一处理）。
 */
export class Enemy extends Phaser.Physics.Arcade.Sprite {
  readonly kind: EnemyKind;
  readonly cfg: EnemyConfig;

  hp = 0;
  maxHp = 0;
  damage = 0;
  baseSpeed = 0;
  elite = false;
  boss = false;

  statuses = new Map<Tag, number>(); // tag -> 过期 clockSec
  slowPct = 0; // 0–1
  slowUntil = 0;
  rootUntil = 0;
  stunUntil = 0;
  poisonDps = 0;
  poisonUntil = 0;

  nextContactAt = 0; // 下次可对玩家造成接触伤害
  dashPhase: 'idle' | 'windup' | 'dash' = 'idle';
  dashUntil = 0;
  nextDashAt = 0;

  // Boss 专用
  nextSummonAt = 0;
  nextChargeAt = 0;
  chargePhase: 'idle' | 'windup' | 'dash' = 'idle';
  chargeUntil = 0;

  /** 冲刺/冲锋启动时锁定的方向（避免中途转向） */
  private dashDirX = 0;
  private dashDirY = 0;
  private chargeDirX = 0;
  private chargeDirY = 0;

  constructor(scene: GameScene, x: number, y: number, cfg: EnemyConfig, elite: boolean) {
    super(scene, x, y, TEX.enemy[cfg.kind]);
    this.kind = cfg.kind;
    this.cfg = cfg;
    this.elite = elite;
    this.boss = cfg.boss === true;

    this.maxHp = cfg.hp * (elite ? ELITE.hp : 1);
    this.hp = this.maxHp;
    this.damage = cfg.damage * (elite ? ELITE.damage : 1);
    this.baseSpeed = cfg.speed * (elite ? ELITE.speed : 1);

    this.setOrigin(0.5, 1);
    if (elite) {
      this.setScale(ELITE.scale);
      this.setTint(ELITE_TINT);
    }

    scene.add.existing(this);
    scene.physics.add.existing(this);
    const body = this.body as Phaser.Physics.Arcade.Body;
    const radius = Math.max(2, cfg.radius);
    body.setCircle(radius, this.width / 2 - radius, this.height - radius * 2);

    const clock = scene.clockSec;
    // 固有标签（flammable 等）在出生时写入，反应由 ReactionSystem 负责不重复触发
    if (cfg.intrinsicTags) {
      for (const tag of cfg.intrinsicTags) this.applyStatus(tag, TAG_DURATION[tag], clock);
    }
    // AI 计时起点：错开首轮冲刺/召唤/冲锋
    if (cfg.dash) this.nextDashAt = clock + cfg.dash.every;
    if (cfg.bossSkills) {
      this.nextSummonAt = clock + cfg.bossSkills.summonEvery;
      this.nextChargeAt = clock + cfg.bossSkills.chargeEvery;
    }
  }

  // ============================================================
  // 每帧 AI
  // ============================================================

  /** 每帧 AI：状态生效、追击/冲刺/召唤、敌人间分离、朝向 */
  updateEnemy(scene: GameScene, dtSec: number, clockSec: number): void {
    if (!this.active) return;
    this.expireStatuses(clockSec);

    const body = this.body as Phaser.Physics.Arcade.Body | null;
    if (!body || !body.enable) return;

    // 眩晕/定身：完全停止（速度倍率为 0）
    const mult = this.speedMultiplier(clockSec);
    if (mult <= 0) {
      this.setVelocity(0, 0);
      this.applySeparation(scene);
      return;
    }

    // 目标点：嘲讽区域优先，否则追玩家
    const target = this.resolveTarget(scene, clockSec);
    const dx = target.x - this.x;
    const dy = target.y - this.y;
    const dist = Math.hypot(dx, dy);
    const dirX = dist > 0.0001 ? dx / dist : 0;
    const dirY = dist > 0.0001 ? dy / dist : 0;
    if (dirX !== 0) this.setFlipX(dirX < 0);

    if (this.cfg.ai === 'boss') this.updateBossAI(scene, clockSec, dirX, dirY, mult);
    else if (this.cfg.ai === 'dash') this.updateDashAI(clockSec, dirX, dirY, mult);
    else this.moveToward(dirX, dirY, this.baseSpeed * mult);

    // 冲刺/冲锋期间不叠加分离力，避免轨迹被打偏
    if (this.dashPhase !== 'dash' && this.chargePhase !== 'dash') this.applySeparation(scene);
  }

  /** 追击型 */
  private moveToward(dirX: number, dirY: number, speed: number): void {
    if (speed <= 0) {
      this.setVelocity(0, 0);
      return;
    }
    this.setVelocity(dirX * speed, dirY * speed);
  }

  /** 蟑螂：每 every 秒蓄力 windup 后冲刺 duration（speedMult 倍速） */
  private updateDashAI(clockSec: number, dirX: number, dirY: number, mult: number): void {
    const dash = this.cfg.dash;
    if (!dash) {
      this.moveToward(dirX, dirY, this.baseSpeed * mult);
      return;
    }

    if (this.dashPhase === 'idle') {
      this.moveToward(dirX, dirY, this.baseSpeed * mult);
      if (clockSec >= this.nextDashAt) {
        this.dashPhase = 'windup';
        this.dashUntil = clockSec + dash.windup;
        this.dashDirX = dirX;
        this.dashDirY = dirY;
        this.setVelocity(0, 0);
      }
      return;
    }

    if (this.dashPhase === 'windup') {
      // 蓄力停顿（给玩家反应时间）
      this.setVelocity(0, 0);
      if (clockSec >= this.dashUntil) {
        this.dashPhase = 'dash';
        this.dashUntil = clockSec + dash.duration;
      }
      return;
    }

    // dash
    this.moveToward(this.dashDirX, this.dashDirY, this.baseSpeed * dash.speedMult * mult);
    if (clockSec >= this.dashUntil) {
      this.dashPhase = 'idle';
      this.nextDashAt = clockSec + dash.every;
    }
  }

  /** Boss：持续追击 + 定时召唤 + 定时冲锋（蓄力→2 倍速冲刺） */
  private updateBossAI(
    scene: GameScene,
    clockSec: number,
    dirX: number,
    dirY: number,
    mult: number,
  ): void {
    const skills = this.cfg.bossSkills;

    // 召唤与冲锋阶段解耦：召唤按固定间隔触发
    if (skills && clockSec >= this.nextSummonAt) {
      this.nextSummonAt = clockSec + skills.summonEvery;
      this.summon(scene);
    }

    if (!skills) {
      this.moveToward(dirX, dirY, this.baseSpeed * mult);
      return;
    }

    if (this.chargePhase === 'idle') {
      this.moveToward(dirX, dirY, this.baseSpeed * mult);
      if (clockSec >= this.nextChargeAt) {
        this.chargePhase = 'windup';
        this.chargeUntil = clockSec + skills.chargeWindup;
        this.chargeDirX = dirX;
        this.chargeDirY = dirY;
      }
      return;
    }

    if (this.chargePhase === 'windup') {
      this.setVelocity(0, 0);
      if (clockSec >= this.chargeUntil) {
        this.chargePhase = 'dash';
        this.chargeUntil = clockSec + skills.chargeDuration;
      }
      return;
    }

    // charge dash
    this.moveToward(this.chargeDirX, this.chargeDirY, this.baseSpeed * skills.chargeSpeedMult * mult);
    if (clockSec >= this.chargeUntil) {
      this.chargePhase = 'idle';
      this.nextChargeAt = clockSec + skills.chargeEvery;
    }
  }

  /** Boss 召唤一圈小怪（走 scene.spawnEnemyAt，不直接创建实体） */
  private summon(scene: GameScene): void {
    const skills = this.cfg.bossSkills;
    if (!skills) return;
    const count = Math.max(1, skills.summonCount);
    const ring = Math.max(24, this.cfg.radius * SUMMON_RING_RATIO);
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count;
      scene.spawnEnemyAt(BOSS_SUMMON_KIND, this.x + Math.cos(angle) * ring, this.y + Math.sin(angle) * ring);
    }
  }

  /** 目标点解析：嘲讽期间吸引半径内敌人；否则追玩家 */
  private resolveTarget(scene: GameScene, clockSec: number): { x: number; y: number } {
    const taunt = scene.taunt;
    if (taunt && clockSec < taunt.until) {
      const r2 = taunt.radius * taunt.radius;
      if (dist2(this.x, this.y, taunt.x, taunt.y) <= r2) return { x: taunt.x, y: taunt.y };
    }
    const player = scene.player;
    if (player) return { x: player.x, y: player.y };
    return { x: this.x, y: this.y };
  }

  /** 与周围敌人施加反向速度修正，缓解堆叠抖动 */
  private applySeparation(scene: GameScene): void {
    const list = scene.enemyList;
    if (list.length <= 1) return;
    let pushX = 0;
    let pushY = 0;
    for (const other of list) {
      if (other === this || !other.active) continue;
      const minDist = this.cfg.radius + other.cfg.radius;
      const d2 = dist2(this.x, this.y, other.x, other.y);
      if (d2 <= 0.0001 || d2 >= minDist * minDist) continue;
      const d = Math.sqrt(d2);
      const overlap = (minDist - d) / minDist; // 0..1
      pushX += ((this.x - other.x) / d) * overlap;
      pushY += ((this.y - other.y) / d) * overlap;
    }
    if (pushX === 0 && pushY === 0) return;
    const body = this.body as Phaser.Physics.Arcade.Body | null;
    if (!body || !body.enable) return;
    body.velocity.x += pushX * SEPARATION_FORCE;
    body.velocity.y += pushY * SEPARATION_FORCE;
  }

  // ============================================================
  // 状态
  // ============================================================

  /** 写入状态 tag 并延长到 clockSec+seconds（取较晚者） */
  applyStatus(tag: Tag, seconds: number, clockSec: number): void {
    if (seconds <= 0) return;
    const until = clockSec + seconds;
    const current = this.statuses.get(tag);
    if (current === undefined || until > current) this.statuses.set(tag, until);
  }

  /** 当前速度倍率：眩晕/定身 = 0，其余受减速影响；范围 0–1 */
  speedMultiplier(clockSec: number): number {
    if (clockSec < this.stunUntil) return 0;
    if (clockSec < this.rootUntil) return 0;
    const slow = clockSec < this.slowUntil ? clamp(this.slowPct, 0, 1) : 0;
    return clamp(1 - slow, 0, 1);
  }

  /** 死亡清理：禁用 body、active=false；从 scene.enemyList / group 移除由 GameScene 完成 */
  die(): void {
    if (!this.active && !this.visible) return;
    this.hp = 0;
    this.dashPhase = 'idle';
    this.chargePhase = 'idle';
    const body = this.body as Phaser.Physics.Arcade.Body | null;
    if (body) {
      body.velocity.set(0, 0);
      body.enable = false;
    }
    this.setActive(false);
    this.setVisible(false);
  }

  /** 过期状态清理（StatusSystem 也会处理，这里兜底保证 speedMultiplier 正确） */
  private expireStatuses(clockSec: number): void {
    if (this.slowPct !== 0 && clockSec >= this.slowUntil) this.slowPct = 0;
    if (this.poisonDps !== 0 && clockSec >= this.poisonUntil) this.poisonDps = 0;
    if (this.statuses.size > 0) {
      for (const [tag, until] of this.statuses) {
        if (until <= clockSec) this.statuses.delete(tag);
      }
    }
  }
}
