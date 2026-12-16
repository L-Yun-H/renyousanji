/**
 * 选角场景（scene-agent）
 * 职责：三角色卡片（名字/定位/生命/速度/资源回复/普攻说明），高亮上次角色，
 *       点击卡片写入 Storage 并带 characterId 进入 GameScene（docs/05 §6.9）。
 * 不实例化任何游戏对象。
 */
import Phaser from 'phaser';
import { COLORS, DESIGN_WIDTH, FONT_FAMILY, UI_LAYOUT } from '../config';
import { CHARACTER_LIST } from '../data/characters';
import { Storage } from '../utils/Storage';
import { clamp, mixColor } from '../utils/MathUtils';
import { TEX } from '../utils/TextureFactory';
import type { CharacterConfig, CharacterId } from '../types';

/** 角色色提亮为文本用的 CSS 色（深色卡片上保证可读） */
function brightenHex(color: number, t = 0.5): string {
  const mixed = mixColor(color, 0xffffff, t);
  return `#${mixed.toString(16).padStart(6, '0')}`;
}

/** 卡片规格（docs/05 §6.9：280×360，y=200；按 DESIGN_WIDTH 居中，16:9 时为 190/500/810） */
const CARD_W = 280;
const CARD_H = 360;
const CARD_TOP = 200;
const CARD_GAP = 30;
const CARD_TOTAL_W = CARD_W * 3 + CARD_GAP * 2;
const CARD_XS: readonly number[] = [0, 1, 2].map(
  (i) => Math.round((DESIGN_WIDTH - CARD_TOTAL_W) / 2 + i * (CARD_W + CARD_GAP)),
);
/** 选中/上次角色：上浮像素 */
const CARD_LIFT = 8;

/** 数值条参照上限（纯视觉刻度，仅用于条形比例） */
const STAT_REF = { hp: 150, speed: 220, regen: 15 } as const;

interface StatRow {
  readonly label: string;
  readonly ratio: number;
  readonly color: number;
  readonly value: string;
}

export class CharacterSelectScene extends Phaser.Scene {
  /** 防止重复点击导致连续切场景 */
  private starting = false;

  constructor() {
    super('CharacterSelectScene');
  }

