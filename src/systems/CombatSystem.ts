// ============================================================
// CombatSystem —— 碰撞注册、三职业自动普攻、伤害/暴击/吸血、玩家受伤、死亡结算
// 契约：docs/03-接口契约.md §4.3；普攻行为见 docs/04 §2.1；伤害流见 docs/02 §6/§8
// 边界：只调用 GameScene 公共 API（docs/03 §5）+ 实体公开字段/方法；
//       不实现技能内部逻辑（技能行为在 skillBehaviors.ts）。
// ============================================================

import { MAP_SIZE } from '../config';
import { applyTags } from './ReactionSystem';
import { applyRoot, applySlow } from './StatusSystem';
import { onEnemyKilled } from './DropSystem';
import type { Enemy } from '../entities/Enemy';
import type { Player } from '../entities/Player';
import type { Projectile } from '../entities/Projectile';
import type { GameScene } from '../scenes/GameScene';
import type { AreaSpec, BasicAttackConfig, DamageOptions, ProjectileSpec, Tag } from '../types';
import { TEX } from '../utils/TextureFactory';
import { clamp } from '../utils/MathUtils';

// ------------------------------------------------------------
// 普攻附加效果常量
// 来源：docs/04 §2.1（这些效果在 characters.ts 的 BasicAttackConfig 中没有字段，
//       由本系统按文档数值实现；调参时需同步 docs/04）
// ------------------------------------------------------------
/** 硬便弹触发阈值：资源 ≥ 95% 上限（docs/04 §2.1） */
const HARD_POOP_RESOURCE_RATIO = 0.95;
/** 硬便弹伤害倍率 */
const HARD_POOP_DAMAGE_MULT = 2;
/** 硬便弹定身时长（毫秒） */
const HARD_POOP_ROOT_MS = 500;
/** 硬便弹贴图放大 */
const HARD_POOP_SCALE = 1.2;
/** 普通便便命中减速比例与时长 */
const POOP_SLOW_PCT = 0.3;
const POOP_SLOW_MS = 1000;
/** 便便污渍：半径 / 持续 / tick / 每 tick 伤害（docs/04 §2.1） */
const STAIN_RADIUS = 45;
const STAIN_DURATION_MS = 2500;
const STAIN_TICK_MS = 500;
const STAIN_DAMAGE = 2;
/** 水刀（大水滴）触发阈值：资源 ≥ 95% 上限 */
const BIG_WATER_RESOURCE_RATIO = 0.95;
/** 水刀伤害倍率与穿透次数 */
const BIG_WATER_DAMAGE_MULT = 2.5;
const BIG_WATER_PIERCE = 3;
/** 水渍：半径 / 持续（docs/04 §2.1） */
const WATER_STAIN_RADIUS = 45;
const WATER_STAIN_DURATION_MS = 1500;
/** 屁雾拖尾：持续 / tick / 每 tick 伤害 / 减速 */
const FOG_DURATION_MS = 2200;
const FOG_TICK_MS = 500;
const FOG_DAMAGE = 2;
const FOG_SLOW_PCT = 0.15;
const FOG_ALPHA = 0.42;
/** 普攻投射物出生点相对玩家脚底的上抬（像素，视觉常量） */
const MUZZLE_LIFT = 16;
/** 击退换算：knockback(力度) × 该比例 = 像素位移，并限制上限 */
const KNOCKBACK_PIXEL_RATIO = 0.06;
const MAX_KNOCKBACK_PX = 40;
/** 敌人死亡分裂时的散开半径（像素） */
const SPLIT_SCATTER_PX = 26;
/** 击退/分裂坐标的安全边界（像素） */
const WORLD_EDGE = 20;
/** 飘字字号与颜色（视觉常量） */
const DMG_TEXT_SIZE = 14;
const CRIT_TEXT_SIZE = 18;
const DMG_COLOR = '#ffffff';
const CRIT_COLOR = '#ffb300';
const DODGE_COLOR = '#81c784';
/** 伤害飘字的最小值（低于该值不飘字，防止跳字刷屏） */
const MIN_TEXT_DAMAGE = 1;

/**
 * 普攻命中附加效果（按 ProjectileSpec 对象身份记账）。
 * 用 WeakMap 键控 spec：投射物回池复用时 spec 会换成新对象，天然不会串味；
 * 技能行为自己 spawn 的投射物没有条目，也不会被误用。
 */
