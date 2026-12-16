/**
 * 职责：暂停面板（docs/05 6.6）。
 * - 遮罩 0.55 + 460×320 面板（x=410, y=200）：标题/副标题/三个按钮/右下角全屏小字。
 * - 只发命令：继续 → 'cmd:resume'；重新开始 → 'cmd:restart'；回主菜单 → 'cmd:quit'
 *   （暂停/恢复由 GameScene 执行；面板显隐由 UIScene 按 game:paused / game:resumed 控制）。
 */

import Phaser from 'phaser';
import { COLORS, DESIGN_HEIGHT, DESIGN_WIDTH, FONT_FAMILY, UI_LAYOUT } from '../config';
import { bus } from '../utils/EventBus';
import { enterFullscreen } from './RotateHint';
import type { GameEventMap } from '../types';

const D_PANEL = 100;
/** 面板按 1280 基准绘制，整体平移到当前逻辑宽度中心 */
const OX = DESIGN_WIDTH / 2 - 640;
const PANEL = { x: 410, y: 200, w: UI_LAYOUT.pausePanel.w, h: UI_LAYOUT.pausePanel.h };
const BTN_W = 300;
const BTN_H = 52;
const BTN_YS = [340, 406, 472];

const CSS_TEXT = COLORS.text;
const CSS_DIM = COLORS.textDim;

interface MenuButton {
  readonly bg: Phaser.GameObjects.Graphics;
  readonly label: Phaser.GameObjects.Text;
  readonly y: number;
  readonly command: 'cmd:resume' | 'cmd:restart' | 'cmd:quit';
  hover: boolean;
}

export class PauseMenu {
  private readonly scene: Phaser.Scene;
  private readonly root: Phaser.GameObjects.Container;
  private readonly panel: Phaser.GameObjects.Graphics;
  private readonly title: Phaser.GameObjects.Text;
  private readonly subtitle: Phaser.GameObjects.Text;
  private readonly buttons: MenuButton[] = [];
  private readonly fsText: Phaser.GameObjects.Text;

  private visible = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.root = scene.add.container(OX, 0).setDepth(D_PANEL).setVisible(false);

    const mask = scene.add
      .rectangle(-OX, 0, DESIGN_WIDTH, DESIGN_HEIGHT, 0x000000, 0.55)
      .setOrigin(0, 0);
    this.panel = scene.add.graphics();
    this.drawPanel();

    this.title = scene.add
      .text(640, 252, '已暂停', {
        fontFamily: FONT_FAMILY,
        fontSize: '30px',
        color: CSS_TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0.5);
    this.subtitle = scene.add
      .text(640, 290, '休息一下，屎尿屁还在等你', {
        fontFamily: FONT_FAMILY,
        fontSize: '14px',
        color: CSS_DIM,
      })
      .setOrigin(0.5, 0.5);
    this.fsText = scene.add
      .text(826, 504, '全屏', { fontFamily: FONT_FAMILY, fontSize: '14px', color: CSS_DIM })
      .setOrigin(1, 1);

    this.root.add([mask, this.panel, this.title, this.subtitle, this.fsText]);

    this.addButton(0, '继续游戏', 'cmd:resume');
    this.addButton(1, '重新开始', 'cmd:restart');
    this.addButton(2, '回主菜单', 'cmd:quit');

    scene.input.on('pointerdown', this.onPointerDown);
    scene.input.on('pointermove', this.onPointerMove);
  }

  show(): void {
    if (this.visible) return;
    this.visible = true;
    this.root.setVisible(true);
    for (const btn of this.buttons) {
      btn.hover = false;
      this.drawButton(btn);
    }
  }

  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    this.root.setVisible(false);
  }

  destroy(): void {
    this.scene.input.off('pointerdown', this.onPointerDown);
    this.scene.input.off('pointermove', this.onPointerMove);
    this.root.destroy();
  }

  // ---------------- 交互 ----------------

  private readonly onPointerDown = (pointer: Phaser.Input.Pointer): void => {
    if (!this.visible) return;

    for (const btn of this.buttons) {
      if (this.inButton(pointer, btn)) {
        this.emit(btn.command);
        return;
      }
    }

    // 右下角「全屏」小字（可点击，复用 RotateHint 全屏逻辑）
    if (pointer.x - OX >= 786 && pointer.x - OX <= 836 && pointer.y >= 478 && pointer.y <= 512) {
      void enterFullscreen();
    }
  };

  private readonly onPointerMove = (pointer: Phaser.Input.Pointer): void => {
    if (!this.visible) return;
    for (const btn of this.buttons) {
      const hover = this.inButton(pointer, btn);
      if (hover === btn.hover) continue;
      btn.hover = hover;
      this.drawButton(btn);
    }
  };

  private inButton(pointer: Phaser.Input.Pointer, btn: MenuButton): boolean {
    return (
      Math.abs(pointer.x - OX - 640) <= BTN_W / 2 && Math.abs(pointer.y - btn.y) <= BTN_H / 2
    );
  }

  private emit(command: MenuButton['command']): void {
    const payload = {} as GameEventMap[typeof command];
    if (command === 'cmd:resume') {
      bus.emit('cmd:resume', payload);
      // 继续后由 game:resumed 驱动 UIScene 隐藏面板
      return;
    }
    if (command === 'cmd:restart') {
      bus.emit('cmd:restart', payload);
      return;
    }
    bus.emit('cmd:quit', payload);
  }

  // ---------------- 绘制 ----------------

  private drawPanel(): void {
    const g = this.panel;
    g.clear();
    g.fillStyle(COLORS.panel, 0.97);
    g.fillRoundedRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h, 16);
    g.lineStyle(2, COLORS.panelBorder, 1);
    g.strokeRoundedRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h, 16);
  }

  private addButton(index: number, text: string, command: MenuButton['command']): void {
    const y = BTN_YS[index] ?? BTN_YS[0] ?? 340;
    const bg = this.scene.add.graphics();
    const label = this.scene.add
      .text(640, y, text, {
        fontFamily: FONT_FAMILY,
        fontSize: '18px',
        color: CSS_TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0.5);
    this.root.add([bg, label]);
    const btn: MenuButton = { bg, label, y, command, hover: false };
    this.drawButton(btn);
    this.buttons.push(btn);
  }

  private drawButton(btn: MenuButton): void {
    const g = btn.bg;
    g.clear();
    g.fillStyle(btn.hover ? 0x2b332e : 0x232a26, 1);
    g.fillRoundedRect(640 - BTN_W / 2, btn.y - BTN_H / 2, BTN_W, BTN_H, 12);
    g.lineStyle(2, btn.hover ? 0x7fae8b : 0x3c463e, 1);
    g.strokeRoundedRect(640 - BTN_W / 2, btn.y - BTN_H / 2, BTN_W, BTN_H, 12);
    btn.label.setColor(btn.hover ? '#ffffff' : CSS_TEXT);
  }
}