  create(): void {
    this.starting = false;

    this.addDecorations();
    this.addHeader();
    this.addBackButton();

    const last = Storage.getLastCharacter();
    const list = CHARACTER_LIST.slice(0, CARD_XS.length);
    list.forEach((cfg, i) => {
      this.createCard(cfg, CARD_XS[i], last);
    });

    const hint = this.add
      .text(DESIGN_WIDTH / 2, 646, '点击角色卡片开始游戏', {
        fontFamily: FONT_FAMILY,
        fontSize: '16px',
        color: COLORS.textDim,
      })
      .setOrigin(0.5);
    this.tweens.add({
      targets: hint,
      alpha: 0.45,
      duration: 1100,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
  }

  // ============================================================
  // 头部 / 返回
  // ============================================================

  private addHeader(): void {
    this.add
      .text(DESIGN_WIDTH / 2, 72, '选择你的超人', {
        fontFamily: FONT_FAMILY,
        fontSize: '32px',
        fontStyle: 'bold',
        color: COLORS.text,
      })
      .setOrigin(0.5);

    // 三角色色条装饰
    const chips = [COLORS.charPoop, COLORS.charPee, COLORS.charFart];
    chips.forEach((color, i) => {
      this.add.rectangle(DESIGN_WIDTH / 2 + (i - 1) * 26, 104, 20, 4, color, 0.9);
    });

    const best = Math.max(0, Math.floor(Storage.getBestScore()));
    this.add
      .text(DESIGN_WIDTH - UI_LAYOUT.margin, 40, `历史最佳 ${best.toLocaleString('en-US')}`, {
        fontFamily: FONT_FAMILY,
        fontSize: '14px',
        color: COLORS.textDim,
      })
      .setOrigin(1, 0.5);
  }

  private addBackButton(): void {
    const back = this.add
      .text(UI_LAYOUT.margin, 22, '← 返回', {
        fontFamily: FONT_FAMILY,
        fontSize: '18px',
        color: COLORS.text,
      })
      .setOrigin(0, 0)
      .setInteractive({ useHandCursor: true });

    back.on('pointerover', () => back.setColor('#ffd54f'));
    back.on('pointerout', () => back.setColor(COLORS.text));
    back.on('pointerup', () => this.scene.start('MenuScene'));
  }

  // ============================================================
  // 卡片
  // ============================================================

  private createCard(cfg: CharacterConfig, left: number, lastId: CharacterId | null): void {
    const selected = lastId === cfg.id;
    const baseY = CARD_TOP + CARD_H / 2;
    const container = this.add.container(left + CARD_W / 2, baseY + (selected ? -CARD_LIFT : 0));
    const state = { hover: false, selected };

    // 卡片底 + 描边
    const bg = this.add.graphics();
    const drawBg = (): void => {
      const active = state.selected;
      const hover = state.hover;
      bg.clear();
      bg.fillStyle(0x171b18, 0.96);
      bg.fillRoundedRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 18);
      // 顶部角色色条
      bg.fillStyle(cfg.color, active ? 0.7 : hover ? 0.5 : 0.28);
      bg.fillRoundedRect(-CARD_W / 2, -CARD_H / 2, CARD_W, 6, { tl: 18, tr: 18, bl: 0, br: 0 });
      // 选中描边角色色 3px；hover 2px
      bg.lineStyle(active ? 3 : hover ? 2 : 1.5, active || hover ? cfg.color : 0x3c463e, active ? 1 : hover ? 0.8 : 0.7);
      bg.strokeRoundedRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 18);
    };
    drawBg();

    // 角色光晕 + 头像（纹理 56×56 内圆身直径 44，x1.64 后视觉圆约 72px）
    const glow = this.add.graphics();
    glow.fillStyle(cfg.color, 0.14);
    glow.fillCircle(0, -104, 46);
    const avatar = this.add.image(0, -104, TEX.player[cfg.id]).setDisplaySize(92, 92);

    const children: Phaser.GameObjects.GameObject[] = [bg, glow, avatar];

    if (selected) {
      const badge = this.add
        .text(0, -168, '上次选择', {
          fontFamily: FONT_FAMILY,
          fontSize: '11px',
          color: '#ffd54f',
        })
        .setOrigin(0.5);
      children.push(badge);
    }

    // 名字 / 定位
    children.push(
      this.add
        .text(0, -34, cfg.name, {
          fontFamily: FONT_FAMILY,
          fontSize: '26px',
          fontStyle: 'bold',
          color: brightenHex(cfg.color, 0.45),
        })
        .setOrigin(0.5),
      this.add
        .text(0, -6, cfg.title, {
          fontFamily: FONT_FAMILY,
          fontSize: '14px',
          color: COLORS.textDim,
        })
        .setOrigin(0.5),
    );

    // 三个数值条：生命 / 速度 / 资源回复
    const rows: readonly StatRow[] = [
      { label: '生命', ratio: clamp(cfg.maxHp / STAT_REF.hp, 0, 1), color: COLORS.hp, value: `${cfg.maxHp}` },
      { label: '速度', ratio: clamp(cfg.speed / STAT_REF.speed, 0, 1), color: 0x4fc3f7, value: `${cfg.speed}` },
      {
        label: '回复',
        ratio: clamp(cfg.resourceRegen / STAT_REF.regen, 0, 1),
        color: cfg.color,
        value: `${cfg.resourceRegen}/秒`,
      },
    ];
    const bars = this.add.graphics();
    rows.forEach((row, i) => {
      const y = 24 + i * 26;
      bars.fillStyle(0x2b2f2b, 1);
      bars.fillRoundedRect(-58, y - 5, 140, 10, 5);
      bars.fillStyle(row.color, 0.95);
      bars.fillRoundedRect(-58, y - 5, Math.max(9, 140 * row.ratio), 10, 5);
    });
    children.push(bars);
    rows.forEach((row, i) => {
      const y = 24 + i * 26;
      children.push(
        this.add
          .text(-116, y, row.label, {
            fontFamily: FONT_FAMILY,
            fontSize: '12px',
            color: COLORS.textDim,
          })
          .setOrigin(0, 0.5),
        this.add
          .text(114, y, row.value, {
            fontFamily: FONT_FAMILY,
            fontSize: '11px',
            color: COLORS.text,
          })
          .setOrigin(1, 0.5),
      );
    });

    // 普攻说明
    const divider = this.add.graphics();
    divider.lineStyle(1, 0x3c463e, 0.9);
    divider.lineBetween(-116, 104, 116, 104);
    children.push(
      divider,
      this.add
        .text(-116, 122, '普攻', {
          fontFamily: FONT_FAMILY,
          fontSize: '12px',
          color: '#ffd54f',
        })
        .setOrigin(0, 0.5),
      this.add
        .text(-116, 140, this.basicAttackDesc(cfg), {
          fontFamily: FONT_FAMILY,
          fontSize: '11px',
          color: COLORS.textDim,
          lineSpacing: 3,
        })
        .setOrigin(0, 0),
    );

    // 命中区（整卡）
    const zone = this.add.zone(0, 0, CARD_W, CARD_H).setInteractive({ useHandCursor: true });
    children.push(zone);

    container.add(children);

    // 交互：hover 微上浮 + 描边加强；点击选中并进入游戏
    const bobTo = (): void => {
      const target = baseY + (state.selected ? -CARD_LIFT : 0) - (state.hover ? 4 : 0);
      this.tweens.add({ targets: container, y: target, duration: 120, ease: 'Cubic.Out' });
    };
    zone.on('pointerover', () => {
      state.hover = true;
      drawBg();
      bobTo();
    });
    zone.on('pointerout', () => {
      state.hover = false;
      drawBg();
      bobTo();
    });
    zone.on('pointerup', () => this.choose(cfg));
  }

