// ============================================================
// DropSystem —— 掉落生成、磁吸/拾取结算、满槽触发替换
// 契约：docs/03-接口契约.md §4.6；掉落表见 docs/04 §8.2
// 边界：拾取结算只调用 GameScene 公共 API（requestSkillPickup / requestItemSkillPickup /
//       addPassivePickup / addResource / player.gainExp），不直接操作技能槽。
// ============================================================

import { CAPS, DROP, ELITE, PASSIVE_FULL_EXP, SKILL_PICKUP_SPLIT } from '../data/balance';
import { ITEM_SKILL_LIST } from '../data/itemSkills';
import { getPassivePool } from '../data/items';
import { CHARACTER_SKILLS } from '../data/skills';
import { MAP_SIZE } from '../config';
import { Pickup } from '../entities/Pickup';
import type { Enemy } from '../entities/Enemy';
import type { GameScene } from '../scenes/GameScene';
import type { ItemSkillConfig, PickupKind, SkillConfig } from '../types';
import { clamp, dist2, pickOne } from '../utils/MathUtils';

/** 掉落物离地图边缘的最小距离（像素） */
const DROP_EDGE = 20;
/** 经验/资源球的拾取判定半径（像素；大于该值才由磁吸拉动） */
const ORB_COLLECT_RADIUS = 30;
/** 主掉落落点相对敌人脚底的上抬（像素，视觉常量） */
const DROP_LIFT = 8;
/** 额外掉落物的随机散布半径（像素，避免完全重叠） */
const SCATTER_RADIUS = 18;
/** 技能池两池皆空时的补偿经验（docs/04 §8.2） */
const EMPTY_SKILL_POOL_EXP = 20;
/** 被动格上限（docs/03 §3.1：Player.passives ≤ 6） */
const MAX_PASSIVES = 6;
/** 同屏经验/资源球合并时的最小价值（低于该值直接丢弃） */
const MIN_ORB_VALUE = 1;
/** 技能掉落保底：连续 N 次击杀未掉技能时强制掉一个（避免长时间没有任何技能） */
const SKILL_PITY_KILLS = 10;
/** 每局保底计数（WeakMap 随场景回收，重开自动清零） */
const skillPity = new WeakMap<GameScene, number>();

/** 技能掉落候选（kind 决定进主动槽/道具槽） */
interface SkillDrop {
  kind: 'activeSkill' | 'itemSkill';
  id: string;
}

/**
 * 生成一个掉落物。
 * 掉落物数量达上限时移除最旧：经验/资源球按 value 直接合并给玩家（docs/04 §8.2）。
 * @returns 新掉落物；创建失败返回 null
 */
export function spawnPickup(
  scene: GameScene,
  kind: PickupKind,
  id: string,
  x: number,
  y: number,
  value = 0,
): Pickup | null {
  trimOverflow(scene);

  const px = clamp(x, DROP_EDGE, MAP_SIZE - DROP_EDGE);
  const py = clamp(y, DROP_EDGE, MAP_SIZE - DROP_EDGE);
  const pickup = new Pickup(scene, px, py, kind, id, value);
  scene.pickups.push(pickup);
  return pickup;
}

/**
 * 敌人死亡掉落：经验必掉 + 技能/道具/被动/资源概率掉落 + 精英/Boss 特殊掉落。
 * 由 CombatSystem.resolveEnemyDeath 调用（击杀数已 +1）。
 */
