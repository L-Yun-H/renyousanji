/**
 * 主菜单（scene-agent）
 * 职责：标题、开始按钮、历史最佳、全屏按钮、角色预览、装饰几何（docs/02 §4、docs/05 §6.9）。
 * 不启动 GameScene（只跳 CharacterSelectScene），不做任何游戏逻辑。
 */
import Phaser from 'phaser';
import { COLORS, DESIGN_HEIGHT, DESIGN_WIDTH, FONT_FAMILY, UI_LAYOUT } from '../config';
import { CHARACTER_LIST } from '../data/characters';
import { Storage } from '../utils/Storage';
import { mixColor } from '../utils/MathUtils';
import { TEX } from '../utils/TextureFactory';
import { enterFullscreen } from '../ui/RotateHint';

/** 颜色明暗调整（纯视觉，1 = 原色；>1 变亮，<1 变暗） */
function shade(color: number, factor: number): number {
  const r = Math.min(255, Math.round(((color >> 16) & 0xff) * factor));
  const g = Math.min(255, Math.round(((color >> 8) & 0xff) * factor));
  const b = Math.min(255, Math.round((color & 0xff) * factor));
  return (r << 16) | (g << 8) | b;
}

/** 角色色提亮为文本用的 CSS 色（深色底上保证可读） */
function brightenHex(color: number, t = 0.5): string {
  const mixed = mixColor(color, 0xffffff, t);
  return `#${mixed.toString(16).padStart(6, '0')}`;
}

interface ButtonOpts {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  fill: number;
  fontSize?: number;
  radius?: number;
  onClick: () => void;
}

export class MenuScene extends Phaser.Scene {
  /** 防止场景切换期间重复点击/重复按键 */
  private leaving = false;

  constructor() {
    super('MenuScene');
  }

  create(): void {
    this.leaving = false;

    this.addDecorations();

    // ---- 标题 ----
    const title = this.add
      .text(DESIGN_WIDTH / 2, 150, '人有三急', {
        fontFamily: FONT_FAMILY,
        fontSize: '64px',
        fontStyle: 'bold',
        color: COLORS.text,
      })
      .setOrigin(0.5);
    title.setShadow(0, 6, '#000000', 14, false, true);
    this.tweens.add({
      targets: title,
      y: 143,
      duration: 2600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });

    this.add
      .text(DESIGN_WIDTH / 2, 214, '一局三分钟，屎尿屁生存', {
        fontFamily: FONT_FAMILY,
        fontSize: '18px',
        color: COLORS.textDim,
      })
      .setOrigin(0.5);

    this.addCharacterPreview();

    // ---- 开始按钮 ----
    this.addButton({
      x: DESIGN_WIDTH / 2,
      y: 436,
      w: 300,
      h: 64,
      label: '开始游戏',
      fill: COLORS.charPoop,
      fontSize: 26,
      radius: 14,
      onClick: () => this.gotoSelect(),
    });

    // ---- 历史最佳 ----
    const best = Math.max(0, Math.floor(Storage.getBestScore()));
    this.add
      .text(DESIGN_WIDTH / 2, 512, `历史最佳 ${best.toLocaleString('en-US')}`, {
        fontFamily: FONT_FAMILY,
        fontSize: '18px',
        color: COLORS.textDim,
      })
      .setOrigin(0.5);

    // ---- 版本信息 ----
    this.add
      .text(DESIGN_WIDTH / 2, DESIGN_HEIGHT - 40, 'v1.0 · 手机横屏体验更佳', {
        fontFamily: FONT_FAMILY,
        fontSize: '12px',
        color: '#6b746c',
      })
      .setOrigin(0.5);

    this.addFullscreenButton();

    // 键盘：Enter / Space 也可开始
    const keyboard = this.input.keyboard;
    keyboard?.on('keydown-ENTER', () => this.gotoSelect());
    keyboard?.on('keydown-SPACE', () => this.gotoSelect());
  }

  /** 进入选角场景（幂等） */
  private gotoSelect(): void {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start('CharacterSelectScene');
  }

  // ============================================================
  // 装饰
  // ============================================================

