/**
 * 纹理工厂（scene-agent）
 * 职责：用 Phaser Graphics 一次性生成 docs/03 第 9 节全部纹理 key，
 *       尺寸/绘制严格按 docs/04 第 10 节；不引入任何外部图片资源。
 * 约束：
 *   - 只在 BootScene.create() 调用一次；运行期禁止再生成（docs/02 §9）。
 *   - key 字符串逐字对齐契约，禁止别名/变体。
 *   - fx_* / shadow / stain 一律白/黑底 + 运行期 tint 上色（区域效果统一 tint）。
 */
import Phaser from 'phaser';
import { COLORS } from '../config';
import type { CharacterId } from '../types';

/** 纹理 key 契约（docs/03 第 9 节，逐字一致，禁止新增/改名） */
export const TEX = {
  player: { poop: 'player_poop', pee: 'player_pee', fart: 'player_fart' },
  enemy: {
    fly: 'enemy_fly',
    germ: 'enemy_germ',
    mite: 'enemy_mite',
    roach: 'enemy_roach',
    toilet: 'enemy_toilet',
    boss: 'enemy_boss',
  },
  proj: {
    poop: 'proj_poop',
    hardpoop: 'proj_hardpoop',
    water: 'proj_water',
    waterBig: 'proj_water_big',
    fart: 'proj_fart',
    bomb: 'proj_bomb',
    tracker: 'proj_tracker',
  },
  pickup: {
    skill: 'pickup_skill',
    itemSkill: 'pickup_itemskill',
    passive: 'pickup_passive',
    exp: 'pickup_exp',
    resource: 'pickup_resource',
  },
  fx: {
    soft: 'fx_soft',
    ring: 'fx_ring',
    circle: 'fx_circle',
    spark: 'fx_spark',
    stain: 'fx_stain',
    shadow: 'shadow',
  },
  floor: 'tile_floor',
} as const;

/** 角色色（与 docs/04 第 2 节一致；取自 config，避免纹理层依赖数据模块） */
const PLAYER_COLOR: Record<CharacterId, number> = {
  poop: COLORS.charPoop,
  pee: COLORS.charPee,
  fart: COLORS.charFart,
};

/** 纯视觉配色（允许的纯视觉常量，非玩法数值） */
const PALETTE = {
  eyeWhite: 0xffffff,
  pupil: 0x1b1b1b,
  flyBody: 0xef5350,
  flyWing: 0xffcdd2,
  germBody: 0xab47bc,
  germSpot: 0x6a1b9a,
  miteBody: 0xd81b60,
  roachBody: 0x795548,
  roachDark: 0x3e2723,
  toiletBody: 0xcfd8dc,
  toiletHole: 0x111111,
  bossBody: 0xd32f2f,
  bossCrown: 0xffd54f,
  poop: 0x8b5a2b,
  hardPoop: 0x5d4037,
  hardPoopHi: 0xd7ccc8,
  water: 0x4fc3f7,
  waterTip: 0xffe082,
  fart: 0x9ccc65,
  fartCore: 0xaed581,
  bomb: 0x2e7d32,
  bombFuse: 0xffb300,
  bombCord: 0x8d6e63,
  tracker: 0x9ccc65,
  trackerTrail: 0x558b2f,
  pickupSkill: 0x4dd0e1,
  pickupItemSkill: 0xab47bc,
  pickupPassive: 0xffd54f,
  pickupExp: 0x80deea,
  white: 0xffffff,
  black: 0x000000,
} as const;

type DrawFn = (g: Phaser.GameObjects.Graphics) => void;

interface TexDef {
  readonly key: string;
  readonly w: number;
  readonly h: number;
  readonly draw: DrawFn;
}

// ============================================================
// 角色（56×56：圆身 + 2 白眼黑瞳 + 朝向小三角；底部阴影用 shadow）
// ============================================================
function drawPlayer(color: number): DrawFn {
  return (g) => {
    const cx = 28;
    const cy = 30;
    const r = 22;
    g.fillStyle(color, 1);
    g.fillCircle(cx, cy, r);
    // 2 白眼 + 黑瞳（瞳孔略偏右，暗示朝向 0 = 右）
    g.fillStyle(PALETTE.eyeWhite, 1);
    g.fillCircle(20, 24, 7.5);
    g.fillCircle(34, 24, 7.5);
    g.fillStyle(PALETTE.pupil, 1);
    g.fillCircle(22, 25, 3.4);
    g.fillCircle(36, 25, 3.4);
    // 朝向小三角
    g.fillStyle(PALETTE.eyeWhite, 0.92);
    g.fillTriangle(51, 30, 42, 23, 42, 37);
  };
}

