import type { CharacterId } from '../types';

const BEST_KEY = 'rysj_best_score';
const CHAR_KEY = 'rysj_last_character';

const VALID_CHARS: CharacterId[] = ['poop', 'pee', 'fart'];

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // 隐私模式/存储不可用时静默降级
  }
}

/** 本地存档：最佳分与上次角色（失败静默） */
export const Storage = {
  getBestScore(): number {
    const raw = read(BEST_KEY);
    const n = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(n) && n > 0 ? n : 0;
  },

  /** 返回是否新纪录 */
  saveBestScore(score: number): boolean {
    const best = this.getBestScore();
    const s = Math.max(0, Math.floor(score));
    if (s <= best) return false;
    write(BEST_KEY, String(s));
    return true;
  },

  getLastCharacter(): CharacterId | null {
    const raw = read(CHAR_KEY);
    return VALID_CHARS.includes(raw as CharacterId) ? (raw as CharacterId) : null;
  },

  setLastCharacter(id: CharacterId): void {
    write(CHAR_KEY, id);
  },
};
