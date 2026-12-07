// ============================================================
// 三角色配置（含普攻）
// 数值来源：docs/04-数据配置.md 第 2 节（逐字照抄）
// 纯数据模块：不依赖 Phaser、无副作用。
// ============================================================

import type { CharacterConfig, CharacterId } from '../types';

/**
 * 三角色配置表。
 * 便意 / 水量 / 屁量三种资源与三套普攻行为（lob / stream / fog）差异化。
 */
export const CHARACTERS: Record<CharacterId, CharacterConfig> = {
  poop: {
    id: 'poop',
    name: '大便超人',
    title: '一坨有理想的便便',
    color: 0x8b5a2b,
    colorCss: '#8B5A2B',
    maxHp: 100,
    speed: 180,
    resourceName: '便意',
    maxResource: 100,
    resourceRegen: 10,
    regenDelay: 0.6,
    basicAttack: {
      kind: 'lob',
      interval: 0.8,
      range: 420,
      damage: 8,
      resourceCost: 5,
      projectileSpeed: 460,
      tags: ['sticky'],
      pierce: 0,
    },
  },
  pee: {
    id: 'pee',
    name: '滋尿超人',
    title: '高压水枪成精',
    color: 0xffd54f,
    colorCss: '#FFD54F',
    maxHp: 100,
    speed: 190,
    resourceName: '水量',
    maxResource: 100,
    resourceRegen: 12,
    regenDelay: 0.5,
    basicAttack: {
      kind: 'stream',
      interval: 0.15,
      range: 460,
      damage: 3,
      resourceCost: 1.2,
      projectileSpeed: 720,
      tags: ['wet'],
      pierce: 1,
    },
  },
  fart: {
    id: 'fart',
    name: '臭屁超人',
    title: '行走的空气污染源',
    color: 0x9ccc65,
    colorCss: '#9CCC65',
    maxHp: 100,
    speed: 175,
    resourceName: '屁量',
    maxResource: 100,
    resourceRegen: 9,
    regenDelay: 0.8,
    basicAttack: {
      kind: 'fog',
      interval: 0.35,
      range: 260,
      damage: 2,
      resourceCost: 2.5,
      projectileSpeed: 300,
      tags: ['stinky'],
      pierce: 0,
      areaRadius: 70,
    },
  },
};

/** 选角/遍历用固定顺序列表（大便 → 滋尿 → 臭屁）。 */
export const CHARACTER_LIST: CharacterConfig[] = [CHARACTERS.poop, CHARACTERS.pee, CHARACTERS.fart];
