import Phaser from 'phaser';
import './styles.css';
import { GAME_CONFIG } from './config';
import { BootScene } from './scenes/BootScene';
import { MenuScene } from './scenes/MenuScene';
import { CharacterSelectScene } from './scenes/CharacterSelectScene';
import { GameScene } from './scenes/GameScene';
import { UIScene } from './scenes/UIScene';
import { GameOverScene } from './scenes/GameOverScene';
import { mountRotateHint } from './ui/RotateHint';

declare global {
  interface Window {
    /** 仅开发模式暴露，供本地/QA 测试 */
    __game?: Phaser.Game;
  }
}

// 挂载竖屏提示遮罩（DOM，覆盖整个视口）
mountRotateHint();

// 禁用移动端长按菜单/右键菜单
window.addEventListener('contextmenu', (e) => e.preventDefault());

const game = new Phaser.Game({
  ...GAME_CONFIG,
  scene: [BootScene, MenuScene, CharacterSelectScene, GameScene, UIScene, GameOverScene],
});

// 调试句柄仅开发模式暴露，生产构建不可用
if (import.meta.env.DEV) {
  window.__game = game;
}