interface BasicHitExtras {
  slowPct?: number;
  slowMs?: number;
  rootMs?: number;
  stain?: AreaSpec;
}

const basicHitExtras = new WeakMap<ProjectileSpec, BasicHitExtras>();

// ============================================================
// 碰撞注册
// ============================================================

/**
 * 创建 overlap：projectiles × enemies、player × enemies；并确保世界边界碰撞生效。
 * 由 GameScene.create 调用一次（场景重启会重建物理组，允许再次调用）。
 */
export function setupCombat(scene: GameScene): void {
  scene.physics.world.setBounds(0, 0, MAP_SIZE, MAP_SIZE);
  scene.player.setCollideWorldBounds(true);

  scene.physics.add.overlap(scene.projectiles, scene.enemies, (objA, objB) => {
    const projectile = objA as unknown as Projectile;
    const enemy = objB as unknown as Enemy;
    if (!projectile.active || !enemy.active) return;
    handleProjectileHit(scene, projectile, enemy);
  });

  scene.physics.add.overlap(scene.player, scene.enemies, (_objA, objB) => {
    const enemy = objB as unknown as Enemy;
    if (!enemy.active || !scene.player.active) return;
    handlePlayerEnemyContact(scene, scene.player, enemy);
  });
}

// ============================================================
// 自动普攻（唯一全局自动索敌）
// ============================================================

/**
 * 每帧：攻击 CD、自动索敌、资源检查、三职业普攻（便便减速+污渍+硬便 / 尿柱穿透 / 屁雾）。
 * 无敌人不攻击、不耗资源；`stealthNoAttackUntil`（无声屁）期间不攻击。
 */
export function updateBasicAttack(scene: GameScene, _dtSec: number, clockSec: number): void {
  if (scene.state !== 'playing') return;

  const player = scene.player;
  if (!player || !player.active) return;
  if (clockSec < player.attackReadyAt) return;
  if (clockSec < player.stealthNoAttackUntil) return;

  const cfg = player.cfg.basicAttack;

  // 臭屁超人：移动时脚下持续留下浓雾（不依赖索敌；静止不长雾）
  if (cfg.kind === 'fog') {
    updateFartTrail(scene, player, cfg, clockSec);
    return;
  }

  const target = scene.nearestEnemy(player.x, player.y, cfg.range);
  if (!target) return;

  // 资源不足：不攻击、不扣资源
  if (player.resource < cfg.resourceCost) return;
  // 普攻直接扣资源但不触发回复延迟；否则自动连射会永久压住回复。
  // 滋尿超人例外：保留“停火 0.5s 后才回水”的节奏（D07/04 §2.1）。
  player.resource -= cfg.resourceCost;
  if (player.charId === 'pee') player.lastActionAt = clockSec;

  player.attackReadyAt = clockSec + cfg.interval;

  switch (cfg.kind) {
    case 'lob':
      fireLob(scene, player, cfg, target);
      break;
    case 'stream':
      fireStream(scene, player, cfg, target);
      break;
    default:
      break;
  }
}

/** 资源占比（0–1）：硬便/水刀阈值判定用 */
function resourceRatio(player: Player): number {
  return player.maxResource > 0 ? player.resource / player.maxResource : 0;
}

/**
 * 大便超人：自动抛射便便；资源满/被动触发时改为硬便弹（伤害×2 + 定身）。
 * 普通弹命中额外：减速 30% 1s + 落点污渍（半径 45，2.5s，每 0.5s 2 伤 + sticky）。
 */
function fireLob(
  scene: GameScene,
  player: Player,
  cfg: BasicAttackConfig,
  target: Enemy,
): void {
  // 判定顺序（docs/04 §2.1）：先资源满阈值，再被动概率
  const hard =
    resourceRatio(player) >= HARD_POOP_RESOURCE_RATIO ||
    Math.random() < player.stats.hardPoopChance;

  const spec: ProjectileSpec = {
    x: player.x,
    y: player.y - MUZZLE_LIFT,
    target,
    speed: cfg.projectileSpeed,
    damage: hard ? cfg.damage * HARD_POOP_DAMAGE_MULT : cfg.damage,
    texture: hard ? TEX.proj.hardpoop : TEX.proj.poop,
    scale: hard ? HARD_POOP_SCALE : 1,
    radius: hard ? 12 : 10,
    tags: cfg.tags,
    pierce: cfg.pierce,
  };

  basicHitExtras.set(
    spec,
    hard
      ? { rootMs: HARD_POOP_ROOT_MS }
      : {
          slowPct: POOP_SLOW_PCT,
          slowMs: POOP_SLOW_MS,
          stain: makeStainSpec(STAIN_RADIUS, STAIN_DURATION_MS, STAIN_DAMAGE, ['sticky']),
        },
  );

  scene.spawnProjectile(spec);
}

