import Phaser from 'phaser';

/** 设计高度固定 720；逻辑宽度按设备横屏比例动态计算，保证 FIT 后宽高同时铺满 */
export const DESIGN_HEIGHT = 720;

function computeDesignWidth(): number {
  if (typeof window === 'undefined') return 1280;
  const vw = Math.max(1, window.innerWidth);
  const vh = Math.max(1, window.innerHeight);
  // 用长边/短边算横屏比例：竖屏打开再旋转也能得到正确的横屏逻辑宽度
  const aspect = Math.max(vw, vh) / Math.min(vw, vh);
  return Math.round(Math.min(1920, Math.max(960, DESIGN_HEIGHT * aspect)));
}

/** 逻辑宽度：16:9→1280、20:9→约1600、4:3→960（随设备比例自适应） */
export const DESIGN_WIDTH = computeDesignWidth();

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
};

/** UI 布局常量：左侧固定，右侧/居中项按 DESIGN_WIDTH 动态锚定 */
export const UI_LAYOUT = {
  margin: 24,
  hp: { x: 24, y: 22, w: 220, h: 18 },
  resource: { x: 24, y: 48, w: 220, h: 14 },
  level: { x: 24, y: 72 },
  expBar: { x: 74, y: 77, w: 120, h: 8 },
  passive: { x: 24, y: 100, size: 36, gap: 6, max: 6 },
  joystick: { x: 120, y: 600, radius: 60, knobRadius: 28, deadzone: 0.15 },
  get timer() {
    return { x: DESIGN_WIDTH / 2, y: 22 };
  },
  get fullscreen() {
    return { x: DESIGN_WIDTH - 104, y: 46, size: 40 };
  },
  get pause() {
    return { x: DESIGN_WIDTH - 50, y: 46, size: 44 };
  },
  get kills() {
    return { x: DESIGN_WIDTH - 24, y: 88 };
  },
  get skillGrid() {
    return { x: DESIGN_WIDTH - 232, y: 560, cell: 64, gap: 8, cols: 3, rows: 2 };
  },
  get toast() {
    return { x: DESIGN_WIDTH / 2, y: 96 };
  },
  replace: { w: 760, h: 440 },
  pausePanel: { w: 460, h: 320 },
  gameOver: { w: 620, h: 460 },
};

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
};
