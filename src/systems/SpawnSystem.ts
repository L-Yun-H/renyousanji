// ============================================================
// SpawnSystem —— 波次刷新、精英、Boss、视野外刷新、同屏上限
// 契约：docs/03-接口契约.md §4.2；波次/上限/精英倍率见 docs/04 §7 与 §8.1
// 边界：只通过 scene.spawnEnemyAt 之外的本系统方法创建敌人；不直接改场景状态。
// ============================================================

import { MAP_SIZE } from '../config';
import { CAPS, SPAWN } from '../data/balance';
import { ENEMIES } from '../data/enemies';
import { BOSS_TIME, WAVES } from '../data/waves';
import { Enemy } from '../entities/Enemy';
import type { GameScene } from '../scenes/GameScene';
import type { EnemyKind, WaveConfig } from '../types';
import { clamp, pickOne, randAngle } from '../utils/MathUtils';

/** 出生点离地图边缘的最小距离（像素；避免贴边卡住） */
const SPAWN_EDGE = 40;
/** Boss 出场震屏时长（毫秒）与强度 */
const BOSS_SHAKE_MS = 320;
const BOSS_SHAKE_INTENSITY = 5;
/** Boss 出场飘字字号 */
const BOSS_TEXT_SIZE = 20;

/**
 * 刷怪系统：按 WAVES 取当前生效段，按 interval 在视野外刷新；全局上限 CAPS.enemies。
 * Boss 在 BOSS_TIME 只刷一次（内部 bossSpawned 标记，Boss 死亡后不再刷）。
 */
export class SpawnSystem {
  private readonly scene: GameScene;
  /** 距下次刷新的剩余秒数 */
  private spawnTimer = 0;
  /** Boss 是否已刷新过（唯一性标记） */
  private bossSpawned = false;

  constructor(scene: GameScene) {
    this.scene = scene;
  }

  /**
   * 每帧：按 WAVES 调度刷新；处理 cap、精英概率、Boss 唯一性。
   * @param dtSec 帧间隔（秒）
   * @param clockSec 单局时钟（秒）
   */
  update(dtSec: number, clockSec: number): void {
    if (this.scene.state !== 'playing') return;

    const wave = currentWave(clockSec);

    // Boss：跨过 BOSS_TIME 立即刷一次，且只刷一次
    if (!this.bossSpawned && clockSec >= BOSS_TIME) {
      this.bossSpawned = true;
      this.spawnBoss();
    }

    // 刷怪节拍
    this.spawnTimer -= dtSec;
    if (this.spawnTimer > 0) return;
    this.spawnTimer = Math.max(0.05, wave.interval);

    const cap = Math.min(wave.cap, CAPS.enemies);
    if (this.alive >= cap) return;

    const kind = pickOne(wave.pool);
    if (!kind) return;

    const elite = wave.eliteChance > 0 && Math.random() < wave.eliteChance;
    this.spawnEnemy(kind, undefined, undefined, elite);
  }

  /**
   * 刷新一只敌人；达到全局上限返回 null。
   * @param kind 敌人种类
   * @param x 指定位置（省略则视野外随机）
   * @param y 指定位置（省略则视野外随机）
   * @param elite 是否精英
   */
  spawnEnemy(kind: EnemyKind, x?: number, y?: number, elite = false): Enemy | null {
    const scene = this.scene;
    if (scene.enemyList.length >= CAPS.enemies) return null;

    const cfg = ENEMIES[kind];
    if (!cfg) return null;

    const pos = this.rollPosition(x, y);
    const enemy = new Enemy(scene, pos.x, pos.y, cfg, elite);
    // 先入组再设 body 开关：Arcade Group.add 会用 defaults 覆盖这些 body 属性
    scene.enemies.add(enemy);
    enemy.setCollideWorldBounds(true);
    scene.enemyList.push(enemy);
    return enemy;
  }

  /** 刷新 Boss（不受波次 cap 限制，超过 CAPS 也不拦截——Boss 是唯一事件） */
  spawnBoss(): Enemy | null {
    const scene = this.scene;
    const cfg = ENEMIES.boss;
    if (!cfg) return null;

    const pos = this.rollPosition();
    const boss = new Enemy(scene, pos.x, pos.y, cfg, false);
    scene.enemies.add(boss);
    boss.setCollideWorldBounds(true);
    scene.enemyList.push(boss);

    scene.shakeCamera(BOSS_SHAKE_MS, BOSS_SHAKE_INTENSITY);
    scene.floatText(pos.x, pos.y - 48, `${cfg.name} 降临!`, '#ffd54f', BOSS_TEXT_SIZE);
    return boss;
  }

  /** 当前存活敌人数（= scene.enemyList.length） */
  get alive(): number {
    return this.scene.enemyList.length;
  }

  /** 重置刷新节拍与 Boss 标记（重开/重进场景时调用） */
  reset(): void {
    this.spawnTimer = 0;
    this.bossSpawned = false;
  }

  // ============================================================
  // 内部
  // ============================================================

  /**
   * 出生位置：指定坐标则直接 clamp 到地图内；
   * 否则以玩家为中心、随机角度、距离 = max(520, 摄像机半对角线 + 80)。
   */
  private rollPosition(x?: number, y?: number): { x: number; y: number } {
    const scene = this.scene;
    const player = scene.player;
    const baseX = player ? player.x : MAP_SIZE / 2;
    const baseY = player ? player.y : MAP_SIZE / 2;

    if (x !== undefined && y !== undefined) {
      return {
        x: clamp(x, SPAWN_EDGE, MAP_SIZE - SPAWN_EDGE),
        y: clamp(y, SPAWN_EDGE, MAP_SIZE - SPAWN_EDGE),
      };
    }

    const cam = scene.cameras.main;
    const halfDiagonal = Math.hypot(cam.width / 2, cam.height / 2);
    const distance = Math.max(SPAWN.minRadius, halfDiagonal + SPAWN.extraRadius);
    const angle = randAngle();

    return {
      x: clamp(baseX + Math.cos(angle) * distance, SPAWN_EDGE, MAP_SIZE - SPAWN_EDGE),
      y: clamp(baseY + Math.sin(angle) * distance, SPAWN_EDGE, MAP_SIZE - SPAWN_EDGE),
    };
  }
}

/**
 * 取 t <= clockSec 的最后一段波次；早于第一段时回退第一段。
 * @param clockSec 单局时钟（秒）
 */
function currentWave(clockSec: number): WaveConfig {
  const first = WAVES[0]!;
  let active: WaveConfig = first;
  for (const wave of WAVES) {
    if (wave.t <= clockSec) active = wave;
    else break;
  }
  return active;
}
