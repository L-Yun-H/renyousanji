// ============================================================
// 4 个道具技能行为注册表（数值与角色变体见 docs/04 第 4 节）
// 约束：
//  - 只用 docs/03 第 5 节的 GameScene 公共 API；不直接 new 实体、不改 scene.state；
//  - GameScene / Player / Enemy 一律 type-only 导入；
//  - 延迟/持续效果全部走 scene.time；陷阱在区域 active=false 时移除检测事件；
//  - 数值一律从 ctx.skill.params 读取，缺省值 = docs/04。
// ============================================================

import type { GameScene } from '../scenes/GameScene';
import type { Enemy } from '../entities/Enemy';
import type { Player } from '../entities/Player';
import type { CharacterId, ItemSkillConfig, Tag } from '../types';
import { dist } from '../utils/MathUtils';

/** 标签配色（纯视觉常量，与 config.COLORS.tag 一致） */
const TAG_COLOR: Record<Tag, number> = {
  sticky: 0x8d6e63,
  wet: 0x4fc3f7,
  stinky: 0x9ccc65,
  flammable: 0xff7043,
  fire: 0xff7043,
  electric: 0xffee58,
  explosive: 0xef5350,
};

/** 角色主标签（道具技能按角色分支用，docs/04 第 4 节） */
const MAIN_TAG: Record<CharacterId, Tag> = {
  poop: 'sticky',
  pee: 'wet',
  fart: 'stinky',
};

/** 角色变体配色：大便棕 / 滋尿金 / 臭屁绿 */
const VARIANT_COLOR: Record<CharacterId, number> = {
  poop: 0x8b5a2b,
  pee: 0xffd54f,
  fart: 0x9ccc65,
};

/** 道具技能行为入参：由 SkillSystem 按 docs/03 6.3 解析后注入 */
export interface ItemSkillCastContext {
  scene: GameScene;
  player: Player;
  clock: number;
  skill: ItemSkillConfig;
  target: Enemy | null;
  aimX: number;
  aimY: number;
  aimAngle: number;
  charge: number;
}

export type ItemSkillBehavior = (ctx: ItemSkillCastContext) => void;

// ============================================================
// 局部工具（不跨模块导出）
// ============================================================

