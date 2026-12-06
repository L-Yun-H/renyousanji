// ============================================================
// 24 个主动技能行为注册表（数值与要点见 docs/04 第 3 节）
// 约束：
//  - 只用 docs/03 第 5 节的 GameScene 公共 API；不直接 new 实体、不改 scene.state；
//  - GameScene / Player / Enemy 一律 type-only 导入；
//  - 延迟/持续效果全部走 scene.time（暂停自动冻结、shutdown 自动清理，禁用 setTimeout）；
//  - 数值一律从 ctx.skill.params 读取，缺省值 = docs/04。
// ============================================================

import type { GameScene } from '../scenes/GameScene';
import type { Enemy } from '../entities/Enemy';
import type { Player } from '../entities/Player';
import type { SkillConfig, Tag } from '../types';
import { TEX } from '../utils/TextureFactory';
import { clamp, dist, fanAngles, lerp } from '../utils/MathUtils';
import { CAST } from './balance';

/** 度 → 弧度 */
const DEG = Math.PI / 180;
/** 标签配色（与 config.COLORS.tag 一致，纯视觉常量） */
const TAG_COLOR: Record<Tag, number> = {
  sticky: 0x8d6e63,
  wet: 0x4fc3f7,
  stinky: 0x9ccc65,
  flammable: 0xff7043,
  fire: 0xff7043,
  electric: 0xffee58,
  explosive: 0xef5350,
};
/** 「目标 300px 内有 wet 区域」判定半径（docs/04 3.2 尿液沸腾） */
const NEARBY_AREA_RADIUS = 300;
/** 污渍区域标准跳伤/间隔（docs/04 2.1 普攻污渍：每 0.5s 2 伤害） */
const STAIN_TICK_DAMAGE = 2;
const STAIN_TICK_MS = 500;

/** 行为入参：由 SkillSystem 按 docs/03 6.3 解析后注入 */
export interface SkillCastContext {
  scene: GameScene;
  player: Player;
  clock: number;
  skill: SkillConfig;
  /** 指向性技能锁定的目标；其余为 null */
  target: Enemy | null;
  /** 世界坐标落点 */
  aimX: number;
  aimY: number;
  /** 玩家→落点 弧度 */
  aimAngle: number;
  /** 0–1，长按蓄力比例；非 hold 为 0 */
  charge: number;
}

export type SkillBehavior = (ctx: SkillCastContext) => void;

// ============================================================
// 局部工具（不跨模块导出）
// ============================================================

