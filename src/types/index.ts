// ============================================================
// 《人有三急》全局类型契约 —— 唯一类型来源
// 不依赖 src 内其他模块，避免运行时循环依赖。
// 契约文档：docs/03-接口契约.md
// ============================================================

// ---------- 基础 ----------
export type CharacterId = 'poop' | 'pee' | 'fart';
export type Tag = 'sticky' | 'wet' | 'stinky' | 'flammable' | 'fire' | 'electric' | 'explosive';
export type SkillCostType = 'charges' | 'resource';
export type PickupKind = 'activeSkill' | 'itemSkill' | 'passive' | 'exp' | 'resource';
export type EnemyKind = 'fly' | 'germ' | 'mite' | 'roach' | 'toilet' | 'boss';
export type CastMode = 'targeted' | 'tap' | 'drag' | 'hold';
export type AimType = 'none' | 'forward' | 'direction' | 'point' | 'target';
export type SceneState = 'playing' | 'over';
export type AreaKind = 'soft' | 'stain' | 'puddle' | 'fog' | 'fire' | 'steam' | 'storm' | 'slick' | 'telegraph';

/** 投射物追踪目标所需的最小结构（Enemy 结构上满足） */
export interface EnemyLike {
  x: number;
  y: number;
  active: boolean;
}

/** UI → Game 的释放意图（由按钮点击/拖拽/蓄力产生） */
export interface CastAim {
  angle?: number;   // 弧度，拖拽方向；0 = 右
  ratio?: number;   // 0–1，落点距离比例（拖拽距离 / 最大拖拽距离）
  charge?: number;  // 0–1，长按蓄力比例
}

// ---------- 角色与普攻 ----------
export interface BasicAttackConfig {
  kind: 'lob' | 'stream' | 'fog';
  interval: number;          // 秒
  range: number;
  damage: number;
  resourceCost: number;      // 每次消耗
  projectileSpeed: number;
  tags: Tag[];
  pierce: number;
  areaRadius?: number;       // fog 类普攻生成的区域半径
}

export interface CharacterConfig {
  id: CharacterId;
  name: string;
  title: string;
  color: number;
  colorCss: string;
  maxHp: number;
  speed: number;
  resourceName: string;
  maxResource: number;
  resourceRegen: number;     // 每秒
  regenDelay: number;        // 秒，最后一次消耗后的延迟
  basicAttack: BasicAttackConfig;
}

// ---------- 技能 ----------
export interface SkillConfig {
  id: string;
  name: string;
  owner: CharacterId;
  icon: string;              // 1–2 个汉字
  costType: SkillCostType;
  charges?: number;          // costType==='charges' 时必填
  resourceCost?: number;
  hpCost?: number;
  cooldown: number;          // 秒
  castMode: CastMode;        // 释放方式：指向/点击/拖拽/长按
  aim: AimType;              // 瞄准类型
  range?: number;            // 指向/落点最大距离（px），默认 600
  chargeMinMs?: number;      // hold：最短蓄力，默认 120
  chargeMaxMs?: number;      // hold：最长蓄力，默认 1200
  tags: Tag[];
  description: string;
  params?: Record<string, number>;
}

export interface ItemSkillConfig {
  id: string;
  name: string;
  icon: string;
  charges: number;
  cooldown: number;
  castMode: CastMode;
  aim: AimType;
  range?: number;
  chargeMinMs?: number;
  chargeMaxMs?: number;
  tags: Tag[];
  description: string;
  params?: Record<string, number>;
}

export interface PassiveModifiers {
  maxHp?: number;
  speedPct?: number;
  damagePct?: number;
  cooldownPct?: number;        // 负数 = 冷却缩短
  pickupRangePct?: number;
  resourceRegenPct?: number;
  maxResource?: number;
  resourceCostPct?: number;    // 负数 = 省资源
  critChance?: number;
  lifeStealPct?: number;
  slowResistPct?: number;
  stinkyDamagePct?: number;
  hardPoopChance?: number;
  fogSizePct?: number;
  expPct?: number;
  shield?: { every: number; amount: number; max: number };
}

export interface PassiveConfig {
  id: string;
  name: string;
  icon: string;
  owner: CharacterId | 'common';
  tags: Tag[];
  description: string;
  modifiers: PassiveModifiers;
}

// ---------- 怪物与波次 ----------
export interface EnemyConfig {
  kind: EnemyKind;
  name: string;
  hp: number;
  speed: number;
  damage: number;
  radius: number;
  exp: number;
  contactCooldown: number;
  ai: 'chase' | 'dash' | 'boss';
  intrinsicTags?: Tag[];
  boss?: boolean;
  splitInto?: { kind: EnemyKind; count: number };
  dash?: { every: number; windup: number; duration: number; speedMult: number };
  bossSkills?: {
    summonEvery: number;
    summonCount: number;
    chargeEvery: number;
    chargeWindup: number;
    chargeDuration: number;
    chargeSpeedMult: number;
  };
  slowOnContact?: { pct: number; ms: number };
}

export interface WaveConfig {
  t: number;
  interval: number;
  cap: number;
  pool: EnemyKind[];
  eliteChance: number;
  boss?: boolean;
}

// ---------- 标签反应 ----------
export interface ReactionConfig {
  id: string;
  pair: [Tag, Tag];
  name: string;
  radius: number;
  damage?: number;
  stunMs?: number;
  rootMs?: number;
  slowPct?: number;
  slowMs?: number;
  poisonDps?: number;
  poisonMs?: number;
  knockback?: number;
  color: number;
}

