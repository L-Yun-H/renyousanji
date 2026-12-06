// ============================================================
// ReactionSystem —— 标签写入与 7 种标签反应触发
// 契约：docs/03-接口契约.md §4.5；反应数值/冷却见 docs/04 §6 + balance.REACTION_COOLDOWN_MS
// 边界：效果统一走 scene.explodeAt / enemiesInRadius / StatusSystem，不直接改敌人组件。
// ============================================================

import { REACTION_COOLDOWN_MS } from '../data/balance';
import { REACTIONS } from '../data/reactions';
import type { Enemy } from '../entities/Enemy';
import type { GameScene } from '../scenes/GameScene';
import type { ReactionConfig, Tag } from '../types';
import { applyPoison, applySlow, tagDuration } from './StatusSystem';

/** 每只敌人每个反应的冷却（秒）—— docs/04 §6「600ms，防止每帧爆炸」 */
const REACTION_COOLDOWN_SEC = REACTION_COOLDOWN_MS / 1000;
/** 反应名飘字字号（视觉常量） */
const REACTION_TEXT_SIZE = 16;
/** 达到该伤害的反应额外震屏（视觉常量） */
const SHAKE_DAMAGE_THRESHOLD = 20;

/** enemy -> (reactionId -> 下次可触发的 clockSec) */
const reactionNextAt = new WeakMap<Enemy, Map<string, number>>();

/**
 * 给敌人施加一组标签，并对「新获得的标签」做反应检测。
 * - 标签已存在 → 仅刷新时长，不触发反应（docs/03 §4.5：首次获得不算反应）。
 * @param tags 标签列表
 * @param clockSec 单局时钟（秒）
 */
export function applyTags(scene: GameScene, enemy: Enemy, tags: Tag[], clockSec: number): void {
  if (!enemy.active || tags.length === 0) return;

  for (const tag of tags) {
    if (!enemy.active) return;
    const alreadyActive = (enemy.statuses.get(tag) ?? 0) > clockSec;
    enemy.applyStatus(tag, tagDuration(tag), clockSec);
    if (!alreadyActive) checkReactions(scene, enemy, clockSec);
  }
}

/**
 * 与 REACTIONS 全表比对：敌人身上同时存在反应的两个标签且该反应冷却已到 → 立即生效。
 * @param clockSec 单局时钟（秒）
 */
export function checkReactions(scene: GameScene, enemy: Enemy, clockSec: number): void {
  if (!enemy.active || enemy.statuses.size < 2) return;

  let cooldowns = reactionNextAt.get(enemy);
  if (!cooldowns) {
    cooldowns = new Map<string, number>();
    reactionNextAt.set(enemy, cooldowns);
  }

  const x = enemy.x;
  const y = enemy.y;

  for (const rx of REACTIONS) {
    const nextAt = cooldowns.get(rx.id) ?? 0;
    if (clockSec < nextAt) continue;
    const [tagA, tagB] = rx.pair;
    if ((enemy.statuses.get(tagA) ?? 0) <= clockSec) continue;
    if ((enemy.statuses.get(tagB) ?? 0) <= clockSec) continue;

    cooldowns.set(rx.id, clockSec + REACTION_COOLDOWN_SEC);
    explode(scene, x, y, rx, clockSec);
    // 爆炸可能击杀该敌人：立即停止后续反应检测
    if (!enemy.active) return;
  }
}

/**
 * 立即触发一个反应：飘字 + 范围伤害（scene.explodeAt）+ 持续状态。
 * @param cfg 反应配置
 * @param clockSec 单局时钟（秒）
 */
export function explode(
  scene: GameScene,
  x: number,
  y: number,
  cfg: ReactionConfig,
  clockSec: number,
): void {
  scene.floatText(x, y - 18, `${cfg.name}!`, colorToCss(cfg.color), REACTION_TEXT_SIZE);

  // 伤害 + 击退 + 眩晕/定身（explodeAt 内部已处理击退与 stunMs/rootMs）
  scene.explodeAt(x, y, cfg.radius, cfg.damage ?? 0, {
    tags: undefined,
    color: cfg.color,
    knockback: cfg.knockback,
    stunMs: cfg.stunMs,
    rootMs: cfg.rootMs,
  });

  // 持续状态（减速/毒）：explodeAt 的 opts 不支持，单独按半径施加
  if (cfg.slowPct !== undefined || cfg.poisonDps !== undefined) {
    for (const enemy of scene.enemiesInRadius(x, y, cfg.radius)) {
      if (!enemy.active) continue;
      if (cfg.slowPct !== undefined) applySlow(enemy, cfg.slowPct, cfg.slowMs ?? 0, clockSec);
      if (cfg.poisonDps !== undefined) applyPoison(enemy, cfg.poisonDps, cfg.poisonMs ?? 0, clockSec);
    }
  }

  if ((cfg.damage ?? 0) >= SHAKE_DAMAGE_THRESHOLD) scene.shakeCamera(160, 5);
}

/** 0xRRGGBB → '#rrggbb'（反应名飘字用） */
function colorToCss(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}
