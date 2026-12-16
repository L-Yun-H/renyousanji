import Phaser from 'phaser';
import { COLORS, DESIGN_WIDTH, FONT_FAMILY, MAP_SIZE } from '../config';
import { bus } from '../utils/EventBus';
import { clamp, dist, dist2, pointInBeam } from '../utils/MathUtils';
import {
  CAPS,
  CRIT_MULTIPLIER,
  HUD_INTERVAL_MS,
  LEVEL_UP_EXP,
  MAX_LEVEL,
  RUN_SECONDS,
} from '../data/balance';
import { CHARACTERS } from '../data/characters';
import { CHARACTER_SKILLS, getSkill } from '../data/skills';
import { ITEM_SKILLS } from '../data/itemSkills';
import type {
  AreaSpec,
  CharacterId,
  DamageOptions,
  EnemyKind,
  GameEventMap,
  HudState,
  ItemSkillSlotView,
  PickupEntry,
  ProjectileSpec,
  RunStats,
  SceneState,
  Tag,
} from '../types';
import { Player } from '../entities/Player';
import type { Enemy } from '../entities/Enemy';
import { Projectile } from '../entities/Projectile';
import { AreaEffect } from '../entities/AreaEffect';
import type { Pickup } from '../entities/Pickup';
import { SkillSystem } from '../systems/SkillSystem';
import { ItemSystem, type AcquireResult } from '../systems/ItemSystem';
import { InputSystem } from '../systems/InputSystem';
import { SpawnSystem } from '../systems/SpawnSystem';
import { setupCombat, updateBasicAttack, resolveEnemyDeath, applyDamage } from '../systems/CombatSystem';
import { tickStatuses, applyRoot, applyStun } from '../systems/StatusSystem';
import { applyTags } from '../systems/ReactionSystem';
import { updatePickups } from '../systems/DropSystem';
import { updateDepth } from '../systems/RenderSortSystem';
import { buildRunStats } from '../systems/ScoreSystem';

type PendingPickup = { kind: 'activeSkill' | 'itemSkill'; entry: PickupEntry };

/** 调试参数/调试句柄只在开发模式生效，生产构建不可用 */
const DEV = import.meta.env.DEV;

/**
 * 单局总控场景：世界、玩家、敌人、波次、战斗、拾取、暂停与结算。
 * 公共方法面见 docs/03 第 5 节，技能行为/系统只能调用这些方法。
 */
export class GameScene extends Phaser.Scene {
  // ---- 世界状态 ----
  player!: Player;
  enemies!: Phaser.Physics.Arcade.Group;
  enemyList: Enemy[] = [];
  projectiles!: Phaser.Physics.Arcade.Group;
  areaEffects: AreaEffect[] = [];
  pickups: Pickup[] = [];
  skillSystem!: SkillSystem;
  itemSystem!: ItemSystem;
  inputSystem!: InputSystem;
  spawnSystem!: SpawnSystem;

  clockSec = 0;
  state: SceneState = 'playing';
  kills = 0;
  damageDealt = 0;
  skillsPicked = 0;
  taunt: { x: number; y: number; until: number; radius: number } | null = null;
  /** 满槽替换/丢弃后的短暂拾取锁，避免连环弹窗（秒） */
  pickupLockUntil = 0;

  // ---- 内部 ----
  private characterId: CharacterId = 'poop';
  private pendingPickup: PendingPickup | null = null;
  private hudTimer = HUD_INTERVAL_MS / 1000;
  private floatTexts: Phaser.GameObjects.Text[] = [];
  private runSeconds = RUN_SECONDS;
  private autoDemo = false;
  private debugFpsText?: Phaser.GameObjects.Text;
  private debugFpsTimer = 0;
  /** 仅演示/测试：?demo=1 时关闭掉落，避免满槽弹窗打断 */
  debugNoDrops = false;
  /** 仅调试：?god=1 玩家免疫伤害（Boss/耐久测试） */
  debugGod = false;