/**
 * 滋尿超人：高速水柱（穿透 1），命中 wet；资源满时下一发为大水刀（伤害×2.5、穿透 3、留水渍）。
 */
function fireStream(
  scene: GameScene,
  player: Player,
  cfg: BasicAttackConfig,
  target: Enemy,
): void {
  const big = resourceRatio(player) >= BIG_WATER_RESOURCE_RATIO;

  const spec: ProjectileSpec = {
    x: player.x,
    y: player.y - MUZZLE_LIFT,
    target,
    speed: cfg.projectileSpeed,
    damage: big ? cfg.damage * BIG_WATER_DAMAGE_MULT : cfg.damage,
    texture: big ? TEX.proj.waterBig : TEX.proj.water,
    radius: big ? 12 : 7,
    tags: cfg.tags,
    pierce: big ? BIG_WATER_PIERCE : cfg.pierce,
  };

  if (big) {
    basicHitExtras.set(spec, {
      stain: makeStainSpec(WATER_STAIN_RADIUS, WATER_STAIN_DURATION_MS, 0, ['wet'], 'puddle'),
    });
  }

  scene.spawnProjectile(spec);
}

/**
 * 臭屁超人普攻：移动时在脚下留下浓雾（拖尾）；雾持续伤害 + 减速，随时间消散。
 * 静止不长雾、不耗资源；半径受 `fogSizeMult` 影响（黄豆等被动）。
 */
function updateFartTrail(
  scene: GameScene,
  player: Player,
  cfg: BasicAttackConfig,
  clockSec: number,
): void {
  if (clockSec < player.attackReadyAt) return;
  if (Math.hypot(player.moveX, player.moveY) <= 0.1) return;
  if (player.resource < cfg.resourceCost) return;

  player.resource -= cfg.resourceCost;
  player.attackReadyAt = clockSec + cfg.interval;

  const radius = Math.max(16, (cfg.areaRadius ?? 70) * player.stats.fogSizeMult);
  scene.spawnArea({
    x: player.x,
    y: player.y - 6,
    radius,
    durationMs: FOG_DURATION_MS,
    tickIntervalMs: FOG_TICK_MS,
    damagePerTick: cfg.damage > 0 ? cfg.damage : FOG_DAMAGE,
    tags: cfg.tags,
    slowPct: FOG_SLOW_PCT,
    texture: 'fog',
    kind: 'fog',
    color: 0x9ccc65,
    alpha: FOG_ALPHA,
    sourceSkill: 'basic_fog_trail',
  });
}

/** 构造污渍/水渍区域规格（坐标由命中点覆盖） */
function makeStainSpec(
  radius: number,
  durationMs: number,
  damagePerTick: number,
  tags: Tag[],
  texture: 'stain' | 'puddle' = 'stain',
): AreaSpec {
  return {
    x: 0,
    y: 0,
    radius,
    durationMs,
    tickIntervalMs: STAIN_TICK_MS,
    damagePerTick,
    tags,
    texture,
    kind: texture,
    color: texture === 'stain' ? 0x8d6e63 : 0x4fc3f7,
    alpha: 0.5,
  };
}

// ============================================================
// 命中结算
// ============================================================

/**
 * 投射物命中敌人：伤害（含暴击/加成/吸血）+ 标签 + 击退 + onHitArea + onHitSpawnArea
 * + 普攻附加效果 + 死亡结算。
 */
