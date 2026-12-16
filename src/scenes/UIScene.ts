/**
 * 职责：与 GameScene 并行运行的 UI 场景（docs/03 8.1、docs/05 第 10 节）。
 * - launch 时接收 { characterId }，构建 HUD / 摇杆 / 技能栏 / 道具栏 / 替换面板 / 暂停面板 / 移除确认。
 * - bus 只收：hud:update / pickup:full / pickup:resolved / game:paused / game:resumed / game:over / toast。
 * - bus 只发：cmd:castSkill / cmd:castItemSkill / cmd:removeSkill / cmd:replace / cmd:discard /
 *   cmd:pause / cmd:resume / cmd:restart / cmd:quit（cmd:move 由 Joystick 直接发）。
 * - 状态机：playing / paused / replace / removeConfirm / over，互斥；进入新状态先隐藏旧面板并禁用游戏输入。
 * - 不 import GameScene 运行时模块；本场景不读写游戏状态。
 */

import Phaser from 'phaser';
import { COLORS, DESIGN_HEIGHT, DESIGN_WIDTH, FONT_FAMILY, UI_LAYOUT } from '../config';
import { bus } from '../utils/EventBus';
import { HUD } from '../ui/HUD';
import { Joystick } from '../ui/Joystick';
import { ItemBar } from '../ui/ItemBar';
import { PauseMenu } from '../ui/PauseMenu';
import { ReplaceModal } from '../ui/ReplaceModal';
import { SkillBar } from '../ui/SkillBar';
import type { CharacterId, GameEventMap, HudState, RunStats } from '../types';

type UiState = 'playing' | 'paused' | 'replace' | 'removeConfirm' | 'over';

const VALID_CHARACTERS: readonly CharacterId[] = ['poop', 'pee', 'fart'];

const D_MODAL = 100;
/** 移除确认面板按 1280 基准绘制，整体平移到当前逻辑宽度中心 */
const OX = DESIGN_WIDTH / 2 - 640;
const CONFIRM_PANEL = { x: 430, y: 265, w: 420, h: 190 };
const CONFIRM_BTN = { w: 150, h: 44, y: 405, confirmX: 555, cancelX: 725 };

const CSS_TEXT = COLORS.text;
const CSS_DIM = COLORS.textDim;

// ============================================================
// 移除确认小面板（仅 UIScene 内部使用；不属于独立 UI 组件）
// ============================================================

interface ConfirmCallbacks {
  onConfirm: () => void;
  onCancel: () => void;
}

class RemoveConfirmPanel {
  private readonly scene: Phaser.Scene;
  private readonly root: Phaser.GameObjects.Container;
  private readonly title: Phaser.GameObjects.Text;
  private readonly confirmBg: Phaser.GameObjects.Graphics;
  private readonly cancelBg: Phaser.GameObjects.Graphics;
  private callbacks: ConfirmCallbacks | null = null;
  private visible = false;
  private hover: 'confirm' | 'cancel' | 'none' = 'none';

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.root = scene.add.container(OX, 0).setDepth(D_MODAL).setVisible(false);

    const mask = scene.add
      .rectangle(-OX, 0, DESIGN_WIDTH, DESIGN_HEIGHT, 0x000000, 0.55)
      .setOrigin(0, 0);
    const panel = scene.add.graphics();
    panel.fillStyle(COLORS.panel, 0.98);
    panel.fillRoundedRect(CONFIRM_PANEL.x, CONFIRM_PANEL.y, CONFIRM_PANEL.w, CONFIRM_PANEL.h, 16);
    panel.lineStyle(2, COLORS.panelBorder, 1);
    panel.strokeRoundedRect(CONFIRM_PANEL.x, CONFIRM_PANEL.y, CONFIRM_PANEL.w, CONFIRM_PANEL.h, 16);