  constructor() {
    super('GameScene');
  }

  init(data: { characterId?: CharacterId }): void {
    this.characterId = data.characterId && CHARACTERS[data.characterId] ? data.characterId : 'poop';
    this.clockSec = 0;
    this.state = 'playing';
    this.kills = 0;
    this.damageDealt = 0;
    this.skillsPicked = 0;
    this.taunt = null;
    this.enemyList = [];
    this.areaEffects = [];
    this.pickups = [];
    this.floatTexts = [];
    this.pendingPickup = null;
    this.hudTimer = HUD_INTERVAL_MS / 1000;
    if (DEV) {
      const params = new URLSearchParams(window.location.search);
      const endParam = Number(params.get('end'));
      this.runSeconds =
        Number.isFinite(endParam) && endParam > 0
          ? endParam
          : params.get('fast') === '1'
            ? 20
            : RUN_SECONDS;
      const startParam = Number(params.get('start'));
      if (Number.isFinite(startParam) && startParam > 0) {
        this.clockSec = Math.min(startParam, this.runSeconds);
      }
      this.autoDemo = params.get('demo') === '1';
      this.debugNoDrops = this.autoDemo;
      this.debugGod = params.get('god') === '1';
    } else {
      this.runSeconds = RUN_SECONDS;
      this.autoDemo = false;
      this.debugNoDrops = false;
      this.debugGod = false;
    }
  }

