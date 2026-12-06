// ============================================================
// 波次配置（6 段）+ Boss 出现时间
// 数值来源：docs/04-数据配置.md 第 8.1 节（逐字照抄）
// 取 t <= clockSec 的最后一段生效；cap 为该段目标同屏数，全局再受 CAPS.enemies(80) 限制。
// 纯数据模块：不依赖 Phaser、无副作用。
// ============================================================

import type { WaveConfig } from '../types';

/** 6 段波次，按 t 升序；150s 段带 boss 标记。 */
export const WAVES: WaveConfig[] = [
  { t: 0, interval: 1.2, cap: 12, pool: ['fly'], eliteChance: 0 },
  { t: 30, interval: 1.0, cap: 20, pool: ['fly', 'germ'], eliteChance: 0 },
  { t: 60, interval: 0.9, cap: 30, pool: ['fly', 'germ', 'roach'], eliteChance: 0 },
  { t: 90, interval: 0.8, cap: 40, pool: ['fly', 'germ', 'roach', 'toilet'], eliteChance: 0.1 },
  { t: 120, interval: 0.7, cap: 50, pool: ['fly', 'germ', 'roach', 'toilet'], eliteChance: 0.15 },
  {
    t: 150,
    interval: 0.6,
    cap: 60,
    pool: ['fly', 'germ', 'roach', 'toilet'],
    eliteChance: 0.15,
    boss: true,
  },
];

/** Boss 出现时间（秒）；跨过该时刻立即刷一次，且只刷一次。 */
export const BOSS_TIME = 150;