/** 从道具技能 params 取数值，缺失时用 docs/04 缺省值 */
function param(skill: ItemSkillConfig, key: string, fallback: number): number {
  const value = skill.params?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** 目标点半径内是否存在某标签区域（打火机/电池的联动判定） */
function hasTagAreaWithin(scene: GameScene, x: number, y: number, radius: number, tag: Tag): boolean {
  return scene.areaEffects.some(
    (area) =>
      area.active &&
      !!area.spec.tags?.includes(tag) &&
      dist(area.x, area.y, x, y) <= radius + area.radius,
  );
}

/**
 * 脚下布置「靠近即触发」的陷阱（捕兽夹）。
 * 用 scene.time.addEvent 轮询敌人；区域 active=false 时移除事件，避免残留。
 */
function placeProximityTrap(
  scene: GameScene,
  x: number,
  y: number,
  opts: { armMs: number; triggerRadius: number; lifeMs: number; onTrigger: () => void },
): void {
  const marker = scene.spawnArea({
    x,
    y,
    radius: opts.triggerRadius,
    durationMs: opts.lifeMs,
    // 夹子本体只做表现，不附带标签
    tags: [],
    texture: 'telegraph',
    kind: 'telegraph',
    color: TAG_COLOR.electric,
    alpha: 0.5,
  });
  if (!marker) return;

  const armedAt = scene.clockSec + opts.armMs / 1000;
  const expireAt = scene.clockSec + opts.lifeMs / 1000;
  const event = scene.time.addEvent({
    delay: 100,
    loop: true,
    callback: () => {
      if (!marker.active) {
        event.remove(false);
        return;
      }
      const now = scene.clockSec;
      if (now >= expireAt) {
        event.remove(false);
        marker.destroy();
        return;
      }
      if (now < armedAt) return;
      if (!scene.nearestEnemy(x, y, opts.triggerRadius)) return;
      event.remove(false);
      marker.destroy();
      opts.onTrigger();
    },
  });
}

// ============================================================
// 行为表
// ============================================================

export const ITEM_SKILL_BEHAVIORS: Record<string, ItemSkillBehavior> = {
  /** 我爱罗的葫芦：锁定目标定身 2s；按角色生成污渍/水洼/屁雾 */
  is_gourd: (ctx) => {
    const { scene, skill, target } = ctx;
    if (!target) return;
    const rootMs = param(skill, 'rootMs', 2000);
    const radius = param(skill, 'radius', 70);
    const tag = MAIN_TAG[ctx.player.charId];

    scene.addTag(target, tag);
    // 葫芦砸落：精确定身 rootMs（0 伤害爆炸仅表现）
    scene.explodeAt(target.x, target.y, radius, 0, { tags: [tag], rootMs });

    // 目标脚下生成角色变体区域（不再重复施加定身，避免叠加超出 2s）
    const common = {
      x: target.x,
      y: target.y,
      radius,
      durationMs: rootMs,
      tickIntervalMs: 500,
      tags: [tag],
    };
    switch (ctx.player.charId) {
      case 'poop':
        scene.spawnArea({
          ...common,
          damagePerTick: 2,
          texture: 'stain',
          kind: 'stain',
          color: VARIANT_COLOR.poop,
          alpha: 0.55,
        });
        break;
      case 'pee':
        scene.spawnArea({
          ...common,
          slowPct: 0.35,
          texture: 'puddle',
          kind: 'puddle',
          color: VARIANT_COLOR.pee,
          alpha: 0.5,
        });
        break;
      case 'fart':
      default:
        scene.spawnArea({
          ...common,
          damagePerTick: 2,
          slowPct: 0.15,
          texture: 'fog',
          kind: 'fog',
          color: VARIANT_COLOR.fart,
          alpha: 0.5,
        });
        break;
    }
  },

  /** 打火机：落点点燃 2s；范围内有自身标签区域则额外爆炸/蒸汽/沼气 */
  is_lighter: (ctx) => {
    const { scene, skill } = ctx;
    const x = ctx.aimX;
    const y = ctx.aimY;
    const radius = param(skill, 'radius', 120);
    const durationMs = param(skill, 'durationMs', 2000);
    const tickMs = param(skill, 'tickMs', 400);
    const damagePerTick = param(skill, 'damagePerTick', 6);
    const comboRadius = param(skill, 'comboRadius', 140);
    const comboDamage = param(skill, 'comboDamage', 25);
    const comboStunMs = param(skill, 'comboStunMs', 600);
    const ownTag = MAIN_TAG[ctx.player.charId];

    scene.spawnArea({
      x,
      y,
      radius,
      durationMs,
      tickIntervalMs: tickMs,
      damagePerTick,
      tags: ['fire'],
      texture: 'fire',
      kind: 'fire',
      color: TAG_COLOR.fire,
      alpha: 0.5,
    });

    // 联动：火焰落在自身标签区域上 → 反应爆炸（干硬/蒸汽/沼气）
    if (hasTagAreaWithin(scene, x, y, comboRadius, ownTag)) {
      scene.explodeAt(x, y, comboRadius, comboDamage, {
        tags: ['fire', ownTag],
        stunMs: comboStunMs,
        knockback: 160,
      });
    }
  },

  /** 电池：前方区域 15 伤 + 0.4s 眩晕；附近有 wet 区域则强化 */
  is_battery: (ctx) => {
    const { scene, skill } = ctx;
    const range = param(skill, 'range', 320);
    const radius = param(skill, 'radius', 110);
    const damage = param(skill, 'damage', 15);
    const stunMs = param(skill, 'stunMs', 400);
    const comboRadius = param(skill, 'comboRadius', 150);
    const comboDamage = param(skill, 'comboDamage', 20);
    const comboStunMs = param(skill, 'comboStunMs', 600);
    const player = ctx.player;
    const centerX = player.x + Math.cos(ctx.aimAngle) * (range * 0.5);
    const centerY = player.y + Math.sin(ctx.aimAngle) * (range * 0.5);

    scene.explodeAt(centerX, centerY, radius, damage, {
      tags: ['electric'],
      stunMs,
      knockback: 100,
      color: TAG_COLOR.electric,
    });

    // 联动：附近有 wet 区域 → 电击强化
    if (hasTagAreaWithin(scene, centerX, centerY, comboRadius, 'wet')) {
      scene.explodeAt(centerX, centerY, comboRadius, comboDamage, {
        tags: ['electric', 'wet'],
        stunMs: comboStunMs,
        color: TAG_COLOR.electric,
      });
    }
  },

  /** 捕兽夹：脚下放夹，1s 装填；敌人靠近定身 1.5s + 20 伤；30s 自毁 */
  is_trap: (ctx) => {
    const { scene, skill } = ctx;
    const triggerRadius = param(skill, 'triggerRadius', 45);
    const rootMs = param(skill, 'rootMs', 1500);
    const damage = param(skill, 'damage', 20);
    const x = ctx.aimX;
    const y = ctx.aimY;

    placeProximityTrap(scene, x, y, {
      armMs: param(skill, 'armMs', 1000),
      triggerRadius,
      lifeMs: param(skill, 'lifeMs', 30000),
      onTrigger: () => {
        scene.explodeAt(x, y, triggerRadius, damage, { rootMs, knockback: 80 });
      },
    });
  },
};
