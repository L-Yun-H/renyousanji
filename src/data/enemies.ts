// ============================================================
// 怪物配置（5 普通 + 分裂小怪 mite + 1 Boss）
// 数值来源：docs/04-数据配置.md 第 7 节（逐字照抄）
// 纯数据模块：不依赖 Phaser、无副作用。
// ============================================================

import type { EnemyConfig, EnemyKind } from '../types';

/**
 * 全部敌人配置，key 与 EnemyKind 一一对应。
 * - germ 死亡分裂 2 只 mite；
 * - roach 每 3s 蓄力 0.25s 后冲刺 0.35s（2.2 倍速）；
 * - toilet 接触附加 20% 减速 0.8s（让"减速抗性"被动生效）；
 * - boss 每 5s 召唤 4 只 fly，每 8s 冲锋（0.4s 蓄力 + 0.3s 2 倍速）。
 */
export const ENEMIES: Record<EnemyKind, EnemyConfig> = {
  fly: {
    kind: 'fly',
    name: '小苍蝇',
    hp: 20,
    speed: 100,
    damage: 5,
    radius: 12,
    exp: 4,
    contactCooldown: 0.8,
    ai: 'chase',
  },
  germ: {
    kind: 'germ',
    name: '细菌球',
    hp: 35,
    speed: 70,
    damage: 8,
    radius: 15,
    exp: 6,
    contactCooldown: 1.0,
    ai: 'chase',
    intrinsicTags: ['flammable'],
    splitInto: { kind: 'mite', count: 2 },
  },
  mite: {
    kind: 'mite',
    name: '小菌',
    hp: 8,
    speed: 95,
    damage: 3,
    radius: 8,
    exp: 1,
    contactCooldown: 1.0,
    ai: 'chase',
  },
  roach: {
    kind: 'roach',
    name: '蟑螂',
    hp: 25,
    speed: 140,
    damage: 6,
    radius: 11,
    exp: 5,
    contactCooldown: 0.8,
    ai: 'dash',
    intrinsicTags: ['flammable'],
    dash: { every: 3, windup: 0.25, duration: 0.35, speedMult: 2.2 },
  },
  toilet: {
    kind: 'toilet',
    name: '马桶怪',
    hp: 80,
    speed: 50,
    damage: 12,
    radius: 19,
    exp: 10,
    contactCooldown: 1.2,
    ai: 'chase',
    intrinsicTags: ['flammable'],
    slowOnContact: { pct: 0.2, ms: 800 },
  },
  boss: {
    kind: 'boss',
    name: '苍蝇王',
    hp: 500,
    speed: 60,
    damage: 15,
    radius: 34,
    exp: 60,
    contactCooldown: 1.2,
    ai: 'boss',
    boss: true,
    bossSkills: {
      summonEvery: 5,
      summonCount: 4,
      chargeEvery: 8,
      chargeWindup: 0.4,
      chargeDuration: 0.3,
      chargeSpeedMult: 2,
    },
  },
};
