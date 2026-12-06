/**
 * 职责：道具技能栏（2 槽，槽位 4/5）。外观与技能栏一致、描边紫色区分；
 * 释放交互（targeted / tap / drag / hold）与技能栏完全一致，复用 SlotBar 基类。
 * 只通过 bus 发 'cmd:castItemSkill'，不 import GameScene、不读写游戏状态。
 */

import Phaser from 'phaser';
import { SlotBar } from './SkillBar';

export class ItemBar extends SlotBar {
  constructor(scene: Phaser.Scene) {
    // 槽位 4 = 道具 0（1048+72, 632+32），槽位 5 = 道具 1，布局由 UI_LAYOUT.skillGrid 推导
    super(scene, 'item', [4, 5]);
  }
}