  private addDecorations(): void {
    // 三个角色色柔光斑（几何圆，不用贴图素材之外的资源）
    const blobs: ReadonlyArray<{ x: number; y: number; size: number; color: number }> = [
      { x: 300, y: 250, size: 560, color: COLORS.charPoop },
      { x: 1010, y: 300, size: 620, color: COLORS.charPee },
      { x: DESIGN_WIDTH / 2, y: 700, size: 760, color: COLORS.charFart },
    ];
    blobs.forEach((b, i) => {
      const blob = this.add
        .image(b.x, b.y, TEX.fx.soft)
        .setTint(b.color)
        .setAlpha(0.1)
        .setDisplaySize(b.size, b.size)
        .setDepth(-20);
      this.tweens.add({
        targets: blob,
        y: b.y - 26,
        alpha: 0.05,
        duration: 4200 + i * 900,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    });

    // 漂浮几何圆
    const circles: ReadonlyArray<{ x: number; y: number; r: number; color: number; alpha: number }> = [
      { x: 138, y: 150, r: 26, color: COLORS.charPee, alpha: 0.12 },
      { x: 1160, y: 170, r: 18, color: COLORS.charFart, alpha: 0.14 },
      { x: 240, y: 560, r: 14, color: COLORS.charPoop, alpha: 0.16 },
      { x: 1080, y: 560, r: 22, color: COLORS.charPee, alpha: 0.1 },
      { x: 830, y: 96, r: 9, color: COLORS.charPoop, alpha: 0.18 },
      { x: 420, y: 110, r: 7, color: COLORS.charFart, alpha: 0.2 },
    ];
    circles.forEach((c, i) => {
      const circle = this.add.circle(c.x, c.y, c.r, c.color, c.alpha).setDepth(-10);
      this.tweens.add({
        targets: circle,
        y: c.y - 16,
        duration: 3000 + i * 420,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
        delay: i * 180,
      });
    });

    // 漂浮三角（缓慢旋转）
    const triangles: ReadonlyArray<{ x: number; y: number; s: number; alpha: number; color: number }> = [
      { x: 90, y: 360, s: 16, alpha: 0.1, color: COLORS.charPoop },
      { x: 1200, y: 400, s: 20, alpha: 0.12, color: COLORS.charFart },
      { x: 500, y: 650, s: 12, alpha: 0.1, color: COLORS.charPee },
    ];
    triangles.forEach((t, i) => {
      const tri = this.add
        .triangle(t.x, t.y, 0, -t.s, t.s, t.s, -t.s, t.s, t.color, t.alpha)
        .setDepth(-10);
      this.tweens.add({
        targets: tri,
        angle: 360,
        duration: 26000 + i * 6000,
        repeat: -1,
        ease: 'Linear',
      });
      this.tweens.add({
        targets: tri,
        y: t.y - 12,
        duration: 3600 + i * 500,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    });
  }

  /** 角色预览：三个小人 + 名字（纹理已由 BootScene 生成） */
  private addCharacterPreview(): void {
    const list = CHARACTER_LIST.slice(0, 3);
    const gap = 110;
    const startX = DESIGN_WIDTH / 2 - ((list.length - 1) * gap) / 2;
    list.forEach((cfg, i) => {
      const x = startX + i * gap;
      this.add.image(x, 340, TEX.fx.shadow).setDisplaySize(58, 16).setAlpha(0.9);
      const avatar = this.add.image(x, 300, TEX.player[cfg.id]).setDisplaySize(80, 80);
      this.tweens.add({
        targets: avatar,
        y: 293,
        duration: 2400 + i * 260,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
        delay: i * 160,
      });
      this.add
        .text(x, 356, cfg.name, {
          fontFamily: FONT_FAMILY,
          fontSize: '14px',
          color: brightenHex(cfg.color, 0.5),
          fontStyle: 'bold',
        })
        .setOrigin(0.5);
    });
  }

  // ============================================================
  // 全屏按钮（右上角，四角框图形；失败静默）
  // ============================================================

  private addFullscreenButton(): void {
    const { x, y } = UI_LAYOUT.fullscreen;
    const size = 40;
    const half = size / 2;
    const corner = 12;

    const gfx = this.add.graphics().setPosition(x, y).setAlpha(0.72);
    gfx.lineStyle(2, 0xcfd8dc, 0.95);
    // 左上
    gfx.lineBetween(-half, -half, -half + corner, -half);
    gfx.lineBetween(-half, -half, -half, -half + corner);
    // 右上
    gfx.lineBetween(half, -half, half - corner, -half);
    gfx.lineBetween(half, -half, half, -half + corner);
    // 左下
    gfx.lineBetween(-half, half, -half + corner, half);
    gfx.lineBetween(-half, half, -half, half - corner);
    // 右下
    gfx.lineBetween(half, half, half - corner, half);
    gfx.lineBetween(half, half, half, half - corner);

    const zone = this.add.zone(x, y, 52, 52).setInteractive({ useHandCursor: true });
    zone.on('pointerover', () => gfx.setAlpha(1));
    zone.on('pointerout', () => gfx.setAlpha(0.72));
    zone.on('pointerup', () => {
      // 全屏失败（iOS/权限）静默降级，不阻断流程
      enterFullscreen().catch(() => undefined);
    });

    this.add
      .text(x - 34, y, '全屏', {
        fontFamily: FONT_FAMILY,
        fontSize: '12px',
        color: COLORS.textDim,
      })
      .setOrigin(1, 0.5);
  }

  // ============================================================
  // 通用按钮
  // ============================================================

  private addButton(opts: ButtonOpts): Phaser.GameObjects.Container {
    const { x, y, w, h, label, fill } = opts;
    const radius = opts.radius ?? 14;
    const container = this.add.container(x, y);
    const gfx = this.add.graphics();
    const text = this.add
      .text(0, 0, label, {
        fontFamily: FONT_FAMILY,
        fontSize: `${opts.fontSize ?? 26}px`,
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5);
    const zone = this.add.zone(0, 0, w, h).setInteractive({ useHandCursor: true });

    const draw = (hover: boolean, down: boolean): void => {
      const color = down ? shade(fill, 0.84) : hover ? shade(fill, 1.18) : fill;
      gfx.clear();
      gfx.fillStyle(color, 1);
      gfx.fillRoundedRect(-w / 2, -h / 2, w, h, radius);
      gfx.lineStyle(2, 0x000000, 0.18);
      gfx.strokeRoundedRect(-w / 2, -h / 2, w, h, radius);
    };
    draw(false, false);

    zone.on('pointerover', () => {
      draw(true, false);
      container.setScale(1.03);
    });
    zone.on('pointerout', () => {
      draw(false, false);
      container.setScale(1);
    });
    zone.on('pointerdown', () => {
      draw(true, true);
      container.setScale(0.98);
    });
    zone.on('pointerup', () => {
      container.setScale(1);
      draw(true, false);
      opts.onClick();
    });

    container.add([gfx, text, zone]);
    return container;
  }
}
