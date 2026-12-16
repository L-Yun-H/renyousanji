/**
 * 结算场景（scene-agent）
 * 职责：展示 RunStats（胜负/存活/击杀/伤害/技能数/等级/总分/最佳/新纪录），
 *       提供「再来一局（同角色）/ 选择角色 / 回主菜单」（docs/05 §6.8）。
 * 数据全部来自 RunStats，不重新计算分数、不继续运行战斗逻辑。
 */
import Phaser from 'phaser';
import { COLORS, DESIGN_WIDTH, FONT_FAMILY, UI_LAYOUT } from '../config';
import { CHARACTERS } from '../data/characters';
import { mixColor } from '../utils/MathUtils';
import type { RunStats } from '../types';

/** 无入参直接启动时的兜底数据（正常流程不会走到） */
const DEFAULT_STATS: RunStats = {
  characterId: 'poop',
  win: false,
  timeSurvived: 0,
  kills: 0,
  damageDealt: 0,
  skillsPicked: 0,
  level: 1,
  score: 0,
  bestScore: 0,
  isNewBest: false,
};

/** 千分位整数显示 */
function formatNum(value: number): string {
  const n = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  return n.toLocaleString('en-US');
}

/** 颜色明暗调整（纯视觉；>1 变亮，<1 变暗） */
function shade(color: number, factor: number): number {
  const r = Math.min(255, Math.round(((color >> 16) & 0xff) * factor));
  const g = Math.min(255, Math.round(((color >> 8) & 0xff) * factor));
  const b = Math.min(255, Math.round((color & 0xff) * factor));
  return (r << 16) | (g << 8) | b;
}

/** 角色色提亮为文本用的 CSS 色（深色面板上保证可读） */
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
  border: number;
  onClick: () => void;
}

export class GameOverScene extends Phaser.Scene {
  private incoming: RunStats | null = null;
  private current: RunStats = DEFAULT_STATS;
  /** 防止结算页重复点击连续切场景 */
  private leaving = false;

  constructor() {
    super('GameOverScene');
  }

  init(data?: RunStats): void {
    this.incoming = data ?? null;
  }

