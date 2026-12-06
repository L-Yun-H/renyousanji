// ============================================================
// 7 种标签反应配置
// 数值来源：docs/04-数据配置.md 第 6 节（逐字照抄）
// 触发规则：敌人身上已有标签 A，新施加标签 B 且 findReaction(A,B) 命中 → 立即触发；
//           每只敌人每个反应冷却 balance.REACTION_COOLDOWN_MS（600ms）。
// 纯数据模块：不依赖 Phaser、无副作用。
// ============================================================

import type { ReactionConfig, Tag } from '../types';

/**
 * 全部标签反应。
 * pair 为无序组合，findReaction 双向匹配。
 */
export const REACTIONS: ReactionConfig[] = [
  {
    id: 'rx_fire_flammable',
    pair: ['flammable', 'fire'],
    name: '爆炸',
    radius: 100,
    damage: 20,
    knockback: 200,
    color: 0xff7043,
  },
  {
    id: 'rx_wet_electric',
    pair: ['wet', 'electric'],
    name: '电击',
    radius: 120,
    damage: 8,
    stunMs: 500,
    color: 0x4fc3f7,
  },
  {
    id: 'rx_wet_fire',
    pair: ['wet', 'fire'],
    name: '蒸汽',
    radius: 100,
    damage: 5,
    stunMs: 1000,
    color: 0xb0bec5,
  },
  {
    id: 'rx_sticky_fire',
    pair: ['sticky', 'fire'],
    name: '干硬',
    radius: 70,
    damage: 8,
    rootMs: 500,
    color: 0x8d6e63,
  },
  {
    id: 'rx_stinky_fire',
    pair: ['stinky', 'fire'],
    name: '沼气爆炸',
    radius: 140,
    damage: 35,
    knockback: 150,
    color: 0x9ccc65,
  },
  {
    id: 'rx_sticky_wet',
    pair: ['sticky', 'wet'],
    name: '稀释',
    radius: 100,
    slowPct: 0.5,
    slowMs: 2500,
    color: 0x90a4ae,
  },
  {
    id: 'rx_stinky_sticky',
    pair: ['stinky', 'sticky'],
    name: '沼气淤泥',
    radius: 80,
    poisonDps: 4,
    poisonMs: 3000,
    color: 0x7cb342,
  },
];

/**
 * 查标签反应（无序匹配）。
 * @param a 敌人身上已有标签
 * @param b 新施加标签
 * @returns 命中的反应配置；无组合返回 undefined（不抛异常）
 */
export function findReaction(a: Tag, b: Tag): ReactionConfig | undefined {
  return REACTIONS.find(
    (rx) => (rx.pair[0] === a && rx.pair[1] === b) || (rx.pair[0] === b && rx.pair[1] === a),
  );
}