export function handleProjectileHit(
  scene: GameScene,
  projectile: Projectile,
  enemy: Enemy,
): void {
  if (!projectile.active || !enemy.active) return;
  if (projectile.hits.has(enemy)) return;

  const spec = projectile.spec;
  if (!spec) {
    projectile.deactivate();
    return;
  }

  const clockSec = scene.clockSec;
  const hitX = projectile.x;
  const hitY = projectile.y;

  const opts: DamageOptions = {
    tags: spec.tags,
    knockback: spec.knockback,
    sourceX: hitX,
    sourceY: hitY,
  };
  applyDamage(scene, enemy, spec.damage, opts, clockSec);

  // 击退（伤害结算后按投射物方向推开）
  if (spec.knockback && enemy.active) applyKnockback(enemy, hitX, hitY, spec.knockback);

  // 普攻附加效果（便便减速/硬便定身/污渍、大水刀水渍）
  const extras = basicHitExtras.get(spec);
  if (extras && enemy.active) {
    if (extras.slowPct !== undefined) {
      applySlow(enemy, extras.slowPct, extras.slowMs ?? 0, clockSec);
    }
    if (extras.rootMs !== undefined) applyRoot(enemy, extras.rootMs, clockSec);
    if (extras.stain) scene.spawnArea({ ...extras.stain, x: hitX, y: hitY });
  }

  // 命中范围伤害（技能行为通过 spec.onHitArea 声明）
  if (spec.onHitArea) {
    scene.damageEnemiesInRadius(
      hitX,
      hitY,
      spec.onHitArea.radius,
      spec.onHitArea.damage,
      spec.onHitArea.tags,
      { sourceX: hitX, sourceY: hitY, knockback: spec.onHitArea.knockback },
    );
  }

  // 命中生成区域（技能行为通过 spec.onHitSpawnArea 声明）
  if (spec.onHitSpawnArea) {
    scene.spawnArea({ ...spec.onHitSpawnArea, x: hitX, y: hitY });
  }

  // 穿透记账（满穿透时内部 deactivate；spec 在 deactivate 后置空，故前面已本地取值）
  projectile.registerHit(enemy);

  if (enemy.active && enemy.hp <= 0) resolveEnemyDeath(scene, enemy);
}

/**
 * 玩家与敌人接触：每只敌人独立接触 CD、玩家 i-frame（由 Player 内部处理）、
 * 马桶怪接触减速；死亡判定交给 GameScene（这里只结算伤害）。
 */
export function handlePlayerEnemyContact(
  scene: GameScene,
  player: Player,
  enemy: Enemy,
): void {
  if (scene.state !== 'playing' || !player.active || !enemy.active) return;

  const clockSec = scene.clockSec;
  // 玩家无敌帧内不消耗敌人接触 CD，也无伤害（i-frame 由 Player.applyDamage 维护）
  if (clockSec < player.invulnUntil) return;
  // 每只敌人独立接触伤害 CD（docs/04 §7 contactCooldown）
  if (clockSec < enemy.nextContactAt) return;

  enemy.nextContactAt = clockSec + enemy.cfg.contactCooldown;
  damagePlayer(scene, enemy.damage, clockSec);

  const slowOnContact = enemy.cfg.slowOnContact;
  if (slowOnContact && player.active) {
    player.applySlow(slowOnContact.pct, slowOnContact.ms, clockSec);
  }
}

// ============================================================
// 伤害
// ============================================================

/**
 * 对敌人造成伤害：伤害倍率 → 暴击 → 屎尿屁加成 → 扣血/飘字/吸血/累计伤害 → 标签。
 * 不负责死亡结算（由调用方或 GameScene.dealDamage 判定）。
 * @returns 实际造成的伤害（不足则按剩余血量）
 */
export function applyDamage(
  scene: GameScene,
  enemy: Enemy,
  amount: number,
  opts: DamageOptions,
  clockSec: number,
): number {
  if (!enemy.active || enemy.hp <= 0 || !(amount > 0)) return 0;

  const player = scene.player;
  const stats = player.stats;
  const tags = opts.tags;

  let damage = amount * stats.damageMult;

  // 暴击（被动暴击牙 / 场景默认 1.5 倍）
  const crit = opts.canCrit !== false && scene.critRoll();
  if (crit) damage *= scene.getCritMultiplier();

  // 屎尿屁加成：stinky 伤害吃臭鸡蛋类被动（opts.stinkyBonus 显式声明或标签含 stinky）
  const stinky = opts.stinkyBonus === true || (tags !== undefined && tags.includes('stinky'));
  if (stinky) damage *= stats.stinkyDamageMult;

  const actual = Math.min(enemy.hp, damage);
  if (!(actual > 0)) {
    // 仍要施加标签（纯标签命中）
    if (tags && tags.length > 0) applyTags(scene, enemy, tags, clockSec);
    return 0;
  }

  enemy.hp -= actual;
  scene.damageDealt += actual;

  // 飘字（小于 1 的伤害不飘，避免跳字刷屏）
  if (actual >= MIN_TEXT_DAMAGE) {
    const text = `${Math.round(actual)}${crit ? '!' : ''}`;
    scene.floatText(
      enemy.x,
      enemy.y - 10,
      text,
      crit ? CRIT_COLOR : DMG_COLOR,
      crit ? CRIT_TEXT_SIZE : DMG_TEXT_SIZE,
    );
  }

  // 吸血（被动吸血虫）
  if (stats.lifeStealPct > 0) player.heal(actual * stats.lifeStealPct);

  // 标签写入（反应由 ReactionSystem 触发；致死一击不再施加标签）
  if (tags && tags.length > 0 && enemy.hp > 0) applyTags(scene, enemy, tags, clockSec);

  return actual;
}