export function onEnemyKilled(scene: GameScene, enemy: Enemy): void {
  const player = scene.player;
  if (!player) return;
  // ?demo=1 演示模式：关闭掉落，避免满槽弹窗打断
  if (scene.debugNoDrops) return;

  const isBoss = enemy.boss;
  const isElite = enemy.elite;
  const baseX = enemy.x;
  const baseY = enemy.y - Math.max(DROP_LIFT, enemy.cfg.radius);

  // ---- Boss：300 经验（自动吸附）+ 100% 主动技能 + 100% 道具技能 + 25% 被动 ----
  if (isBoss) {
    spawnPickup(scene, 'exp', '', player.x, player.y, DROP.bossExp);
    const bossActive = pickSkillDrop(scene, 'activeSkill');
    if (bossActive) spawnPickup(scene, bossActive.kind, bossActive.id, baseX, baseY);
    const bossItem = pickSkillDrop(
      scene,
      'itemSkill',
      bossActive ? new Set([bossActive.id]) : undefined,
    );
    if (bossItem) spawnPickup(scene, bossItem.kind, bossItem.id, baseX + SCATTER_RADIUS, baseY);
    if (Math.random() < DROP.bossPassiveChance) dropPassive(scene, baseX, baseY);
    return;
  }

  // ---- 经验球：必掉（精英 ×2.5）----
  const expValue = Math.max(
    MIN_ORB_VALUE,
    Math.round(enemy.cfg.exp * (isElite ? ELITE.exp : 1)),
  );
  spawnPickup(scene, 'exp', '', baseX, baseY, expValue);

  // 大经验球（×2）：普通 15% / 精英 25%
  const bigExpChance = isElite ? DROP.eliteBigExpChance : DROP.normalBigExpChance;
  if (Math.random() < bigExpChance) {
    scatterPickup(scene, 'exp', '', baseX, baseY, expValue);
  }

  // ---- 技能掉落（主动 + 道具技能按 70/30 拆池；某池为空回退；10 杀保底）----
  const pity = (skillPity.get(scene) ?? 0) + 1;
  skillPity.set(scene, pity);
  const forceSkill = pity >= SKILL_PITY_KILLS;
  const skillChance = isElite
    ? DROP.eliteActiveSkillChance + DROP.eliteItemSkillChance
    : DROP.normalActiveSkillChance + DROP.normalItemSkillChance;
  if (forceSkill || Math.random() < skillChance) {
    const drop = pickSkillDrop(scene);
    if (drop) {
      skillPity.set(scene, 0);
      spawnPickup(scene, drop.kind, drop.id, baseX, baseY);
    } else {
      // 两池皆空（技能全在槽里）→ +20 经验
      skillPity.set(scene, 0);
      player.gainExp(EMPTY_SKILL_POOL_EXP);
      scene.floatText(baseX, baseY, `+${EMPTY_SKILL_POOL_EXP} 经验`, '#4dd0e1', 14);
    }
  }

  // ---- 被动掉落（满 6 格 → +15 经验且不生成掉落）----
  const passiveChance = isElite ? DROP.elitePassiveChance : DROP.normalPassiveChance;
  if (Math.random() < passiveChance) dropPassive(scene, baseX, baseY);

  // ---- 资源球 ----
  const resourceChance = isElite ? DROP.eliteResourceChance : DROP.normalResourceChance;
  if (Math.random() < resourceChance) {
    scatterPickup(scene, 'resource', '', baseX, baseY, DROP.resourceOrbValue);
  }
}

/**
 * 每帧：更新掉落物（浮动 + 磁吸）、拾取判定、入包/加经验、满槽触发替换。
 * 技能/道具槽满时由 scene.requestSkillPickup / requestItemSkillPickup 暂停并弹面板，
 * 因此同一帧最多处理一个技能类拾取（处理完立即结束本帧循环）。
 */
export function updatePickups(scene: GameScene, dtSec: number, clockSec: number): void {
  const player = scene.player;
  if (!player || !player.active || scene.state !== 'playing') return;

  const list = scene.pickups;
  const skillRange = Math.max(0, player.stats.pickupRange);
  const orbRange2 = ORB_COLLECT_RADIUS * ORB_COLLECT_RADIUS;
  const skillRange2 = skillRange * skillRange;

  for (let i = list.length - 1; i >= 0; i -= 1) {
    const pickup = list[i];
    if (!pickup) continue;
    if (!pickup.active) {
      list.splice(i, 1);
      continue;
    }

    pickup.updatePickup(dtSec, clockSec);

    // 满槽替换/丢弃后的短暂锁：避免多个技能掉落连环弹窗
    const isSkillPickup = pickup.kind === 'activeSkill' || pickup.kind === 'itemSkill';
    if (isSkillPickup && clockSec < scene.pickupLockUntil) continue;

    const isOrb = pickup.kind === 'exp' || pickup.kind === 'resource';
    const reach2 = isOrb ? orbRange2 : skillRange2;
    if (dist2(pickup.x, pickup.y, player.x, player.y) > reach2) continue;

    // 拾取并结算；技能类拾取可能触发暂停/替换面板 → 结束本帧
    const pauseWorld = collect(scene, pickup);
    if (!pickup.active) list.splice(i, 1);
    if (pauseWorld) return;
  }
}

// ============================================================
// 内部
// ============================================================

