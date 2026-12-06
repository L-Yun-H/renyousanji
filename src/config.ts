import Phaser from 'phaser';

/** 设计分辨率（所有 UI 坐标基于此） */
export const DESIGN_WIDTH = 1280;
export const DESIGN_HEIGHT = 720;

/** 地图尺寸 */
export const MAP_SIZE = 2400;

/** 全局字体栈 */
export const FONT_FAMILY =
  '-apple-system, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';

/** Phaser 游戏配置（场景在 main.ts 注入） */
export const GAME_CONFIG: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#101210',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: DESIGN_WIDTH,
    height: DESIGN_HEIGHT,
  },
  physics: {
    default: 'arcade',
    arcade: { gravity: { x: 0, y: 0 }, debug: false, fps: 60, fixedStep: true },
  },
  input: { activePointers: 4 },
  render: { antialias: true, pixelArt: false, roundPixels: true },
};

/** 视觉配色（数值给 Phaser Graphics 用，字符串给 Text 用） */
export const COLORS = {
  bg: 0x101210,
  floor: 0x1c211a,
  grid: 0x2a332a,
  panel: 0x1c211e,
  panelBorder: 0x4a5b4e,
  text: '#f5f5f5',
  textDim: '#9e9e9e',
  hp: 0xef5350,
  shield: 0x90caf9,
  exp: 0x4dd0e1,
  gold: 0xffd54f,
  danger: 0xef5350,
  cooldown: 0x000000,
  charPoop: 0x8b5a2b,
  charPee: 0xffd54f,
  charFart: 0x9ccc65,
  tag: {
    sticky: 0x8d6e63,
    wet: 0x4fc3f7,
    stinky: 0x9ccc65,
    flammable: 0xff7043,
    fire: 0xff7043,
    electric: 0xffee58,
    explosive: 0xef5350,
  },
} as const;

/** UI 布局常量（1280×720） */
export const UI_LAYOUT = {
  margin: 24,
  hp: { x: 24, y: 22, w: 220, h: 18 },
  resource: { x: 24, y: 48, w: 220, h: 14 },
  level: { x: 24, y: 72 },
  expBar: { x: 74, y: 77, w: 120, h: 8 },
  passive: { x: 24, y: 100, size: 36, gap: 6, max: 6 },
  timer: { x: 640, y: 22 },
  fullscreen: { x: 1176, y: 46, size: 40 },
  pause: { x: 1230, y: 46, size: 44 },
  kills: { x: 1256, y: 88 },
  joystick: { x: 120, y: 600, radius: 60, knobRadius: 28, deadzone: 0.15 },
  skillGrid: { x: 1048, y: 560, cell: 64, gap: 8, cols: 3, rows: 2 },
  toast: { x: 640, y: 96 },
  replace: { w: 760, h: 440 },
  pausePanel: { w: 460, h: 320 },
  gameOver: { w: 620, h: 460 },
} as const;

/** 运行时交互常量（技能释放/长按/取消/指示器） */
export const INPUT = {
  /** 拖拽满比例所需像素 */
  dragFullPx: 160,
  /** 拖回按钮中心该半径内松手 = 取消 */
  cancelRadius: 36,
  /** 进入拖拽瞄准的最小移动 */
  dragStartPx: 12,
  /** 资源型技能长按移除阈值 */
  longPressRemoveMs: 800,
  /** 瞄准指示器颜色透明度 */
  aimAlpha: 0.75,
} as const;