// ============================================================
// 敌人（几何形状 + 按 docs/04 第 7 节的描述配色）
// ============================================================
function drawFly(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(PALETTE.flyWing, 0.85);
  g.fillTriangle(15, 12, 4, 4, 9, 17);
  g.fillTriangle(17, 12, 28, 4, 23, 17);
  g.fillStyle(PALETTE.flyBody, 1);
  g.fillCircle(16, 18, 11);
}

function drawGerm(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(PALETTE.germBody, 1);
  g.fillCircle(18, 18, 16);
  g.fillStyle(PALETTE.germSpot, 0.85);
  g.fillCircle(12, 12, 3.6);
  g.fillCircle(24, 14, 2.8);
  g.fillCircle(17, 25, 3.2);
  g.fillCircle(27, 24, 2.2);
}

function drawMite(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(PALETTE.miteBody, 1);
  g.fillCircle(10, 10, 8);
}

function drawRoach(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(PALETTE.roachBody, 1);
  g.fillEllipse(17, 13, 30, 17);
  g.lineStyle(1.5, PALETTE.roachDark, 0.9);
  g.lineBetween(30, 9, 33.5, 2.5);
  g.lineBetween(29, 16, 33.5, 21.5);
  g.lineStyle(1, PALETTE.roachDark, 0.55);
  g.lineBetween(12, 20, 10, 23);
  g.lineBetween(22, 20, 24, 23);
}

function drawToilet(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(PALETTE.toiletBody, 1);
  g.fillRoundedRect(6, 9, 34, 32, 6);
  g.fillStyle(PALETTE.toiletHole, 1);
  g.fillEllipse(23, 25, 18, 14);
}

function drawBoss(g: Phaser.GameObjects.Graphics): void {
  // 王冠三角（先画，主体圆压住底部）
  g.fillStyle(PALETTE.bossCrown, 1);
  g.fillTriangle(16, 22, 23, 6, 30, 22);
  g.fillTriangle(30, 20, 38, 3, 46, 20);
  g.fillTriangle(46, 22, 53, 6, 60, 22);
  // 大红圆
  g.fillStyle(PALETTE.bossBody, 1);
  g.fillCircle(38, 44, 30);
  // 大眼
  g.fillStyle(PALETTE.eyeWhite, 1);
  g.fillCircle(27, 42, 9);
  g.fillCircle(49, 42, 9);
  g.fillStyle(PALETTE.pupil, 1);
  g.fillCircle(29, 43, 4.6);
  g.fillCircle(51, 43, 4.6);
}

// ============================================================
// 投射物
// ============================================================
function drawProjPoop(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(PALETTE.poop, 1);
  g.fillCircle(8, 8, 7.2);
}

function drawProjHardPoop(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(PALETTE.hardPoop, 1);
  g.fillCircle(10, 10.5, 8);
  g.fillStyle(PALETTE.hardPoopHi, 0.5);
  g.fillCircle(7, 6.6, 3);
}

function drawWaterDrop(g: Phaser.GameObjects.Graphics, cx: number, cy: number, r: number, tipY: number, tipHalf: number): void {
  g.fillStyle(PALETTE.water, 1);
  g.fillTriangle(cx, tipY, cx - tipHalf, cy - 1, cx + tipHalf, cy - 1);
  g.fillCircle(cx, cy, r);
  g.fillStyle(PALETTE.waterTip, 0.9);
  g.fillCircle(cx, cy + r * 0.12, r * 0.44);
}

function drawProjWater(g: Phaser.GameObjects.Graphics): void {
  drawWaterDrop(g, 6, 7.5, 4.4, 0.5, 3.4);
}

function drawProjWaterBig(g: Phaser.GameObjects.Graphics): void {
  drawWaterDrop(g, 13, 16, 9.5, 0.5, 7);
}

function drawProjFart(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(PALETTE.fart, 0.22);
  g.fillCircle(11, 11, 10);
  g.fillStyle(PALETTE.fart, 0.3);
  g.fillCircle(11, 11, 7.5);
  g.fillStyle(PALETTE.fartCore, 0.38);
  g.fillCircle(11, 11, 5);
}

function drawProjBomb(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(PALETTE.bomb, 1);
  g.fillCircle(12, 14, 9.5);
  g.lineStyle(2, PALETTE.bombCord, 0.95);
  g.lineBetween(17, 8, 20, 4);
  g.fillStyle(PALETTE.bombFuse, 1);
  g.fillCircle(20.5, 3.5, 2.5);
}

