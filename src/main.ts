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

// 是否处于竖屏提示（由 RotateHint 接管）；旋转后需让 Phaser 重新 FIT
let game: Phaser.Game | null = null;
mountRotateHint(() => game);

// 禁用移动端长按菜单/右键菜单
window.addEventListener('contextmenu', (e) => e.preventDefault());

game = new Phaser.Game({
  ...GAME_CONFIG,
  scene: [BootScene, MenuScene, CharacterSelectScene, GameScene, UIScene, GameOverScene],
});

// 调试句柄仅开发模式暴露，生产构建不可用
if (import.meta.env.DEV && game) {
  window.__game = game;
}