/**
 * 玩家受到伤害：i-frame/闪避/护盾/减伤由 Player.applyDamage 处理，这里负责表现与 HUD。
 */
export function damagePlayer(scene: GameScene, amount: number, clockSec: number): void {
  const player = scene.player;
  if (!player || !player.active || !(amount > 0)) return;
  // 调试：?god=1 免疫伤害（仅用于 Boss/耐久验收）
  if (scene.debugGod) return;

  const result = player.applyDamage(amount, clockSec);
  if (result.dodged) {
    scene.floatText(player.x, player.y - 18, '闪避', DODGE_COLOR, DMG_TEXT_SIZE);
    scene.emitHud();
    return;
  }
  if (result.taken > 0) {
    scene.floatText(
      player.x,
      player.y - 18,
      `-${Math.round(result.taken)}`,
      '#ef5350',
      CRIT_TEXT_SIZE,
    );
    scene.shakeCamera(120, 3);
  }
  scene.emitHud();
}

// ============================================================
// 死亡结算
// ============================================================

/**
 * 敌人死亡结算：击杀数、掉落、分裂、Boss 清理、从场景移除。
 * 重复调用安全（enemy.die() 后 active=false 直接返回）。
 */
export function resolveEnemyDeath(scene: GameScene, enemy: Enemy): void {
  if (!enemy.active) return;

  const isBoss = enemy.boss;
  const isElite = enemy.elite;
  const x = enemy.x;
  const y = enemy.y;

  scene.kills += 1;
  onEnemyKilled(scene, enemy);

  // 先移除再分裂，避免分裂产物被 80 上限以外的逻辑漏算
  enemy.die();
  const index = scene.enemyList.indexOf(enemy);
  if (index >= 0) scene.enemyList.splice(index, 1);
  scene.enemies.remove(enemy, true, true);

  const split = enemy.cfg.splitInto;
  if (split) {
    for (let i = 0; i < split.count; i += 1) {
      const angle = (Math.PI * 2 * i) / Math.max(1, split.count);
      scene.spawnEnemyAt(
        split.kind,
        clamp(x + Math.cos(angle) * SPLIT_SCATTER_PX, WORLD_EDGE, MAP_SIZE - WORLD_EDGE),
        clamp(y + Math.sin(angle) * SPLIT_SCATTER_PX, WORLD_EDGE, MAP_SIZE - WORLD_EDGE),
      );
    }
  }

  if (isBoss) {
    scene.shakeCamera(420, 8);
    scene.floatText(x, y - 48, `${enemy.cfg.name} 击破!`, '#ffd54f', 22);
    scene.toast('Boss 已击败！', '#ffd54f');
  } else if (isElite) {
    scene.floatText(x, y - 28, '精英击破', '#ffd54f', 14);
  }
}

// ============================================================
// 内部工具
// ============================================================

/** 沿「伤害源 → 敌人」方向位移一段距离（击退；敌人 AI 每帧覆盖速度，故用位置位移） */
function applyKnockback(enemy: Enemy, fromX: number, fromY: number, knockback: number): void {
  if (!(knockback > 0) || !enemy.active) return;
  const dx = enemy.x - fromX;
  const dy = enemy.y - fromY;
  const len = Math.hypot(dx, dy);
  if (len < 0.0001) return;

  const px = Math.min(MAX_KNOCKBACK_PX, knockback * KNOCKBACK_PIXEL_RATIO);
  enemy.setPosition(
    clamp(enemy.x + (dx / len) * px, WORLD_EDGE, MAP_SIZE - WORLD_EDGE),
    clamp(enemy.y + (dy / len) * px, WORLD_EDGE, MAP_SIZE - WORLD_EDGE),
  );
}
