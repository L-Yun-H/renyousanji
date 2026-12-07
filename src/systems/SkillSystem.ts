// ============================================================
// SkillSystem —— 4 个主动技能槽 + 2 个道具技能槽
// 职责：槽位管理、释放意图解析（docs/03 6.3）、消耗/次数/冷却结算、
//       替换/移除、UI 槽位视图导出。
// 契约：docs/03 第 4.10 节。GameScene 只允许 type-only 导入；
//       行为通过 data/skillBehaviors、data/itemSkillBehaviors 注册表调用。
// ============================================================

import type { GameScene } from '../scenes/GameScene';
import type { Enemy } from '../entities/Enemy';
import type {
  AimType,
  CastAim,
  CastMode,
  ItemSkillConfig,
  ItemSkillRuntime,
  ItemSkillSlotView,
  SkillConfig,
  SkillRuntime,
  SkillSlotView,
} from '../types';
import { CAST } from '../data/balance';
import { getSkill } from '../data/skills';
import { ITEM_SKILLS } from '../data/itemSkills';
import { SKILL_BEHAVIORS, type SkillCastContext } from '../data/skillBehaviors';
import { ITEM_SKILL_BEHAVIORS, type ItemSkillCastContext } from '../data/itemSkillBehaviors';
import { clamp } from '../utils/MathUtils';

/** 主动技能槽位数量（docs/03 4.10） */
const ACTIVE_SLOT_COUNT = 4;
/** 道具技能槽位数量（docs/03 4.10） */
const ITEM_SLOT_COUNT = 2;
/** docs/03 6.3：drag/hold + point 的 range 缺省值（targeted 缺省 600 见 balance.CAST） */
const DEFAULT_POINT_RANGE = 400;

/** 释放解析结果（SkillCastContext 的位置/角度部分） */
interface ResolvedAim {
  x: number;
  y: number;
  angle: number;
  charge: number;
  target: Enemy | null;
}

/** 释放解析只需技能配置中的这三个字段（主动/道具技能通用） */
type CastSource = Pick<SkillConfig, 'castMode' | 'aim' | 'range'>;

/**
 * 技能系统：管理 4 主动槽 + 2 道具槽的完整生命周期。
 * 所有方法失败返回 false/null/0，不抛异常。
 */
export class SkillSystem {
  activeSlots: (SkillRuntime | null)[] = new Array(ACTIVE_SLOT_COUNT).fill(null);
  itemSlots: (ItemSkillRuntime | null)[] = new Array(ITEM_SLOT_COUNT).fill(null);

  private scene: GameScene;
  /** 同一帧同一槽位只结算一次（docs/03 4.10 补充约定） */
  private lastCastFrame: number[] = new Array(ACTIVE_SLOT_COUNT).fill(-1);
  private lastCastItemFrame: number[] = new Array(ITEM_SLOT_COUNT).fill(-1);
  /** 缺行为只 warn 一次，避免每帧刷屏 */
  private warnedBehaviors = new Set<string>();

  constructor(scene: GameScene) {
    this.scene = scene;
  }

  // ============================================================
  // 槽位查询 / 写入
  // ============================================================

  /** 是否存在空的主动技能槽 */
  hasActiveSpace(): boolean {
    return this.activeSlots.some((slot) => slot === null);
  }

  /** 是否存在空的道具技能槽 */
  hasItemSpace(): boolean {
    return this.itemSlots.some((slot) => slot === null);
  }

  /** 加入主动技能；满槽或 id 非法返回 false */
  addActive(skillId: string): boolean {
    const cfg = getSkill(skillId);
    if (!cfg) {
      console.warn('[SkillSystem] addActive: unknown skill id', skillId);
      return false;
    }
    const index = this.activeSlots.indexOf(null);
    if (index < 0) return false;
    this.activeSlots[index] = this.makeActiveRuntime(cfg);
    this.lastCastFrame[index] = -1;
    return true;
  }