  create(): void {
    this.leaving = false;
    this.current = this.incoming ?? DEFAULT_STATS;

    const stats = this.current;
    const cfg = CHARACTERS[stats.characterId];
    const charColor = cfg.color;

    // 结算内容按 1280 基准居中绘制，用相机偏移适配动态逻辑宽度
    this.cameras.main.setScroll(640 - DESIGN_WIDTH / 2, 0);

    this.addBackdrop(charColor);
    this.drawPanel(charColor);
    this.addTexts(stats);
    this.addButtons(stats, charColor);

    // 新纪录：总分弹一下 + 徽标闪烁
    if (stats.isNewBest) {
      const badge = this.add
        .text(894, 410, '新纪录!', {
          fontFamily: FONT_FAMILY,
          fontSize: '15px',
          fontStyle: 'bold',
          color: '#ffd54f',
        })
        .setOrigin(1, 0.5)
        .setAngle(-10);
      this.tweens.add({
        targets: badge,
        alpha: 0.35,
        duration: 620,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    }
  }

  // ============================================================
  // 背景 / 面板
  // ============================================================

  private addBackdrop(charColor: number): void {
    // 暗色 + 角色色渐变光斑（多层同心圆叠加，近似径向渐变，不用贴图）
    const centerX = DESIGN_WIDTH / 2;
    const centerY = 360;
    const rings: ReadonlyArray<{ r: number; alpha: number }> = [
      { r: 580, alpha: 0.018 },
      { r: 500, alpha: 0.02 },
      { r: 420, alpha: 0.022 },
      { r: 340, alpha: 0.025 },
      { r: 265, alpha: 0.028 },
      { r: 195, alpha: 0.03 },
    ];
    rings.forEach((ring) => {
      this.add.circle(centerX, centerY, ring.r, charColor, ring.alpha).setDepth(-20);
    });

    // 角落装饰圆
    const dots: ReadonlyArray<{ x: number; y: number; r: number; alpha: number }> = [
      { x: 140, y: 130, r: 18, alpha: 0.1 },
      { x: 1150, y: 600, r: 24, alpha: 0.08 },
      { x: 1160, y: 150, r: 8, alpha: 0.14 },
      { x: 150, y: 580, r: 10, alpha: 0.12 },
    ];
    dots.forEach((d, i) => {
      const circle = this.add.circle(d.x, d.y, d.r, charColor, d.alpha).setDepth(-10);
      this.tweens.add({
        targets: circle,
        y: d.y - 14,
        duration: 3200 + i * 420,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    });
  }

  private drawPanel(charColor: number): void {
    const { w, h } = UI_LAYOUT.gameOver;
    const gfx = this.add.graphics();
    gfx.fillStyle(COLORS.panel, 0.97);
    gfx.fillRoundedRect(640 - w / 2, 360 - h / 2, w, h, 20);
    gfx.lineStyle(2, charColor, 0.55);
    gfx.strokeRoundedRect(640 - w / 2, 360 - h / 2, w, h, 20);
    gfx.lineStyle(1, COLORS.panelBorder, 0.25);
    gfx.strokeRoundedRect(640 - w / 2 + 6, 360 - h / 2 + 6, w - 12, h - 12, 16);
  }

  // ============================================================
  // 文案
  // ============================================================

  private addTexts(stats: RunStats): void {
    const cfg = CHARACTERS[stats.characterId];

    // 顶部：胜负
    this.add
      .text(640, 180, stats.win ? '胜利！' : '游戏结束', {
        fontFamily: FONT_FAMILY,
        fontSize: '34px',
        fontStyle: 'bold',
        color: stats.win ? '#ffd54f' : '#ef5350',
      })
      .setOrigin(0.5);

    // 副标题：角色名
    this.add
      .text(640, 212, cfg.name, {
        fontFamily: FONT_FAMILY,
        fontSize: '16px',
        color: brightenHex(cfg.color, 0.5),
      })
      .setOrigin(0.5);

    // 数据行（左标签右数值）
    const rows: ReadonlyArray<{ label: string; value: string }> = [
      { label: '存活时间', value: `${Math.max(0, Math.floor(stats.timeSurvived))} 秒` },
      { label: '击杀', value: formatNum(stats.kills) },
      { label: '总伤害', value: formatNum(stats.damageDealt) },
      { label: '拾取技能', value: formatNum(stats.skillsPicked) },
      { label: '等级', value: `Lv.${Math.max(1, Math.floor(stats.level))}` },
    ];
    rows.forEach((row, i) => {
      const y = 246 + i * 26;
      this.add
        .text(386, y, row.label, {
          fontFamily: FONT_FAMILY,
          fontSize: '18px',
          color: COLORS.textDim,
        })
        .setOrigin(0, 0.5);
      this.add
        .text(894, y, row.value, {
          fontFamily: FONT_FAMILY,
          fontSize: '18px',
          color: COLORS.text,
        })
        .setOrigin(1, 0.5);
    });

    // 总分（金色加粗 30px）
    this.add
      .text(386, 384, '总分', {
        fontFamily: FONT_FAMILY,
        fontSize: '18px',
        color: COLORS.textDim,
      })
      .setOrigin(0, 0.5);
    const totalText = this.add
      .text(894, 384, formatNum(stats.score), {
        fontFamily: FONT_FAMILY,
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#ffd54f',
      })
      .setOrigin(1, 0.5);
    // 新纪录：总分播放一次缩放动画
    if (stats.isNewBest) {
      totalText.setScale(0.72);
      this.tweens.add({ targets: totalText, scale: 1, duration: 380, ease: 'Back.Out' });
    }

    // 历史最佳
    const best = Math.max(0, Math.floor(stats.bestScore));
    this.add
      .text(640, 436, `历史最佳 ${formatNum(best)}`, {
        fontFamily: FONT_FAMILY,
        fontSize: '14px',
        color: COLORS.textDim,
      })
      .setOrigin(0.5);

    // 回主菜单（底部小字）
    const quit = this.add
      .text(640, 548, '回主菜单', {
        fontFamily: FONT_FAMILY,
        fontSize: '15px',
        color: COLORS.textDim,
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    quit.on('pointerover', () => quit.setColor('#ffd54f'));
    quit.on('pointerout', () => quit.setColor(COLORS.textDim));
    quit.on('pointerup', () => this.goto('MenuScene'));
  }

  // ============================================================
  // 按钮
  // ============================================================

  private addButtons(stats: RunStats, charColor: number): void {
    this.addButton({
      x: 500,
      y: 486,
      w: 260,
      h: 52,
      label: '再来一局',
      fill: shade(charColor, 0.78),
      border: shade(charColor, 1.3),
      onClick: () => this.restart(stats.characterId),
    });
    this.addButton({
      x: 780,
      y: 486,
      w: 260,
      h: 52,
      label: '选择角色',
      fill: 0x2b332d,
      border: charColor,
      onClick: () => this.goto('CharacterSelectScene'),
    });
  }

  private restart(characterId: RunStats['characterId']): void {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start('GameScene', { characterId });
  }

  private goto(sceneKey: 'MenuScene' | 'CharacterSelectScene'): void {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start(sceneKey);
  }

  private addButton(opts: ButtonOpts): Phaser.GameObjects.Container {
    const { x, y, w, h, label, fill, border } = opts;
    const radius = 12;
    const container = this.add.container(x, y);
    const gfx = this.add.graphics();
    const text = this.add
      .text(0, 0, label, {
        fontFamily: FONT_FAMILY,
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5);
    const zone = this.add.zone(0, 0, w, h).setInteractive({ useHandCursor: true });

    const draw = (hover: boolean, down: boolean): void => {
      const color = down ? shade(fill, 0.84) : hover ? shade(fill, 1.2) : fill;
      gfx.clear();
      gfx.fillStyle(color, 1);
      gfx.fillRoundedRect(-w / 2, -h / 2, w, h, radius);
      gfx.lineStyle(2, border, hover ? 1 : 0.7);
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
