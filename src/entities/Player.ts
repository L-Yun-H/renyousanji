// ============================================================
// Player —— 玩家实体
// 职责：移动（摇杆向量 + 冲刺覆盖 + 加速/减速）、资源延迟回复、
//       等级/经验/被动属性统一重算、受伤（i-frame/闪避/护盾/减伤）、
//       护盾回充、临时 buff 过期。
// 契约：docs/03-接口契约.md §3.1（字段与签名冻结）
// 边界：不注册碰撞、不判定死亡/切场景、不 import 任何系统（GameScene 仅 type-only）。
// 数值：角色数值来自 CharacterConfig；升级/上限来自 data/balance.ts。
// ============================================================

import Phaser from 'phaser';
import {
  LEVEL_BONUS,
  LEVEL_UP_EXP,
  MAX_LEVEL,
  PLAYER_BASE,
  PLAYER_IFRAME_MS,
} from '../data/balance';
import type { CharacterConfig, CharacterId, PassiveConfig, PlayerStats } from '../types';
import { clamp } from '../utils/MathUtils';
import { TEX } from '../utils/TextureFactory';
import type { GameScene } from '../scenes/GameScene';

/** i-frame 时长（秒），来自 balance.PLAYER_IFRAME_MS */
const IFRAME_SEC = PLAYER_IFRAME_MS / 1000;
/** 物理圆半径占贴图短边比例（视觉/物理常量） */
const BODY_RADIUS_RATIO = 0.28;
/** 物理圆心距脚底（原点）像素（视觉/物理常量） */
const BODY_CENTER_LIFT = 24;
/** 冷却缩减下限，防止多次叠加秒发（待联调收敛到 balance） */
const MIN_COOLDOWN_MULT = 0.4;
/** 减速抗性上限 */
const MAX_SLOW_RESIST = 0.9;
/** 减伤上限（避免技能叠加成完全免伤） */
const MAX_DAMAGE_REDUCTION = 0.9;
/** 闪避概率上限（避免完全无敌） */
const MAX_DODGE = 0.95;
/** 屁雾内额外闪避比例 —— docs/04 §2.1；balance 暂未导出，联调后收敛 */
const STINKY_FOG_DODGE = 0.15;

/**
 * 玩家。
 * - `moveX/moveY` 由 GameScene 每帧写入（已归一化或长度 ≤1）。
 * - `startDash` 写入冲刺速度，`updatePlayer` 消费。
 */
export class Player extends Phaser.Physics.Arcade.Sprite {
  readonly charId: CharacterId;
  readonly cfg: CharacterConfig;

  hp = 0;
  maxHp = 0;
  shield = 0;
  resource = 0;
  maxResource = 0;
  level = 1; // 1–10
  exp = 0; // 当前等级内经验
  stats: PlayerStats = { ...PLAYER_BASE };
  passives: PassiveConfig[] = []; // ≤ 6，由 ItemSystem 维护

  facing = 0; // 弧度，0 = 右
  moveX = 0; // -1..1，由 GameScene 每帧写入
  moveY = 0;
  invulnUntil = 0;
  attackReadyAt = 0; // 下次普攻最早 clockSec
  lastActionAt = 0; // 上次消耗资源的 clockSec（回复延迟用）

  // 技能/行为临时 buff（由技能行为直接赋值）
  damageReductionPct = 0;
  damageReductionUntil = 0;
  dodgeChance = 0;
  dodgeUntil = 0;
  speedBuffPct = 0;
  speedBuffUntil = 0;
  stealthNoAttackUntil = 0; // 无声屁期间禁止普攻
  slowPct = 0; // 玩家自身减速（马桶怪接触）
  slowUntil = 0;

  // 冲刺（由 startDash 写入，updatePlayer 消费）
  dashUntil = 0;
  dashVelX = 0;
  dashVelY = 0;

  /** GameScene 引用（仅用于读取单局时钟与屁雾闪避判定；类型只 import type） */
  private readonly gs: GameScene;
  /** 护盾被动：回充周期/单次量/上限（0 表示没有护盾被动） */
  private shieldEvery = 0;
  private shieldAmount = 0;
  private shieldMax = 0;
  private shieldTimer = 0;