  private choose(cfg: CharacterConfig): void {
    if (this.starting) return;
    this.starting = true;
    Storage.setLastCharacter(cfg.id);
    this.scene.start('GameScene', { characterId: cfg.id });
  }

  private basicAttackDesc(cfg: CharacterConfig): string {
    switch (cfg.basicAttack.kind) {
      case 'lob':
        return '抛掷便便，单发高伤\n命中减速 35%';
      case 'stream':
        return '对最近敌人撒尿\n攻速快，单发伤害低';
      case 'fog':
        return '走过留浓雾\n雾内持续掉血，会消散';
      default:
        return '自动索敌';
    }
  }

  // ============================================================
  // 背景装饰（几何柔光，不遮挡卡片）
  // ============================================================

  private addDecorations(): void {
    const blobs: ReadonlyArray<{ x: number; y: number; size: number; color: number }> = [
      { x: DESIGN_WIDTH / 2, y: 380, size: 1100, color: COLORS.charPoop },
      { x: 180, y: 640, size: 480, color: COLORS.charPee },
      { x: 1110, y: 120, size: 520, color: COLORS.charFart },
    ];
    blobs.forEach((b, i) => {
      const blob = this.add
        .image(b.x, b.y, TEX.fx.soft)
        .setTint(b.color)
        .setAlpha(0.07)
        .setDisplaySize(b.size, b.size)
        .setDepth(-20);
      this.tweens.add({
        targets: blob,
        y: b.y - 18,
        duration: 4200 + i * 800,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    });

    const dots: ReadonlyArray<{ x: number; y: number; r: number; color: number; alpha: number }> = [
      { x: 84, y: 120, r: 10, color: COLORS.charPee, alpha: 0.14 },
      { x: 1210, y: 210, r: 8, color: COLORS.charFart, alpha: 0.16 },
      { x: 120, y: 470, r: 6, color: COLORS.charPoop, alpha: 0.18 },
      { x: 1180, y: 610, r: 12, color: COLORS.charPee, alpha: 0.1 },
    ];
    dots.forEach((d, i) => {
      const circle = this.add.circle(d.x, d.y, d.r, d.color, d.alpha).setDepth(-10);
      this.tweens.add({
        targets: circle,
        y: d.y - 14,
        duration: 3000 + i * 400,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
        delay: i * 200,
      });
    });
  }
}
