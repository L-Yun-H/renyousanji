/**
 * 职责：10Hz HUD —— 血/护盾/资源/等级/经验/倒计时/击杀/暂停/全屏/被动图标/toast。
 * - 数据全部来自 bus 'hud:update'（HudState 覆盖刷新）；文本只在值变化时 setText，
 *   血条/资源条/经验条/护盾用 120ms 补间平滑。
 * - 坐标严格取 config.ts 的 UI_LAYOUT，颜色取 COLORS。
 * - 暂停/全屏按钮、被动图标点击只通过 bus 发命令或走 RotateHint 的全屏辅助。
 */

import Phaser from 'phaser';
import { COLORS, FONT_FAMILY, UI_LAYOUT } from '../config';
import { bus } from '../utils/EventBus';
import { clamp } from '../utils/MathUtils';
import { enterFullscreen, isFullscreenSupported } from './RotateHint';
import type { CharacterId, HudState, PassiveView } from '../types';

const D_BG = 10;
const D_FILL = 11;
const D_TEXT = 12;
const D_BTN = 12;
const D_TOAST = 200;

const BAR_TWEEN_MS = 120;
const TOAST_LIFE_MS = 2000;
const TOAST_FADE_MS = 300;
const TOAST_STACK = 28;
const TOAST_MAX = 3;
const DANGER_SECONDS = 30;

const PAUSE_HIT = 52;
const FULLSCREEN_HIT = 48;

const CSS_TEXT = COLORS.text;
const CSS_DIM = COLORS.textDim;
const CSS_VALUE = '#e0e0e0';
const CSS_DANGER = cssColor(COLORS.danger);
const CSS_NAME = '#cfd8dc';