  constructor(scene: GameScene, cfg: CharacterConfig) {
    super(scene, 0, 0, TEX.player[cfg.id]);
    this.gs = scene;
    this.charId = cfg.id;
    this.cfg = cfg;

    this.setOrigin(0.5, 1);
    scene.add.existing(this);
    scene.physics.add.existing(this);

    const body = this.body as Phaser.Physics.Arcade.Body;
    const radius = Math.min(this.width, this.height) * BODY_RADIUS_RATIO;
    body.setCircle(radius, this.width / 2 - radius, this.height - BODY_CENTER_LIFT - radius);
    body.setCollideWorldBounds(true);

    this.maxHp = cfg.maxHp;
    this.hp = cfg.maxHp;
    this.maxResource = cfg.maxResource;
    this.resource = cfg.maxResource;
    this.recomputeStats();
  }

  // ============================================================
  // 每帧
  // ============================================================

  /** 每帧：移动（含冲刺覆盖/速度 buff）、资源回复、状态过期、护盾回充 */
  updatePlayer(dtSec: number, clockSec: number): void {
    this.expireTimedBuffs(clockSec);
    this.applyMovement(clockSec);
    this.regenResource(dtSec, clockSec);
    this.rechargeShield(dtSec);
  }

  private expireTimedBuffs(clockSec: number): void {
    if (clockSec >= this.slowUntil) this.slowPct = 0;
    if (clockSec >= this.speedBuffUntil) this.speedBuffPct = 0;
    if (clockSec >= this.damageReductionUntil) this.damageReductionPct = 0;
    if (clockSec >= this.dodgeUntil) this.dodgeChance = 0;
  }

  private applyMovement(clockSec: number): void {
    // 冲刺期间覆盖常规移动（速度已按「距离 / 时长」换算）
    if (clockSec < this.dashUntil) {
      this.setVelocity(this.dashVelX, this.dashVelY);
      return;
    }

    let mx = this.moveX;
    let my = this.moveY;
    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }

    const buffPct = clockSec < this.speedBuffUntil ? this.speedBuffPct : 0;
    const slowFactor = clockSec < this.slowUntil ? 1 - clamp(this.slowPct, 0, 1) : 1;
    const speed = this.stats.speed * (1 + buffPct) * slowFactor;
    this.setVelocity(mx * speed, my * speed);

