/**
 * 职责：满槽拾取时的替换面板（docs/05 6.5）。
 * - 全屏遮罩 0.6 + 760×440 面板（x=260, y=140）；左侧新技能信息、右侧同类槽位卡片、底部丢弃按钮。
 * - 只发命令：选择槽位 → 'cmd:replace'，丢弃 → 'cmd:discard'；面板关闭由 UIScene 按状态机控制。
 * - 打开时由 UIScene 禁用摇杆/技能栏；本组件只处理面板内点击，不更新游戏状态。
 */

import Phaser from 'phaser';
import { COLORS, DESIGN_HEIGHT, DESIGN_WIDTH, FONT_FAMILY, UI_LAYOUT } from '../config';
import { bus } from '../utils/EventBus';
import type { ItemSkillSlotView, PickupEntry, SkillSlotView, Tag } from '../types';

const D_MODAL = 100;
/** 面板按 1280 基准绘制，整体平移到当前逻辑宽度中心 */
const OX = DESIGN_WIDTH / 2 - 640;
const PANEL = { x: 260, y: 140, w: UI_LAYOUT.replace.w, h: UI_LAYOUT.replace.h };

const CARD_W = 150;
const CARD_H = 110;
const DISCARD_W = 220;
const DISCARD_H = 44;

const CSS_TEXT = COLORS.text;
const CSS_DIM = COLORS.textDim;
const CSS_VALUE = '#e0e0e0';
const CSS_NAME = '#cfd8dc';

/** 标签中文名（与 docs/04 的 7 种标签一致） */
const TAG_LABEL: Record<Tag, string> = {
  sticky: '黏',
  wet: '湿',
  stinky: '臭',
  flammable: '易燃',
  fire: '火',
  electric: '电',
  explosive: '爆',
};

type AnySlotView = SkillSlotView | ItemSkillSlotView;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface CardVisual {
  readonly root: Phaser.GameObjects.Container;
  readonly bg: Phaser.GameObjects.Graphics;
  readonly icon: Phaser.GameObjects.Text;
  readonly name: Phaser.GameObjects.Text;
  readonly cost: Phaser.GameObjects.Text;
  rect: Rect;
  index: number;
  occupied: boolean;
  hover: boolean;
  shown: boolean;
}

export class ReplaceModal {
  private readonly scene: Phaser.Scene;
  private readonly root: Phaser.GameObjects.Container;
  private readonly panel: Phaser.GameObjects.Graphics;
  private readonly leftTitle: Phaser.GameObjects.Text;
  private readonly iconBox: Phaser.GameObjects.Graphics;
  private readonly iconText: Phaser.GameObjects.Text;
  private readonly nameText: Phaser.GameObjects.Text;
  private readonly descText: Phaser.GameObjects.Text;
  private readonly costText: Phaser.GameObjects.Text;
  private readonly rightTitle: Phaser.GameObjects.Text;
  private readonly discardBg: Phaser.GameObjects.Graphics;
  private readonly discardText: Phaser.GameObjects.Text;
  private readonly cards: CardVisual[] = [];
  private tagObjects: Phaser.GameObjects.GameObject[] = [];

  private accent = COLORS.charPoop;
  private visible = false;
  private hoverDiscard = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.root = scene.add.container(OX, 0).setDepth(D_MODAL).setVisible(false);

    const mask = scene.add
      .rectangle(-OX, 0, DESIGN_WIDTH, DESIGN_HEIGHT, 0x000000, 0.6)
      .setOrigin(0, 0);
    this.panel = scene.add.graphics();
    this.drawPanel();
    this.root.add([mask, this.panel]);

    this.leftTitle = this.makeText(290, 166, '发现新技能', 16, CSS_DIM, false, 0, 0);
    this.nameText = this.makeText(368, 214, '', 26, CSS_TEXT, true, 0, 0.5, 220);
    this.descText = this.makeText(290, 312, '', 16, CSS_VALUE, false, 0, 0, 300, 6);
    this.costText = this.makeText(290, 468, '', 14, CSS_DIM, false, 0, 0);
    this.rightTitle = this.makeText(620, 166, '选择要替换的槽位', 16, CSS_DIM, false, 0, 0);