  /** 加入道具技能；满槽或 id 非法返回 false */
  addItem(itemSkillId: string): boolean {
    const cfg = ITEM_SKILLS[itemSkillId];
    if (!cfg) {
      console.warn('[SkillSystem] addItem: unknown item skill id', itemSkillId);
      return false;
    }
    const index = this.itemSlots.indexOf(null);
    if (index < 0) return false;
    this.itemSlots[index] = this.makeItemRuntime(cfg);
    this.lastCastItemFrame[index] = -1;
    return true;
  }

  /** 替换指定主动槽：charges 重置、cooldownUntil = 0（新技能立即可用） */
  replaceActive(index: number, skillId: string): void {
    if (index < 0 || index >= ACTIVE_SLOT_COUNT) return;
    const cfg = getSkill(skillId);
    if (!cfg) {
      console.warn('[SkillSystem] replaceActive: unknown skill id', skillId);
      return;
    }
    this.activeSlots[index] = this.makeActiveRuntime(cfg);
    this.lastCastFrame[index] = -1;
  }

  /** 替换指定道具槽（charges 重置、冷却清零） */
  replaceItem(index: number, itemSkillId: string): void {
    if (index < 0 || index >= ITEM_SLOT_COUNT) return;
    const cfg = ITEM_SKILLS[itemSkillId];
    if (!cfg) {
      console.warn('[SkillSystem] replaceItem: unknown item skill id', itemSkillId);
      return;
    }
    this.itemSlots[index] = this.makeItemRuntime(cfg);
    this.lastCastItemFrame[index] = -1;
  }

  /** 移除资源型主动技能（次数型不可移除）；释放槽位并刷新 HUD */
  removeActive(index: number): void {
    if (index < 0 || index >= ACTIVE_SLOT_COUNT) return;
    const runtime = this.activeSlots[index];
    if (!runtime) return;
    const cfg = getSkill(runtime.skillId);
    if (!cfg) return;
    if (cfg.costType !== 'resource') return; // 仅资源型 removable
    this.activeSlots[index] = null;
    this.lastCastFrame[index] = -1;
    this.scene.emitHud();
  }

  /** 清空全部槽位（重开一局由新建实例覆盖，此方法供契约完整性/调试使用） */
  reset(): void {
    this.activeSlots = new Array(ACTIVE_SLOT_COUNT).fill(null);
    this.itemSlots = new Array(ITEM_SLOT_COUNT).fill(null);
    this.lastCastFrame = new Array(ACTIVE_SLOT_COUNT).fill(-1);
    this.lastCastItemFrame = new Array(ITEM_SLOT_COUNT).fill(-1);
  }

  // ============================================================
  // 释放
  // ============================================================