    if (len > 0.001) {
      this.facing = Math.atan2(my, mx);
      this.setFlipX(mx < 0);
    }
  }

  private regenResource(dtSec: number, clockSec: number): void {
    if (this.resource >= this.maxResource) return;
    // 最后一次消耗后 regenDelay 秒才开始回复
    if (clockSec - this.lastActionAt < this.cfg.regenDelay) return;
    const regen = this.cfg.resourceRegen * this.stats.resourceRegenMult * dtSec;
    this.resource = clamp(this.resource + regen, 0, this.maxResource);
  }

  private rechargeShield(dtSec: number): void {
    if (this.shieldEvery <= 0 || this.shieldAmount <= 0) return;
    if (this.shield >= this.shieldMax) {
      this.shieldTimer = 0;
      return;
    }
    this.shieldTimer += dtSec;
    while (this.shieldTimer >= this.shieldEvery) {
      this.shieldTimer -= this.shieldEvery;
      this.addShield(this.shieldAmount);
      if (this.shield >= this.shieldMax) {
        this.shieldTimer = 0;
        break;
      }
    }
  }

  // ============================================================
  // 受伤 / 治疗 / 护盾
  // ============================================================

  /** 玩家受伤：i-frame/闪避/护盾/减伤 → 实际扣血；返回结果 */
  applyDamage(amount: number, clockSec: number): { dodged: boolean; taken: number; died: boolean } {
    const result = { dodged: false, taken: 0, died: this.hp <= 0 };
    if (this.hp <= 0 || amount <= 0) return result;
    if (clockSec < this.invulnUntil) return result;

    // 闪避：行为给的 dodgeChance + 屁雾内额外闪避
    const dodge = clamp(this.dodgeChance + (this.isInStinkyFog() ? STINKY_FOG_DODGE : 0), 0, MAX_DODGE);
    if (dodge > 0 && Math.random() < dodge) {
      // 闪避同样进入 i-frame，避免同帧多敌人重复判定
      this.invulnUntil = clockSec + IFRAME_SEC;
      result.dodged = true;
      return result;
    }

    let remain = amount * (1 - clamp(this.damageReductionPct, 0, MAX_DAMAGE_REDUCTION));
    // 护盾先行吸收
    if (remain > 0 && this.shield > 0) {
      const absorbed = Math.min(this.shield, remain);
      this.shield -= absorbed;
      remain -= absorbed;
    }

    const before = this.hp;
    if (remain > 0) this.hp = Math.max(0, this.hp - remain);
    result.taken = before - this.hp;
    this.invulnUntil = clockSec + IFRAME_SEC;
    result.died = this.hp <= 0;
    return result;
  }

  heal(amount: number): void {
    if (amount <= 0) return;
    this.hp = Math.min(this.maxHp, this.hp + amount);
  }

  addShield(amount: number): void {
    if (amount <= 0) return;
    const cap = this.shieldMax > 0 ? this.shieldMax : Number.POSITIVE_INFINITY;
    this.shield = Math.min(cap, this.shield + amount);
  }

  // ============================================================
  // 等级 / 经验 / 属性重算
  // ============================================================

  /** 加经验并处理升级；返回是否升级 */
  gainExp(amount: number): boolean {
    if (amount <= 0) return false;
    if (this.level >= MAX_LEVEL) {
      this.exp = 0;
      return false;
    }

    this.exp += amount * this.stats.expMult;
    let leveled = false;
    while (this.level < MAX_LEVEL) {
      const need = LEVEL_UP_EXP[this.level - 1] ?? 0;
      if (need <= 0 || this.exp < need) break;
      this.exp -= need;
      this.level += 1;
      leveled = true;
    }
    if (this.level >= MAX_LEVEL) this.exp = 0;
    if (leveled) this.recomputeStats();
    return leveled;
  }

  /**
   * 被动变更/升级后重算 stats 与 maxHp/maxResource。
   * 统一按「基础 + 等级加成 + 被动累加」一次性计算，不做增量累加。
   * maxHp/maxResource 增加时补差值（不改变当前生命比例）。
   */
  recomputeStats(): void {
    const levelIdx = clamp(this.level, 1, MAX_LEVEL) - 1;

    let maxHpAdd = 0;
    let speedPct = 0;
    let damagePct = 0;
    let cooldownPct = 0;
    let pickupRangePct = 0;
    let resourceRegenPct = 0;
    let maxResourceAdd = 0;
    let critChance = 0;
    let lifeStealPct = 0;
    let slowResistPct = 0;
    let stinkyDamagePct = 0;
    let hardPoopChance = 0;
    let fogSizePct = 0;
    let expPct = 0;
    let shieldEvery = 0;
    let shieldAmount = 0;
    let shieldMax = 0;

    for (const passive of this.passives) {
      const m = passive.modifiers;
      if (m.maxHp !== undefined) maxHpAdd += m.maxHp;
      if (m.speedPct !== undefined) speedPct += m.speedPct;
      if (m.damagePct !== undefined) damagePct += m.damagePct;
      if (m.cooldownPct !== undefined) cooldownPct += m.cooldownPct;
      if (m.pickupRangePct !== undefined) pickupRangePct += m.pickupRangePct;
      if (m.resourceRegenPct !== undefined) resourceRegenPct += m.resourceRegenPct;
      if (m.maxResource !== undefined) maxResourceAdd += m.maxResource;
      if (m.critChance !== undefined) critChance += m.critChance;
      if (m.lifeStealPct !== undefined) lifeStealPct += m.lifeStealPct;
      if (m.slowResistPct !== undefined) slowResistPct += m.slowResistPct;
      if (m.stinkyDamagePct !== undefined) stinkyDamagePct += m.stinkyDamagePct;
      if (m.hardPoopChance !== undefined) hardPoopChance += m.hardPoopChance;
      if (m.fogSizePct !== undefined) fogSizePct += m.fogSizePct;
      if (m.expPct !== undefined) expPct += m.expPct;
      // 护盾被动取最高档（不叠加），重复获取刷新回充计时
      if (m.shield && m.shield.max > shieldMax) {
        shieldMax = m.shield.max;
        shieldEvery = m.shield.every;
        shieldAmount = m.shield.amount;
      }
    }

    if (shieldMax !== this.shieldMax || shieldEvery !== this.shieldEvery) {
      this.shieldTimer = 0;
    }
    this.shieldMax = shieldMax;
    this.shieldEvery = shieldEvery;
    this.shieldAmount = shieldAmount;
    if (this.shieldMax > 0) this.shield = Math.min(this.shield, this.shieldMax);

    const s = this.stats;
    const prevMaxHp = this.maxHp;
    const prevMaxResource = this.maxResource;

    s.maxHp = Math.max(1, this.cfg.maxHp + LEVEL_BONUS.maxHp * levelIdx + maxHpAdd);
    s.speed = Math.max(1, this.cfg.speed * (1 + LEVEL_BONUS.speedPct * levelIdx + speedPct));
    s.damageMult = 1 + LEVEL_BONUS.damagePct * levelIdx + damagePct;
    s.cooldownMult = clamp(1 + cooldownPct, MIN_COOLDOWN_MULT, 1);
    s.pickupRange = PLAYER_BASE.pickupRange * (1 + pickupRangePct);
    s.resourceRegenMult = 1 + resourceRegenPct;
    s.maxResourceBonus = maxResourceAdd;
    s.critChance = clamp(critChance, 0, 1);
    s.lifeStealPct = clamp(lifeStealPct, 0, 1);
    s.slowResistPct = clamp(slowResistPct, 0, MAX_SLOW_RESIST);
    s.stinkyDamageMult = 1 + stinkyDamagePct;
    s.hardPoopChance = clamp(hardPoopChance, 0, 1);
    s.fogSizeMult = 1 + fogSizePct;
    s.expMult = 1 + expPct;

    this.maxHp = s.maxHp;
    if (this.maxHp > prevMaxHp) this.hp += this.maxHp - prevMaxHp;
    this.hp = clamp(this.hp, 0, this.maxHp);

    this.maxResource = Math.max(0, this.cfg.maxResource + s.maxResourceBonus);
    if (this.maxResource > prevMaxResource) this.resource += this.maxResource - prevMaxResource;
    this.resource = clamp(this.resource, 0, this.maxResource);
  }

  // ============================================================
  // 冲刺 / 资源 / 减速
  // ============================================================

  /** 开始冲刺：覆盖移动，invulnMs>0 时给无敌 */
  startDash(angle: number, distance: number, durationMs: number, invulnMs: number): void {
    const clock = this.gs.clockSec;
    const durationSec = Math.max(0.016, durationMs / 1000);
    const speed = distance / durationSec;
    this.dashUntil = clock + durationSec;
    this.dashVelX = Math.cos(angle) * speed;
    this.dashVelY = Math.sin(angle) * speed;
    this.facing = angle;
    this.setFlipX(Math.cos(angle) < 0);
    if (invulnMs > 0) {
      this.invulnUntil = Math.max(this.invulnUntil, clock + invulnMs / 1000);
    }
  }

  /** 资源型技能每帧消耗（隐身等），不足返回 false */
  drainResource(amount: number, clockSec: number): boolean {
    if (amount <= 0) return true;
    if (this.resource < amount) return false;
    this.resource -= amount;
    this.lastActionAt = clockSec;
    return true;
  }

  /** 玩家减速（受 slowResistPct 降低）；由 CombatSystem 在接触马桶怪时调用 */
  applySlow(pct: number, ms: number, clockSec: number): void {
    if (pct <= 0 || ms <= 0) return;
    const effective = pct * (1 - clamp(this.stats.slowResistPct, 0, MAX_SLOW_RESIST));
    if (effective <= 0) return;
    const until = clockSec + ms / 1000;
    if (clockSec < this.slowUntil) {
      this.slowPct = Math.max(this.slowPct, effective);
      this.slowUntil = Math.max(this.slowUntil, until);
    } else {
      this.slowPct = effective;
      this.slowUntil = until;
    }
  }

  // ============================================================
  // 内部
  // ============================================================

  /** 是否处于任意 stinky 区域（GameScene.isPlayerInStinkyFog；缺失时安全降级） */
  private isInStinkyFog(): boolean {
    const gs = this.gs;
    return typeof gs.isPlayerInStinkyFog === 'function' ? gs.isPlayerInStinkyFog() : false;
  }
}