    this.iconBox = scene.add.graphics();
    this.iconText = scene.add
      .text(322, 228, '', {
        fontFamily: FONT_FAMILY,
        fontSize: '26px',
        color: CSS_TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0.5);

    this.discardBg = scene.add.graphics();
    this.discardText = scene.add
      .text(640, 548, '丢弃新技能', {
        fontFamily: FONT_FAMILY,
        fontSize: '16px',
        color: CSS_TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0.5);

    this.root.add([
      this.leftTitle,
      this.iconBox,
      this.iconText,
      this.nameText,
      this.descText,
      this.costText,
      this.rightTitle,
      this.discardBg,
      this.discardText,
    ]);

    this.drawIconBox();
    this.drawDiscardButton();

    for (let i = 0; i < 4; i += 1) {
      this.cards.push(this.createCard());
    }

    scene.input.on('pointerdown', this.onPointerDown);
    scene.input.on('pointermove', this.onPointerMove);
  }

  /** 角色色（面板图标底色 / 卡片高亮描边） */
  setAccentColor(color: number): void {
    if (color === this.accent) return;
    this.accent = color;
    this.drawIconBox();
    for (const card of this.cards) this.drawCard(card);
  }

  /** 打开面板：左侧显示新拾取条目，右侧显示同类槽位卡片 */
  show(entry: PickupEntry, slots: AnySlotView[]): void {
    this.visible = true;
    this.root.setVisible(true);
    this.hoverDiscard = false;

    this.leftTitle.setText(entry.kind === 'itemSkill' ? '发现新道具' : '发现新技能');
    this.iconText.setText(entry.icon || '?');
    this.nameText.setText(entry.name);
    this.descText.setText(entry.description);
    this.costText.setText(`消耗 ${entry.costText || '—'}`);
    this.drawIconBox();

    this.rebuildTags(entry.tags);
    this.layoutCards(slots.length === 2 ? 2 : 4, slots);
    this.drawDiscardButton();
  }

  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    this.root.setVisible(false);
    for (const card of this.cards) {
      card.shown = false;
      card.hover = false;
      card.root.setVisible(false);
    }
  }

  destroy(): void {
    this.scene.input.off('pointerdown', this.onPointerDown);
    this.scene.input.off('pointermove', this.onPointerMove);
    for (const obj of this.tagObjects) obj.destroy();
    this.tagObjects.length = 0;
    this.root.destroy();
  }

  // ---------------- 交互 ----------------

  private readonly onPointerDown = (pointer: Phaser.Input.Pointer): void => {
    if (!this.visible) return;

    if (this.inside(pointer, this.discardRect())) {
      bus.emit('cmd:discard', {});
      this.hide();
      return;
    }

    for (const card of this.cards) {
      if (!card.shown || !card.occupied) continue;
      if (!this.inside(pointer, card.rect)) continue;
      bus.emit('cmd:replace', { index: card.index });
      this.hide();
      return;
    }
  };

  private readonly onPointerMove = (pointer: Phaser.Input.Pointer): void => {
    if (!this.visible) return;
    const discardHover = this.inside(pointer, this.discardRect());
    if (discardHover !== this.hoverDiscard) {
      this.hoverDiscard = discardHover;
      this.drawDiscardButton();
    }
    for (const card of this.cards) {
      const hover = card.shown && card.occupied && this.inside(pointer, card.rect);
      if (hover === card.hover) continue;
      card.hover = hover;
      this.drawCard(card);
    }
  };

  private inside(pointer: Phaser.Input.Pointer, rect: Rect): boolean {
    const px = pointer.x - OX;
    return (
      px >= rect.x - rect.w / 2 &&
      px <= rect.x + rect.w / 2 &&
      pointer.y >= rect.y - rect.h / 2 &&
      pointer.y <= rect.y + rect.h / 2
    );
  }

  private discardRect(): Rect {
    return { x: 640, y: 548, w: DISCARD_W, h: DISCARD_H };
  }

  // ---------------- 绘制 ----------------

  private makeText(
    x: number,
    y: number,
    text: string,
    size: number,
    color: string,
    bold: boolean,
    originX: number,
    originY: number,
    wrapWidth = 0,
    lineSpacing = 0,
  ): Phaser.GameObjects.Text {
    const style: Phaser.Types.GameObjects.Text.TextStyle = {
      fontFamily: FONT_FAMILY,
      fontSize: `${size}px`,
      color,
      fontStyle: bold ? 'bold' : 'normal',
    };
    if (wrapWidth > 0) style.wordWrap = { width: wrapWidth };
    if (lineSpacing > 0) style.lineSpacing = lineSpacing;
    return this.scene.add.text(x, y, text, style).setOrigin(originX, originY);
  }

