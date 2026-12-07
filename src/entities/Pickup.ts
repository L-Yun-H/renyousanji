// ============================================================
// Pickup —— 掉落物（经验球/资源球/技能/道具技能/被动）
// 职责：浮动动画、经验/资源磁吸移动；提供拾取判定所需状态（kind/id/value/坐标）。
// 契约：docs/03-接口契约.md §3.5
// 边界：不结算拾取（DropSystem 负责判定与入包/加经验）。
// ============================================================

import Phaser from 'phaser';
import { MAGNET_RADIUS } from '../data/balance';
import type { PickupKind } from '../types';
import { clamp, dist, lerp } from '../utils/MathUtils';
import { TEX } from '../utils/TextureFactory';
import type { GameScene } from '../scenes/GameScene';

/** 浮动振幅（像素，视觉常量） */
const BOB_AMPLITUDE = 4;
/** 浮动角速度（弧度/毫秒，视觉常量） */
const BOB_SPEED = 0.005;
/** 掉落物视觉相对落点的抬升（像素，视觉常量） */
const BOB_BASE_LIFT = 6;
/** 磁吸最慢/最快速度（像素/秒；手感常量，待联调收敛到 balance） */
const MAGNET_MIN_SPEED = 220;
const MAGNET_MAX_SPEED = 760;
/** 技能/被动掉落物的缓慢漂移吸引范围与速度（避免远程击杀后永远捡不到） */
const SKILL_DRIFT_RADIUS = 300;
const SKILL_DRIFT_SPEED = 140;
/** 掉落物种类 → 纹理 key（03 §9） */
function textureForPickup(kind: PickupKind): string {
  switch (kind) {
    case 'activeSkill':
      return TEX.pickup.skill;
    case 'itemSkill':
      return TEX.pickup.itemSkill;
    case 'passive':
      return TEX.pickup.passive;
    case 'resource':
      return TEX.pickup.resource;
    case 'exp':
    default:
      return TEX.pickup.exp;
  }
}

/**
 * 掉落物。由 DropSystem 创建与销毁，每帧调用 `updatePickup`。
 */
export class Pickup {
  readonly scene: GameScene;
  kind: PickupKind;
  id: string; // 技能/道具 id；exp/resource 时为空串
  value: number; // exp/resource 数值
  x: number;
  y: number;
  active = true;
  ageMs = 0;

  private visual: Phaser.GameObjects.Image | null = null;
  /** 是否已被磁吸（经验/资源进入磁吸半径后永久吸附） */
  private magnetized = false;

  constructor(scene: GameScene, x: number, y: number, kind: PickupKind, id: string, value = 0) {
    this.scene = scene;
    this.kind = kind;
    this.id = id;
    this.value = value;
    this.x = x;
    this.y = y;

    const key = textureForPickup(kind);
    if (scene.textures.exists(key)) {
      this.visual = scene.add.image(x, y - BOB_BASE_LIFT, key).setDepth(y);
      // 资源球使用白底水滴纹理，按当前角色色 tint
      if (kind === 'resource' && scene.player) {
        this.visual.setTint(scene.player.cfg.color);
      }
    }
  }

  /** 浮动动画 + 磁吸移动；不直接结算拾取（DropSystem 负责） */
  updatePickup(dtSec: number, clockSec: number): void {
    if (!this.active) return;
    if (dtSec <= 0) return;
    this.ageMs += dtSec * 1000;

    const player = this.scene.player;
    if (player) {
      const magnetKind = this.kind === 'exp' || this.kind === 'resource';
      if (magnetKind) {
        const d = dist(this.x, this.y, player.x, player.y);
        if (!this.magnetized && d <= MAGNET_RADIUS) this.magnetized = true;
        if (this.magnetized && d > 0.5) {
          const pull = clamp(1 - d / MAGNET_RADIUS, 0, 1);
          const speed = lerp(MAGNET_MIN_SPEED, MAGNET_MAX_SPEED, pull);
          const step = Math.min(d, speed * dtSec);
          this.x += ((player.x - this.x) / d) * step;
          this.y += ((player.y - this.y) / d) * step;
        }
      }

      // 技能/被动：进入 210px 后缓慢漂向玩家，最终进入拾取范围
      if (this.kind === 'activeSkill' || this.kind === 'itemSkill' || this.kind === 'passive') {
        const d = dist(this.x, this.y, player.x, player.y);
        if (d <= SKILL_DRIFT_RADIUS && d > 1) {
          const step = Math.min(d, SKILL_DRIFT_SPEED * dtSec);
          this.x += ((player.x - this.x) / d) * step;
          this.y += ((player.y - this.y) / d) * step;
        }
      }
    }

    if (this.visual) {
      const bob = Math.sin(this.ageMs * BOB_SPEED) * BOB_AMPLITUDE;
      this.visual.setPosition(this.x, this.y - BOB_BASE_LIFT + bob);
      this.visual.setDepth(this.y);
    }
  }

  /** 销毁视觉与引用（从 scene.pickups 移除由 DropSystem 完成） */
  destroy(): void {
    if (!this.active) return;
    this.active = false;
    if (this.visual) {
      this.scene.tweens.killTweensOf(this.visual);
      this.visual.destroy();
      this.visual = null;
    }
  }
}
