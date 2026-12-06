// ============================================================
// ScoreSystem —— 计分公式、结算数据、最佳记录（localStorage）
// 契约：docs/03-接口契约.md §4.8；权重见 docs/04 §9 balance.SCORE
// 边界：只读写 Storage，不触碰场景/实体。
// ============================================================

import { SCORE } from '../data/balance';
import type { CharacterId, RunStats } from '../types';
import { Storage } from '../utils/Storage';

/** buildRunStats 的入参（docs/03 §4.8，字段冻结） */
export interface RunStatsInput {
  characterId: CharacterId;
  win: boolean;
  timeSec: number;
  kills: number;
  damage: number;
  skillsPicked: number;
  level: number;
}

/**
 * 计算本局得分：存活秒数 + 击杀 + 伤害 + 技能拾取四个维度加权求和。
 * @param timeSec 存活秒数
 * @param kills 击杀数
 * @param damage 总伤害
 * @param skillsPicked 技能拾取次数
 * @returns 非负整数分
 */
export function computeScore(
  timeSec: number,
  kills: number,
  damage: number,
  skillsPicked: number,
): number {
  const raw =
    Math.max(0, timeSec) * SCORE.perSecond +
    Math.max(0, kills) * SCORE.perKill +
    Math.max(0, damage) * SCORE.perDamage +
    Math.max(0, skillsPicked) * SCORE.perSkill;
  return Math.max(0, Math.round(raw));
}

/**
 * 生成结算数据：计分 + 读取/写入最佳记录（含 isNewBest）。
 * Storage 不可用时静默降级（Storage 内部 try/catch）。
 * @param input 本局结算入参
 * @returns RunStats（可直接 emit game:over / 传 GameOverScene）
 */
export function buildRunStats(input: RunStatsInput): RunStats {
  const score = computeScore(input.timeSec, input.kills, input.damage, input.skillsPicked);

  const previousBest = Storage.getBestScore();
  // saveBestScore 返回「是否刷新纪录」；失败（隐私模式）时返回 false，降级为不刷纪录
  const isNewBest = Storage.saveBestScore(score);
  const bestScore = Math.max(previousBest, score);

  return {
    characterId: input.characterId,
    win: input.win,
    timeSurvived: Math.max(0, Math.floor(input.timeSec)),
    kills: Math.max(0, Math.floor(input.kills)),
    damageDealt: Math.max(0, Math.round(input.damage)),
    skillsPicked: Math.max(0, Math.floor(input.skillsPicked)),
    level: Math.max(1, Math.floor(input.level)),
    score,
    bestScore,
    isNewBest,
  };
}
