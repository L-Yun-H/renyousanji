// ============================================================
// AreaEffect —— 区域效果（水洼/屁雾/屎雨/火焰/污渍/警示圈）
// 职责：followPlayer 跟随、按 tickInterval 施加伤害/标签/减速·定身·眩晕·毒、
//       到期销毁视觉；视觉统一用 fx_soft 等预生成纹理 + 一次缩放补间（禁止每帧重绘）。
// 契约：docs/03-接口契约.md §3.4；视觉映射见 docs/04 §10
// 边界：伤害/标签通过 scene.damageEnemiesInRadius / scene.addTag 施加，不 import 系统。
// ============================================================

import Phaser from 'phaser';
import type { AreaKind, AreaSpec } from '../types';
import { clamp } from '../utils/MathUtils';
import { TEX } from '../utils/TextureFactory';
import type { Enemy } from './Enemy';
import type { GameScene } from '../scenes/GameScene';

/** tick 默认间隔（毫秒），来自 docs/03 AreaSpec.tickIntervalMs 默认值 */
const DEFAULT_TICK_INTERVAL_MS = 500;
/** 区域效果深度（02 §9：区域效果 = 5） */
const AREA_DEPTH = 5;
/** 警示圈深度（02 §9：telegraph = 8） */
const TELEGRAPH_DEPTH = 8;
/** 默认 alpha（视觉常量） */
const DEFAULT_ALPHA = 0.55;
/** 入场缩放补间时长（毫秒，视觉常量） */
const GROW_IN_MS = 140;
/** 单帧最多补算的 tick 次数（防止长暂停后爆发） */
const MAX_TICKS_PER_FRAME = 4;

/** 区域种类 → 预生成纹理 key（docs/04 §10 区域视觉映射） */
function textureForKind(kind: AreaKind): string {
  switch (kind) {
    case 'stain':
    case 'puddle':
      return TEX.fx.stain;
    case 'fire':
      return TEX.fx.circle;
    case 'telegraph':
      return TEX.fx.ring;
    case 'soft':
    case 'fog':
    case 'steam':
    case 'storm':
    case 'slick':
    default:
      return TEX.fx.soft;
  }
}

/**
 * 区域效果。GameScene 每帧调用 `updateEffect`，`active=false` 后由 GameScene 从数组过滤。
 */
export class AreaEffect {
  readonly scene: GameScene;
  readonly spec: AreaSpec;
  x: number;
  y: number;
  radius: number;
  bornAt: number;
  expireAt: number;
  nextTickAt: number;
  active = true;

  private visual: Phaser.GameObjects.Image | null = null;
  private growTween: Phaser.Tweens.Tween | null = null;
  private readonly tickIntervalSec: number;

  constructor(scene: GameScene, spec: AreaSpec, clockSec: number) {
    this.scene = scene;
    this.spec = spec;
    this.x = spec.x;
    this.y = spec.y;
    this.radius = Math.max(1, spec.radius);
    this.bornAt = clockSec;

    const durationMs = Math.max(0, spec.durationMs);
    this.expireAt = clockSec + durationMs / 1000;
    const tickMs = spec.tickIntervalMs && spec.tickIntervalMs > 0 ? spec.tickIntervalMs : DEFAULT_TICK_INTERVAL_MS;
    this.tickIntervalSec = tickMs / 1000;
    this.nextTickAt = clockSec + this.tickIntervalSec;

    this.buildVisual();
  }

  /** 创建视觉（一次性预生成纹理 + 一次缩放补间） */
  private buildVisual(): void {
    const kind = this.spec.texture ?? this.spec.kind ?? 'soft';
    const key = textureForKind(kind);
    if (!this.scene.textures.exists(key)) return;

    const image = this.scene.add.image(this.x, this.y, key);
    const baseScale = (this.radius * 2) / Math.max(1, image.width);
    image
      .setDepth(kind === 'telegraph' ? TELEGRAPH_DEPTH : AREA_DEPTH)
      .setAlpha(this.spec.alpha ?? DEFAULT_ALPHA)
      .setScale(baseScale * 0.65);
    if (this.spec.color !== undefined) image.setTint(this.spec.color);

    this.visual = image;
    this.growTween = this.scene.tweens.add({
      targets: image,
      scaleX: baseScale,
      scaleY: baseScale,
      duration: GROW_IN_MS,
      ease: 'Sine.Out',
    });
  }