  private drawPanel(): void {
    const g = this.panel;
    g.clear();
    g.fillStyle(COLORS.panel, 1);
    g.fillRoundedRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h, 16);
    g.lineStyle(2, COLORS.panelBorder, 1);
    g.strokeRoundedRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h, 16);
    // 左右分区竖线
    g.lineStyle(1, 0x3c463e, 0.6);
    g.beginPath();
    g.moveTo(600, 180);
    g.lineTo(600, 540);
    g.strokePath();
  }

  private drawIconBox(): void {
    const g = this.iconBox;
    g.clear();
    g.fillStyle(this.accent, 0.9);
    g.fillRoundedRect(290, 196, 64, 64, 12);
    g.lineStyle(2, 0xffffff, 0.25);
    g.strokeRoundedRect(290, 196, 64, 64, 12);
  }

  private drawDiscardButton(): void {
    const g = this.discardBg;
    const r = this.discardRect();
    g.clear();
    g.fillStyle(0x232a26, 1);
    g.fillRoundedRect(r.x - r.w / 2, r.y - r.h / 2, r.w, r.h, 12);
    g.lineStyle(2, this.hoverDiscard ? this.accent : 0x3c463e, 1);
    g.strokeRoundedRect(r.x - r.w / 2, r.y - r.h / 2, r.w, r.h, 12);
  }

  private rebuildTags(tags: Tag[]): void {
    for (const obj of this.tagObjects) obj.destroy();
    this.tagObjects.length = 0;
    if (tags.length === 0) return;

    let x = 290;
    const y = 282;
    for (const tag of tags) {
      const color = COLORS.tag[tag];
      const dot = this.scene.add.circle(x + 5, y + 8, 5, color, 1);
      const label = this.scene.add
        .text(x + 14, y, TAG_LABEL[tag], { fontFamily: FONT_FAMILY, fontSize: '12px', color: CSS_NAME })
        .setOrigin(0, 0);
      this.root.add([dot, label]);
      this.tagObjects.push(dot, label);
      x += 14 + label.width + 12;
    }
  }

  private createCard(): CardVisual {
    const root = this.scene.add.container(0, 0).setVisible(false);
    const bg = this.scene.add.graphics();
    const icon = this.scene.add
      .text(0, -24, '', { fontFamily: FONT_FAMILY, fontSize: '20px', color: CSS_TEXT, fontStyle: 'bold' })
      .setOrigin(0.5, 0.5);
    const name = this.scene.add
      .text(0, 8, '', { fontFamily: FONT_FAMILY, fontSize: '14px', color: CSS_VALUE })
      .setOrigin(0.5, 0.5);
    const cost = this.scene.add
      .text(0, 34, '', { fontFamily: FONT_FAMILY, fontSize: '12px', color: CSS_DIM })
      .setOrigin(0.5, 0.5);
    root.add([bg, icon, name, cost]);
    this.root.add(root);

    return {
      root,
      bg,
      icon,
      name,
      cost,
      rect: { x: 0, y: 0, w: CARD_W, h: CARD_H },
      index: 0,
      occupied: false,
      hover: false,
      shown: false,
    };
  }

  private layoutCards(count: number, slots: AnySlotView[]): void {
    // 4 个主动槽 2×2；2 个道具槽 1×2（docs/05 6.5）
    const centers: { x: number; y: number }[] = [];
    if (count >= 4) {
      const lefts = [620, 786];
      const tops = [196, 322];
      for (const top of tops) for (const left of lefts) centers.push({ x: left + CARD_W / 2, y: top + CARD_H / 2 });
    } else {
      const left = 620;
      const tops = [196, 322];
      for (const top of tops) centers.push({ x: left + CARD_W / 2, y: top + CARD_H / 2 });
    }

    for (let i = 0; i < this.cards.length; i += 1) {
      const card = this.cards[i];
      if (!card) continue;
      const center = centers[i];
      const view = slots[i] ?? null;
      if (!center || !view) {
        card.shown = false;
        card.hover = false;
        card.occupied = false;
        card.root.setVisible(false);
        continue;
      }
      card.shown = true;
      card.root.setVisible(true);
      card.rect = { x: center.x, y: center.y, w: CARD_W, h: CARD_H };
      card.root.setPosition(center.x, center.y);
      card.index = view.index;
      card.occupied = Boolean(view.skillId);
      card.icon.setText(view.icon || '?');
      card.name.setText(view.name || '空槽');
      card.cost.setText(this.cardCostText(view));
      this.drawCard(card);
    }
  }

  private cardCostText(view: AnySlotView): string {
    if (typeof view.chargesLeft === 'number') return `×${view.chargesLeft}`;
    const head = view.costText.split('/')[0]?.trim() ?? '';
    return head ? `消耗 ${head}` : '';
  }

  private drawCard(card: CardVisual): void {
    const g = card.bg;
    g.clear();
    g.fillStyle(card.occupied ? 0x232a26 : 0x161a18, 1);
    g.fillRoundedRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 12);
    g.lineStyle(2, card.hover ? this.accent : 0x3c463e, card.occupied ? 1 : 0.5);
    g.strokeRoundedRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 12);
    card.root.setAlpha(card.occupied ? 1 : 0.45);
  }
}