/** 从技能 params 取数值，缺失/非法时用 docs/04 缺省值 */
function param(skill: SkillConfig, key: string, fallback: number): number {
  const value = skill.params?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** 目标点是否处于某标签区域内（如「处于 wet 区域」） */
function isInsideTagArea(scene: GameScene, x: number, y: number, tag: Tag): boolean {
  return scene.areaEffects.some(
    (area) => area.active && !!area.spec.tags?.includes(tag) && dist(area.x, area.y, x, y) <= area.radius,
  );
}

/** 目标点半径内是否存在某标签区域（如「附近有屁雾 / wet 区域」） */
function hasTagAreaWithin(scene: GameScene, x: number, y: number, radius: number, tag: Tag): boolean {
  return scene.areaEffects.some(
    (area) => area.active && !!area.spec.tags?.includes(tag) && dist(area.x, area.y, x, y) <= radius,
  );
}

/** 生成一团屁雾（stinky 持续伤害区） */
function spawnFogZone(
  scene: GameScene,
  x: number,
  y: number,
  radius: number,
  durationMs: number,
  tickMs: number,
  damagePerTick: number,
  slowPct: number,
  followPlayer = false,
): void {
  scene.spawnArea({
    x,
    y,
    radius,
    durationMs,
    tickIntervalMs: tickMs,
    damagePerTick,
    tags: ['stinky'],
    slowPct,
    texture: 'fog',
    kind: 'fog',
    color: TAG_COLOR.stinky,
    alpha: 0.5,
    followPlayer,
  });
}

/** 生成一片污渍（sticky 持续伤害区） */
function spawnStain(
  scene: GameScene,
  x: number,
  y: number,
  radius: number,
  durationMs: number,
  damagePerTick: number = STAIN_TICK_DAMAGE,
  tickMs: number = STAIN_TICK_MS,
): void {
  scene.spawnArea({
    x,
    y,
    radius,
    durationMs,
    tickIntervalMs: tickMs,
    damagePerTick,
    tags: ['sticky'],
    texture: 'stain',
    kind: 'stain',
    color: TAG_COLOR.sticky,
    alpha: 0.55,
  });
}

interface TrapOptions {
  /** 装填时间（毫秒），装填期间不触发 */
  armMs: number;
  /** 触发检测半径 */
  triggerRadius: number;
  /** 自毁寿命（毫秒） */
  lifeMs: number;
  color: number;
  /** 触发时的效果（由调用方决定爆炸/定身/污渍） */
  onTrigger: () => void;
}

/**
 * 在脚下放置一个「靠近即触发」的地雷/陷阱。
 * 用 scene.time.addEvent 轮询敌人；区域 active=false（自毁/池上限回收）时移除事件。
 */
function placeProximityTrap(scene: GameScene, x: number, y: number, opts: TrapOptions): void {
  const marker = scene.spawnArea({
    x,
    y,
    radius: opts.triggerRadius,
    durationMs: opts.lifeMs,
    // 地雷本体只做表现，不附带标签（爆炸时才施加）
    tags: [],
    texture: 'telegraph',
    kind: 'telegraph',
    color: opts.color,
    alpha: 0.5,
  });
  if (!marker) return;

  const armedAt = scene.clockSec + opts.armMs / 1000;
  const expireAt = scene.clockSec + opts.lifeMs / 1000;
  const event = scene.time.addEvent({
    delay: 100,
    loop: true,
    callback: () => {
      // 区域被回收/场景重开 → 停止检测，避免残留事件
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

export const SKILL_BEHAVIORS: Record<string, SkillBehavior> = {
  // ----------------------------------------------------------
  // 大便超人（poop）
  // ----------------------------------------------------------

  /** 大便机关枪：锁定目标后 3s 内每 130ms 发射小弹，±8° 随机 */
  poop_machinegun: (ctx) => {
    const { scene, skill } = ctx;
    const intervalMs = param(skill, 'intervalMs', 130);
    const durationMs = param(skill, 'durationMs', 3000);
    const damage = param(skill, 'damage', 3);
    const speed = param(skill, 'speed', 560);
    const pierce = param(skill, 'pierce', 1);
    const spread = param(skill, 'spreadDeg', 8) * DEG;
    const shots = Math.max(1, Math.floor(durationMs / intervalMs));

    let locked: Enemy | null = ctx.target;
    let fired = 0;
    const event = scene.time.addEvent({
      delay: intervalMs,
      repeat: shots - 1,
      callback: () => {
        const player = scene.player;
        if (!player.active || scene.state !== 'playing') {
          event.remove(false);
          return;
        }
        if (!locked || !locked.active) {
          locked = scene.nearestEnemy(player.x, player.y, skill.range ?? CAST.defaultRange);
        }
        if (!locked) {
          event.remove(false);
          return;
        }
        const baseAngle = Math.atan2(locked.y - player.y, locked.x - player.x);
        const angle = baseAngle + (Math.random() - 0.5) * spread;
        scene.spawnProjectile({
          x: player.x,
          y: player.y - 24,
          angle,
          speed,
          damage,
          texture: TEX.proj.poop,
          tags: ['sticky'],
          pierce,
          radius: 10,
          lifeMs: 1200,
        });
        fired += 1;
        if (fired >= shots) event.remove(false);
      },
    });
  },

  /** 巨型滚屎：charge 缩放伤害/体积/击退，沿拖拽方向滚出 */
  poop_roll: (ctx) => {
    const { scene, player, skill } = ctx;
    const charge = clamp(ctx.charge, 0, 1);
    const damage = lerp(param(skill, 'baseDamage', 30), param(skill, 'maxDamage', 60), charge);
    const scale = lerp(param(skill, 'baseScale', 1.4), param(skill, 'maxScale', 2), charge);
    const knockback = param(skill, 'knockback', 260) * (0.6 + 0.4 * charge);
    scene.spawnProjectile({
      x: player.x,
      y: player.y - 20,
      angle: ctx.aimAngle,
      speed: param(skill, 'speed', 270),
      damage,
      texture: TEX.proj.poop,
      scale,
      radius: 16 * scale,
      pierce: param(skill, 'pierce', 3),
      knockback,
      lifeMs: param(skill, 'lifeMs', 1600),
      tags: ['sticky'],
    });
    scene.shakeCamera(120, 4);
  },

  /** 天降屎星：落点警示 0.5s → AOE + 眩晕 + 污渍 */
  poop_meteor: (ctx) => {
    const { scene, skill } = ctx;
    const fallDelayMs = param(skill, 'fallDelayMs', 500);
    const radius = param(skill, 'radius', 95);
    const damage = param(skill, 'damage', 30);
    const stunMs = param(skill, 'stunMs', 500);
    const stainRadius = param(skill, 'stainRadius', 80);
    const stainDurationMs = param(skill, 'stainDurationMs', 2500);
    const x = ctx.aimX;
    const y = ctx.aimY;

    scene.spawnTelegraph(x, y, radius, fallDelayMs, TAG_COLOR.sticky);
    scene.time.delayedCall(fallDelayMs, () => {
      if (scene.state !== 'playing') return;
      scene.explodeAt(x, y, radius, damage, {
        tags: ['sticky'],
        knockback: 200,
        stunMs,
      });
      spawnStain(
        scene,
        x,
        y,
        stainRadius,
        stainDurationMs,
        param(skill, 'stainTickDamage', STAIN_TICK_DAMAGE),
      );
      scene.shakeCamera(140, 6);
    });
  },

  /** 暴风屎：落点 3s 屎雨，持续伤害 + 减速 */
  poop_storm: (ctx) => {
    const { scene, skill } = ctx;
    scene.spawnArea({
      x: ctx.aimX,
      y: ctx.aimY,
      radius: param(skill, 'radius', 120),
      durationMs: param(skill, 'durationMs', 3000),
      tickIntervalMs: param(skill, 'tickMs', 400),
      damagePerTick: param(skill, 'damagePerTick', 4),
      tags: ['sticky'],
      slowPct: param(skill, 'slowPct', 0.3),
      texture: 'storm',
      kind: 'storm',
      color: TAG_COLOR.sticky,
      alpha: 0.5,
    });
  },

  /** 屎雷：脚下放雷，装填 0.5s，敌人靠近 45 内爆炸 85 范围 + 污渍 */
  poop_mine: (ctx) => {
    const { scene, skill } = ctx;
    const triggerRadius = param(skill, 'triggerRadius', 45);
    const blastRadius = param(skill, 'blastRadius', 85);
    const damage = param(skill, 'damage', 25);
    const stainRadius = param(skill, 'stainRadius', 70);
    const stainDurationMs = param(skill, 'stainDurationMs', 2500);
    const x = ctx.aimX;
    const y = ctx.aimY;

    placeProximityTrap(scene, x, y, {
      armMs: param(skill, 'armMs', 500),
      triggerRadius,
      lifeMs: param(skill, 'lifeMs', 20000),
      color: TAG_COLOR.explosive,
      onTrigger: () => {
        scene.explodeAt(x, y, blastRadius, damage, {
          tags: ['sticky', 'explosive'],
          knockback: 220,
        });
        spawnStain(scene, x, y, stainRadius, stainDurationMs);
        scene.shakeCamera(140, 5);
      },
    });
  },

  /** 开塞露冲刺：冲刺 220 + 清除自身减速 + 原地留滑面 */
  poop_dash: (ctx) => {
    const { scene, player, skill } = ctx;
    const distance = param(skill, 'distance', 220);
    const durationMs = param(skill, 'durationMs', 180);
    const slickRadius = param(skill, 'slickRadius', 70);
    const slickDurationMs = param(skill, 'slickDurationMs', 1800);
    const slowPct = param(skill, 'slowPct', 0.35);

    // 冲刺同时清除玩家自身减速（docs/04 3.1「清除自身减速」）
    player.slowPct = 0;
    player.slowUntil = 0;
    scene.startPlayerDash(ctx.aimAngle, distance, durationMs, 0);

    scene.spawnArea({
      x: player.x,
      y: player.y,
      radius: slickRadius,
      durationMs: slickDurationMs,
      tickIntervalMs: 500,
      tags: ['sticky'],
      slowPct,
      texture: 'slick',
      kind: 'slick',
      color: TAG_COLOR.sticky,
      alpha: 0.45,
    });
  },

  /** 硬便护甲：3s 减伤 40% + 周围减速 20%（减速光环表现） */
  poop_armor: (ctx) => {
    const { scene, player, skill, clock } = ctx;
    const durationMs = param(skill, 'durationMs', 3000);
    const reduction = clamp(param(skill, 'damageReductionPct', 0.4), 0, 1);
    const until = clock + durationMs / 1000;

    player.damageReductionPct = Math.max(player.damageReductionPct, reduction);
    player.damageReductionUntil = Math.max(player.damageReductionUntil, until);

    scene.spawnArea({
      x: player.x,
      y: player.y,
      radius: param(skill, 'auraRadius', 110),
      durationMs,
      tickIntervalMs: 500,
      // 光环只做减速，不附带 sticky 标签（避免误触发标签反应）
      tags: [],
      slowPct: param(skill, 'slowPct', 0.2),
      texture: 'soft',
      kind: 'soft',
      color: TAG_COLOR.sticky,
      alpha: 0.28,
      followPlayer: true,
    });
  },

  /** 便便分身：2s 内 320 范围敌人转向分身，结束时爆炸 95 范围 30 伤 */
  poop_clone: (ctx) => {
    const { scene, skill, clock } = ctx;
    const durationMs = param(skill, 'durationMs', 2000);
    const tauntRadius = param(skill, 'tauntRadius', 320);
    const blastRadius = param(skill, 'blastRadius', 95);
    const damage = param(skill, 'damage', 30);
    const x = scene.player.x;
    const y = scene.player.y;

    // 分身嘲讽：Enemy.updateEnemy 消费 scene.taunt（唯一可用机制）
    scene.taunt = { x, y, until: clock + durationMs / 1000, radius: tauntRadius };

    const ghost = scene.spawnArea({
      x,
      y,
      radius: 40,
      durationMs,
      // 分身本体只做表现，不附带标签（结束爆炸才施加 sticky/explosive）
      tags: [],
      texture: 'soft',
      kind: 'soft',
      color: TAG_COLOR.sticky,
      alpha: 0.45,
    });

    scene.time.delayedCall(durationMs, () => {
      if (scene.taunt && scene.taunt.x === x && scene.taunt.y === y) scene.taunt = null;
      if (ghost && ghost.active) ghost.destroy();
      if (scene.state !== 'playing') return;
      scene.explodeAt(x, y, blastRadius, damage, {
        tags: ['sticky', 'explosive'],
        knockback: 240,
      });
    });
  },

  // ----------------------------------------------------------
  // 滋尿超人（pee）
  // ----------------------------------------------------------

  /** 高压水刀：高速穿透水柱（宽判定 radius = width/2），命中 wet */
  pee_blade: (ctx) => {
    const { scene, player, skill } = ctx;
    const damage = param(skill, 'damage', 45);

    // 高速穿透弹：命中判定半径取 params.width 的一半（docs/04「宽判定 radius 24」）
    scene.spawnProjectile({
      x: player.x,
      y: player.y - 24,
      angle: ctx.aimAngle,
      speed: param(skill, 'speed', 1600),
      damage,
      texture: TEX.proj.waterBig,
      scale: param(skill, 'scale', 1.7),
      radius: param(skill, 'width', 46) / 2,
      pierce: param(skill, 'pierce', 99),
      lifeMs: param(skill, 'lifeMs', 300),
      tags: ['wet'],
      knockback: 120,
    });
  },

  /** 尿池陷阱：落点水洼 6s，减速 35% */
  pee_pool: (ctx) => {
    const { scene, skill } = ctx;
    scene.spawnArea({
      x: ctx.aimX,
      y: ctx.aimY,
      radius: param(skill, 'radius', 90),
      durationMs: param(skill, 'durationMs', 6000),
      tickIntervalMs: 500,
      tags: ['wet'],
      slowPct: param(skill, 'slowPct', 0.35),
      texture: 'puddle',
      kind: 'puddle',
      color: TAG_COLOR.wet,
      alpha: 0.5,
    });
  },

  /** 散射尿花：朝当前朝向扇形 7 发近距离弹幕 */
  pee_scatter: (ctx) => {
    const { scene, player, skill } = ctx;
    const count = Math.max(1, Math.round(param(skill, 'count', 7)));
    const spreadRad = param(skill, 'spreadDeg', 60) * DEG;
    const speed = param(skill, 'speed', 460);
    const damage = param(skill, 'damage', 10);
    const lifeMs = param(skill, 'lifeMs', 700);
    const pierce = param(skill, 'pierce', 0);
    const angles = fanAngles(ctx.aimAngle, spreadRad, count);

    for (const angle of angles) {
      scene.spawnProjectile({
        x: player.x,
        y: player.y - 24,
        angle,
        speed,
        damage,
        texture: TEX.proj.water,
        tags: ['wet'],
        pierce,
        radius: 8,
        lifeMs,
      });
    }
  },

  /** 瀑布灌顶：自身周围大范围尿雨 3s */
  pee_waterfall: (ctx) => {
    const { scene, player, skill } = ctx;
    scene.spawnArea({
      x: player.x,
      y: player.y,
      radius: param(skill, 'radius', 150),
      durationMs: param(skill, 'durationMs', 3000),
      tickIntervalMs: param(skill, 'tickMs', 400),
      damagePerTick: param(skill, 'damagePerTick', 6),
      tags: ['wet'],
      slowPct: param(skill, 'slowPct', 0.3),
      texture: 'storm',
      kind: 'storm',
      color: TAG_COLOR.wet,
      alpha: 0.45,
      followPlayer: true,
    });
  },

  /** 憋尿冲刺：冲刺 240 + 无敌 0.18s，沿途留 3 个水洼 */
  pee_dash: (ctx) => {
    const { scene, player, skill } = ctx;
    const distance = param(skill, 'distance', 240);
    const durationMs = param(skill, 'durationMs', 180);
    const puddleCount = Math.max(1, Math.round(param(skill, 'puddleCount', 3)));
    const puddleRadius = param(skill, 'puddleRadius', 50);
    const puddleDurationMs = param(skill, 'puddleDurationMs', 2500);
    const slowPct = param(skill, 'slowPct', 0.3);

    scene.startPlayerDash(ctx.aimAngle, distance, durationMs, 180);
    for (let i = 0; i < puddleCount; i += 1) {
      scene.time.delayedCall((i * durationMs) / puddleCount, () => {
        if (scene.state !== 'playing') return;
        scene.spawnArea({
          x: player.x,
          y: player.y,
          radius: puddleRadius,
          durationMs: puddleDurationMs,
          tickIntervalMs: 500,
          tags: ['wet'],
          slowPct,
          texture: 'puddle',
          kind: 'puddle',
          color: TAG_COLOR.wet,
          alpha: 0.45,
        });
      });
    }
  },

  /** 尿液沸腾：锁定目标蒸汽爆炸；目标 300 内有 wet 区域时强化 */
  pee_boil: (ctx) => {
    const { scene, skill, target } = ctx;
    if (!target) return;
    const radius = param(skill, 'radius', 110);
    const damage = param(skill, 'damage', 20);
    const stunMs = param(skill, 'stunMs', 600);
    const boosted = hasTagAreaWithin(scene, target.x, target.y, NEARBY_AREA_RADIUS, 'wet');

    if (boosted) {
      scene.explodeAt(target.x, target.y, param(skill, 'wetBonusRadius', 140), param(skill, 'wetBonusDamage', 30), {
        tags: ['wet'],
        stunMs: param(skill, 'wetBonusStunMs', 900),
        knockback: 120,
      });
    } else {
      scene.explodeAt(target.x, target.y, radius, damage, { tags: ['wet'], stunMs, knockback: 120 });
    }

    scene.spawnArea({
      x: target.x,
      y: target.y,
      radius: radius * 0.8,
      durationMs: 800,
      tags: ['wet'],
      texture: 'steam',
      kind: 'steam',
      color: TAG_COLOR.wet,
      alpha: 0.35,
    });
  },

  /** 尿素结晶：锁定目标定身 1s；处于 wet 区域则定身 2s + 15 伤 */
  pee_crystal: (ctx) => {
    const { scene, skill, target } = ctx;
    if (!target) return;
    const rootMs = param(skill, 'rootMs', 1000);
    const radius = param(skill, 'radius', 70);
    const inWet = isInsideTagArea(scene, target.x, target.y, 'wet');

    scene.addTag(target, 'wet');
    if (inWet) {
      scene.explodeAt(target.x, target.y, radius, param(skill, 'damage', 15), {
        tags: ['wet'],
        rootMs: param(skill, 'wetRootMs', 2000),
      });
    } else {
      // 无 wet：只在目标处结晶定身 1s（0 伤害爆炸仅用于表现 + 定身）
      scene.explodeAt(target.x, target.y, radius, 0, { tags: ['wet'], rootMs });
    }
  },

  /** 高压水炮：charge 缩放伤害/爆炸半径；命中爆开水球 */
  pee_cannon: (ctx) => {
    const { scene, player, skill } = ctx;
    const charge = clamp(ctx.charge, 0, 1);
    const damage = lerp(param(skill, 'baseDamage', 25), param(skill, 'maxDamage', 45), charge);
    const radius = lerp(param(skill, 'baseRadius', 60), param(skill, 'maxRadius', 90), charge);

    scene.spawnProjectile({
      x: player.x,
      y: player.y - 24,
      angle: ctx.aimAngle,
      speed: param(skill, 'speed', 300),
      // 直击 + 溅射各半，合计约等于面板伤害，避免主目标双倍
      damage: damage * 0.5,
      texture: TEX.proj.waterBig,
      scale: param(skill, 'scale', 1.4),
      radius: radius * 0.4,
      lifeMs: param(skill, 'lifeMs', 1600),
      tags: ['wet'],
      onHitArea: { radius, damage: damage * 0.5, tags: ['wet'], knockback: 160 },
    });
  },

  // ----------------------------------------------------------
  // 臭屁超人（fart）
  // ----------------------------------------------------------

  /** 连环屁：朝后方（朝向反方向）位移 160，沿途留 3 团屁雾 */
  fart_chain: (ctx) => {
    const { scene, player, skill } = ctx;
    const distance = param(skill, 'distance', 160);
    const durationMs = param(skill, 'durationMs', 200);
    const fogCount = Math.max(1, Math.round(param(skill, 'fogCount', 3)));
    const fogRadius = param(skill, 'fogRadius', 55);
    const fogDurationMs = param(skill, 'fogDurationMs', 2000);
    const tickMs = param(skill, 'tickMs', 500);
    const damagePerTick = param(skill, 'damagePerTick', 3);
    const slowPct = param(skill, 'slowPct', 0.15);

    // 「朝后方」= 朝向 + 180°
    scene.startPlayerDash(ctx.aimAngle + Math.PI, distance, durationMs, 0);
    for (let i = 0; i < fogCount; i += 1) {
      scene.time.delayedCall((i * durationMs) / fogCount, () => {
        if (scene.state !== 'playing') return;
        spawnFogZone(scene, player.x, player.y, fogRadius, fogDurationMs, tickMs, damagePerTick, slowPct);
      });
    }
  },

  /** 臭气炸弹：落点 0.3s 后生成 4s 高浓度屁雾 */
  fart_bomb: (ctx) => {
    const { scene, skill } = ctx;
    const delayMs = param(skill, 'delayMs', 300);
    const radius = param(skill, 'radius', 110);
    const durationMs = param(skill, 'durationMs', 4000);
    const tickMs = param(skill, 'tickMs', 500);
    const damagePerTick = param(skill, 'damagePerTick', 5);
    const slowPct = param(skill, 'slowPct', 0.2);
    const x = ctx.aimX;
    const y = ctx.aimY;

    scene.spawnTelegraph(x, y, radius, delayMs, TAG_COLOR.stinky);
    scene.time.delayedCall(delayMs, () => {
      if (scene.state !== 'playing') return;
      spawnFogZone(scene, x, y, radius, durationMs, tickMs, damagePerTick, slowPct);
    });
  },

  /** 无声屁：2.5s 移速 +50%、禁止普攻，每 0.3s 留小屁雾 */
  fart_silent: (ctx) => {
    const { scene, player, skill, clock } = ctx;
    const durationMs = param(skill, 'durationMs', 2500);
    const fogIntervalMs = Math.max(1, param(skill, 'fogIntervalMs', 300));
    const fogRadius = param(skill, 'fogRadius', 45);
    const fogDurationMs = param(skill, 'fogDurationMs', 1200);
    const tickDamage = param(skill, 'tickDamage', 2);
    const tickMs = param(skill, 'tickMs', 500);
    const until = clock + durationMs / 1000;

    player.speedBuffPct = Math.max(player.speedBuffPct, param(skill, 'speedPct', 0.5));
    player.speedBuffUntil = Math.max(player.speedBuffUntil, until);
    player.stealthNoAttackUntil = Math.max(player.stealthNoAttackUntil, until);

    const intervals = Math.max(1, Math.floor(durationMs / fogIntervalMs));
    let fired = 0;
    const event = scene.time.addEvent({
      delay: fogIntervalMs,
      repeat: intervals - 1,
      callback: () => {
        if (scene.state !== 'playing' || !player.active) {
          event.remove(false);
          return;
        }
        spawnFogZone(scene, player.x, player.y, fogRadius, fogDurationMs, tickMs, tickDamage, 0);
        fired += 1;
        if (fired >= intervals) event.remove(false);
      },
    });
  },

  /** 毒气室：引爆自身 500 范围内所有 stinky 区域；无则自身周围爆炸 */
  fart_gaschamber: (ctx) => {
    const { scene, skill } = ctx;
    const scanRadius = param(skill, 'scanRadius', 500);
    const blastRadius = param(skill, 'blastRadius', 120);
    const damage = param(skill, 'damage', 25);
    const stunMs = param(skill, 'stunMs', 500);
    const px = scene.player.x;
    const py = scene.player.y;

    const fogs = scene.areaEffects.filter(
      (area) =>
        area.active && !!area.spec.tags?.includes('stinky') && dist(area.x, area.y, px, py) <= scanRadius,
    );

    if (fogs.length === 0) {
      scene.explodeAt(px, py, param(skill, 'fallbackRadius', 140), param(skill, 'fallbackDamage', 30), {
        tags: ['stinky', 'fire', 'explosive'],
        stunMs,
        knockback: 240,
      });
      scene.shakeCamera(200, 8);
      return;
    }

    for (const fog of fogs) {
      scene.explodeAt(fog.x, fog.y, blastRadius, damage, {
        tags: ['stinky', 'fire', 'explosive'],
        stunMs,
        knockback: 200,
      });
      fog.destroy();
    }
    scene.shakeCamera(220, 9);
  },

  /** 沼气喷发：落点火焰爆炸；附近有屁雾时强化半径与伤害 */
  fart_methane: (ctx) => {
    const { scene, skill } = ctx;
    const x = ctx.aimX;
    const y = ctx.aimY;
    const radius = param(skill, 'radius', 130);
    const damage = param(skill, 'damage', 30);
    const bonusRadius = param(skill, 'bonusRadius', 170);
    const boosted = hasTagAreaWithin(scene, x, y, bonusRadius, 'stinky');

    scene.explodeAt(
      x,
      y,
      boosted ? bonusRadius : radius,
      boosted ? param(skill, 'bonusDamage', 50) : damage,
      { tags: ['stinky', 'fire', 'explosive'], knockback: 220 },
    );
  },

  /** 臭屁追踪弹：慢速追踪弹，命中生成屁雾 */
  fart_tracker: (ctx) => {
    const { scene, player, skill, target } = ctx;
    if (!target) return;
    const fogRadius = param(skill, 'fogRadius', 50);
    const fogDurationMs = param(skill, 'fogDurationMs', 2000);
    const tickDamage = param(skill, 'tickDamage', 2);
    const tickMs = param(skill, 'tickMs', 500);

    scene.spawnProjectile({
      x: player.x,
      y: player.y - 24,
      angle: ctx.aimAngle,
      target,
      homing: { turnRate: param(skill, 'turnRate', 2.6), target },
      speed: param(skill, 'speed', 180),
      damage: param(skill, 'damage', 12),
      texture: TEX.proj.tracker,
      scale: param(skill, 'scale', 1.1),
      radius: 10,
      lifeMs: param(skill, 'lifeMs', 4000),
      tags: ['stinky'],
      onHitSpawnArea: {
        x: target.x,
        y: target.y,
        radius: fogRadius,
        durationMs: fogDurationMs,
        tickIntervalMs: tickMs,
        damagePerTick: tickDamage,
        tags: ['stinky'],
        texture: 'fog',
        kind: 'fog',
        color: TAG_COLOR.stinky,
        alpha: 0.5,
      },
    });
  },

  /** 窒息云：身周大范围屁雾 4s，持续伤害 + 减速 */
  fart_suffocate: (ctx) => {
    const { scene, player, skill } = ctx;
    scene.spawnArea({
      x: player.x,
      y: player.y,
      radius: param(skill, 'radius', 160),
      durationMs: param(skill, 'durationMs', 4000),
      tickIntervalMs: param(skill, 'tickMs', 500),
      damagePerTick: param(skill, 'damagePerTick', 4),
      tags: ['stinky'],
      slowPct: param(skill, 'slowPct', 0.25),
      texture: 'fog',
      kind: 'fog',
      color: TAG_COLOR.stinky,
      alpha: 0.5,
      followPlayer: true,
    });
  },

  /** 屁雾隐身：闪避 30% + 移速 +10%，每秒耗 10 屁量，最多 4s */
  fart_stealth: (ctx) => {
    const { scene, player, skill, clock } = ctx;
    const maxDurationMs = param(skill, 'maxDurationMs', 4000);
    const drainPerSec = param(skill, 'drainPerSec', 10);
    const endAt = clock + maxDurationMs / 1000;

    player.dodgeChance = Math.max(player.dodgeChance, param(skill, 'dodgePct', 0.3));
    player.dodgeUntil = Math.max(player.dodgeUntil, endAt);
    player.speedBuffPct = Math.max(player.speedBuffPct, param(skill, 'speedPct', 0.1));
    player.speedBuffUntil = Math.max(player.speedBuffUntil, endAt);

    // 首次释放不扣资源（SkillSystem 对 drainPerSec 技能跳过首扣），
    // 行为内部从第 1 秒起每秒 drain 一次；耗尽立即结束增益。
    const drainTicks = Math.max(1, Math.floor(maxDurationMs / 1000));
    if (drainTicks > 0) {
      const event = scene.time.addEvent({
        delay: 1000,
        repeat: drainTicks - 1,
        callback: () => {
          if (scene.state !== 'playing') {
            event.remove(false);
            return;
          }
          const now = scene.clockSec;
          if (!scene.consumeResource(drainPerSec)) {
            // 资源耗尽：立即结束增益
            event.remove(false);
            player.dodgeUntil = Math.min(player.dodgeUntil, now);
            player.speedBuffUntil = Math.min(player.speedBuffUntil, now);
          }
        },
      });
    }

    scene.spawnArea({
      x: player.x,
      y: player.y,
      radius: 34,
      durationMs: maxDurationMs,
      // 隐身视觉雾：只做表现，不施加 stinky（避免触发玩家屁雾闪避/标签反应）
      tags: [],
      texture: 'fog',
      kind: 'fog',
      color: TAG_COLOR.stinky,
      alpha: 0.3,
      followPlayer: true,
    });
  },
};