  create(): void {
    const cfg = CHARACTERS[this.characterId];

    // 世界与地面
    this.physics.world.setBounds(0, 0, MAP_SIZE, MAP_SIZE);
    this.cameras.main.setBounds(0, 0, MAP_SIZE, MAP_SIZE);
    this.add
      .tileSprite(0, 0, MAP_SIZE, MAP_SIZE, 'tile_floor')
      .setOrigin(0, 0)
      .setDepth(-1000);
    this.addDecorations();

    // 玩家
    this.player = new Player(this, cfg);
    this.player.setPosition(MAP_SIZE / 2, MAP_SIZE / 2);
    this.player.setDepth(this.player.y);
    this.player.setCollideWorldBounds(true);

    // 仅调试：?res=N 指定开局资源，便于验证资源不足置灰
    const debugRes = new URLSearchParams(window.location.search).get('res');
    if (DEV && debugRes !== null && Number.isFinite(Number(debugRes))) {
      this.player.resource = clamp(Number(debugRes), 0, this.player.maxResource);
    }
    // 相机硬跟随：玩家始终位于屏幕中心，技能/瞄准以屏幕中心为原点
    this.cameras.main.startFollow(this.player, true, 1, 1);

    // 物理组
    this.enemies = this.physics.add.group();
    this.projectiles = this.physics.add.group({
      classType: Projectile,
      maxSize: CAPS.projectiles,
      runChildUpdate: false,
    });

    // 系统
    this.inputSystem = new InputSystem(this);
    this.skillSystem = new SkillSystem(this);
    this.itemSystem = new ItemSystem(this);
    this.spawnSystem = new SpawnSystem(this);
    setupCombat(this);

    // 仅调试：?boss=1 立刻刷 Boss（配合 ?god=1 做 Boss 行为测试）
    if (DEV && new URLSearchParams(window.location.search).get('boss') === '1') {
      this.spawnSystem.spawnBoss();
    }

    // UI 并行场景
    this.scene.launch('UIScene', { characterId: this.characterId });

    // 调试入口：?debug=1 时预置四种释放方式各一个技能 + 2 道具技能 + 6 被动
    if (DEV && new URLSearchParams(window.location.search).get('debug') === '1') {
      this.grantDebugLoadout();
    }
    if (this.autoDemo) {
      this.runAutoDemo();
    }
    // 仅调试：?fps=1 显示 FPS 与实体计数（性能/上限验收）
    if (DEV && new URLSearchParams(window.location.search).get('fps') === '1') {
      this.debugFpsText = this.add
        .text(DESIGN_WIDTH / 2, 706, '', {
          fontFamily: FONT_FAMILY,
          fontSize: '12px',
          color: '#8bc34a',
        })
        .setOrigin(0.5, 1)
        .setScrollFactor(0)
        .setDepth(9001);
    }

    // 命令监听
    bus.on('cmd:castSkill', this.onCastSkill);
    bus.on('cmd:castItemSkill', this.onCastItemSkill);
    bus.on('cmd:removeSkill', this.onRemoveSkill);
    bus.on('cmd:replace', this.onReplace);
    bus.on('cmd:discard', this.onDiscard);
    bus.on('cmd:pause', this.onPause);
    bus.on('cmd:resume', this.onResume);
    bus.on('cmd:restart', this.onRestart);
    bus.on('cmd:quit', this.onQuit);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.handleShutdown, this);
  }

  override update(_time: number, delta: number): void {
    if (this.state !== 'playing') return;

    const dt = Math.min(delta, 50) / 1000;
    this.clockSec += dt;

    // 1) 输入与玩家
    const move = this.inputSystem.update();
    this.player.moveX = move.x;
    this.player.moveY = move.y;
    this.player.updatePlayer(dt, this.clockSec);

    // 2) 自动普攻
    updateBasicAttack(this, dt, this.clockSec);

    // 3) 敌人 AI
    const enemySnapshot = this.enemyList.slice();
    for (const enemy of enemySnapshot) {
      if (!enemy.active) continue;
      enemy.updateEnemy(this, dt, this.clockSec);
    }

    // 4) 投射物
    for (const obj of this.projectiles.getChildren()) {
      const proj = obj as Projectile;
      if (proj.active) proj.updateProjectile(this.clockSec);
    }

    // 5) 状态（毒/减速/定身到期）
    tickStatuses(this, dt, this.clockSec);

    // 6) 区域效果
    for (const area of this.areaEffects.slice()) {
      if (area.active) area.updateEffect(this.clockSec);
    }
    this.areaEffects = this.areaEffects.filter((a) => a.active);

    // 7) 拾取物
    updatePickups(this, dt, this.clockSec);

    // 8) 波次
    this.spawnSystem.update(dt, this.clockSec);

    // 9) 深度排序
    updateDepth(this);

    // 10) 胜负
    if (this.player.hp <= 0) {
      this.finishGame(false);
      return;
    }
    if (this.clockSec >= this.runSeconds) {
      this.finishGame(true);
      return;
    }

    // 11) HUD 10Hz
    this.hudTimer += dt;
    if (this.hudTimer >= HUD_INTERVAL_MS / 1000) {
      this.hudTimer = 0;
      this.emitHud();
    }

    // 调试性能浮层
    if (this.debugFpsText) {
      this.debugFpsTimer += dt;
      if (this.debugFpsTimer >= 0.5) {
        this.debugFpsTimer = 0;
        this.debugFpsText.setText(
          `FPS ${Math.round(this.game.loop.actualFps)} | 敌 ${this.enemyList.length} | 弹 ${this.projectiles.countActive(true)} | 区 ${this.areaEffects.length} | 落 ${this.pickups.length}`,
        );
      }
    }
  }

  // ============================================================
  // 查询
  // ============================================================

  nearestEnemy(x: number, y: number, range: number, exclude?: Set<Enemy>): Enemy | null {
    let best: Enemy | null = null;
    let bestD = range * range;
    for (const e of this.enemyList) {
      if (!e.active || e.hp <= 0) continue;
      if (exclude && exclude.has(e)) continue;
      const d = dist2(x, y, e.x, e.y);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  nearestEnemies(x: number, y: number, range: number, count: number): Enemy[] {
    const r2 = range * range;
    const list = this.enemyList
      .filter((e) => e.active && e.hp > 0 && dist2(x, y, e.x, e.y) <= r2)
      .sort((a, b) => dist2(x, y, a.x, a.y) - dist2(x, y, b.x, b.y));
    return list.slice(0, Math.max(0, count));
  }

  enemiesInRadius(x: number, y: number, radius: number): Enemy[] {
    const r2 = radius * radius;
    return this.enemyList.filter((e) => e.active && e.hp > 0 && dist2(x, y, e.x, e.y) <= r2);
  }

  isPlayerInStinkyFog(): boolean {
    return this.areaEffects.some(
      (a) =>
        a.active &&
        !!a.spec.tags?.includes('stinky') &&
        dist(a.x, a.y, this.player.x, this.player.y) <= a.radius,
    );
  }

  getSkillCooldownMult(): number {
    return this.player.stats.cooldownMult;
  }

  getRemainingSeconds(): number {
    return Math.max(0, this.runSeconds - this.clockSec);
  }

  // ============================================================
  // 伤害 / 治疗 / 资源
  // ============================================================

  dealDamage(enemy: Enemy, amount: number, opts?: DamageOptions): number {
    if (!enemy.active || enemy.hp <= 0) return 0;
    const dealt = applyDamage(this, enemy, amount, opts ?? {}, this.clockSec);
    if (dealt > 0 && enemy.hp <= 0 && enemy.active) {
      resolveEnemyDeath(this, enemy);
    }
    return dealt;
  }

  damageEnemiesInRadius(
    x: number,
    y: number,
    radius: number,
    damage: number,
    tags?: Tag[],
    opts?: DamageOptions,
  ): number {
    let total = 0;
    for (const enemy of this.enemiesInRadius(x, y, radius)) {
      total += this.dealDamage(enemy, damage, { ...opts, tags: opts?.tags ?? tags });
    }
    return total;
  }

  damageEnemiesInLine(
    x: number,
    y: number,
    angle: number,
    range: number,
    width: number,
    damage: number,
    tags?: Tag[],
    opts?: DamageOptions,
  ): number {
    let total = 0;
    for (const enemy of this.enemyList) {
      if (!enemy.active || enemy.hp <= 0) continue;
      if (!pointInBeam(enemy.x, enemy.y, x, y, angle, range, width + enemy.cfg.radius)) continue;
      total += this.dealDamage(enemy, damage, { ...opts, tags: opts?.tags ?? tags });
    }
    return total;
  }

  explodeAt(
    x: number,
    y: number,
    radius: number,
    damage: number,
    opts?: {
      tags?: Tag[];
      color?: number;
      knockback?: number;
      stunMs?: number;
      rootMs?: number;
    },
  ): number {
    this.drawExplosion(x, y, radius, opts?.color ?? COLORS.gold);
    let total = 0;
    for (const enemy of this.enemiesInRadius(x, y, radius)) {
      total += this.dealDamage(enemy, damage, {
        tags: opts?.tags,
        knockback: opts?.knockback,
        sourceX: x,
        sourceY: y,
      });
      if (opts?.stunMs) applyStun(enemy, opts.stunMs, this.clockSec);
      if (opts?.rootMs) applyRoot(enemy, opts.rootMs, this.clockSec);
      if (opts?.knockback && enemy.active) {
        const ang = Math.atan2(enemy.y - y, enemy.x - x);
        enemy.setPosition(
          clamp(enemy.x + Math.cos(ang) * 14, 20, MAP_SIZE - 20),
          clamp(enemy.y + Math.sin(ang) * 14, 20, MAP_SIZE - 20),
        );
      }
    }
    return total;
  }

  addTag(enemy: Enemy, tag: Tag, seconds?: number): void {
    if (!enemy.active) return;
    applyTags(this, enemy, [tag], this.clockSec);
    if (seconds !== undefined) {
      const until = this.clockSec + seconds;
      const cur = enemy.statuses.get(tag) ?? 0;
      if (cur < until) enemy.statuses.set(tag, until);
    }
  }

  healPlayer(amount: number): void {
    this.player.heal(amount);
    this.emitHud();
  }

  addResource(amount: number): void {
    this.player.resource = clamp(this.player.resource + amount, 0, this.player.maxResource);
  }

  consumeResource(amount: number): boolean {
    if (amount <= 0) return true;
    if (this.player.resource < amount) return false;
    this.player.resource -= amount;
    this.player.lastActionAt = this.clockSec;
    return true;
  }

  consumeHp(amount: number): boolean {
    if (amount <= 0) return true;
    if (this.player.hp <= amount) return false;
    this.player.hp -= amount;
    this.player.lastActionAt = this.clockSec;
    return true;
  }

  critRoll(): boolean {
    return Math.random() < this.player.stats.critChance;
  }

  getCritMultiplier(): number {
    return CRIT_MULTIPLIER;
  }

  // ============================================================
  // 生成
  // ============================================================

  spawnProjectile(spec: ProjectileSpec): Projectile | null {
    if (!spec.texture || !this.textures.exists(spec.texture)) {
      console.warn('[GameScene] spawnProjectile: missing texture', spec.texture);
      return null;
    }
    const obj = this.projectiles.get(spec.x, spec.y, spec.texture) as Projectile | null;
    if (!obj) return null;
    obj.fire(spec, this.clockSec);
    return obj;
  }

  spawnArea(spec: AreaSpec): AreaEffect | null {
    if (this.areaEffects.length >= CAPS.areaEffects) {
      const oldest = this.areaEffects.shift();
      oldest?.destroy();
    }
    const area = new AreaEffect(this, spec, this.clockSec);
    this.areaEffects.push(area);
    return area;
  }

  spawnEnemyAt(kind: EnemyKind, x: number, y: number, elite = false): Enemy | null {
    return this.spawnSystem.spawnEnemy(kind, x, y, elite);
  }

  spawnTelegraph(x: number, y: number, radius: number, delayMs: number, color: number): void {
    if (!this.textures.exists('fx_ring')) return;
    const ring = this.add
      .image(x, y, 'fx_ring')
      .setDepth(8)
      .setTint(color)
      .setAlpha(0.55)
      .setDisplaySize(radius * 2, radius * 2);
    this.tweens.add({
      targets: ring,
      alpha: 0.18,
      duration: Math.max(120, delayMs),
      ease: 'Sine.Out',
      onComplete: () => ring.destroy(),
    });
  }

  startPlayerDash(angle: number, distance: number, durationMs: number, invulnMs: number): void {
    this.player.startDash(angle, distance, durationMs, invulnMs);
  }

  // ============================================================
  // 拾取流程
  // ============================================================

  requestSkillPickup(skillId: string): boolean {
    if (this.skillSystem.hasActiveSpace()) {
      this.skillSystem.addActive(skillId);
      this.skillsPicked += 1;
      this.emitHud();
      return true;
    }
    const cfg = getSkill(skillId);
    if (!cfg) return false;
    this.pendingPickup = {
      kind: 'activeSkill',
      entry: this.buildPickupEntry('activeSkill', skillId),
    };
    this.pauseForPickup();
    bus.emit('pickup:full', {
      entry: this.pendingPickup.entry,
      slots: this.skillSystem.getActiveViews(this.clockSec),
    });
    return false;
  }

  requestItemSkillPickup(itemSkillId: string): boolean {
    if (this.skillSystem.hasItemSpace()) {
      this.skillSystem.addItem(itemSkillId);
      this.skillsPicked += 1;
      this.emitHud();
      return true;
    }
    if (!ITEM_SKILLS[itemSkillId]) return false;
    this.pendingPickup = {
      kind: 'itemSkill',
      entry: this.buildPickupEntry('itemSkill', itemSkillId),
    };
    this.pauseForPickup();
    bus.emit('pickup:full', {
      entry: this.pendingPickup.entry,
      slots: this.skillSystem.getItemViews(this.clockSec),
    });
    return false;
  }

  addPassivePickup(itemId: string): AcquireResult {
    const res = this.itemSystem.acquire(itemId);
    this.emitHud();
    return res;
  }

  resolveReplace(index: number): void {
    if (!this.pendingPickup) return;
    const pending = this.pendingPickup;
    this.pendingPickup = null;
    if (pending.kind === 'activeSkill') {
      this.skillSystem.replaceActive(index, pending.entry.id);
    } else {
      this.skillSystem.replaceItem(index, pending.entry.id);
    }
    this.skillsPicked += 1;
    this.pickupLockUntil = this.clockSec + 0.8;
    this.resumeFromPickup();
    bus.emit('pickup:resolved', { replaced: true });
    this.emitHud();
  }

  discardPendingPickup(): void {
    if (!this.pendingPickup) return;
    this.pendingPickup = null;
    this.pickupLockUntil = this.clockSec + 0.8;
    this.resumeFromPickup();
    bus.emit('pickup:resolved', { replaced: false });
    this.emitHud();
  }

  // ============================================================
  // 表现 / 提示
  // ============================================================

  floatText(x: number, y: number, text: string, color = '#ffffff', size = 14): void {
    if (this.floatTexts.length >= CAPS.texts) {
      const old = this.floatTexts.shift();
      old?.destroy();
    }
    const label = this.add
      .text(x, y - 12, text, {
        fontFamily: FONT_FAMILY,
        fontSize: `${size}px`,
        color,
        stroke: '#101210',
        strokeThickness: 3,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 1)
      .setDepth(9000);
    this.floatTexts.push(label);
    this.tweens.add({
      targets: label,
      y: y - 44,
      alpha: 0,
      duration: 620,
      ease: 'Cubic.Out',
      onComplete: () => {
        const i = this.floatTexts.indexOf(label);
        if (i >= 0) this.floatTexts.splice(i, 1);
        label.destroy();
      },
    });
  }

  toast(text: string, color?: string): void {
    bus.emit('toast', { text, color });
  }

  shakeCamera(durationMs: number, intensity: number): void {
    this.cameras.main.shake(durationMs, intensity / 1000);
  }

  // ============================================================
  // HUD
  // ============================================================

  buildHudState(): HudState {
    const expNext =
      this.player.level >= MAX_LEVEL ? 0 : (LEVEL_UP_EXP[this.player.level - 1] ?? 0);
    const cam = this.cameras.main;
    const zoom = cam.zoom || 1;
    return {
      characterId: this.characterId,
      playerScreenX: (this.player.x - cam.scrollX) * zoom,
      playerScreenY: (this.player.y - cam.scrollY) * zoom,
      hp: Math.max(0, Math.round(this.player.hp)),
      maxHp: Math.round(this.player.maxHp),
      shield: Math.max(0, Math.round(this.player.shield)),
      resource: Math.round(this.player.resource),
      maxResource: Math.round(this.player.maxResource),
      resourceName: this.player.cfg.resourceName,
      resourceColor: this.player.cfg.color,
      level: this.player.level,
      exp: Math.round(this.player.exp),
      expNext,
      remaining: this.getRemainingSeconds(),
      kills: this.kills,
      active: this.skillSystem.getActiveViews(this.clockSec),
      itemSkills: this.skillSystem.getItemViews(this.clockSec) as ItemSkillSlotView[],
      passives: this.player.passives.map((p) => ({
        id: p.id,
        name: p.name,
        icon: p.icon,
        description: p.description,
        tags: p.tags,
      })),
    };
  }

  emitHud(): void {
    bus.emit('hud:update', this.buildHudState());
  }

  // ============================================================
  // 内部：装饰 / 爆炸 / 结算 / 暂停
  // ============================================================

  private addDecorations(): void {
    const stains = 26;
    for (let i = 0; i < stains; i += 1) {
      const x = 80 + Math.random() * (MAP_SIZE - 160);
      const y = 80 + Math.random() * (MAP_SIZE - 160);
      // 出生点附近留干净区域，避免污渍遮挡玩家
      if (dist2(x, y, MAP_SIZE / 2, MAP_SIZE / 2) < 300 * 300) continue;
      const scale = 0.25 + Math.random() * 0.45;
      this.add
        .image(x, y, 'fx_stain')
        .setTint(0x0c0f0c)
        .setAlpha(0.12 + Math.random() * 0.12)
        .setScale(scale)
        .setDepth(-950);
    }
  }

  /** 仅 ?debug=1 生效：预置四种释放方式各一个技能，便于验收 */
  private grantDebugLoadout(): void {
    const byMode = new Map<string, string>();
    for (const skill of CHARACTER_SKILLS[this.characterId]) {
      if (!byMode.has(skill.castMode)) byMode.set(skill.castMode, skill.id);
    }
    for (const id of byMode.values()) this.skillSystem.addActive(id);
    for (const id of Object.keys(ITEM_SKILLS).slice(0, 2)) this.skillSystem.addItem(id);
    for (const id of [
      'pass_sneakers',
      'pass_ironstomach',
      'pass_stopwatch',
      'pass_magnet',
      'pass_chili',
      'pass_shield',
    ]) {
      this.itemSystem.acquire(id);
    }
    this.emitHud();
  }

  /** 仅 ?demo=1 生效：按时间自动释放四种方式，便于观察技能效果 */
  private runAutoDemo(): void {
    const casts: Array<{
      delay: number;
      index: number;
      item?: boolean;
      aim?: { angle?: number; ratio?: number; charge?: number };
    }> = [
      { delay: 3000, index: 0 },
      { delay: 6000, index: 1, aim: { angle: -Math.PI / 2, charge: 0.85 } },
      { delay: 9000, index: 2, aim: { angle: 0, ratio: 0.65 } },
      { delay: 12000, index: 3 },
      { delay: 15000, index: 0, item: true },
      { delay: 18000, index: 1, item: true, aim: { angle: Math.PI, ratio: 0.5 } },
    ];
    for (const cast of casts) {
      this.time.delayedCall(cast.delay, () => {
        if (this.state !== 'playing') return;
        if (cast.item) {
          bus.emit('cmd:castItemSkill', { index: cast.index, aim: cast.aim });
        } else {
          bus.emit('cmd:castSkill', { index: cast.index, aim: cast.aim });
        }
      });
    }
  }

  private drawExplosion(x: number, y: number, radius: number, color: number): void {
    if (!this.textures.exists('fx_ring')) return;
    const base = (radius * 2) / 128;
    const ring = this.add
      .image(x, y, 'fx_ring')
      .setTint(color)
      .setDepth(8)
      .setAlpha(0.85)
      .setScale(base * 0.55);
    this.tweens.add({
      targets: ring,
      scaleX: base * 1.35,
      scaleY: base * 1.35,
      alpha: 0,
      duration: 260,
      ease: 'Cubic.Out',
      onComplete: () => ring.destroy(),
    });
    const flash = this.add
      .image(x, y, 'fx_circle')
      .setTint(color)
      .setDepth(7)
      .setAlpha(0.32)
      .setDisplaySize(radius * 1.6, radius * 1.6);
    this.tweens.add({
      targets: flash,
      alpha: 0,
      duration: 180,
      onComplete: () => flash.destroy(),
    });
  }

  private finishGame(win: boolean): void {
    if (this.state !== 'playing') return;
    this.state = 'over';
    this.player.setVelocity(0, 0);
    this.physics.pause();

    const stats: RunStats = buildRunStats({
      characterId: this.characterId,
      win,
      timeSec: Math.min(this.runSeconds, Math.floor(this.clockSec)),
      kills: this.kills,
      damage: this.damageDealt,
      skillsPicked: this.skillsPicked,
      level: this.player.level,
    });
    bus.emit('game:over', stats);

    this.time.delayedCall(800, () => {
      this.scene.stop('UIScene');
      this.scene.start('GameOverScene', stats);
    });
  }

  private pauseForPickup(): void {
    this.scene.pause();
    bus.emit('game:paused', { reason: 'pickup' });
  }

  private resumeFromPickup(): void {
    this.scene.resume();
    bus.emit('game:resumed', {});
  }

  private buildPickupEntry(kind: 'activeSkill' | 'itemSkill', id: string): PickupEntry {
    if (kind === 'activeSkill') {
      const cfg = getSkill(id);
      if (!cfg) {
        return { kind, id, name: id, icon: '?', description: '', tags: [], costText: '' };
      }
      const costText =
        cfg.costType === 'charges'
          ? `${cfg.charges ?? 0}次`
          : cfg.hpCost
            ? `${cfg.resourceCost ?? 0}/血${cfg.hpCost}`
            : `${cfg.resourceCost ?? 0}`;
      return {
        kind,
        id,
        name: cfg.name,
        icon: cfg.icon,
        description: cfg.description,
        tags: cfg.tags,
        costText,
      };
    }
    const cfg = ITEM_SKILLS[id];
    if (!cfg) {
      return { kind, id, name: id, icon: '?', description: '', tags: [], costText: '' };
    }
    return {
      kind,
      id,
      name: cfg.name,
      icon: cfg.icon,
      description: cfg.description,
      tags: cfg.tags,
      costText: `${cfg.charges}次`,
    };
  }

  // ============================================================
  // 命令处理
  // ============================================================

  private readonly onCastSkill = (p: GameEventMap['cmd:castSkill']): void => {
    if (this.state !== 'playing' || this.pendingPickup) return;
    // 释放瞬间确保角色在屏幕中心，技能指示/落点以角色为圆心
    this.cameras.main.centerOn(this.player.x, this.player.y);
    this.skillSystem.castActive(p.index, p.aim);
    this.emitHud();
  };

  private readonly onCastItemSkill = (p: GameEventMap['cmd:castItemSkill']): void => {
    if (this.state !== 'playing' || this.pendingPickup) return;
    this.cameras.main.centerOn(this.player.x, this.player.y);
    this.skillSystem.castItem(p.index, p.aim);
    this.emitHud();
  };

  private readonly onRemoveSkill = (p: GameEventMap['cmd:removeSkill']): void => {
    if (this.state !== 'playing' || this.pendingPickup) return;
    this.skillSystem.removeActive(p.index);
    this.emitHud();
  };

  private readonly onReplace = (p: GameEventMap['cmd:replace']): void => {
    this.resolveReplace(p.index);
  };

  private readonly onDiscard = (): void => {
    this.discardPendingPickup();
  };

  private readonly onPause = (): void => {
    if (this.state !== 'playing' || this.pendingPickup) return;
    this.scene.pause();
    bus.emit('game:paused', { reason: 'user' });
  };

  private readonly onResume = (): void => {
    if (this.state !== 'playing') return;
    this.scene.resume();
    bus.emit('game:resumed', {});
  };

  private readonly onRestart = (): void => {
    this.pendingPickup = null;
    this.scene.stop('UIScene');
    this.scene.restart({ characterId: this.characterId });
  };

  private readonly onQuit = (): void => {
    this.pendingPickup = null;
    this.scene.stop('UIScene');
    this.scene.start('MenuScene');
  };

  private handleShutdown(): void {
    bus.off('cmd:castSkill', this.onCastSkill);
    bus.off('cmd:castItemSkill', this.onCastItemSkill);
    bus.off('cmd:removeSkill', this.onRemoveSkill);
    bus.off('cmd:replace', this.onReplace);
    bus.off('cmd:discard', this.onDiscard);
    bus.off('cmd:pause', this.onPause);
    bus.off('cmd:resume', this.onResume);
    bus.off('cmd:restart', this.onRestart);
    bus.off('cmd:quit', this.onQuit);
    this.inputSystem?.destroy();
    this.time.removeAllEvents();
    this.tweens.killAll();
    if (this.scene.isActive('UIScene')) this.scene.stop('UIScene');
  }
}
