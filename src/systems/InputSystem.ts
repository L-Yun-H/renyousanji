/**
 * 职责：合并 PC 键盘（WASD / 方向键）与摇杆向量，输出归一化（长度 ≤1）移动向量。
 * - 摇杆向量来自 EventBus 'cmd:move'（Joystick 发出），只做记录与合并。
 * - PC 调试：数字键 1–4 释放主动技能、5–6 释放道具技能（可选，契约允许）；
 *   P 暂停 / ESC 取消弹窗由 UIScene 处理，不在此处重复监听。
 * - destroy() 必须解绑键盘与 bus，避免重开一局后重复监听。
 */

import Phaser from 'phaser';
import { bus } from '../utils/EventBus';
import { clamp } from '../utils/MathUtils';

export class InputSystem {
  /** 摇杆输出（-1..1，来自 cmd:move） */
  joyX = 0;
  joyY = 0;

  private keyboard: Phaser.Input.Keyboard.KeyboardPlugin | null = null;
  private keys: Record<string, Phaser.Input.Keyboard.Key | undefined> = {};
  private destroyed = false;

  constructor(scene: Phaser.Scene) {
    const keyboard = scene.input.keyboard;
    this.keyboard = keyboard;
    if (keyboard) {
      this.keys = keyboard.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT') as unknown as Record<
        string,
        Phaser.Input.Keyboard.Key | undefined
      >;
      keyboard.on('keydown', this.onKeyDown);
    }
    bus.on('cmd:move', this.onMove);
  }

  /** 合并键盘与摇杆，返回长度 ≤1 的向量 */
  update(): { x: number; y: number } {
    let x = 0;
    let y = 0;

    const k = this.keys;
    if (k.LEFT?.isDown || k.A?.isDown) x -= 1;
    if (k.RIGHT?.isDown || k.D?.isDown) x += 1;
    if (k.UP?.isDown || k.W?.isDown) y -= 1;
    if (k.DOWN?.isDown || k.S?.isDown) y += 1;

    x += this.joyX;
    y += this.joyY;

    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x: clamp(x, -1, 1), y: clamp(y, -1, 1) };
  }

  /** 解绑键盘与 bus 监听（GameScene shutdown 调用） */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    bus.off('cmd:move', this.onMove);
    if (this.keyboard) {
      this.keyboard.off('keydown', this.onKeyDown);
      for (const key of Object.values(this.keys)) {
        if (key) this.keyboard.removeKey(key, true);
      }
      this.keys = {};
    }
    this.keyboard = null;
  }

  private readonly onMove = (payload: { x: number; y: number }): void => {
    this.joyX = clamp(payload.x, -1, 1);
    this.joyY = clamp(payload.y, -1, 1);
  };

  /** PC 调试快捷键：数字 1–6 直接释放技能（无 aim，GameScene 用当前朝向/默认比例） */
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    const key = event.key;
    if (key.length !== 1) return;
    const code = key.charCodeAt(0);
    if (code < 49 || code > 54) return; // '1' – '6'
    const slot = code - 49;
    if (slot < 4) bus.emit('cmd:castSkill', { index: slot });
    else bus.emit('cmd:castItemSkill', { index: slot - 4 });
  };
}
