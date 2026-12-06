// ============================================================
// StatusSystem —— 敌人状态：毒伤跳伤、减速/定身/眩晕、标签过期清理
// 契约：docs/03-接口契约.md §4.4；时长来自 docs/04 §6（balance.TAG_DURATION）
// 边界：GameScene 只允许 type-only 导入；不 import 场景运行时模块。
// ============================================================

import { TAG_DURATION } from '../data/balance';
import type { Enemy } from '../entities/Enemy';
import type { GameScene } from '../scenes/GameScene';
import type { Tag } from '../types';
import { clamp } from '../utils/MathUtils';

/** 毒伤跳伤间隔（秒）——docs/03 §4.4「毒伤跳伤（0.5s 一次）」 */
const POISON_TICK_SEC = 0.5;
/** 眩晕/定身时敌人的可视透明度（视觉常量，便于识别受控状态） */
const DISABLED_ALPHA = 0.72;
/** 正常透明度 */
const NORMAL_ALPHA = 1;

/**
 * 每只敌人最近一次毒伤 tick 的全局 tick 序号。
 * 用 WeakMap 键控敌人实例：场景重启后旧敌人可被回收，不会泄漏。
 */
const lastPoisonTickIndex = new WeakMap<Enemy, number>();

/**
 * 每帧：毒伤跳伤（0.5s 一次）、清理过期 tag、处理定身/眩晕视觉。
 * @param _dtSec 帧间隔（秒；毒伤按全局 clock 对齐跳伤，不依赖该值）
 * @param clockSec 单局时钟（秒）
 */
export function tickStatuses(scene: GameScene, _dtSec: number, clockSec: number): void {
  const list = scene.enemyList.slice();
  const tickIndex = Math.floor(clockSec / POISON_TICK_SEC);

  for (const enemy of list) {
    if (!enemy.active) continue;

    // 1) 清理过期 tag
    if (enemy.statuses.size > 0) {
      for (const [tag, until] of enemy.statuses) {
        if (until <= clockSec) enemy.statuses.delete(tag);
      }
    }
    // 2) 减速/毒过期兜底（Enemy.updateEnemy 内也有兜底，这里保证不残留）
    if (enemy.slowPct !== 0 && clockSec >= enemy.slowUntil) enemy.slowPct = 0;
    if (enemy.poisonDps > 0 && clockSec >= enemy.poisonUntil) enemy.poisonDps = 0;

    // 3) 毒伤跳伤：每个 0.5s 窗口最多结算一次
    if (enemy.poisonDps > 0 && clockSec < enemy.poisonUntil) {
      const last = lastPoisonTickIndex.get(enemy) ?? -1;
      if (tickIndex > last) {
        lastPoisonTickIndex.set(enemy, tickIndex);
        const dmg = enemy.poisonDps * POISON_TICK_SEC;
        if (dmg > 0 && enemy.active) {
          // 走 GameScene.dealDamage：内置死亡结算（04 §6 毒伤 4/s = 每 0.5s 2 点）
          scene.dealDamage(enemy, dmg, { canCrit: false });
          // 毒伤致死 → 已被移出场景，停止后续视觉处理
          if (!enemy.active) continue;
        }
      }
    }

    // 4) 眩晕/定身视觉（不做每帧重绘，仅透明度切换）
    const disabled = clockSec < enemy.stunUntil || clockSec < enemy.rootUntil;
    const targetAlpha = disabled ? DISABLED_ALPHA : NORMAL_ALPHA;
    if (enemy.alpha !== targetAlpha) enemy.setAlpha(targetAlpha);
  }
}

/**
 * 施加减速（取更强、取更久）。
 * @param pct 0–1 的减速比例
 * @param ms 持续毫秒
 */
export function applySlow(enemy: Enemy, pct: number, ms: number, clockSec: number): void {
  if (!enemy.active || pct <= 0 || ms <= 0) return;
  const value = clamp(pct, 0, 1);
  const until = clockSec + ms / 1000;
  enemy.slowPct = Math.max(enemy.slowPct, value);
  enemy.slowUntil = Math.max(enemy.slowUntil, until);
}

/** 施加定身（定身期间 speedMultiplier = 0） */
export function applyRoot(enemy: Enemy, ms: number, clockSec: number): void {
  if (!enemy.active || ms <= 0) return;
  enemy.rootUntil = Math.max(enemy.rootUntil, clockSec + ms / 1000);
}

/** 施加眩晕（与定身区分为独立字段，便于反应/技能各自记账） */
export function applyStun(enemy: Enemy, ms: number, clockSec: number): void {
  if (!enemy.active || ms <= 0) return;
  enemy.stunUntil = Math.max(enemy.stunUntil, clockSec + ms / 1000);
}

/**
 * 施加毒伤（取更高 DPS、取更久结束时间）。
 * @param dps 每秒伤害
 * @param ms 持续毫秒
 */
export function applyPoison(enemy: Enemy, dps: number, ms: number, clockSec: number): void {
  if (!enemy.active || dps <= 0 || ms <= 0) return;
  enemy.poisonDps = Math.max(enemy.poisonDps, dps);
  enemy.poisonUntil = Math.max(enemy.poisonUntil, clockSec + ms / 1000);
}

/**
 * 标签默认持续时长（秒），来自 balance.TAG_DURATION。
 * @param tag 标签
 * @returns 秒；未配置返回 0
 */
export function tagDuration(tag: Tag): number {
  return TAG_DURATION[tag] ?? 0;
}