function drawProjTracker(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(PALETTE.tracker, 1);
  g.fillCircle(10, 8, 6.2);
  g.fillStyle(PALETTE.trackerTrail, 0.85);
  g.fillCircle(5, 13, 2.6);
  g.fillStyle(PALETTE.tracker, 0.55);
  g.fillCircle(8, 12, 2);
}

// ============================================================
// 掉落物
// ============================================================
function drawDiamond(color: number): DrawFn {
  return (g) => {
    const pts: Phaser.Types.Math.Vector2Like[] = [
      { x: 15, y: 2 },
      { x: 28, y: 15 },
      { x: 15, y: 28 },
      { x: 2, y: 15 },
    ];
    g.fillStyle(color, 1);
    g.fillPoints(pts, true);
    g.lineStyle(1.5, PALETTE.white, 0.35);
    g.strokePoints(pts, true);
  };
}

function drawPickupPassive(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(PALETTE.pickupPassive, 1);
  g.fillRoundedRect(4, 4, 22, 22, 4);
  g.lineStyle(1.5, PALETTE.white, 0.3);
  g.strokeRoundedRect(4, 4, 22, 22, 4);
}

function drawPickupExp(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(PALETTE.pickupExp, 1);
  g.fillCircle(7, 7, 6);
}

/**
 * 资源球：白底水滴，运行期由实体 setTint(角色色) 上色（纹理只有一张，不能按角色分叉）。
 * 联调点：Pickup 生成资源球时需 setTint(player.cfg.color)。
 */
function drawPickupResource(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(PALETTE.white, 0.95);
  g.fillTriangle(9, 0.5, 4.8, 10, 13.2, 10);
  g.fillCircle(9, 11, 5.6);
}

// ============================================================
// 特效 / 阴影 / 地面
// ============================================================
function drawFxSoft(g: Phaser.GameObjects.Graphics): void {
  // 径向柔圆：3 层递减 alpha 叠加（白底，运行期 tint）
  g.fillStyle(PALETTE.white, 0.1);
  g.fillCircle(64, 64, 62);
  g.fillStyle(PALETTE.white, 0.16);
  g.fillCircle(64, 64, 42);
  g.fillStyle(PALETTE.white, 0.24);
  g.fillCircle(64, 64, 22);
}

function drawFxRing(g: Phaser.GameObjects.Graphics): void {
  g.lineStyle(12, PALETTE.white, 0.22);
  g.strokeCircle(64, 64, 57);
  g.lineStyle(5, PALETTE.white, 0.9);
  g.strokeCircle(64, 64, 57);
}

function drawFxCircle(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(PALETTE.white, 1);
  g.fillCircle(32, 32, 31);
}

function drawFxSpark(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(PALETTE.white, 0.35);
  g.fillCircle(4, 4, 3.8);
  g.fillStyle(PALETTE.white, 1);
  g.fillCircle(4, 4, 2.4);
}

/** 不规则污渍多边形（固定半径表，保证每次生成一致；白底供 tint） */
const STAIN_RADII = [34, 42, 30, 39, 44, 31, 41, 36, 45, 32, 40, 35] as const;

function drawFxStain(g: Phaser.GameObjects.Graphics): void {
  const cx = 48;
  const cy = 48;
  const outer: Phaser.Types.Math.Vector2Like[] = STAIN_RADII.map((r, i) => {
    const a = (Math.PI * 2 * i) / STAIN_RADII.length;
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
  });
  g.fillStyle(PALETTE.white, 0.9);
  g.fillPoints(outer, true);
  const inner: Phaser.Types.Math.Vector2Like[] = STAIN_RADII.map((r, i) => {
    const a = (Math.PI * 2 * i) / STAIN_RADII.length + 0.35;
    return { x: cx + Math.cos(a) * r * 0.6, y: cy + Math.sin(a) * r * 0.6 };
  });
  g.fillStyle(PALETTE.white, 0.5);
  g.fillPoints(inner, true);
}

function drawShadow(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(PALETTE.black, 0.18);
  g.fillEllipse(24, 10, 46, 18);
  g.fillStyle(PALETTE.black, 0.3);
  g.fillEllipse(24, 10, 34, 11);
}

/** 深色地砖 + 细网格线（128 可平铺：网格周期 32，线条落在 0.5 偏移保证清晰） */
const FLOOR_DOTS: ReadonlyArray<readonly [number, number]> = [
  [18, 40],
  [54, 12],
  [88, 62],
  [36, 96],
  [108, 24],
  [72, 112],
  [120, 84],
  [8, 70],
];