    this.title = scene.add
      .text(640, 312, '', {
        fontFamily: FONT_FAMILY,
        fontSize: '20px',
        color: CSS_TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0.5);
    const subtitle = scene.add
      .text(640, 344, '移除后该技能消失，可重新拾取', {
        fontFamily: FONT_FAMILY,
        fontSize: '13px',
        color: CSS_DIM,
      })
      .setOrigin(0.5, 0.5);

    this.confirmBg = scene.add.graphics();
    const confirmText = scene.add
      .text(CONFIRM_BTN.confirmX, CONFIRM_BTN.y, '确认移除', {
        fontFamily: FONT_FAMILY,
        fontSize: '16px',
        color: CSS_TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0.5);
    this.cancelBg = scene.add.graphics();
    const cancelText = scene.add
      .text(CONFIRM_BTN.cancelX, CONFIRM_BTN.y, '取消', {
        fontFamily: FONT_FAMILY,
        fontSize: '16px',
        color: CSS_TEXT,
      })
      .setOrigin(0.5, 0.5);

    this.root.add([mask, panel, this.title, subtitle, this.confirmBg, confirmText, this.cancelBg, cancelText]);
    this.drawButtons();

    scene.input.on('pointerdown', this.onPointerDown);
    scene.input.on('pointermove', this.onPointerMove);
  }

  show(name: string, callbacks: ConfirmCallbacks): void {
    this.callbacks = callbacks;
    this.visible = true;
    this.hover = 'none';
    this.title.setText(`移除技能：${name}？`);
    this.root.setVisible(true);
    this.drawButtons();
  }

  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    this.callbacks = null;
    this.root.setVisible(false);
  }

  /** ESC / 取消（UIScene 键盘分支调用） */
  cancel(): void {
    const callbacks = this.callbacks;
    this.hide();
    callbacks?.onCancel();
  }

  destroy(): void {
    this.scene.input.off('pointerdown', this.onPointerDown);
    this.scene.input.off('pointermove', this.onPointerMove);
    this.root.destroy();
  }

  private readonly onPointerDown = (pointer: Phaser.Input.Pointer): void => {
    if (!this.visible) return;
    if (this.inRect(pointer, CONFIRM_BTN.confirmX, CONFIRM_BTN.y, CONFIRM_BTN.w, CONFIRM_BTN.h)) {
      const callbacks = this.callbacks;
      this.hide();
      callbacks?.onConfirm();
      return;
    }
    if (this.inRect(pointer, CONFIRM_BTN.cancelX, CONFIRM_BTN.y, CONFIRM_BTN.w, CONFIRM_BTN.h)) {
      this.cancel();
    }
  };

  private readonly onPointerMove = (pointer: Phaser.Input.Pointer): void => {
    if (!this.visible) return;
    let hover: 'confirm' | 'cancel' | 'none' = 'none';
    if (this.inRect(pointer, CONFIRM_BTN.confirmX, CONFIRM_BTN.y, CONFIRM_BTN.w, CONFIRM_BTN.h)) hover = 'confirm';
    else if (this.inRect(pointer, CONFIRM_BTN.cancelX, CONFIRM_BTN.y, CONFIRM_BTN.w, CONFIRM_BTN.h)) hover = 'cancel';
    if (hover === this.hover) return;
    this.hover = hover;
    this.drawButtons();
  };

  private inRect(pointer: Phaser.Input.Pointer, cx: number, cy: number, w: number, h: number): boolean {
    return Math.abs(pointer.x - OX - cx) <= w / 2 && Math.abs(pointer.y - cy) <= h / 2;
  }

  private drawButtons(): void {
    const draw = (
      g: Phaser.GameObjects.Graphics,
      cx: number,
      danger: boolean,
      hovered: boolean,
    ): void => {
      g.clear();
      const fill = danger ? COLORS.danger : 0x232a26;
      g.fillStyle(fill, hovered ? 1 : 0.85);
      g.fillRoundedRect(
        cx - CONFIRM_BTN.w / 2,
        CONFIRM_BTN.y - CONFIRM_BTN.h / 2,
        CONFIRM_BTN.w,
        CONFIRM_BTN.h,
        12,
      );
      g.lineStyle(2, hovered ? 0xffffff : 0x3c463e, 1);
      g.strokeRoundedRect(
        cx - CONFIRM_BTN.w / 2,
        CONFIRM_BTN.y - CONFIRM_BTN.h / 2,
        CONFIRM_BTN.w,
        CONFIRM_BTN.h,
        12,
      );
    };
    draw(this.confirmBg, CONFIRM_BTN.confirmX, true, this.hover === 'confirm');
    draw(this.cancelBg, CONFIRM_BTN.cancelX, false, this.hover === 'cancel');
  }
}