  /**
   * 释放主动技能。
   * 固定流程见 docs/03 4.10：槽位/状态 → 冷却 → 消耗校验 → 解析意图 →
   * 扣费 → 行为 → 次数/CD → HUD。targeted 无目标失败且不扣费、不进 CD。
   */
  castActive(index: number, aim?: CastAim): boolean {
    const scene = this.scene;
    if (index < 0 || index >= ACTIVE_SLOT_COUNT) return false;
    const runtime = this.activeSlots[index];
    if (!runtime) return false;
    if (scene.state !== 'playing') return false;
    // 满槽替换流程由 GameScene 暂停并弹面板，GameScene 已在命令入口拦截；
    // 此处额外用暂停状态兜底，避免面板期间释放（不读 GameScene 私有字段）。
    if (scene.scene.isPaused()) return false;

    const cfg = getSkill(runtime.skillId);
    if (!cfg) {
      console.warn('[SkillSystem] castActive: skill config missing', runtime.skillId);
      return false;
    }

    const now = scene.clockSec;
    if (now < runtime.cooldownUntil) return false;

    // 同一帧同一槽位只结算一次
    const frame = scene.game.loop.frame;
    if (this.lastCastFrame[index] === frame) return false;

    // 次数型：次数必须 > 0
    if (cfg.costType === 'charges') {
      if (runtime.chargesLeft === null || runtime.chargesLeft <= 0) return false;
    }

    // 资源/血量校验（血量不足不可自杀）
    // 纯持续扣费技能（params.drainPerSec，如 fart_stealth）：首次释放不扣资源，
    // 由行为内部按秒 drain；costText 也显示 `${drainPerSec}/s`。
    const drainPerSec = cfg.costType === 'resource' ? (cfg.params?.drainPerSec ?? 0) : 0;
    const resourceCost = drainPerSec > 0 ? 0 : this.effectiveResourceCost(cfg.resourceCost ?? 0);
    const hpCost = cfg.hpCost ?? 0;
    if (resourceCost > 0 && scene.player.resource < resourceCost) return false;
    if (hpCost > 0 && scene.player.hp <= hpCost) return false;

    // 解析释放意图：targeted 无目标 → 失败（此时尚未扣费）
    const resolved = this.resolveAim(cfg, aim);
    if (!resolved) return false;

    const ctx: SkillCastContext = {
      scene,
      player: scene.player,
      clock: now,
      skill: cfg,
      target: resolved.target,
      aimX: resolved.x,
      aimY: resolved.y,
      aimAngle: resolved.angle,
      charge: resolved.charge,
    };

    // 扣费（失败则回滚已扣部分后返回）
    let spentResource = 0;
    let spentHp = 0;
    if (resourceCost > 0) {
      if (!scene.consumeResource(resourceCost)) return false;
      spentResource = resourceCost;
    }
    if (hpCost > 0) {
      if (!scene.consumeHp(hpCost)) {
        if (spentResource > 0) scene.addResource(spentResource);
        return false;
      }
      spentHp = hpCost;
    }

    this.lastCastFrame[index] = frame;

    // 行为表缺失 → 视为失败并返还消耗（docs/03 4.10 第 5 步）
    const behavior = SKILL_BEHAVIORS[cfg.id];
    if (!behavior) {
      this.warnMissingBehavior(cfg.id);
      if (spentResource > 0) scene.addResource(spentResource);
      if (spentHp > 0) scene.healPlayer(spentHp);
      return false;
    }

    behavior(ctx);

    // 次数型扣一次，归零清空槽位
    if (cfg.costType === 'charges' && runtime.chargesLeft !== null) {
      runtime.chargesLeft -= 1;
      if (runtime.chargesLeft <= 0) {
        this.activeSlots[index] = null;
        this.lastCastFrame[index] = -1;
      }
    }

    // 冷却（受 player.stats.cooldownMult 修正）
    runtime.cooldownUntil = now + cfg.cooldown * scene.getSkillCooldownMult();

    scene.emitHud();
    return true;
  }

  /**
   * 释放道具技能（次数型，用完清槽）。解析/扣费/冷却规则与主动技能一致。
   */
  castItem(index: number, aim?: CastAim): boolean {
    const scene = this.scene;
    if (index < 0 || index >= ITEM_SLOT_COUNT) return false;
    const runtime = this.itemSlots[index];
    if (!runtime) return false;
    if (scene.state !== 'playing') return false;
    if (scene.scene.isPaused()) return false;

    const cfg = ITEM_SKILLS[runtime.skillId];
    if (!cfg) {
      console.warn('[SkillSystem] castItem: item skill config missing', runtime.skillId);
      return false;
    }

    const now = scene.clockSec;
    if (now < runtime.cooldownUntil) return false;
    if (runtime.chargesLeft <= 0) return false;

    const frame = scene.game.loop.frame;
    if (this.lastCastItemFrame[index] === frame) return false;

    const resolved = this.resolveAim(cfg, aim);
    if (!resolved) return false;

    const ctx: ItemSkillCastContext = {
      scene,
      player: scene.player,
      clock: now,
      skill: cfg,
      target: resolved.target,
      aimX: resolved.x,
      aimY: resolved.y,
      aimAngle: resolved.angle,
      charge: resolved.charge,
    };

    this.lastCastItemFrame[index] = frame;

    const behavior = ITEM_SKILL_BEHAVIORS[cfg.id];
    if (!behavior) {
      this.warnMissingBehavior(cfg.id);
      return false;
    }

    behavior(ctx);

    runtime.chargesLeft -= 1;
    if (runtime.chargesLeft <= 0) {
      this.itemSlots[index] = null;
      this.lastCastItemFrame[index] = -1;
    }
    runtime.cooldownUntil = now + cfg.cooldown * scene.getSkillCooldownMult();

    scene.emitHud();
    return true;
  }

