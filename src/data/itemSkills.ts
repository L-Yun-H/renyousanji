// ============================================================
// 4 个道具技能配置
// 数值来源：docs/04-数据配置.md 第 4 节（逐字照抄）
// 与主动技能同一套 castMode/aim 解析规则；次数型，用完清槽。
// 纯数据模块：不依赖 Phaser、无副作用。
// ============================================================

import type { ItemSkillConfig } from '../types';

/**
 * 全部道具技能，按 id 索引。
 * 注意：is_gourd 的标签随角色变化（poop=sticky / pee=wet / fart=stinky），
 * 由 itemSkillBehaviors 按 player.charId 分支施加，故配置 tags 留空；
 * 其余 tags 与 docs/04 表一致。
 */
export const ITEM_SKILLS: Record<string, ItemSkillConfig> = {
  is_gourd: {
    id: 'is_gourd',
    name: '我爱罗的葫芦',
    icon: '葫',
    charges: 3,
    cooldown: 8,
    castMode: 'targeted',
    aim: 'target',
    range: 550,
    tags: [],
    description: '点击锁定目标定身 2s；变体：大便 → 目标脚下污渍；滋尿 → 水洼；臭屁 → 屁雾（标签随角色）。',
    params: { rootMs: 2000, radius: 70 },
  },
  is_lighter: {
    id: 'is_lighter',
    name: '打火机',
    icon: '火',
    charges: 3,
    cooldown: 8,
    castMode: 'drag',
    aim: 'point',
    range: 450,
    tags: ['fire'],
    description: '拖选落点点燃区域 2s；范围内有自身标签区域（poop=sticky / pee=wet / fart=stinky）时触发额外爆炸/蒸汽/沼气。',
    params: {
      radius: 120,
      durationMs: 2000,
      tickMs: 400,
      damagePerTick: 6,
      comboRadius: 140,
      comboDamage: 25,
      comboStunMs: 600,
    },
  },
  is_battery: {
    id: 'is_battery',
    name: '电池',
    icon: '电',
    charges: 3,
    cooldown: 8,
    castMode: 'drag',
    aim: 'direction',
    tags: ['electric'],
    description: '拖出方向，电击前方区域 15 伤 + 0.4s 眩晕；附近有 wet 区域时强化。',
    params: {
      range: 320,
      radius: 110,
      damage: 15,
      stunMs: 400,
      comboRadius: 150,
      comboDamage: 20,
      comboStunMs: 600,
    },
  },
  is_trap: {
    id: 'is_trap',
    name: '捕兽夹',
    icon: '夹',
    charges: 3,
    cooldown: 6,
    castMode: 'tap',
    aim: 'none',
    tags: [],
    description: '点击脚下放夹，1s 装填；敌人靠近定身 1.5s + 20 伤；30s 自毁。',
    params: { armMs: 1000, triggerRadius: 45, rootMs: 1500, damage: 20, lifeMs: 30000 },
  },
};

/** 道具技能固定顺序列表（葫芦 → 打火机 → 电池 → 捕兽夹）。 */
export const ITEM_SKILL_LIST: ItemSkillConfig[] = [
  ITEM_SKILLS.is_gourd,
  ITEM_SKILLS.is_lighter,
  ITEM_SKILLS.is_battery,
  ITEM_SKILLS.is_trap,
];