// ============================================================
// UIScene
// ============================================================

export class UIScene extends Phaser.Scene {
  private characterId: CharacterId = 'poop';
  private uiState: UiState = 'playing';
  private shutdownDone = false;

  private hud!: HUD;
  private joystick!: Joystick;
  private skillBar!: SkillBar;
  private itemBar!: ItemBar;
  private replaceModal!: ReplaceModal;
  private pauseMenu!: PauseMenu;
  private removePanel!: RemoveConfirmPanel;

  constructor() {
    super('UIScene');
  }

  init(data: { characterId?: CharacterId }): void {
    const id = data?.characterId;
    this.characterId = id && VALID_CHARACTERS.includes(id) ? id : 'poop';
    this.uiState = 'playing';
    this.shutdownDone = false;
  }

  create(): void {
    this.hud = new HUD(this, this.characterId);

    const joy = UI_LAYOUT.joystick;
    this.joystick = new Joystick(this, joy.x, joy.y, joy.radius);

    this.skillBar = new SkillBar(this, { onRemoveRequest: this.handleRemoveRequest });
    this.itemBar = new ItemBar(this);
    this.replaceModal = new ReplaceModal(this);
    this.pauseMenu = new PauseMenu(this);
    this.removePanel = new RemoveConfirmPanel(this);

    bus.on('hud:update', this.onHud);
    bus.on('pickup:full', this.onPickupFull);
    bus.on('pickup:resolved', this.onPickupResolved);
    bus.on('game:paused', this.onGamePaused);
    bus.on('game:resumed', this.onGameResumed);
    bus.on('game:over', this.onGameOver);
    bus.on('toast', this.onToast);

    const keyboard = this.input.keyboard;
    if (keyboard) {
      keyboard.on('keydown-ESC', this.onEscKey);
      keyboard.on('keydown-P', this.onPauseKey);
    }

    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.handleShutdown, this);
  }

  override update(time: number): void {
    // 蓄力进度 / 长按移除判定（本地动画，不读 GameScene）
    this.skillBar.tick(time);
    this.itemBar.tick(time);
  }

  // ---------------- 状态机 ----------------

  private setState(next: UiState): void {
    if (this.uiState === next) return;
    const wasPlaying = this.uiState === 'playing';
    this.uiState = next;

    const interactive = next === 'playing';
    this.joystick.setEnabled(interactive);
    this.skillBar.setInteractiveEnabled(interactive);
    this.itemBar.setInteractiveEnabled(interactive);
    this.hud.setInteractiveEnabled(interactive);

    if (next !== 'paused') this.pauseMenu.hide();
    if (next !== 'replace') this.replaceModal.hide();
    if (next !== 'removeConfirm') this.removePanel.hide();

    if (wasPlaying && !interactive) {
      this.skillBar.cancelAim();
      this.itemBar.cancelAim();
    }
  }

  // ---------------- bus 接收 ----------------

  private readonly onHud = (state: HudState): void => {
    this.hud.updateState(state);
    this.joystick.setColor(state.resourceColor);
    this.skillBar.setAimOrigin(state.playerScreenX, state.playerScreenY);
    this.itemBar.setAimOrigin(state.playerScreenX, state.playerScreenY);
    this.skillBar.setResource(state.resource, state.maxResource);
    this.skillBar.setCharacterColor(state.resourceColor);
    this.itemBar.setCharacterColor(state.resourceColor);
    this.replaceModal.setAccentColor(state.resourceColor);
    this.skillBar.updateSlots(state.active);
    this.itemBar.updateSlots(state.itemSkills);
  };

  private readonly onPickupFull = (payload: GameEventMap['pickup:full']): void => {
    if (this.uiState === 'over') return;
    this.setState('replace');
    this.replaceModal.show(payload.entry, payload.slots);
  };

  private readonly onPickupResolved = (payload: GameEventMap['pickup:resolved']): void => {
    this.replaceModal.hide();
    if (this.uiState === 'replace') this.setState('playing');
    if (payload.replaced) this.hud.showToast('已替换技能', '#ffd54f');
  };

  private readonly onGamePaused = (payload: GameEventMap['game:paused']): void => {
    if (this.uiState === 'over') return;
    // 长按移除由 UI 自己发起的暂停，保留移除确认面板
    if (this.uiState === 'removeConfirm') return;
    if (payload.reason === 'pickup') {
      // 满槽暂停：等 pickup:full 到达后再弹替换面板
      this.setState('replace');
      return;
    }
    this.setState('paused');
    this.pauseMenu.show();
  };

  private readonly onGameResumed = (): void => {
    if (this.uiState === 'over') return;
    this.setState('playing');
  };

  private readonly onGameOver = (_stats: RunStats): void => {
    this.setState('over');
    this.replaceModal.hide();
    this.pauseMenu.hide();
    this.removePanel.hide();
  };

  private readonly onToast = (payload: GameEventMap['toast']): void => {
    this.hud.showToast(payload.text, payload.color);
  };

  // ---------------- 键盘 / document ----------------

  /** ESC：替换面板 → 丢弃；暂停 → 恢复；移除确认 → 取消；游戏中 → 取消瞄准 */
  private readonly onEscKey = (): void => {
    switch (this.uiState) {
      case 'replace':
        bus.emit('cmd:discard', {});
        break;
      case 'paused':
        bus.emit('cmd:resume', {});
        break;
      case 'removeConfirm':
        this.removePanel.cancel();
        break;
      case 'playing':
        this.skillBar.cancelAim();
        this.itemBar.cancelAim();
        break;
      default:
        break;
    }
  };

  /** P：暂停/继续（PC 调试） */
  private readonly onPauseKey = (): void => {
    if (this.uiState === 'playing') bus.emit('cmd:pause', {});
    else if (this.uiState === 'paused') bus.emit('cmd:resume', {});
  };

  /** 切后台：进行中自动暂停，回前台不自动继续（docs/02 第 10 节） */
  private readonly onVisibilityChange = (): void => {
    if (document.hidden && this.uiState === 'playing') bus.emit('cmd:pause', {});
  };

  /** 资源型技能长按 ≥800ms：暂停世界并弹移除确认 */
  private readonly handleRemoveRequest = (index: number, name: string): void => {
    if (this.uiState !== 'playing') return;
    this.setState('removeConfirm');
    this.removePanel.show(name, {
      onConfirm: () => {
        bus.emit('cmd:removeSkill', { index });
        bus.emit('cmd:resume', {});
      },
      onCancel: () => {
        bus.emit('cmd:resume', {});
      },
    });
    bus.emit('cmd:pause', {});
  };

  // ---------------- 清理 ----------------

  private handleShutdown(): void {
    if (this.shutdownDone) return;
    this.shutdownDone = true;

    bus.off('hud:update', this.onHud);
    bus.off('pickup:full', this.onPickupFull);
    bus.off('pickup:resolved', this.onPickupResolved);
    bus.off('game:paused', this.onGamePaused);
    bus.off('game:resumed', this.onGameResumed);
    bus.off('game:over', this.onGameOver);
    bus.off('toast', this.onToast);

    const keyboard = this.input.keyboard;
    if (keyboard) {
      keyboard.off('keydown-ESC', this.onEscKey);
      keyboard.off('keydown-P', this.onPauseKey);
    }
    document.removeEventListener('visibilitychange', this.onVisibilityChange);

    this.removePanel?.destroy();
    this.pauseMenu?.destroy();
    this.replaceModal?.destroy();
    this.itemBar?.destroy();
    this.skillBar?.destroy();
    this.joystick?.destroy();
    this.hud?.destroy();
  }
}

/** 供其他模块（如 UI 调试）复用的导出，避免重复定义文案色 */
export const UI_TEXT_CSS = CSS_TEXT;
export const UI_DIM_CSS = CSS_DIM;
export type { UiState };
