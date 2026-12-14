/**
 * 职责：技能栏（4 个主动槽）与槽位栏通用实现 + 瞄准指示器。
 * - 槽位外观：64×64 圆角 10（底 #202422 / 描边 #3c463e；道具技能描边紫色）；
 *   冷却遮罩自下而上、次数角标 / 资源消耗、资源不足置灰、按下抖动。
 * - 统一交互：按下开始、抬起结算；释放方式由 hud:update 中槽位视图的
 *   castMode / aim / range / chargeMaxMs 决定，UI 不判断技能逻辑。
 *     targeted / tap：松手即释放（不发 aim）
 *     drag：拖出 angle（按钮中心→指针方向）+ ratio（距离 / 160px，clamp 0–1）
 *     hold：按下开始蓄力（charge 0–1），可拖方向；松手释放
 *     drag / hold 松手时指针距按钮中心 ≤36px = 取消（不扣费、不进 CD）
 * - 资源型技能（removable && castMode !== 'hold'）按住 ≥800ms 未拖动 → 取消本次释放，
 *   回调 UIScene 弹移除确认小面板。
 * - 瞄准指示器绘制在 UIScene 顶层 depth 150（玩家近似屏幕中心 640,360）。
 * - 只通过 bus 发命令；不 import GameScene、不直接读写游戏状态。
 */

import Phaser from 'phaser';
import { COLORS, DESIGN_HEIGHT, DESIGN_WIDTH, FONT_FAMILY, INPUT, UI_LAYOUT } from '../config';
import { CAST } from '../data/balance';
import { bus } from '../utils/EventBus';
import { clamp, mixColor } from '../utils/MathUtils';
import type { CastAim, ItemSkillSlotView, SkillSlotView } from '../types';

export type AnySlotView = SkillSlotView | ItemSkillSlotView;
/** 指示器形态：方向箭头 / 落点范围 / 长按蓄力 */
export type AimMode = 'direction' | 'point' | 'hold';

export interface AimStateData {
  /** 按钮中心 → 指针 的方向（弧度，0 = 右） */
  angle: number;
  /** 拖拽距离 / 160px，clamp 0–1 */
  ratio: number;
  /** 长按蓄力 0–1 */
  charge: number;
  /** 指针回到按钮 36px 内（松手将取消） */
  cancelled: boolean;
}

export interface SlotBarOptions {
  /** 资源型技能长按移除请求（UIScene 弹确认面板） */
  onRemoveRequest?: (index: number, name: string) => void;
}

// ---------------- 常量 ----------------
const SLOT_CELL = UI_LAYOUT.skillGrid.cell;
const SLOT_STRIDE = UI_LAYOUT.skillGrid.cell + UI_LAYOUT.skillGrid.gap;
const SLOT_HIT = SLOT_STRIDE; // 命中区 72×72，相邻命中区相切不重叠
const SLOT_RADIUS = 10;
const NO_POINTER = -1;

const DEPTH_SLOT = 20;
const DEPTH_AIM = 150;

const CSS_TEXT = COLORS.text;
const CSS_DIM = COLORS.textDim;
const CSS_NAME = '#cfd8dc';
const CSS_DANGER = cssColor(COLORS.danger);
const CSS_PANEL = 0x202422;
const CSS_BORDER = 0x3c463e;
const CSS_ITEM_BORDER = 0xb39ddb;
const CSS_CANCEL = 0x9e9e9e;

