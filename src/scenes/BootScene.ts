/**
 * 启动场景（scene-agent）
 * 职责：生成全部几何纹理（docs/04 第 10 节）→ 直接进入主菜单。
 * 不承载任何游戏逻辑（docs/02 §4）。
 */
import Phaser from 'phaser';
import { generateAllTextures } from '../utils/TextureFactory';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  create(): void {
    // 一次性生成全部纹理；已存在则内部跳过（幂等）
    generateAllTextures(this);
    this.scene.start('MenuScene');
  }
}