/** 0xRRGGBB → '#rrggbb' */
function cssColor(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

/** 角色初始色（首帧 hud:update 之前占位用；来自 config 的 COLORS） */
function characterColor(id: CharacterId): number {
  if (id === 'pee') return COLORS.charPee;
  if (id === 'fart') return COLORS.charFart;
  return COLORS.charPoop;
}

interface ToastItem {
  root: Phaser.GameObjects.Container;
  dead: boolean;
}

interface PassiveIcon {
  readonly bg: Phaser.GameObjects.Graphics;
  readonly label: Phaser.GameObjects.Text;
  view: PassiveView | null;
}

export class HUD {
  private readonly scene: Phaser.Scene;
  private readonly owned: Phaser.GameObjects.GameObject[] = [];
  private readonly passives: PassiveIcon[] = [];
  private readonly toasts: ToastItem[] = [];

  private readonly hpFill: Phaser.GameObjects.Rectangle;
  private readonly shieldFill: Phaser.GameObjects.Rectangle;
  private readonly resFill: Phaser.GameObjects.Rectangle;
  private readonly expFill: Phaser.GameObjects.Rectangle;

  private readonly hpValue: Phaser.GameObjects.Text;
  private readonly resValue: Phaser.GameObjects.Text;
  private readonly levelText: Phaser.GameObjects.Text;
  private readonly timerText: Phaser.GameObjects.Text;
  private readonly killsText: Phaser.GameObjects.Text;
  private readonly charDot: Phaser.GameObjects.Arc;

  private readonly hpBaseW: number;
  private readonly hpBaseH: number;
  private readonly resBaseW: number;
  private readonly resBaseH: number;
  private readonly expBaseW: number;
  private readonly expBaseH: number;

  private readonly anim = {
    hp: { v: 1 },
    shield: { v: 0 },
    res: { v: 1 },
    exp: { v: 0 },
  };
  private readonly textCache: Record<string, string> = {};

  private charColor: number;
  private enabled = true;
  private fsSupported = false;
  private timerDanger = false;
  private timerPulse: Phaser.Tweens.Tween | null = null;
  private lastPassives: PassiveView[] = [];

  constructor(scene: Phaser.Scene, characterId: CharacterId) {
    this.scene = scene;
    this.charColor = characterColor(characterId);
    this.fsSupported = isFullscreenSupported();

    const hp = UI_LAYOUT.hp;
    const res = UI_LAYOUT.resource;
    const exp = UI_LAYOUT.expBar;

    this.hpBaseW = hp.w - 4;
    this.hpBaseH = hp.h - 4;
    this.resBaseW = res.w - 4;
    this.resBaseH = res.h - 4;
    this.expBaseW = exp.w - 4;
    this.expBaseH = exp.h - 4;

    // ---- 血条 ----
    const hpBg = scene.add.graphics().setDepth(D_BG);
    hpBg.fillStyle(0x2b2b2b, 1);
    hpBg.fillRoundedRect(hp.x, hp.y, hp.w, hp.h, 5);
    this.owned.push(hpBg);

    this.hpFill = scene.add
      .rectangle(hp.x + 2, hp.y + hp.h / 2, this.hpBaseW, this.hpBaseH, COLORS.hp, 1)
      .setOrigin(0, 0.5)
      .setDepth(D_FILL);
    this.owned.push(this.hpFill);

    this.charDot = scene.add
      .circle(hp.x + 8, hp.y + hp.h / 2, 3, this.charColor, 1)
      .setDepth(D_TEXT);
    this.owned.push(this.charDot);

    const hpLabel = scene.add
      .text(hp.x + 16, hp.y + hp.h / 2, 'HP', {
        fontFamily: FONT_FAMILY,
        fontSize: '12px',
        color: CSS_VALUE,
      })
      .setOrigin(0, 0.5)
      .setDepth(D_TEXT);
    this.owned.push(hpLabel);

    this.hpValue = scene.add
      .text(hp.x + hp.w - 6, hp.y + hp.h / 2, '', {
        fontFamily: FONT_FAMILY,
        fontSize: '12px',
        color: CSS_VALUE,
      })
      .setOrigin(1, 0.5)
      .setDepth(D_TEXT);
    this.owned.push(this.hpValue);

    // ---- 护盾（血条上方细线，有护盾才显示）----
    this.shieldFill = scene.add
      .rectangle(hp.x, hp.y - 5, hp.w, 3, COLORS.shield, 1)
      .setOrigin(0, 0.5)
      .setDepth(D_FILL)
      .setVisible(false);
    this.owned.push(this.shieldFill);

    // ---- 资源条 ----
    const resBg = scene.add.graphics().setDepth(D_BG);
    resBg.fillStyle(0x2b2b2b, 1);
    resBg.fillRoundedRect(res.x, res.y, res.w, res.h, 5);
    this.owned.push(resBg);

    this.resFill = scene.add
      .rectangle(res.x + 2, res.y + res.h / 2, this.resBaseW, this.resBaseH, this.charColor, 1)
      .setOrigin(0, 0.5)
      .setDepth(D_FILL);
    this.owned.push(this.resFill);

    this.resValue = scene.add
      .text(res.x + res.w + 8, res.y + res.h / 2, '', {
        fontFamily: FONT_FAMILY,
        fontSize: '12px',
        color: CSS_VALUE,
      })
      .setOrigin(0, 0.5)
      .setDepth(D_TEXT);
    this.owned.push(this.resValue);

    // ---- 等级 + 经验条 ----
    this.levelText = scene.add
      .text(UI_LAYOUT.level.x, exp.y + exp.h / 2, 'Lv.1', {
        fontFamily: FONT_FAMILY,
        fontSize: '18px',
        color: CSS_TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0, 0.5)
      .setDepth(D_TEXT);
    this.owned.push(this.levelText);

    const expBg = scene.add.graphics().setDepth(D_BG);
    expBg.fillStyle(0x2b2b2b, 1);
    expBg.fillRoundedRect(exp.x, exp.y, exp.w, exp.h, 4);
    this.owned.push(expBg);

    this.expFill = scene.add
      .rectangle(exp.x + 2, exp.y + exp.h / 2, this.expBaseW, this.expBaseH, COLORS.exp, 1)
      .setOrigin(0, 0.5)
      .setDepth(D_FILL);
    this.owned.push(this.expFill);

    // ---- 倒计时 ----
    this.timerText = scene.add
      .text(UI_LAYOUT.timer.x, UI_LAYOUT.timer.y, '03:00', {
        fontFamily: FONT_FAMILY,
        fontSize: '34px',
        color: CSS_TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0)
      .setDepth(D_TEXT);
    this.owned.push(this.timerText);

    // ---- 击杀 ----
    this.killsText = scene.add
      .text(UI_LAYOUT.kills.x, UI_LAYOUT.kills.y, '击杀 0', {
        fontFamily: FONT_FAMILY,
        fontSize: '18px',
        color: CSS_VALUE,
      })
      .setOrigin(1, 0.5)
      .setDepth(D_TEXT);
    this.owned.push(this.killsText);

    this.buildPauseButton();
    this.buildFullscreenButton();
    this.buildPassives();

    scene.input.on('pointerdown', this.onPointerDown);
  }

  // ---------------- 外部更新 ----------------

  /** 覆盖刷新 HUD（10Hz + 状态突变） */
  updateState(state: HudState): void {
    const hpRatio = state.maxHp > 0 ? clamp(state.hp / state.maxHp, 0, 1) : 0;
    const resRatio = state.maxResource > 0 ? clamp(state.resource / state.maxResource, 0, 1) : 0;
    const expRatio = state.expNext > 0 ? clamp(state.exp / state.expNext, 0, 1) : 0;
    const shieldRatio = state.maxHp > 0 ? clamp(state.shield / state.maxHp, 0, 1) : 0;

    this.tweenBar('hp', hpRatio, () => {
      this.hpFill.scaleX = this.anim.hp.v;
    });
    this.tweenBar('res', resRatio, () => {
      this.resFill.scaleX = this.anim.res.v;
    });
    this.tweenBar('exp', expRatio, () => {
      this.expFill.scaleX = this.anim.exp.v;
    });
    this.tweenBar('shield', shieldRatio, () => {
      this.shieldFill.scaleX = this.anim.shield.v;
      this.shieldFill.setVisible(this.anim.shield.v > 0.001);
    });

    if (state.resourceColor !== this.charColor) {
      this.charColor = state.resourceColor;
      this.resFill.setFillStyle(this.charColor, 1);
      this.charDot.setFillStyle(this.charColor, 1);
    }

    this.setText('hp', this.hpValue, `${Math.round(state.hp)}/${Math.round(state.maxHp)}`);
    this.setText('res', this.resValue, `${Math.round(state.resource)}/${Math.round(state.maxResource)}`);
    this.setText('level', this.levelText, `Lv.${state.level}`);
    this.setText('kills', this.killsText, `击杀 ${state.kills}`);
    this.updateTimer(state.remaining);
    this.updatePassives(state.passives);
  }

  /** 顶部 toast（最多 3 条，纵向堆叠 28px，2s 后淡出） */
  showToast(text: string, color?: string): void {
    const trimmed = text.length > 40 ? `${text.slice(0, 39)}…` : text;
    const label = this.scene.add
      .text(0, 0, trimmed, {
        fontFamily: FONT_FAMILY,
        fontSize: '16px',
        color: color ?? CSS_TEXT,
      })
      .setOrigin(0.5, 0.5);
    const width = Math.min(600, label.width + 32);
    const bg = this.scene.add.graphics();
    bg.fillStyle(0x000000, 0.55);
    bg.fillRoundedRect(-width / 2, -15, width, 30, 15);
    const root = this.scene.add
      .container(UI_LAYOUT.toast.x, UI_LAYOUT.toast.y, [bg, label])
      .setDepth(D_TOAST);

    const item: ToastItem = { root, dead: false };
    this.toasts.push(item);
    while (this.toasts.length > TOAST_MAX) {
      const old = this.toasts.shift();
      if (old) {
        old.dead = true;
        this.scene.tweens.killTweensOf(old.root);
        old.root.destroy();
      }
    }
    this.layoutToasts();

    this.scene.time.delayedCall(TOAST_LIFE_MS, () => {
      if (item.dead || !root.active) return;
      this.scene.tweens.add({
        targets: root,
        alpha: 0,
        duration: TOAST_FADE_MS,
        onComplete: () => this.removeToast(item),
      });
    });
  }

  setInteractiveEnabled(value: boolean): void {
    this.enabled = value;
  }

  destroy(): void {
    this.scene.input.off('pointerdown', this.onPointerDown);
    this.scene.tweens.killTweensOf(this.timerText);
    for (const item of this.toasts) item.root.destroy();
    this.toasts.length = 0;
    for (const obj of this.owned) obj.destroy();
    this.owned.length = 0;
  }

  // ---------------- 内部：绘制 ----------------

  private buildPauseButton(): void {
    const cfg = UI_LAYOUT.pause;
    const half = cfg.size / 2;
    const g = this.scene.add.graphics().setDepth(D_BTN);
    g.fillStyle(0x202422, 0.9);
    g.fillRoundedRect(cfg.x - half, cfg.y - half, cfg.size, cfg.size, 12);
    g.lineStyle(1, 0x4a5b4e, 1);
    g.strokeRoundedRect(cfg.x - half, cfg.y - half, cfg.size, cfg.size, 12);
    // 两竖线暂停图标（不用 emoji）
    g.fillStyle(0xffffff, 0.92);
    g.fillRect(cfg.x - 7, cfg.y - 8, 4, 16);
    g.fillRect(cfg.x + 3, cfg.y - 8, 4, 16);
    this.owned.push(g);
  }

  private buildFullscreenButton(): void {
    if (!this.fsSupported) return;
    const cfg = UI_LAYOUT.fullscreen;
    const s = cfg.size / 2 - 6;
    const arm = 9;
    const g = this.scene.add.graphics().setDepth(D_BTN);
    g.fillStyle(0x202422, 0.9);
    g.fillRoundedRect(cfg.x - cfg.size / 2, cfg.y - cfg.size / 2, cfg.size, cfg.size, 10);
    g.lineStyle(2, 0xffffff, 0.9);
    // 四角框
    g.beginPath();
    g.moveTo(cfg.x - s, cfg.y - s + arm);
    g.lineTo(cfg.x - s, cfg.y - s);
    g.lineTo(cfg.x - s + arm, cfg.y - s);
    g.strokePath();
    g.beginPath();
    g.moveTo(cfg.x + s - arm, cfg.y - s);
    g.lineTo(cfg.x + s, cfg.y - s);
    g.lineTo(cfg.x + s, cfg.y - s + arm);
    g.strokePath();
    g.beginPath();
    g.moveTo(cfg.x - s, cfg.y + s - arm);
    g.lineTo(cfg.x - s, cfg.y + s);
    g.lineTo(cfg.x - s + arm, cfg.y + s);
    g.strokePath();
    g.beginPath();
    g.moveTo(cfg.x + s - arm, cfg.y + s);
    g.lineTo(cfg.x + s, cfg.y + s);
    g.lineTo(cfg.x + s, cfg.y + s - arm);
    g.strokePath();
    this.owned.push(g);
  }

  private buildPassives(): void {
    const cfg = UI_LAYOUT.passive;
    for (let i = 0; i < cfg.max; i += 1) {
      const x = cfg.x + i * (cfg.size + cfg.gap);
      const bg = this.scene.add.graphics().setDepth(D_BG).setVisible(false);
      bg.fillStyle(0x202422, 1);
      bg.fillRoundedRect(x, cfg.y, cfg.size, cfg.size, 8);
      bg.lineStyle(1, 0x3c463e, 1);
      bg.strokeRoundedRect(x, cfg.y, cfg.size, cfg.size, 8);
      const label = this.scene.add
        .text(x + cfg.size / 2, cfg.y + cfg.size / 2, '', {
          fontFamily: FONT_FAMILY,
          fontSize: '16px',
          color: CSS_TEXT,
          fontStyle: 'bold',
        })
        .setOrigin(0.5, 0.5)
        .setDepth(D_TEXT)
        .setVisible(false);
      this.owned.push(bg, label);
      this.passives.push({ bg, label, view: null });
    }
  }

  private updatePassives(list: PassiveView[]): void {
    this.lastPassives = list.slice(0, this.passives.length);
    for (let i = 0; i < this.passives.length; i += 1) {
      const icon = this.passives[i];
      if (!icon) continue;
      const view = this.lastPassives[i] ?? null;
      icon.view = view;
      icon.bg.setVisible(Boolean(view));
      icon.label.setVisible(Boolean(view));
      if (view) icon.label.setText(view.icon || view.name.charAt(0));
    }
  }

  private updateTimer(remainingSec: number): void {
    const remaining = Math.max(0, remainingSec);
    const total = Math.ceil(remaining);
    const mm = Math.floor(total / 60);
    const ss = total % 60;
    const text = `${mm.toString().padStart(2, '0')}:${ss.toString().padStart(2, '0')}`;
    this.setText('timer', this.timerText, text);

    const danger = remaining <= DANGER_SECONDS;
    if (danger === this.timerDanger) return;
    this.timerDanger = danger;
    this.timerText.setColor(danger ? CSS_DANGER : CSS_TEXT);
    if (danger) {
      if (!this.timerPulse) {
        this.timerPulse = this.scene.tweens.add({
          targets: this.timerText,
          scale: 1.05,
          duration: 500,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      }
    } else if (this.timerPulse) {
      this.timerPulse.stop();
      this.timerPulse = null;
      this.timerText.setScale(1);
    }
  }

  private setText(key: string, target: Phaser.GameObjects.Text, value: string): void {
    if (this.textCache[key] === value) return;
    this.textCache[key] = value;
    target.setText(value);
  }

  private tweenBar(key: keyof typeof this.anim, targetValue: number, apply: () => void): void {
    const anim = this.anim[key];
    this.scene.tweens.killTweensOf(anim);
    this.scene.tweens.add({
      targets: anim,
      v: clamp(targetValue, 0, 1),
      duration: BAR_TWEEN_MS,
      ease: 'Sine.easeOut',
      onUpdate: apply,
      onComplete: apply,
    });
  }

  private layoutToasts(): void {
    for (let i = 0; i < this.toasts.length; i += 1) {
      const item = this.toasts[i];
      if (!item) continue;
      item.root.setY(UI_LAYOUT.toast.y + i * TOAST_STACK);
    }
  }

  private removeToast(item: ToastItem): void {
    if (item.dead) return;
    item.dead = true;
    const index = this.toasts.indexOf(item);
    if (index >= 0) this.toasts.splice(index, 1);
    item.root.destroy();
    this.layoutToasts();
  }

  // ---------------- 内部：点击 ----------------

  private readonly onPointerDown = (pointer: Phaser.Input.Pointer): void => {
    if (!this.enabled) return;

    const pause = UI_LAYOUT.pause;
    if (Math.abs(pointer.x - pause.x) <= PAUSE_HIT / 2 && Math.abs(pointer.y - pause.y) <= PAUSE_HIT / 2) {
      bus.emit('cmd:pause', {});
      return;
    }

    if (this.fsSupported) {
      const fs = UI_LAYOUT.fullscreen;
      if (
        Math.abs(pointer.x - fs.x) <= FULLSCREEN_HIT / 2 &&
        Math.abs(pointer.y - fs.y) <= FULLSCREEN_HIT / 2
      ) {
        void enterFullscreen();
        return;
      }
    }

    const cfg = UI_LAYOUT.passive;
    for (let i = 0; i < this.passives.length; i += 1) {
      const x = cfg.x + i * (cfg.size + cfg.gap);
      if (
        pointer.x >= x &&
        pointer.x <= x + cfg.size &&
        pointer.y >= cfg.y &&
        pointer.y <= cfg.y + cfg.size
      ) {
        const view = this.lastPassives[i];
        if (view) this.showToast(`${view.name}：${view.description}`);
        return;
      }
    }
  };
}

/** 供其他 UI 复用的危险色（toast 等） */
export const HUD_DANGER_CSS = CSS_DANGER;
export const HUD_NAME_CSS = CSS_NAME;
/** 空槽/次要文本色（避免各处重复写死） */
export const HUD_DIM_CSS = CSS_DIM;