/** 0xRRGGBB → '#rrggbb'（Text 描边/颜色需要字符串） */
function cssColor(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

/** 技能画面里玩家近似位于屏幕中心（相机跟随） */
const SCREEN_CENTER_X = DESIGN_WIDTH / 2;
const SCREEN_CENTER_Y = DESIGN_HEIGHT / 2;

/** 槽位中心坐标（左上角布局 + 半格） */
function gridCenter(index: number): { x: number; y: number } {
  const { x, y, cell, gap, cols } = UI_LAYOUT.skillGrid;
  const stride = cell + gap;
  const col = index % cols;
  const row = Math.floor(index / cols);
  return { x: x + col * stride + cell / 2, y: y + row * stride + cell / 2 };
}

// ============================================================
// 瞄准指示器（UIScene 顶层 depth 150）
// ============================================================

/**
 * 瞄准指示器：drag/point 画虚线范围圆 + 落点圆，drag/direction 画箭头，
 * hold 额外在按钮上方画蓄力条 + 百分比。取消态整体变灰。
 * 说明：图形对象仅在 begin / 颜色变化时重绘，移动时只改位置/旋转/缩放（不每帧 clear）。
 */
export class AimIndicator {
  private readonly arrow: Phaser.GameObjects.Graphics;
  private readonly dots: Phaser.GameObjects.Arc[] = [];
  private readonly landing: Phaser.GameObjects.Arc;
  private readonly landingRing: Phaser.GameObjects.Arc;
  private readonly chargeBg: Phaser.GameObjects.Rectangle;
  private readonly chargeFill: Phaser.GameObjects.Rectangle;
  private readonly chargeText: Phaser.GameObjects.Text;

  private mode: AimMode | 'none' = 'none';
  private color = 0xffffff;
  private range: number = CAST.defaultRange;
  private anchorX = 0;
  private anchorY = 0;
  private originX = SCREEN_CENTER_X;
  private originY = SCREEN_CENTER_Y;
  private drawnColor = -1;

  private static readonly ARROW_LEN = 180;
  private static readonly DOT_COUNT = 24;

  /** 设置瞄准圆心（= 角色实际屏幕位置，由 HudState 提供） */
  setOrigin(x: number, y: number): void {
    this.originX = x;
    this.originY = y;
  }

  constructor(scene: Phaser.Scene) {
    this.arrow = scene.add.graphics().setDepth(DEPTH_AIM).setVisible(false);
    for (let i = 0; i < AimIndicator.DOT_COUNT; i += 1) {
      this.dots.push(scene.add.circle(0, 0, 3, 0xffffff, 0.9).setDepth(DEPTH_AIM).setVisible(false));
    }
    this.landing = scene.add.circle(0, 0, 11, 0xffffff, 0.95).setDepth(DEPTH_AIM).setVisible(false);
    this.landingRing = scene.add
      .circle(0, 0, 17, 0x000000, 0)
      .setStrokeStyle(3, 0xffffff, 0.95)
      .setDepth(DEPTH_AIM)
      .setVisible(false);

    this.chargeBg = scene.add
      .rectangle(0, 0, SLOT_CELL, 6, 0x000000, 0.6)
      .setOrigin(0, 0.5)
      .setDepth(DEPTH_AIM)
      .setVisible(false);
    this.chargeFill = scene.add
      .rectangle(0, 0, SLOT_CELL, 6, 0xffffff, 1)
      .setOrigin(0, 0.5)
      .setDepth(DEPTH_AIM)
      .setVisible(false);
    this.chargeText = scene.add
      .text(0, 0, '', { fontFamily: FONT_FAMILY, fontSize: '12px', color: CSS_TEXT, fontStyle: 'bold' })
      .setOrigin(0.5, 1)
      .setDepth(DEPTH_AIM)
      .setVisible(false);
  }

  /** 开始一次瞄准（anchor = 被按下按钮中心） */
  begin(mode: AimMode, anchorX: number, anchorY: number, color: number, range: number): void {
    this.mode = mode;
    this.color = color;
    this.range = range > 0 ? range : CAST.defaultRange;
    this.anchorX = anchorX;
    this.anchorY = anchorY;
    this.drawnColor = -1;
    this.chargeText.setText('');
    this.hideAll();
  }

  /** 更新瞄准状态（每帧/每次移动调用，只改位置/旋转/缩放） */
  move(state: AimStateData): void {
    if (this.mode === 'none') return;
    const color = state.cancelled ? CSS_CANCEL : this.color;
    const alpha = state.cancelled ? INPUT.aimAlpha * 0.55 : INPUT.aimAlpha;

    if (color !== this.drawnColor) {
      this.drawnColor = color;
      this.drawArrow(color);
      for (const dot of this.dots) dot.setFillStyle(color, alpha);
      this.landing.setFillStyle(color, alpha);
      this.landingRing.setStrokeStyle(2, color, Math.min(1, alpha + 0.2));
      this.chargeFill.setFillStyle(color, 1);
    }

    const showArrow = this.mode === 'direction' || this.mode === 'hold';
    this.arrow.setVisible(showArrow);
    if (showArrow) {
      this.arrow
        .setPosition(this.originX, this.originY)
        .setRotation(state.angle)
        .setAlpha(alpha);
    }

    const showPoint = this.mode === 'point';
    const radius = Math.max(16, this.range * clamp(state.ratio, 0, 1));
    if (showPoint) {
      for (let i = 0; i < this.dots.length; i += 1) {
        const a = (i / this.dots.length) * Math.PI * 2;
        const dot = this.dots[i];
        if (!dot) continue;
        dot
          .setVisible(true)
          .setPosition(this.originX + Math.cos(a) * radius, this.originY + Math.sin(a) * radius)
          .setAlpha(alpha);
      }
      const lx = this.originX + Math.cos(state.angle) * radius;
      const ly = this.originY + Math.sin(state.angle) * radius;
      this.landing.setVisible(true).setPosition(lx, ly).setAlpha(alpha);
      this.landingRing.setVisible(true).setPosition(lx, ly).setAlpha(alpha);
    } else {
      for (const dot of this.dots) dot.setVisible(false);
      this.landing.setVisible(false);
      this.landingRing.setVisible(false);
    }

    const showCharge = this.mode === 'hold';
    const charge = clamp(state.charge, 0, 1);
    this.chargeBg.setVisible(showCharge);
    this.chargeFill.setVisible(showCharge);
    this.chargeText.setVisible(showCharge);
    if (showCharge) {
      const bx = this.anchorX - SLOT_CELL / 2;
      const by = this.anchorY - SLOT_CELL / 2 - 18;
      this.chargeBg.setPosition(bx, by).setAlpha(alpha);
      this.chargeFill.setPosition(bx, by).setScale(charge, 1).setAlpha(alpha);
      this.chargeText
        .setPosition(this.anchorX, by - 6)
        .setText(`${Math.round(charge * 100)}%`)
        .setAlpha(state.cancelled ? 0.55 : 1);
    }
  }

  /** 结束瞄准并隐藏所有指示器 */
  end(): void {
    this.mode = 'none';
    this.hideAll();
  }

  destroy(): void {
    this.arrow.destroy();
    for (const dot of this.dots) dot.destroy();
    this.landing.destroy();
    this.landingRing.destroy();
    this.chargeBg.destroy();
    this.chargeFill.destroy();
    this.chargeText.destroy();
  }

  private hideAll(): void {
    this.arrow.setVisible(false);
    for (const dot of this.dots) dot.setVisible(false);
    this.landing.setVisible(false);
    this.landingRing.setVisible(false);
    this.chargeBg.setVisible(false);
    this.chargeFill.setVisible(false);
    this.chargeText.setVisible(false);
  }

  /** 箭头图形只在颜色变化时重绘（固定 180px，朝右，靠 rotation 改变方向） */
  private drawArrow(color: number): void {
    const len = AimIndicator.ARROW_LEN;
    const g = this.arrow;
    g.clear();
    g.lineStyle(4, color, 0.9);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(len - 20, 0);
    g.strokePath();
    g.fillStyle(color, 0.95);
    g.fillTriangle(len, 0, len - 20, -10, len - 20, 10);
  }
}

// ============================================================
// 槽位栏通用实现（SkillBar / ItemBar 共用）
// ============================================================

interface SlotVisual {
  /** 槽位序（主动 0–3 / 道具 0–1），与 views 数组位置一致；发命令用 view.index */
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly root: Phaser.GameObjects.Container;
  readonly bg: Phaser.GameObjects.Graphics;
  readonly icon: Phaser.GameObjects.Text;
  readonly name: Phaser.GameObjects.Text;
  readonly cost: Phaser.GameObjects.Text;
  readonly dot: Phaser.GameObjects.Arc;
  readonly cdMask: Phaser.GameObjects.Rectangle;
  readonly cdText: Phaser.GameObjects.Text;
  view: AnySlotView | null;
  pointerId: number;
  pressedAt: number;
  lastX: number;
  lastY: number;
  charge: number;
  dragging: boolean;
  longPressDone: boolean;
}

export class SlotBar {
  protected readonly scene: Phaser.Scene;
  protected readonly kind: 'active' | 'item';

  private readonly aim: AimIndicator;
  private readonly slots: SlotVisual[] = [];
  private readonly onRemoveRequest: SlotBarOptions['onRemoveRequest'];

  private enabled = true;
  private resource = 0;
  private charColor = 0xffffff;
  private aimOriginX = SCREEN_CENTER_X;
  private aimOriginY = SCREEN_CENTER_Y;

  protected constructor(
    scene: Phaser.Scene,
    kind: 'active' | 'item',
    slotIndices: number[],
    options?: SlotBarOptions,
  ) {
    this.scene = scene;
    this.kind = kind;
    this.onRemoveRequest = options?.onRemoveRequest;
    this.aim = new AimIndicator(scene);

    for (let ordinal = 0; ordinal < slotIndices.length; ordinal += 1) {
      const gridIndex = slotIndices[ordinal] ?? ordinal;
      const pos = gridCenter(gridIndex);
      this.slots.push(this.createSlot(ordinal, pos.x, pos.y));
    }

    scene.input.on('pointerdown', this.onPointerDown);
    scene.input.on('pointermove', this.onPointerMove);
    scene.input.on('pointerup', this.onPointerUp);
    scene.input.on('pointerupoutside', this.onPointerUp);
  }

  // ---------------- 外部更新 ----------------

  /** 角色色（资源图标点 / 按下描边 / 指示器颜色） */
  setCharacterColor(color: number): void {
    if (color === this.charColor) return;
    this.charColor = color;
    for (const slot of this.slots) {
      slot.dot.setFillStyle(color, 1);
      this.drawBg(slot);
    }
  }

  /** 角色实际屏幕位置：瞄准指示器的圆心 */
  setAimOrigin(x: number, y: number): void {
    this.aimOriginX = x;
    this.aimOriginY = y;
    this.aim.setOrigin(x, y);
  }

  /** 当前资源（用于资源不足置灰；仅资源型技能关心） */
  setResource(resource: number, maxResource: number): void {
    this.resource = clamp(resource, 0, Math.max(0, maxResource));
    for (const slot of this.slots) {
      if (slot.view) this.applyAvailability(slot);
    }
  }

  /** 按 hud:update 的槽位视图覆盖刷新 */
  updateSlots(views: AnySlotView[]): void {
    for (const slot of this.slots) {
      slot.view = this.viewForSlot(slot, views);
      this.renderSlot(slot);
    }
  }

  /**
   * 取槽位对应的视图：主动槽 view.index = 0–3，与槽位序一一对应；
   * 道具槽 view.index = 0–1（cmd:castItemSkill 的 index 亦为 0–1），按槽位序对应。
   */
  private viewForSlot(slot: SlotVisual, views: AnySlotView[]): AnySlotView | null {
    const view =
      this.kind === 'item'
        ? views[slot.index]
        : (views.find((v) => v.index === slot.index) ?? views[slot.index]);
    return view && view.skillId ? view : null;
  }

  setInteractiveEnabled(value: boolean): void {
    if (this.enabled === value) return;
    this.enabled = value;
    if (!value) this.cancelAllPresses();
  }

  /** 取消所有进行中的瞄准（ESC / 暂停 / 面板打开时） */
  cancelAim(): void {
    this.cancelAllPresses();
  }

  /** 每帧驱动蓄力进度 / 长按移除判定（UIScene.update 调用） */
  tick(now: number): void {
    for (const slot of this.slots) {
      if (slot.pointerId === NO_POINTER) continue;
      const view = slot.view;
      if (!view) {
        this.endPress(slot);
        this.aim.end();
        continue;
      }

      if (view.castMode === 'hold') {
        slot.charge = clamp(
          (now - slot.pressedAt) / this.chargeMaxMs(view),
          0,
          1,
        );
        this.applyAim(slot, slot.lastX, slot.lastY);
      }

      const removable = 'removable' in view ? view.removable : false;
      if (
        removable &&
        view.castMode !== 'hold' &&
        !slot.dragging &&
        !slot.longPressDone &&
        now - slot.pressedAt >= INPUT.longPressRemoveMs
      ) {
        slot.longPressDone = true;
        // 取消本次释放（不扣费），交给 UIScene 弹移除确认
        this.aim.end();
        this.endPress(slot);
        this.onRemoveRequest?.(view.index, view.name);
      }
    }
  }

  destroy(): void {
    this.scene.input.off('pointerdown', this.onPointerDown);
    this.scene.input.off('pointermove', this.onPointerMove);
    this.scene.input.off('pointerup', this.onPointerUp);
    this.scene.input.off('pointerupoutside', this.onPointerUp);
    this.aim.destroy();
    for (const slot of this.slots) slot.root.destroy();
    this.slots.length = 0;
  }

  // ---------------- 交互 ----------------

  private readonly onPointerDown = (pointer: Phaser.Input.Pointer): void => {
    if (!this.enabled) return;
    const slot = this.hitSlot(pointer.x, pointer.y);
    if (!slot) return;
    if (slot.pointerId !== NO_POINTER) return; // 同一按钮第二根手指忽略
    if (this.slots.some((s) => s.pointerId === pointer.id)) return; // 同一手指只按一个槽
    this.beginPress(slot, pointer);
  };

  private readonly onPointerMove = (pointer: Phaser.Input.Pointer): void => {
    if (!this.enabled) return;
    const slot = this.slotByPointer(pointer.id);
    if (!slot) return;
    this.updateDrag(slot, pointer.x, pointer.y);
  };

  private readonly onPointerUp = (pointer: Phaser.Input.Pointer): void => {
    const slot = this.slotByPointer(pointer.id);
    if (!slot) return;
    this.settle(slot, pointer);
  };

  private beginPress(slot: SlotVisual, pointer: Phaser.Input.Pointer): void {
    const view = slot.view;
    if (!view) return; // 空槽不响应

    slot.pointerId = pointer.id;
    slot.pressedAt = this.scene.time.now;
    slot.lastX = pointer.x;
    slot.lastY = pointer.y;
    slot.charge = 0;
    slot.dragging = false;
    slot.longPressDone = false;

    if (!this.canCast(view)) {
      // 冷却中 / 资源不足：按下无效，抖动 + 红色描边闪烁一次
      this.flashDanger(slot);
      this.shake(slot);
      slot.pointerId = NO_POINTER;
      return;
    }

    this.scene.tweens.add({
      targets: slot.root,
      scaleX: 0.94,
      scaleY: 0.94,
      duration: 60,
      ease: 'Quad.easeOut',
    });
    this.drawBg(slot);

    const mode = this.aimModeOf(view);
    if (mode) {
      this.aim.begin(mode, slot.x, slot.y, mixColor(this.charColor, 0xffffff, 0.55), this.rangeOf(view));
      this.applyAim(slot, pointer.x, pointer.y);
    }
  }

  private updateDrag(slot: SlotVisual, px: number, py: number): void {
    const view = slot.view;
    if (!view) return;
    slot.lastX = px;
    slot.lastY = py;
    const dx = px - slot.x;
    const dy = py - slot.y;
    if (Math.hypot(dx, dy) > INPUT.dragStartPx) slot.dragging = true;
    if (view.castMode === 'hold') {
      slot.charge = clamp(
        (this.scene.time.now - slot.pressedAt) / this.chargeMaxMs(view),
        0,
        1,
      );
    }
    this.applyAim(slot, px, py);
  }

  /** 指针回到按钮 36px 内取消（hold 需已开始拖动）；方向以屏幕中心为原点 */
  private applyAim(slot: SlotVisual, px: number, py: number): void {
    const view = slot.view;
    if (!view) return;
    const mode = this.aimModeOf(view);
    if (!mode) return;
    const dx = px - slot.x;
    const dy = py - slot.y;
    const len = Math.hypot(dx, dy);
    // 方向以「按钮中心 → 指针」为准，保证角色周围任意方向都能拖出来
    const angle = len > 0.001 ? Math.atan2(dy, dx) : this.defaultAngle(slot);
    const ratio = clamp(len / INPUT.dragFullPx, 0, 1);
    const withinCancel = len <= INPUT.cancelRadius;
    const cancelled = mode === 'hold' ? slot.dragging && withinCancel : withinCancel;
    this.aim.move({ angle, ratio, charge: slot.charge, cancelled });
  }

  private settle(slot: SlotVisual, pointer: Phaser.Input.Pointer): void {
    const view = slot.view;
    const now = this.scene.time.now;
    if (!view) {
      this.endPress(slot);
      this.aim.end();
      return;
    }

    const dx = pointer.x - slot.x;
    const dy = pointer.y - slot.y;
    const len = Math.hypot(dx, dy);
    const angle = len > 0.001 ? Math.atan2(dy, dx) : this.defaultAngle(slot);
    const ratio = clamp(len / INPUT.dragFullPx, 0, 1);
    const charge =
      view.castMode === 'hold'
        ? clamp((now - slot.pressedAt) / this.chargeMaxMs(view), 0, 1)
        : 0;
    const withinCancel = len <= INPUT.cancelRadius;

    let cast = false;
    let aim: CastAim | undefined;

    if (view.castMode === 'targeted' || view.castMode === 'tap') {
      // 松手即释放：GameScene 负责指向性锁最近敌人；tap 用当前朝向/自身
      cast = true;
    } else if (view.castMode === 'drag') {
      if (!withinCancel) {
        cast = true;
        aim = { angle, ratio };
      }
    } else if (view.castMode === 'hold') {
      const cancel = slot.dragging && withinCancel;
      if (!cancel) {
        cast = true;
        aim = slot.dragging ? { angle, charge } : { charge };
      }
    }

    const index = view.index;
    this.endPress(slot);
    this.aim.end();
    if (cast) this.emitCast(index, aim);
  }

  private emitCast(index: number, aim?: CastAim): void {
    if (this.kind === 'active') {
      bus.emit('cmd:castSkill', aim ? { index, aim } : { index });
    } else {
      bus.emit('cmd:castItemSkill', aim ? { index, aim } : { index });
    }
  }

  private endPress(slot: SlotVisual): void {
    if (slot.pointerId === NO_POINTER) return;
    slot.pointerId = NO_POINTER;
    slot.dragging = false;
    slot.charge = 0;
    slot.longPressDone = false;
    slot.pressedAt = 0;
    this.scene.tweens.add({
      targets: slot.root,
      scaleX: 1,
      scaleY: 1,
      duration: 100,
      ease: 'Quad.easeOut',
    });
    this.renderSlot(slot);
  }

  private cancelAllPresses(): void {
    this.aim.end();
    for (const slot of this.slots) this.endPress(slot);
  }

  // ---------------- 判定辅助 ----------------

  private hitSlot(px: number, py: number): SlotVisual | null {
    const half = SLOT_HIT / 2;
    for (const slot of this.slots) {
      if (Math.abs(px - slot.x) <= half && Math.abs(py - slot.y) <= half) return slot;
    }
    return null;
  }

  private slotByPointer(pointerId: number): SlotVisual | null {
    for (const slot of this.slots) {
      if (slot.pointerId === pointerId) return slot;
    }
    return null;
  }

  private aimModeOf(view: AnySlotView): AimMode | null {
    if (view.castMode === 'hold') return 'hold';
    if (view.castMode === 'drag') return view.aim === 'point' ? 'point' : 'direction';
    return null;
  }

  private rangeOf(view: AnySlotView): number {
    return view.range > 0 ? view.range : CAST.defaultRange;
  }

  private chargeMaxMs(view: AnySlotView): number {
    return view.chargeMaxMs > 0 ? view.chargeMaxMs : CAST.defaultChargeMaxMs;
  }

  /** 默认方向：角色屏幕位置 → 按钮中心，避免按下瞬间无方向 */
  private defaultAngle(slot: SlotVisual): number {
    return Math.atan2(slot.y - this.aimOriginY, slot.x - this.aimOriginX);
  }

  /** 资源消耗（由 SkillSystem 视图直接给出；次数型同样包含资源消耗） */
  private resourceCostOf(view: AnySlotView): number {
    return Math.max(0, view.resourceCost ?? 0);
  }

  /** 资源不足 / 次数耗尽（冷却单独用遮罩表现） */
  private isUnavailable(view: AnySlotView): boolean {
    if (typeof view.chargesLeft === 'number' && view.chargesLeft <= 0) return true;
    const cost = this.resourceCostOf(view);
    return cost > 0 && this.resource < cost;
  }

  private canCast(view: AnySlotView): boolean {
    if (!view.skillId) return false;
    if (view.cooldownLeft > 0.001) return false;
    return !this.isUnavailable(view);
  }

  // ---------------- 绘制 ----------------

  private createSlot(index: number, x: number, y: number): SlotVisual {
    const root = this.scene.add.container(x, y).setDepth(DEPTH_SLOT);
    const bg = this.scene.add.graphics();
    const icon = this.scene.add
      .text(0, -4, '', {
        fontFamily: FONT_FAMILY,
        fontSize: '20px',
        color: CSS_TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0.5);
    const name = this.scene.add
      .text(0, 21, '', { fontFamily: FONT_FAMILY, fontSize: '10px', color: CSS_NAME })
      .setOrigin(0.5, 0.5);
    const cost = this.scene.add
      .text(-SLOT_CELL / 2 + 5, -SLOT_CELL / 2 + 3, '', {
        fontFamily: FONT_FAMILY,
        fontSize: '12px',
        color: CSS_TEXT,
      })
      .setOrigin(0, 0);
    const dot = this.scene.add
      .circle(SLOT_CELL / 2 - 7, -SLOT_CELL / 2 + 7, 3, this.charColor, 1)
      .setVisible(false);
    const cdMask = this.scene.add
      .rectangle(0, SLOT_CELL / 2, SLOT_CELL, SLOT_CELL, COLORS.cooldown, 0.62)
      .setOrigin(0.5, 1)
      .setVisible(false);
    const cdText = this.scene.add
      .text(0, 0, '', {
        fontFamily: FONT_FAMILY,
        fontSize: '14px',
        color: CSS_TEXT,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0.5)
      .setVisible(false);
    root.add([bg, icon, name, cost, dot, cdMask, cdText]);

    const slot: SlotVisual = {
      index,
      x,
      y,
      root,
      bg,
      icon,
      name,
      cost,
      dot,
      cdMask,
      cdText,
      view: null,
      pointerId: NO_POINTER,
      pressedAt: 0,
      lastX: x,
      lastY: y,
      charge: 0,
      dragging: false,
      longPressDone: false,
    };
    this.renderSlot(slot);
    return slot;
  }

  private renderSlot(slot: SlotVisual): void {
    const view = slot.view;
    if (!view) {
      slot.icon.setText('空').setColor(CSS_DIM).setStroke('', 0).setFontSize(16);
      slot.name.setText('');
      slot.cost.setText('');
      slot.dot.setVisible(false);
      slot.cdMask.setVisible(false);
      slot.cdText.setVisible(false);
      slot.root.setAlpha(0.35);
      this.drawBg(slot);
      return;
    }

    const charges = typeof view.chargesLeft === 'number' ? view.chargesLeft : null;
    slot.icon
      .setText(view.icon || view.name.charAt(0))
      .setFontSize(20)
      .setColor(CSS_TEXT)
      .setStroke(cssColor(this.charColor), 3);
    slot.name.setText(this.shortName(view.name));
    slot.cost.setText(
      charges !== null
        ? view.resourceCost > 0
          ? `×${charges}/${view.resourceCost}`
          : `×${charges}`
        : this.costLabel(view),
    );
    slot.dot.setVisible(this.kind === 'active');
    slot.dot.setFillStyle(this.charColor, 1);

    const cdLeft = Math.max(0, view.cooldownLeft);
    const cdTotal = Math.max(0.001, view.cooldownTotal);
    if (cdLeft > 0.001) {
      slot.cdMask.setVisible(true).setScale(1, clamp(cdLeft / cdTotal, 0, 1));
      slot.cdText.setVisible(true).setText(cdLeft.toFixed(1));
    } else {
      slot.cdMask.setVisible(false);
      slot.cdText.setVisible(false);
    }

    this.applyAvailability(slot);
    this.drawBg(slot);
  }

  private applyAvailability(slot: SlotVisual): void {
    const view = slot.view;
    if (!view) return;
    const unavailable = this.isUnavailable(view);
    slot.root.setAlpha(unavailable ? 0.55 : 1);
    // 资源不足时把消耗数字标红，明确“为什么灰”
    slot.cost.setColor(unavailable ? '#ef5350' : CSS_TEXT);
  }

  private shortName(name: string): string {
    if (name.length <= 4) return name;
    return `${name.slice(0, 3)}…`;
  }

  /** 左上角消耗文案：资源型显示 costText（如 '20' / '8/s' / '20/血5'） */
  private costLabel(view: AnySlotView): string {
    const text = view.costText.trim();
    if (!text) return '';
    return text.length > 5 ? `${text.slice(0, 4)}…` : text;
  }

  private drawBg(slot: SlotVisual): void {
    const pressed = slot.pointerId !== NO_POINTER;
    const empty = !slot.view;
    const border = pressed
      ? this.charColor
      : this.kind === 'item'
        ? CSS_ITEM_BORDER
        : CSS_BORDER;
    const g = slot.bg;
    g.clear();
    if (!empty) {
      g.fillStyle(CSS_PANEL, 1);
      g.fillRoundedRect(-SLOT_CELL / 2, -SLOT_CELL / 2, SLOT_CELL, SLOT_CELL, SLOT_RADIUS);
    }
    g.lineStyle(2, border, empty ? 0.5 : 1);
    g.strokeRoundedRect(-SLOT_CELL / 2, -SLOT_CELL / 2, SLOT_CELL, SLOT_CELL, SLOT_RADIUS);
  }

  /** 按下无效反馈：抖动 */
  private shake(slot: SlotVisual): void {
    this.scene.tweens.killTweensOf(slot.root);
    slot.root.setPosition(slot.x, slot.y).setScale(1, 1);
    this.scene.tweens.add({
      targets: slot.root,
      x: slot.x + 4,
      duration: 40,
      yoyo: true,
      repeat: 2,
      ease: 'Sine.easeInOut',
      onComplete: () => {
        slot.root.setPosition(slot.x, slot.y);
      },
    });
  }

  /** 按下无效反馈：红色描边闪烁一次 */
  private flashDanger(slot: SlotVisual): void {
    slot.bg.clear();
    slot.bg.fillStyle(CSS_PANEL, 1);
    slot.bg.fillRoundedRect(-SLOT_CELL / 2, -SLOT_CELL / 2, SLOT_CELL, SLOT_CELL, SLOT_RADIUS);
    slot.bg.lineStyle(2, COLORS.danger, 1);
    slot.bg.strokeRoundedRect(-SLOT_CELL / 2, -SLOT_CELL / 2, SLOT_CELL, SLOT_CELL, SLOT_RADIUS);
    this.scene.time.delayedCall(160, () => {
      if (slot.pointerId === NO_POINTER) this.drawBg(slot);
    });
  }
}

// ============================================================
// SkillBar：4 个主动槽（槽位 0–3）
// ============================================================

export class SkillBar extends SlotBar {
  constructor(scene: Phaser.Scene, options?: SlotBarOptions) {
    super(scene, 'active', [0, 1, 2, 3], options);
  }
}

/** 供调试/其他 UI 复用的危险色字符串 */
export const DANGER_CSS = CSS_DANGER;