  // ============================================================
  // 视图
  // ============================================================

  /**
   * 主动槽位视图（固定 4 项，空槽用空 skillId 占位，UI 显示「空」）。
   */
  getActiveViews(clockSec: number): SkillSlotView[] {
    const mult = this.scene.getSkillCooldownMult();
    return this.activeSlots.map((runtime, index) => {
      if (!runtime) return emptyActiveView(index);
      const cfg = getSkill(runtime.skillId);
      if (!cfg) return emptyActiveView(index);
      const drainPerSec = cfg.costType === 'resource' ? (cfg.params?.drainPerSec ?? 0) : 0;
      const resourceCost =
        drainPerSec > 0 ? 0 : this.effectiveResourceCost(cfg.resourceCost ?? 0);
      const hpCost = cfg.hpCost ?? 0;
      return {
        index,
        skillId: cfg.id,
        name: cfg.name,
        icon: cfg.icon,
        tags: cfg.tags,
        costText: costText(cfg, runtime.chargesLeft, resourceCost),
        chargesLeft: runtime.chargesLeft,
        cooldownLeft: Math.max(0, runtime.cooldownUntil - clockSec),
        cooldownTotal: cfg.cooldown * mult,
        removable: cfg.costType === 'resource',
        castMode: cfg.castMode,
        aim: cfg.aim,
        range: cfg.range ?? CAST.defaultRange,
        chargeMaxMs: cfg.chargeMaxMs ?? CAST.defaultChargeMaxMs,
        resourceCost,
        hpCost,
      };
    });
  }

  /** 道具槽位视图（固定 2 项，空槽用空 skillId 占位） */
  getItemViews(clockSec: number): ItemSkillSlotView[] {
    const mult = this.scene.getSkillCooldownMult();
    return this.itemSlots.map((runtime, index) => {
      if (!runtime) return emptyItemView(index);
      const cfg = ITEM_SKILLS[runtime.skillId];
      if (!cfg) return emptyItemView(index);
      return {
        index,
        skillId: cfg.id,
        name: cfg.name,
        icon: cfg.icon,
        tags: cfg.tags,
        costText: `${runtime.chargesLeft}次`,
        chargesLeft: runtime.chargesLeft,
        cooldownLeft: Math.max(0, runtime.cooldownUntil - clockSec),
        cooldownTotal: cfg.cooldown * mult,
        castMode: cfg.castMode,
        aim: cfg.aim,
        range: cfg.range ?? CAST.defaultRange,
        chargeMaxMs: cfg.chargeMaxMs ?? CAST.defaultChargeMaxMs,
        resourceCost: 0,
        hpCost: 0,
      };
    });
  }

  // ============================================================
  // 内部
  // ============================================================

  private makeActiveRuntime(cfg: SkillConfig): SkillRuntime {
    return {
      skillId: cfg.id,
      // 次数型取 charges；资源型为 null（docs/03 4.10 补充约定）
      chargesLeft: cfg.costType === 'charges' ? (cfg.charges ?? null) : null,
      cooldownUntil: 0,
    };
  }

  private makeItemRuntime(cfg: ItemSkillConfig): ItemSkillRuntime {
    return { skillId: cfg.id, chargesLeft: cfg.charges, cooldownUntil: 0 };
  }