/** 结算一次拾取；返回 true 表示本帧应停止继续处理（技能满槽暂停） */
function collect(scene: GameScene, pickup: Pickup): boolean {
  const player = scene.player;

  switch (pickup.kind) {
    case 'exp': {
      const leveled = player.gainExp(pickup.value);
      if (leveled) {
        scene.floatText(player.x, player.y, `Lv ${player.level}`, '#4dd0e1', 18);
        scene.emitHud();
      }
      pickup.destroy();
      return false;
    }
    case 'resource': {
      scene.addResource(pickup.value);
      pickup.destroy();
      return false;
    }
    case 'passive': {
      scene.addPassivePickup(pickup.id);
      pickup.destroy();
      return false;
    }
    case 'activeSkill': {
      scene.requestSkillPickup(pickup.id);
      pickup.destroy();
      return true;
    }
    case 'itemSkill': {
      scene.requestItemSkillPickup(pickup.id);
      pickup.destroy();
      return true;
    }
    default:
      pickup.destroy();
      return false;
  }
}

/** 掉落物达上限：移除最旧，经验/资源按 value 合并给玩家 */
function trimOverflow(scene: GameScene): void {
  while (scene.pickups.length >= CAPS.pickups) {
    const oldest = scene.pickups.shift();
    if (!oldest) break;
    if (oldest.active) {
      if (oldest.kind === 'exp') scene.player.gainExp(Math.max(0, oldest.value));
      else if (oldest.kind === 'resource') scene.addResource(Math.max(0, oldest.value));
      oldest.destroy();
    }
  }
}

/** 概率成功后的被动掉落：满格 → +15 经验（不再生成掉落） */
function dropPassive(scene: GameScene, x: number, y: number): void {
  const pool = getPassivePool(scene.player.charId);
  if (scene.player.passives.length >= MAX_PASSIVES) {
    scene.player.gainExp(PASSIVE_FULL_EXP);
    scene.floatText(x, y, `+${PASSIVE_FULL_EXP} 经验`, '#4dd0e1', 14);
    return;
  }
  const cfg = pickOne(pool);
  if (cfg) spawnPickup(scene, 'passive', cfg.id, x, y);
}

/** 在基准点附近散落一个掉落物（避免完全重叠） */
function scatterPickup(
  scene: GameScene,
  kind: PickupKind,
  id: string,
  x: number,
  y: number,
  value: number,
): void {
  const angle = Math.random() * Math.PI * 2;
  const offset = SCATTER_RADIUS * (0.5 + Math.random() * 0.5);
  spawnPickup(scene, kind, id, x + Math.cos(angle) * offset, y + Math.sin(angle) * offset, value);
}

/**
 * 抽取一个技能掉落。
 * 池规则（docs/04 §8.2）：70% 本角色主动技能（SKILL_PICKUP_SPLIT）/ 30% 道具技能，
 * 均排除已装备；某池为空则回退另一池。
 * @param forced 指定技能类型（Boss 的 100% 主动 / 100% 道具双掉落）；省略则按 70/30 拆池
 * @param exclude 额外排除的 id（Boss 双掉落去重用）
 */
function pickSkillDrop(
  scene: GameScene,
  forced?: SkillDrop['kind'],
  exclude?: Set<string>,
): SkillDrop | null {
  const player = scene.player;
  const charId = player.charId;

  const equippedActive = new Set<string>();
  for (const slot of scene.skillSystem.activeSlots) {
    if (slot) equippedActive.add(slot.skillId);
  }
  const equippedItem = new Set<string>();
  for (const slot of scene.skillSystem.itemSlots) {
    if (slot) equippedItem.add(slot.skillId);
  }

  const activePool: SkillConfig[] = (CHARACTER_SKILLS[charId] ?? []).filter(
    (cfg) => !equippedActive.has(cfg.id) && !(exclude && exclude.has(cfg.id)),
  );
  const itemPool: ItemSkillConfig[] = ITEM_SKILL_LIST.filter(
    (cfg) => !equippedItem.has(cfg.id) && !(exclude && exclude.has(cfg.id)),
  );

  // 主池按 SKILL_PICKUP_SPLIT 决定先后（forced 时固定先抽对应池），回退池兜底
  const wantActive = forced ? forced === 'activeSkill' : Math.random() < SKILL_PICKUP_SPLIT;

  const order: Array<{ pool: ReadonlyArray<{ id: string }>; kind: SkillDrop['kind'] }> = wantActive
    ? [
        { pool: activePool, kind: 'activeSkill' },
        { pool: itemPool, kind: 'itemSkill' },
      ]
    : [
        { pool: itemPool, kind: 'itemSkill' },
        { pool: activePool, kind: 'activeSkill' },
      ];

  for (const entry of order) {
    const cfg = pickOne(entry.pool);
    if (cfg) return { kind: entry.kind, id: cfg.id };
  }
  return null;
}
