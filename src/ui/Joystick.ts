/**
 * 职责：屏幕左下虚拟摇杆（多点触控、pointerId 独占、死区 0.15）。
 * - 位置/半径来自 config.ts 的 UI_LAYOUT.joystick。
 * - 输出只通过 bus.emit('cmd:move', {x,y})，不读写游戏状态。
 * - 被 UIScene 在暂停 / 替换 / 结算时 setEnabled(false) 禁用。
 */

import Phaser from 'phaser';
import { UI_LAYOUT } from '../config';
import { bus } from '../utils/EventBus';
import { clamp } from '../utils/MathUtils';

/** 左下角 200×200 触控热区（以摇杆中心为中心，半边长 100） */
const HOT_HALF = 100;
/** 变化超过该阈值才发命令，避免刷屏（docs/05 6.2） */
const EMIT_EPSILON = 0.02;

export class Joystick {
  private readonly scene: Phaser.Scene;
  private readonly x: number;
  private readonly y: number;
  private readonly radius: number;
  private readonly base: Phaser.GameObjects.Arc;
  private readonly ring: Phaser.GameObjects.Arc;
  private readonly knob: Phaser.GameObjects.Arc;

  private pointerId = -1;
  private enabled = true;
  private color = 0xffffff;
  private outX = 0;
  private outY = 0;

  private readonly onPointerDown = (pointer: Phaser.Input.Pointer): void => {
    if (!this.enabled || this.pointerId !== -1) return;
    const dx = pointer.x - this.x;
    const dy = pointer.y - this.y;
    const inHotZone = Math.abs(dx) <= HOT_HALF && Math.abs(dy) <= HOT_HALF;
    const inRadius = dx * dx + dy * dy <= this.radius * 1.5 * (this.radius * 1.5);
    if (!inHotZone && !inRadius) return;
    this.pointerId = pointer.id;
    this.applyVector(dx, dy);
  };

  private readonly onPointerMove = (pointer: Phaser.Input.Pointer): void => {
    if (!this.enabled || pointer.id !== this.pointerId) return;
    this.applyVector(pointer.x - this.x, pointer.y - this.y);
  };

  private readonly onPointerUp = (pointer: Phaser.Input.Pointer): void => {
    if (pointer.id !== this.pointerId) return;
    this.release();
  };

  constructor(scene: Phaser.Scene, x: number, y: number, radius: number) {
    this.scene = scene;
    this.x = x;
    this.y = y;
    this.radius = radius;

    const knobRadius = UI_LAYOUT.joystick.knobRadius;
    this.base = scene.add
      .circle(x, y, radius, 0x000000, 0.28)
      .setStrokeStyle(1, 0xffffff, 0.18)
      .setDepth(20);
    this.ring = scene.add
      .circle(x, y, radius, 0x000000, 0)
      .setStrokeStyle(1, this.color, 0.22)
      .setDepth(20);
    this.knob = scene.add
      .circle(x, y, knobRadius, this.color, 0.7)
      .setStrokeStyle(2, 0xffffff, 0.9)
      .setDepth(21);

    scene.input.on('pointerdown', this.onPointerDown);
    scene.input.on('pointermove', this.onPointerMove);
    scene.input.on('pointerup', this.onPointerUp);
    scene.input.on('pointerupoutside', this.onPointerUp);
  }

  /** 角色色（来自 hud:update 的 resourceColor） */
  setColor(color: number): void {
    if (color === this.color) return;
    this.color = color;
    this.knob.setFillStyle(color, 0.7);
    this.ring.setStrokeStyle(1, color, 0.22);
  }

  /** 启用/禁用；禁用时立即回中并输出零向量 */
  setEnabled(value: boolean): void {
    if (this.enabled === value) return;
    this.enabled = value;
    this.base.setAlpha(value ? 1 : 0.5);
    this.ring.setAlpha(value ? 1 : 0.5);
    this.knob.setAlpha(value ? 1 : 0.5);
    if (!value) this.release();
  }

  destroy(): void {
    this.release();
    this.scene.input.off('pointerdown', this.onPointerDown);
    this.scene.input.off('pointermove', this.onPointerMove);
    this.scene.input.off('pointerup', this.onPointerUp);
    this.scene.input.off('pointerupoutside', this.onPointerUp);
    this.base.destroy();
    this.ring.destroy();
    this.knob.destroy();
  }

  /** 根据指针相对摇杆中心的偏移更新摇杆头与输出向量 */
  private applyVector(rawDx: number, rawDy: number): void {
    const len = Math.hypot(rawDx, rawDy);
    let dx = rawDx;
    let dy = rawDy;
    if (len > this.radius) {
      dx = (rawDx / len) * this.radius;
      dy = (rawDy / len) * this.radius;
    }
    this.knob.setPosition(this.x + dx, this.y + dy);

    const nx = dx / this.radius;
    const ny = dy / this.radius;
    const mag = Math.hypot(nx, ny);
    if (mag < UI_LAYOUT.joystick.deadzone) {
      this.emitVec(0, 0);
    } else {
      this.emitVec(clamp(nx, -1, 1), clamp(ny, -1, 1));
    }
  }

  private emitVec(x: number, y: number): void {
    if (Math.abs(x - this.outX) <= EMIT_EPSILON && Math.abs(y - this.outY) <= EMIT_EPSILON) return;
    this.outX = x;
    this.outY = y;
    bus.emit('cmd:move', { x, y });
  }

  private release(): void {
    if (this.pointerId === -1 && this.outX === 0 && this.outY === 0) {
      this.pointerId = -1;
      return;
    }
    this.pointerId = -1;
    this.knob.setPosition(this.x, this.y);
    this.emitVec(0, 0);
  }
}

/** 供 UIScene 直接按 UI_LAYOUT 创建摇杆 */
export function createJoystick(scene: Phaser.Scene): Joystick {
  const cfg = UI_LAYOUT.joystick;
  return new Joystick(scene, cfg.x, cfg.y, cfg.radius);
}
