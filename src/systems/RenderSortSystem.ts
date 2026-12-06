// ============================================================
// RenderSortSystem —— 每帧 Y 深度排序（脚底锚点 = 排序键）
// 契约：docs/03-接口契约.md §4.7；分层规则见 docs/02 §9
// 说明：区域效果/警示圈/掉落物/飘字在各自构造函数或 GameScene 中已设置固定深度
//       （AreaEffect → 5/8；Pickup → y；floatText → 9000+），本系统只处理可写深度的实体。
// 边界：只读场景数组，不创建/销毁对象。
// ============================================================

import type { Projectile } from '../entities/Projectile';
import type { GameScene } from '../scenes/GameScene';

/** 投射物深度偏移（docs/02 §9：y + 2） */
const PROJECTILE_DEPTH_OFFSET = 2;

/**
 * 每帧设置活动对象的 depth：玩家/敌人 = 脚底 y；投射物 = y + 2。
 * O(n)，n ≤ 同屏实体上限（docs/02 §7）。
 */
export function updateDepth(scene: GameScene): void {
  const player = scene.player;
  if (player && player.active) player.setDepth(player.y);

  for (const enemy of scene.enemyList) {
    if (enemy.active) enemy.setDepth(enemy.y);
  }

  for (const child of scene.projectiles.getChildren()) {
    const projectile = child as Projectile;
    if (projectile.active) projectile.setDepth(projectile.y + PROJECTILE_DEPTH_OFFSET);
  }
}
