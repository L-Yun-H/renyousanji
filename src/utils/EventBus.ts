import Phaser from 'phaser';
import type { GameEventMap } from '../types';

/**
 * 全局类型安全事件总线（跨场景唯一通信通道）。
 * 使用方必须保存处理函数引用，并在场景 shutdown 时 off。
 */
type Handler<K extends keyof GameEventMap> = (payload: GameEventMap[K]) => void;

const emitter = new Phaser.Events.EventEmitter();

export const bus = {
  on<K extends keyof GameEventMap>(ev: K, fn: Handler<K>): void {
    emitter.on(ev, fn as (...args: unknown[]) => void);
  },

  once<K extends keyof GameEventMap>(ev: K, fn: Handler<K>): void {
    emitter.once(ev, fn as (...args: unknown[]) => void);
  },

  off<K extends keyof GameEventMap>(ev: K, fn?: Handler<K>): void {
    if (fn) {
      emitter.off(ev, fn as (...args: unknown[]) => void);
    } else {
      emitter.off(ev);
    }
  },

  emit<K extends keyof GameEventMap>(ev: K, payload: GameEventMap[K]): void {
    emitter.emit(ev, payload);
  },

  offAll(): void {
    emitter.removeAllListeners();
  },
};