// ---------- 运行时 ----------
export interface PlayerStats {
  maxHp: number;
  speed: number;
  damageMult: number;
  cooldownMult: number;
  pickupRange: number;
  resourceRegenMult: number;
  maxResourceBonus: number;
  critChance: number;
  lifeStealPct: number;
  slowResistPct: number;
  stinkyDamageMult: number;
  hardPoopChance: number;
  fogSizeMult: number;
  expMult: number;
}

export interface SkillRuntime {
  skillId: string;
  chargesLeft: number | null;    // null = 资源型
  cooldownUntil: number;         // clockSec
}

export interface ItemSkillRuntime {
  skillId: string;
  chargesLeft: number;
  cooldownUntil: number;
}

// ---------- 投射物 / 区域效果 ----------
export interface ProjectileSpec {
  x: number;
  y: number;
  angle?: number;
  target?: EnemyLike | null;
  speed: number;
  damage: number;
  texture: string;
  scale?: number;
  tint?: number;
  radius?: number;               // 命中判定半径，默认 10
  lifeMs?: number;               // 默认 2000
  pierce?: number;               // 额外穿透次数，默认 0
  tags?: Tag[];
  knockback?: number;
  homing?: { turnRate: number; target: EnemyLike };
  onHitArea?: { radius: number; damage: number; tags?: Tag[]; knockback?: number };
  onHitSpawnArea?: AreaSpec;
  onExpireSpawnArea?: AreaSpec;
}

export interface AreaSpec {
  x: number;
  y: number;
  radius: number;
  durationMs: number;
  tickIntervalMs?: number;       // 默认 500
  damagePerTick?: number;
  tags?: Tag[];
  slowPct?: number;              // 0–1
  rootMs?: number;               // 每次 tick 施加定身
  stunMs?: number;
  poisonDps?: number;
  poisonMs?: number;
  color?: number;
  alpha?: number;
  texture?: AreaKind;
  followPlayer?: boolean;
  sourceSkill?: string;
  kind?: AreaKind;
}

export interface DamageOptions {
  tags?: Tag[];
  knockback?: number;
  sourceX?: number;
  sourceY?: number;
  canCrit?: boolean;
  stinkyBonus?: boolean;
}

// ---------- UI / 事件 ----------
export interface SkillSlotView {
  index: number;
  skillId: string;
  name: string;
  icon: string;
  tags: Tag[];
  costText: string;
  chargesLeft: number | null;
  cooldownLeft: number;
  cooldownTotal: number;
  removable: boolean;
  castMode: CastMode;
  aim: AimType;
  range: number;
  chargeMaxMs: number;
  /** 本次释放实际资源消耗（已含被动减免；持续扣费型为 0） */
  resourceCost: number;
  hpCost: number;
}

export interface ItemSkillSlotView {
  index: number;
  skillId: string;
  name: string;
  icon: string;
  tags: Tag[];
  costText: string;
  chargesLeft: number;
  cooldownLeft: number;
  cooldownTotal: number;
  castMode: CastMode;
  aim: AimType;
  range: number;
  chargeMaxMs: number;
  /** 道具技能为次数型，resourceCost/hpCost 恒为 0（保留字段便于 UI 统一） */
  resourceCost: number;
  hpCost: number;
}

export interface PassiveView {
  id: string;
  name: string;
  icon: string;
  description: string;
  tags: Tag[];
}

export interface HudState {
  characterId: CharacterId;
  /** 玩家在屏幕上的实际位置（瞄准指示器/方向基准；相机跟随时为 DESIGN_WIDTH/2, 360） */
  playerScreenX: number;
  playerScreenY: number;
  hp: number;
  maxHp: number;
  shield: number;
  resource: number;
  maxResource: number;
  resourceName: string;
  resourceColor: number;
  level: number;
  exp: number;
  expNext: number;
  remaining: number;
  kills: number;
  active: SkillSlotView[];
  itemSkills: ItemSkillSlotView[];
  passives: PassiveView[];
}

export interface PickupEntry {
  kind: 'activeSkill' | 'itemSkill';
  id: string;
  name: string;
  icon: string;
  description: string;
  tags: Tag[];
  costText: string;
}

export interface RunStats {
  characterId: CharacterId;
  win: boolean;
  timeSurvived: number;
  kills: number;
  damageDealt: number;
  skillsPicked: number;
  level: number;
  score: number;
  bestScore: number;
  isNewBest: boolean;
}

/** 事件表：Game ↔ UI 唯一通信契约 */
export interface GameEventMap {
  // Game -> UI
  'hud:update': HudState;
  'pickup:full': { entry: PickupEntry; slots: SkillSlotView[] | ItemSkillSlotView[] };
  'pickup:resolved': { replaced: boolean };
  'game:paused': { reason: 'user' | 'pickup' };
  'game:resumed': Record<string, never>;
  'game:over': RunStats;
  'toast': { text: string; color?: string };
  // UI -> Game
  'cmd:move': { x: number; y: number };
  'cmd:castSkill': { index: number; aim?: CastAim };
  'cmd:castItemSkill': { index: number; aim?: CastAim };
  'cmd:removeSkill': { index: number };
  'cmd:replace': { index: number };
  'cmd:discard': Record<string, never>;
  'cmd:pause': Record<string, never>;
  'cmd:resume': Record<string, never>;
  'cmd:restart': Record<string, never>;
  'cmd:quit': Record<string, never>;
}