  /**
   * 解析释放意图为世界坐标/角度/蓄力值（docs/03 6.3）。
   * targeted 无目标返回 null（释放失败、不扣费）。
   */
  private resolveAim(cfg: CastSource, aim?: CastAim): ResolvedAim | null {
    const scene = this.scene;
    const player = scene.player;
    const px = player.x;
    const py = player.y;
    const facing = player.facing;
    const wantedAngle = aim?.angle ?? facing;
    const ratio = clamp(aim?.ratio ?? CAST.defaultRatio, CAST.minRatio, 1);
    const charge = clamp(aim?.charge ?? 0, 0, 1);

    switch (cfg.castMode) {
      case 'targeted': {
        const range = cfg.range ?? CAST.defaultRange;
        const target = scene.nearestEnemy(px, py, range);
        if (!target) return null; // 无目标：失败、不扣费、不进 CD
        return {
          x: target.x,
          y: target.y,
          angle: Math.atan2(target.y - py, target.x - px),
          charge: 0,
          target,
        };
      }
      case 'tap': {
        if (cfg.aim === 'forward') {
          return {
            x: px + Math.cos(facing) * CAST.forwardPoint,
            y: py + Math.sin(facing) * CAST.forwardPoint,
            angle: facing,
            charge: 0,
            target: null,
          };
        }
        // tap + none：作用于自身
        return { x: px, y: py, angle: facing, charge: 0, target: null };
      }
      case 'drag':
      case 'hold':
      default: {
        const isHold = cfg.castMode === 'hold';
        if (cfg.aim === 'point') {
          const distPoint = (cfg.range ?? DEFAULT_POINT_RANGE) * ratio;
          return {
            x: px + Math.cos(wantedAngle) * distPoint,
            y: py + Math.sin(wantedAngle) * distPoint,
            angle: wantedAngle,
            charge: isHold ? charge : 0,
            target: null,
          };
        }
        // drag/hold + direction：方向由行为自行决定距离，aim 取前方 240px
        return {
          x: px + Math.cos(wantedAngle) * CAST.forwardPoint,
          y: py + Math.sin(wantedAngle) * CAST.forwardPoint,
          angle: wantedAngle,
          charge: isHold ? charge : 0,
          target: null,
        };
      }
    }
  }

  /** 资源消耗按被动 resourceCostPct 修正（负数省资源，docs/03 4.10） */
  private effectiveResourceCost(base: number): number {
    if (base <= 0) return 0;
    let pct = 0;
    for (const passive of this.scene.player.passives) {
      pct += passive.modifiers.resourceCostPct ?? 0;
    }
    return Math.max(0, base * (1 + pct));
  }

  private warnMissingBehavior(skillId: string): void {
    if (this.warnedBehaviors.has(skillId)) return;
    this.warnedBehaviors.add(skillId);
    console.warn('[SkillSystem] behavior not registered:', skillId);
  }
}

/** 空主动槽占位视图（UI 显示「空」，docs/05 6.3） */
function emptyActiveView(index: number): SkillSlotView {
  return {
    index,
    skillId: '',
    name: '',
    icon: '',
    tags: [],
    costText: '',
    chargesLeft: null,
    cooldownLeft: 0,
    cooldownTotal: 0,
    removable: false,
    castMode: 'tap' as CastMode,
    aim: 'none' as AimType,
    range: 0,
    chargeMaxMs: 0,
    resourceCost: 0,
    hpCost: 0,
  };
}

/** 空道具槽占位视图 */
function emptyItemView(index: number): ItemSkillSlotView {
  return {
    index,
    skillId: '',
    name: '',
    icon: '',
    tags: [],
    costText: '',
    chargesLeft: 0,
    cooldownLeft: 0,
    cooldownTotal: 0,
    castMode: 'tap' as CastMode,
    aim: 'none' as AimType,
    range: 0,
    chargeMaxMs: 0,
    resourceCost: 0,
    hpCost: 0,
  };
}

/**
 * 费用文本（docs/03 4.10）：次数型 `3次`（有资源消耗时 `3次/20`）；
 * 资源型 `20`；有血量消耗追加 `/血10`（仅有血耗时输出 `血10`）。
 */
function costText(
  cfg: SkillConfig,
  chargesLeft: number | null,
  effectiveResource: number,
): string {
  if (cfg.costType === 'charges') {
    const base = `${chargesLeft ?? cfg.charges ?? 0}次`;
    return effectiveResource > 0 ? `${base}/${effectiveResource}` : base;
  }
  // 纯持续扣费资源型技能：显示每秒消耗
  const drainPerSec = cfg.params?.drainPerSec ?? 0;
  if (drainPerSec > 0) return `${drainPerSec}/s`;
  const parts: string[] = [];
  if (effectiveResource > 0) parts.push(`${effectiveResource}`);
  if ((cfg.hpCost ?? 0) > 0) parts.push(`血${cfg.hpCost}`);
  return parts.length > 0 ? parts.join('/') : '0';
}