function drawFloor(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(COLORS.floor, 1);
  g.fillRect(0, 0, 128, 128);
  g.lineStyle(1, COLORS.grid, 0.9);
  for (let i = 0; i < 128; i += 32) {
    g.lineBetween(i + 0.5, 0, i + 0.5, 128);
    g.lineBetween(0, i + 0.5, 128, i + 0.5);
  }
  g.fillStyle(PALETTE.black, 0.12);
  for (const [x, y] of FLOOR_DOTS) {
    g.fillCircle(x, y, 1.6);
  }
}

// ============================================================
// 纹理清单（尺寸严格按 docs/04 第 10 节）
// ============================================================
const TEX_DEFS: readonly TexDef[] = [
  // 角色 56×56
  { key: TEX.player.poop, w: 56, h: 56, draw: drawPlayer(PLAYER_COLOR.poop) },
  { key: TEX.player.pee, w: 56, h: 56, draw: drawPlayer(PLAYER_COLOR.pee) },
  { key: TEX.player.fart, w: 56, h: 56, draw: drawPlayer(PLAYER_COLOR.fart) },
  // 敌人
  { key: TEX.enemy.fly, w: 32, h: 32, draw: drawFly },
  { key: TEX.enemy.germ, w: 36, h: 36, draw: drawGerm },
  { key: TEX.enemy.mite, w: 20, h: 20, draw: drawMite },
  { key: TEX.enemy.roach, w: 34, h: 24, draw: drawRoach },
  { key: TEX.enemy.toilet, w: 46, h: 46, draw: drawToilet },
  { key: TEX.enemy.boss, w: 76, h: 76, draw: drawBoss },
  // 投射物
  { key: TEX.proj.poop, w: 16, h: 16, draw: drawProjPoop },
  { key: TEX.proj.hardpoop, w: 20, h: 20, draw: drawProjHardPoop },
  { key: TEX.proj.water, w: 12, h: 12, draw: drawProjWater },
  { key: TEX.proj.waterBig, w: 26, h: 26, draw: drawProjWaterBig },
  { key: TEX.proj.fart, w: 22, h: 22, draw: drawProjFart },
  { key: TEX.proj.bomb, w: 24, h: 24, draw: drawProjBomb },
  { key: TEX.proj.tracker, w: 18, h: 18, draw: drawProjTracker },
  // 掉落物
  { key: TEX.pickup.skill, w: 30, h: 30, draw: drawDiamond(PALETTE.pickupSkill) },
  { key: TEX.pickup.itemSkill, w: 30, h: 30, draw: drawDiamond(PALETTE.pickupItemSkill) },
  { key: TEX.pickup.passive, w: 30, h: 30, draw: drawPickupPassive },
  { key: TEX.pickup.exp, w: 14, h: 14, draw: drawPickupExp },
  { key: TEX.pickup.resource, w: 18, h: 18, draw: drawPickupResource },
  // 特效 / 阴影 / 地面
  { key: TEX.fx.soft, w: 128, h: 128, draw: drawFxSoft },
  { key: TEX.fx.ring, w: 128, h: 128, draw: drawFxRing },
  { key: TEX.fx.circle, w: 64, h: 64, draw: drawFxCircle },
  { key: TEX.fx.spark, w: 8, h: 8, draw: drawFxSpark },
  { key: TEX.fx.stain, w: 96, h: 96, draw: drawFxStain },
  { key: TEX.fx.shadow, w: 48, h: 20, draw: drawShadow },
  { key: TEX.floor, w: 128, h: 128, draw: drawFloor },
];

/** 是否已完成生成（"纹理只生成一次"的兜底标记） */
let generated = false;

/**
 * 生成 docs/04 第 10 节全部纹理并写入全局 TextureManager。
 * 幂等：已存在的 key 跳过；整体重复调用直接返回。
 */
export function generateAllTextures(scene: Phaser.Scene): void {
  if (generated) return;

  const g = scene.make.graphics({ x: 0, y: 0 });
  let ok = true;
  try {
    for (const def of TEX_DEFS) {
      if (scene.textures.exists(def.key)) continue;
      def.draw(g);
      g.generateTexture(def.key, def.w, def.h);
      g.clear();
    }
  } catch (err) {
    ok = false;
    console.warn('[TextureFactory] 纹理生成失败，请检查 Phaser Graphics 配置', err);
  } finally {
    g.destroy();
  }

  if (ok) generated = true;
}

/** 返回全部纹理 key（联调/自检用，顺序与 TEX 定义一致） */
export function listTextureKeys(): string[] {
  return TEX_DEFS.map((def) => def.key);
}
