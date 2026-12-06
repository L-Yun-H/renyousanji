// ============================================================
// 18 个被动物品（12 通用 + 6 角色限定）
// 数值来源：docs/04-数据配置.md 第 5 节（逐字照抄）
// 被动 tags 仅用于展示与筛选，不施加到攻击。
// 纯数据模块：不依赖 Phaser、无副作用。
// ============================================================

import type { CharacterId, PassiveConfig } from '../types';

/**
 * 12 个通用被动。
 * 同名被动可重复获取并叠加属性；shield 取最大值（不叠加），重复时刷新回充计时。
 */
export const COMMON_PASSIVES: PassiveConfig[] = [
  {
    id: 'pass_sneakers',
    name: '跑鞋',
    icon: '鞋',
    owner: 'common',
    tags: [],
    description: '移动速度 +8%。',
    modifiers: { speedPct: 0.08 },
  },
  {
    id: 'pass_ironstomach',
    name: '铁胃',
    icon: '胃',
    owner: 'common',
    tags: [],
    description: '生命上限 +20。',
    modifiers: { maxHp: 20 },
  },
  {
    id: 'pass_stopwatch',
    name: '秒表',
    icon: '表',
    owner: 'common',
    tags: [],
    description: '技能冷却 -8%。',
    modifiers: { cooldownPct: -0.08 },
  },
  {
    id: 'pass_magnet',
    name: '磁铁',
    icon: '磁',
    owner: 'common',
    tags: [],
    description: '拾取范围 +30%。',
    modifiers: { pickupRangePct: 0.3 },
  },
  {
    id: 'pass_chili',
    name: '辣椒',
    icon: '辣',
    owner: 'common',
    tags: ['fire'],
    description: '造成的伤害 +10%。',
    modifiers: { damagePct: 0.1 },
  },
  {
    id: 'pass_straw',
    name: '吸管',
    icon: '吸',
    owner: 'common',
    tags: [],
    description: '资源回复 +15%。',
    modifiers: { resourceRegenPct: 0.15 },
  },
  {
    id: 'pass_shield',
    name: '护盾片',
    icon: '盾',
    owner: 'common',
    tags: [],
    description: '每 10s 获得 5 点护盾（上限 20）。',
    modifiers: { shield: { every: 10, amount: 5, max: 20 } },
  },
  {
    id: 'pass_candy',
    name: '经验糖',
    icon: '糖',
    owner: 'common',
    tags: [],
    description: '获得经验 +15%。',
    modifiers: { expPct: 0.15 },
  },
  {
    id: 'pass_tooth',
    name: '暴击牙',
    icon: '牙',
    owner: 'common',
    tags: [],
    description: '暴击率 +5%。',
    modifiers: { critChance: 0.05 },
  },
  {
    id: 'pass_leech',
    name: '吸血虫',
    icon: '虫',
    owner: 'common',
    tags: [],
    description: '造成伤害的 3% 转化为生命。',
    modifiers: { lifeStealPct: 0.03 },
  },
  {
    id: 'pass_lube',
    name: '润滑剂',
    icon: '滑',
    owner: 'common',
    tags: [],
    description: '减速抗性 +30%。',
    modifiers: { slowResistPct: 0.3 },
  },
  {
    id: 'pass_egg',
    name: '臭鸡蛋',
    icon: '蛋',
    owner: 'common',
    tags: ['stinky'],
    description: '臭气标签伤害 +15%。',
    modifiers: { stinkyDamagePct: 0.15 },
  },
];

/** 6 个角色限定被动，每角色 2 个。 */
const POOP_PASSIVES: PassiveConfig[] = [
  {
    id: 'pass_kaisailu',
    name: '开塞露',
    icon: '露',
    owner: 'poop',
    tags: [],
    description: '资源回复 +30%，移动速度 +5%。',
    modifiers: { resourceRegenPct: 0.3, speedPct: 0.05 },
  },
  {
    id: 'pass_fiber',
    name: '纤维棒',
    icon: '纤',
    owner: 'poop',
    tags: [],
    description: '硬便触发概率 +15%。',
    modifiers: { hardPoopChance: 0.15 },
  },
];

const PEE_PASSIVES: PassiveConfig[] = [
  {
    id: 'pass_diuretic',
    name: '利尿剂',
    icon: '尿',
    owner: 'pee',
    tags: [],
    description: '资源上限 +20，资源回复 +20%。',
    modifiers: { maxResource: 20, resourceRegenPct: 0.2 },
  },
  {
    id: 'pass_salty',
    name: '咸零食',
    icon: '咸',
    owner: 'pee',
    tags: [],
    description: '技能资源消耗 -15%。',
    modifiers: { resourceCostPct: -0.15 },
  },
];

const FART_PASSIVES: PassiveConfig[] = [
  {
    id: 'pass_soy',
    name: '黄豆',
    icon: '豆',
    owner: 'fart',
    tags: ['stinky'],
    description: '屁雾范围 +20%，资源回复 +15%。',
    modifiers: { fogSizePct: 0.2, resourceRegenPct: 0.15 },
  },
  {
    id: 'pass_soda',
    name: '碳酸饮料',
    icon: '汽',
    owner: 'fart',
    tags: [],
    description: '资源上限 +20，造成的伤害 +8%。',
    modifiers: { maxResource: 20, damagePct: 0.08 },
  },
];

/** 角色限定被动，按角色索引（每角色 2 个）。 */
export const CHARACTER_PASSIVES: Record<CharacterId, PassiveConfig[]> = {
  poop: POOP_PASSIVES,
  pee: PEE_PASSIVES,
  fart: FART_PASSIVES,
};

/** 全部 18 个被动，按 id 索引。 */
export const PASSIVES: Record<string, PassiveConfig> = [
  ...COMMON_PASSIVES,
  ...POOP_PASSIVES,
  ...PEE_PASSIVES,
  ...FART_PASSIVES,
].reduce<Record<string, PassiveConfig>>((acc, item) => {
  acc[item.id] = item;
  return acc;
}, {});

/**
 * 掉落池：12 个通用 + 本角色 2 个限定被动。
 * @param characterId 当前角色
 * @returns 该角色的被动候选列表（不修改内部数组）
 */
export function getPassivePool(characterId: CharacterId): PassiveConfig[] {
  return [...COMMON_PASSIVES, ...(CHARACTER_PASSIVES[characterId] ?? [])];
}