  /** 每帧：跟随玩家（可选）、tick 伤害/标签/减速、过期销毁 */
  updateEffect(clockSec: number): void {
    if (!this.active) return;

    if (this.spec.followPlayer) {
      const player = this.scene.player;
      if (player) {
        this.x = player.x;
        this.y = player.y;
        this.visual?.setPosition(this.x, this.y);
      }
    }

    if (clockSec >= this.expireAt) {
      this.destroy();
      return;
    }

    let guard = 0;
    while (this.active && clockSec >= this.nextTickAt && guard < MAX_TICKS_PER_FRAME) {
      this.tick(clockSec);
      this.nextTickAt += this.tickIntervalSec;
      guard += 1;
    }
    if (guard >= MAX_TICKS_PER_FRAME && clockSec >= this.nextTickAt) {
      // 落后太多时直接对齐，避免后续每帧补算
      this.nextTickAt = clockSec + this.tickIntervalSec;
    }
  }

  /** 一次 tick：伤害（含标签）→ 状态（减速/定身/眩晕/毒） */
  private tick(clockSec: number): void {
    const spec = this.spec;
    const gs = this.scene;
    const tags = spec.tags && spec.tags.length > 0 ? spec.tags : undefined;
    const damage = spec.damagePerTick ?? 0;
    const hasStatus =
      (spec.slowPct !== undefined && spec.slowPct > 0) ||
      (spec.rootMs !== undefined && spec.rootMs > 0) ||
      (spec.stunMs !== undefined && spec.stunMs > 0) ||
      (spec.poisonDps !== undefined && spec.poisonDps > 0);

    // 伤害 + 标签（damageEnemiesInRadius 内部把 tags 交给 dealDamage）
    if (damage > 0) {
      gs.damageEnemiesInRadius(this.x, this.y, this.radius, damage, tags);
    }

    if (!hasStatus) {
      // 纯标签区域：逐只补加标签
      if (damage <= 0 && tags) {
        for (const enemy of gs.enemiesInRadius(this.x, this.y, this.radius)) {
          for (const tag of tags) gs.addTag(enemy, tag);
        }
      }
      return;
    }

    for (const enemy of gs.enemiesInRadius(this.x, this.y, this.radius)) {
      if (!enemy.active) continue;
      if (damage <= 0 && tags) {
        for (const tag of tags) gs.addTag(enemy, tag);
      }
      this.applyStatus(enemy, clockSec);
    }
  }

  /** 区域内持续状态：刷新到「本 tick 间隔」后过期，离开区域自然恢复 */
  private applyStatus(enemy: Enemy, clockSec: number): void {
    const spec = this.spec;
    const holdSec = this.tickIntervalSec;

    if (spec.slowPct !== undefined && spec.slowPct > 0) {
      const until = clockSec + holdSec;
      const pct = clamp(spec.slowPct, 0, 1);
      if (until > enemy.slowUntil) {
        enemy.slowPct = pct;
        enemy.slowUntil = until;
      } else {
        enemy.slowPct = Math.max(enemy.slowPct, pct);
      }
    }
    if (spec.rootMs !== undefined && spec.rootMs > 0) {
      enemy.rootUntil = Math.max(enemy.rootUntil, clockSec + spec.rootMs / 1000);
    }
    if (spec.stunMs !== undefined && spec.stunMs > 0) {
      enemy.stunUntil = Math.max(enemy.stunUntil, clockSec + spec.stunMs / 1000);
    }
    if (spec.poisonDps !== undefined && spec.poisonDps > 0) {
      const poisonMs = spec.poisonMs ?? holdSec * 1000;
      enemy.poisonDps = Math.max(enemy.poisonDps, spec.poisonDps);
      enemy.poisonUntil = Math.max(enemy.poisonUntil, clockSec + poisonMs / 1000);
    }
  }

  /** 立即销毁视觉与引用（GameScene 负责把 active=false 的实例从 areaEffects 过滤掉） */
  destroy(): void {
    if (!this.active) return;
    this.active = false;
    if (this.growTween) {
      this.growTween.stop();
      this.growTween = null;
    }
    if (this.visual) {
      this.scene.tweens.killTweensOf(this.visual);
      this.visual.destroy();
      this.visual = null;
    }
  }
}
