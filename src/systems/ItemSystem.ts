// ============================================================
// ItemSystem —— 被动道具获取、属性重算、满 6 格转经验
// 契约：docs/03 第 4.11 节；被动数值见 docs/04 第 5 节。
// GameScene 只允许 type-only 导入。
// ============================================================

import type { GameScene } from '../scenes/GameScene';
import type { PassiveConfig } from '../types';
import { PASSIVE_FULL_EXP } from '../data/balance';
import { PASSIVES } from '../data/items';

/** 被动格上限（docs/03 3.1 Player.passives ≤ 6） */
const MAX_PASSIVES = 6;

/** acquire 的结果：加入成功 / 背包已满 / 未能加入（无效 id 保底） */
export type AcquireResult = 'added' | 'full' | 'converted';

/**
 * 被动道具系统：拾取被动时写入 player.passives 并重算属性；
 * 满 6 格时转为 +15 经验并 toast「背包已满」。
 */
export class ItemSystem {
  private scene: GameScene;

  constructor(scene: GameScene) {
    this.scene = scene;
  }

  /**
   * 拾取一个被动道具。
   * - 未满：加入 player.passives 并 player.recomputeStats() → 'added'
   * - 已满：+15 经验并 toast「背包已满」 → 'converted'（docs/03 4.11）
   * - 无效 id：不崩溃、保底返回 'converted'
   *
   * 护盾类被动的「取最高档、不叠加」由 Player.recomputeStats 统一处理
   * （PlayerStats 无护盾字段，重复获取仍占一格）。
   */
  acquire(itemId: string): AcquireResult {
    const scene = this.scene;
    const cfg: PassiveConfig | undefined = PASSIVES[itemId];
    if (!cfg) {
      console.warn('[ItemSystem] acquire: unknown passive id', itemId);
      return 'converted';
    }

    if (scene.player.passives.length >= MAX_PASSIVES) {
      scene.player.gainExp(PASSIVE_FULL_EXP);
      scene.toast('背包已满');
      return 'converted';
    }

    scene.player.passives.push(cfg);
    scene.player.recomputeStats();
    return 'added';
  }
}
