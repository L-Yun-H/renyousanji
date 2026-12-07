import type { PlayerStats, Tag } from '../types';

/** 单局时长（秒） */
export const RUN_SECONDS = 180;

/** 升级所需经验：索引 0 = Lv1→Lv2，索引 8 = Lv9→Lv10 */
export const LEVEL_UP_EXP = [12, 18, 26, 36, 48, 62, 78, 96, 116] as const;

export const MAX_LEVEL = 10;

/** 每级自动加成（在 recomputeStats 中统一计算，不累加） */
export const LEVEL_BONUS = { maxHp: 5, damagePct: 0.02, speedPct: 0.01 } as const;

export const PLAYER_IFRAME_MS = 500;
export const BASE_PICKUP_RANGE = 60;
export const MAGNET_RADIUS = 140;
export const CRIT_MULTIPLIER = 1.5;
export const PASSIVE_FULL_EXP = 15;
export const SKILL_PICKUP_SPLIT = 0.7;
export const REACTION_COOLDOWN_MS = 600;

/** 数量上限 */
export const CAPS = {
  enemies: 80,
  projectiles: 120,
  areaEffects: 30,
  pickups: 60,
  texts: 40,
} as const;

/** 精英倍率 */
export const ELITE = { hp: 2.2, damage: 1.4, speed: 1.1, exp: 2.5, scale: 1.25 } as const;

/** 掉落概率 */
export const DROP = {
  normalExp: 1,
  normalBigExpChance: 0.15,
  normalActiveSkillChance: 0.06,
  normalItemSkillChance: 0.04,
  normalPassiveChance: 0.08,
  normalResourceChance: 0.05,
  eliteBigExpChance: 0.25,
  eliteActiveSkillChance: 0.15,
  eliteItemSkillChance: 0.15,
  elitePassiveChance: 0.2,
  eliteResourceChance: 0.1,
  bossExp: 300,
  bossPassiveChance: 0.25,
  resourceOrbValue: 25,
} as const;

/** 计分公式 */
export const SCORE = { perSecond: 100, perKill: 20, perDamage: 0.1, perSkill: 50 } as const;

/** 标签默认持续（秒） */
export const TAG_DURATION: Record<Tag, number> = {
  sticky: 4,
  wet: 5,
  stinky: 5,
  flammable: 60,
  fire: 1.5,
  electric: 1.5,
  explosive: 1.5,
};

/** 拾取 */
export const PICKUP = {
  magnetRadius: MAGNET_RADIUS,
  baseRange: BASE_PICKUP_RANGE,
  maxDropLifeSec: 0,
} as const;

/** 玩家基础属性（角色配置会在创建时覆盖 maxHp/speed） */
export const PLAYER_BASE: PlayerStats = {
  maxHp: 100,
  speed: 180,
  damageMult: 1,
  cooldownMult: 1,
  pickupRange: BASE_PICKUP_RANGE,
  resourceRegenMult: 1,
  maxResourceBonus: 0,
  critChance: 0,
  lifeStealPct: 0,
  slowResistPct: 0,
  stinkyDamageMult: 1,
  hardPoopChance: 0,
  fogSizeMult: 1,
  expMult: 1,
};

/** 技能释放解析默认值 */
export const CAST = {
  defaultRange: 600,
  forwardPoint: 240,
  defaultRatio: 0.6,
  minRatio: 0.15,
  defaultChargeMinMs: 120,
  defaultChargeMaxMs: 1200,
  minPointDistance: 80,
} as const;

/** 敌人刷新 */
export const SPAWN = {
  minRadius: 520,
  extraRadius: 80,
} as const;

/** HUD 推送间隔（毫秒） */
export const HUD_INTERVAL_MS = 100;
