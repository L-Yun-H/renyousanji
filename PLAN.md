# 《人有三急》PLAN

> 活文档：功能清单、进度、负责人、验收点。实现阶段每完成一项就更新状态与"进度日志"。
> 契约以 `docs/03-接口契约.md` 为准；数值以 `docs/04-数据配置.md` 为准；分工以 `docs/06-里程碑分工与验收.md` 为准。

## 状态图例

| 标记 | 含义 |
|---|---|
| ✅ | 已完成并验证 |
| 🟡 | 进行中 |
| ⬜ | 待开始 |
| ⚠️ | 有风险 / 待确认 |
| ⛔ | 阻塞 |

## 当前阶段

**🟡 Gate 0 已通过：D07 按需求改为「普攻自动索敌 + 技能四种手动释放」，其余按默认；实现进行中。**

- 已产出：`docs/00`–`docs/06` + 本文件（8 项）。
- 已确认：D07 修改（技能手动释放）、D08/D09/D10/D18 按默认。
- 执行中：Lead 落 F0 基础 → 并行派发 A–F 六组 → 集成 → QA → 交付。

## 进度总览

| 阶段 | 内容 | 进度 |
|---|---|---|
| 文档 | 7 份职责文档 + PLAN | 8 / 8 ✅（待审查） |
| F0 | 工程基础与契约落地 | 0 / 7 |
| M0 | 项目骨架可跑 | 0 / 10 |
| M1 | 核心循环 | 0 / 9 |
| M2 | 技能系统 | 0 / 7 |
| M3 | 道具与反应 | 0 / 10 |
| M4 | 内容与数值 | 0 / 7 |
| M5 | 打磨与交付 | 0 / 9 |
| 合计（实现） | — | 0 / 61 |

---

## 0. 文档（✅ 本轮完成）

| ID | 交付 | 文件 | 负责人 | 状态 |
|---|---|---|---|---|
| DOC-01 | 文档索引 | `docs/README.md` | Lead | ✅ 已产出 |
| DOC-02 | 需求基线与关键决策 | `docs/00-需求基线与关键决策.md` | Lead | ✅ 已产出 |
| DOC-03 | 产品与玩法 | `docs/01-产品与玩法.md` | Lead | ✅ 已产出 |
| DOC-04 | 技术架构 | `docs/02-技术架构.md` | Lead | ✅ 已产出 |
| DOC-05 | 接口契约（唯一标准） | `docs/03-接口契约.md` | Lead | ✅ 已产出 |
| DOC-06 | 数据配置 | `docs/04-数据配置.md` | Lead | ✅ 已产出 |
| DOC-07 | 移动端与 UI | `docs/05-移动端与UI.md` | Lead | ✅ 已产出 |
| DOC-08 | 里程碑分工与验收 | `docs/06-里程碑分工与验收.md` | Lead | ✅ 已产出 |

---

## 1. F0 工程基础（Lead）

| ID | 功能 | 主要文件 | 负责人 | 状态 | 验收点 |
|---|---|---|---|---|---|
| F0-01 | 工程配置（依赖/TS/Vite/页面/CSS） | `package.json` `tsconfig.json` `vite.config.ts` `index.html` `src/styles.css` | Lead | ⬜ | `npm install` 后 `npm run dev` 可打开 |
| F0-02 | 全局类型契约 | `src/types/index.ts` | Lead | ⬜ | 与 `03` 第 1 节一致，tsc 通过 |
| F0-03 | 事件总线/存档/工具 | `src/utils/EventBus.ts` `Storage.ts` `MathUtils.ts` | Lead | ⬜ | 类型安全，localStorage 失败静默 |
| F0-04 | 运行配置与 UI 布局常量 | `src/config.ts` | Lead | ⬜ | GAME_CONFIG / UI_LAYOUT / COLORS 完整 |
| F0-05 | 全局数值 | `src/data/balance.ts` | Lead | ⬜ | 与 `04.9` 一致 |
| F0-06 | 入口与场景注册 | `src/main.ts` | Lead | ⬜ | 游戏启动、RotateHint 挂载 |
| F0-07 | 版本基线 | git 仓库 | Lead | ⬜ | `git init` + 基线提交（建议） |

## 2. M0 项目骨架（可跑）

| ID | 功能 | 主要文件 | 负责人 | 状态 | 验收点 |
|---|---|---|---|---|---|
| M0-01 | 纹理工厂 + Boot 场景 | `utils/TextureFactory.ts` `scenes/BootScene.ts` | scene-agent | ⬜ | 全部纹理 key 生成，无缺失 |
| M0-02 | 主菜单 | `scenes/MenuScene.ts` | scene-agent | ⬜ | 标题/开始/最佳分/全屏 |
| M0-03 | 选角场景 | `scenes/CharacterSelectScene.ts` | scene-agent | ⬜ | 三卡可选并传 characterId |
| M0-04 | 地图/相机/玩家移动 | `scenes/GameScene.ts` `entities/Player.ts` | Lead + entity-agent | ⬜ | 2400 地图、跟随、摇杆+键盘移动 |
| M0-05 | 虚拟摇杆 | `ui/Joystick.ts` `systems/InputSystem.ts` | ui-agent | ⬜ | 死区 0.15、回中、pointerId 独占 |
| M0-06 | 自动普攻/刷怪/接触伤害 | `systems/CombatSystem.ts` `SpawnSystem.ts` | system-agent | ⬜ | 自动索敌、敌人追击、受伤 i-frame |
| M0-07 | HUD 骨架 + 空技能栏 | `ui/HUD.ts` `ui/SkillBar.ts` `scenes/UIScene.ts` | ui-agent | ⬜ | 血/资源/倒计时/击杀/暂停 |
| M0-08 | 结算场景骨架 | `scenes/GameOverScene.ts` | scene-agent | ⬜ | 展示统计并重开 |
| M0-09 | 横屏提示 + 全屏 | `ui/RotateHint.ts` `styles.css` | ui-agent | ⬜ | 竖屏遮罩、全屏按钮 |
| M0-10 | 首轮构建通过 | `dist/` | Lead | ⬜ | `npm run build` 绿 |

## 3. M1 核心循环

| ID | 功能 | 主要文件 | 负责人 | 状态 | 验收点 |
|---|---|---|---|---|---|
| M1-01 | 三角色配置与普攻差异 | `data/characters.ts` `systems/CombatSystem.ts` | data-agent + system-agent | ⬜ | 便便减速/尿柱穿透/屁雾区域 |
| M1-02 | 资源系统 | `entities/Player.ts` `systems/CombatSystem.ts` | entity-agent + system-agent | ⬜ | 消耗/延迟回复/不足停火 |
| M1-03 | 经验/等级/自动加成 | `entities/Player.ts` `systems/DropSystem.ts` | entity-agent | ⬜ | 10 级封顶、必掉经验球 |
| M1-04 | 5 怪物 + AI | `data/enemies.ts` `entities/Enemy.ts` | data-agent + entity-agent | ⬜ | 冲刺/分裂/减速/Boss |
| M1-05 | 波次系统 | `data/waves.ts` `systems/SpawnSystem.ts` | system-agent | ⬜ | 6 段波次、上限 80、150s Boss |
| M1-06 | 180s 计时与胜负 | `scenes/GameScene.ts` | Lead | ⬜ | 死亡即时结束、存活胜利 |
| M1-07 | 打击反馈 | `scenes/GameScene.ts` `systems/CombatSystem.ts` | Lead + system-agent | ⬜ | 飘字/闪白/震屏 |
| M1-08 | 计分/结算/最佳记录 | `systems/ScoreSystem.ts` `utils/Storage.ts` | system-agent + Lead | ⬜ | 公式正确、刷新保留 |
| M1-09 | 暂停/重开/回菜单 | `ui/PauseMenu.ts` `scenes/UIScene.ts` | ui-agent | ⬜ | 世界冻结、无状态残留 |

## 4. M2 技能系统

| ID | 功能 | 主要文件 | 负责人 | 状态 | 验收点 |
|---|---|---|---|---|---|
| M2-01 | 24 主动技能配置 | `data/skills.ts` | data-agent | ⬜ | id/消耗/CD/tags/params 完整 |
| M2-02 | SkillSystem（4 槽/冷却/次数/资源/替换/移除） | `systems/SkillSystem.ts` | skill-agent | ⬜ | 流程与 `03.4.10` 一致 |
| M2-03 | 技能栏 UI（4 主动槽） | `ui/SkillBar.ts` | ui-agent | ⬜ | 冷却遮罩/次数/置灰 |
| M2-04 | 24 技能行为 | `data/skillBehaviors.ts` | skill-agent | ⬜ | 每技能可见效果、不崩 |
| M2-05 | 满槽替换流程 | `scenes/GameScene.ts` `ui/ReplaceModal.ts` `scenes/UIScene.ts` | Lead + ui-agent | ⬜ | 暂停/暗化/替换或丢弃/恢复 |
| M2-06 | 长按移除资源技能 | `ui/SkillBar.ts` `scenes/UIScene.ts` | ui-agent | ⬜ | 600ms 长按 + 二次确认 |
| M2-07 | 技能状态同步 | `scenes/GameScene.ts` `scenes/UIScene.ts` | Lead + ui-agent | ⬜ | 10Hz HUD、冷却/次数正确 |
| M2-08 | 四种技能释放方式 | `data/skills.ts` `systems/SkillSystem.ts` `ui/SkillBar.ts` | skill-agent + ui-agent | ⬜ | 指向窗口锁定；拖拽方向/落点；点击；长按蓄力；拖回取消不扣费 |
| M2-09 | 瞄准指示器/蓄力条/取消 | `scenes/UIScene.ts` `ui/SkillBar.ts` | ui-agent | ⬜ | 方向箭头/范围圆/蓄力条正确显示与隐藏 |

## 5. M3 道具与反应

| ID | 功能 | 主要文件 | 负责人 | 状态 | 验收点 |
|---|---|---|---|---|---|
| M3-01 | 18 被动配置 | `data/items.ts` | data-agent | ⬜ | 12 通用 + 6 限定 |
| M3-02 | 被动拾取/属性重算/6 格 | `systems/ItemSystem.ts` `entities/Player.ts` | skill-agent + entity-agent | ⬜ | 满格转 +15 经验 |
| M3-03 | 被动图标 HUD | `ui/HUD.ts` | ui-agent | ⬜ | 6 格、点击说明 |
| M3-04 | 4 道具技能配置 | `data/itemSkills.ts` | data-agent | ⬜ | 次数/CD/标签完整 |
| M3-05 | 道具技能栏（2 槽） | `ui/ItemBar.ts` | ui-agent | ⬜ | 与主动栏同一网格 |
| M3-06 | 4 道具技能行为 + 角色变体 | `data/itemSkillBehaviors.ts` | skill-agent | ⬜ | 葫芦/打火机/电池/夹 |
| M3-07 | 标签状态系统 | `systems/StatusSystem.ts` | system-agent | ⬜ | 7 标签、时长、毒伤 |
| M3-08 | 7 标签反应 | `data/reactions.ts` `systems/ReactionSystem.ts` | system-agent | ⬜ | 组合触发、600ms 冷却 |
| M3-09 | 反应反馈 | `systems/ReactionSystem.ts` | system-agent | ⬜ | 飘字/爆炸/眩晕可见 |
| M3-10 | 掉落系统（技能/被动/经验/资源） | `systems/DropSystem.ts` | system-agent | ⬜ | 概率/权重/上限/满槽 |

## 6. M4 内容与数值

| ID | 功能 | 主要文件 | 负责人 | 状态 | 验收点 |
|---|---|---|---|---|---|
| M4-01 | 每角色 8 技能全量验证 | 全部技能文件 | skill-agent + QA | ⬜ | 24/24 可用 |
| M4-02 | Boss 完整行为 | `entities/Enemy.ts` `data/enemies.ts` | entity-agent | ⬜ | 召唤/冲锋/掉落 |
| M4-03 | 精英怪 | `systems/SpawnSystem.ts` | system-agent | ⬜ | 倍率/金色/额外掉落 |
| M4-04 | 掉落权重/构筑节奏 | `data/balance.ts` | Lead | ⬜ | 3 分钟内能凑出 2–3 技能 |
| M4-05 | 数值首轮调优 | `data/*` | Lead | ⬜ | 生存压力/输出/资源合理 |
| M4-06 | 对象池/上限验证 | 全系统 | QA + Lead | ⬜ | 不超限、重开不累积 |
| M4-07 | 三角色平衡 | `data/characters.ts` | Lead | ⬜ | 均可活到 150s 左右 |

## 7. M5 打磨与交付

| ID | 功能 | 主要文件 | 负责人 | 状态 | 验收点 |
|---|---|---|---|---|---|
| M5-01 | UI 视觉打磨 | `ui/**` | ui-agent | ⬜ | 面板/动效/层级统一 |
| M5-02 | 文案与提示 | `ui/**` `scenes/**` | ui-agent | ⬜ | 中文文案无错别字 |
| M5-03 | 结算页完善 | `scenes/GameOverScene.ts` | scene-agent | ⬜ | 新纪录/最佳/按钮完整 |
| M5-04 | 手机仿真验收 | — | QA | ⬜ | 横屏/触控/多点正常 |
| M5-05 | 性能优化 | 全系统 | Lead | ⬜ | 3 分钟不崩、FPS 可接受 |
| M5-06 | README | `README.md` | Lead | ⬜ | 启动/构建/部署/调参/扩展 |
| M5-07 | 部署产物 | `dist/` | Lead | ⬜ | 可静态托管 |
| M5-08 | 全量验收清单 | `docs/06.5` | QA | ⬜ | 全部勾选 |
| M5-09 | 反馈修复 | 按缺陷 | 对应 owner | ⬜ | P0/P1 清零 |

---

## 8. 验收清单（镜像 `docs/06.5`）

- [ ] 主流程无死路，竖屏提示正常。
- [ ] 三角色可玩且差异明显。
- [ ] 180 秒胜负判定与结算正确。
- [ ] 4+2+6 构筑、替换、长按移除正常。
- [ ] 7 反应可触发，被动生效。
- [ ] 手机横屏多点触控正常，不重叠。
- [ ] 上限/复用/重开无残留。
- [ ] `npm run build` 通过，dist 可部署。
- [ ] localStorage 最佳记录持久化。
- [ ] README 完整。

## 9. 关键决策与待确认（详见 `docs/00` 第 4 节）

| 编号 | 决策 | 默认值 | 状态 |
|---|---|---|---|
| D07 | **普攻自动索敌；技能四种手动释放**（指向性/拖拽/点击/长按蓄力） | 已按需求修改 | ✅ 已确认（改） |
| D08 | 仅自动攻击，无手动攻击 | 接受 | ✅ 已确认 |
| D09 | 道具技能 3 次用完消失 | 接受 | ✅ 已确认 |
| D10 | 击杀必掉经验球 | 接受 | ✅ 已确认 |
| D18 | 先交付 dist + 部署说明 | 接受 | ✅ 已确认 |
| 其他 | D01–D06、D11–D17、D19–D24 | 按 `docs/00` | ✅ 默认 |

> 需求方已确认：D07 改为技能手动释放，其余按默认执行。

## 10. 智能体分工速查（详见 `docs/06` 第 2 节）

| 组 | 智能体 | 文件范围 |
|---|---|---|
| 基础 | Lead | 工程配置/types/config/balance/utils/GameScene/文档 |
| 数据组 | data-agent | `src/data/` 除 balance/行为表 |
| 实体组 | entity-agent | `src/entities/` |
| 系统组 | system-agent | `src/systems/` 除 Skill/Item/Input |
| 技能组 | skill-agent | SkillSystem/ItemSystem/技能行为表 |
| UI 组 | ui-agent | `src/ui/` + UIScene + InputSystem |
| 场景组 | scene-agent | TextureFactory + Boot/Menu/CharacterSelect/GameOver |
| QA | qa-agent | 只读；经授权修复 |

## 11. 进度日志

| 日期 | 事件 | 结果 |
|---|---|---|
| 2026-12-06 | 需求方案 v1.0 评审 | 确定技术选型与范围 |
| 2026-12-06 | 产出职责文档 7 份 + PLAN + 决策记录 | ✅ 待需求方审查 |
| 2026-12-06 | 文档一致性校订（暂停归属、目标解析、费用文本、区域视觉、玩家减速） | ✅ |
| 2026-12-06 | 需求方确认：D07 改为技能手动释放（四种），其余默认；文档同步完成 | ✅ |
| 2026-12-06 | 开始实现：F0 基础 → 六组并行 | 🟡 |

## 12. 问题与风险

| ID | 问题 | 影响 | 处理 | 状态 |
|---|---|---|---|---|
| R-01 | 文档审查未通过 / 要求变更 | 实现范围与契约需调整 | 按审查意见更新 `00`/`03`/`04` 后再开工 | ⚠️ |
| R-02 | 并行实现接口漂移 | 集成返工 | 契约冻结 + Lead 统一修 + 按组回归 | ⚠️ |
| R-03 | 手机真机不可用（本会话） | 真机验证缺失 | 浏览器设备仿真 + 用户真机复测 | ⚠️ |
| R-04 | 无部署账号 | 无法给链接 | 交付 `dist/` + 部署说明；用户自行发布或提供账号 | ⚠️ |
| R-05 | 首轮数值不理想 | 手感/难度偏差 | M4 集中调参，集中在 `data/*` | ⚠️ |
| R-06 | 多人并行导致上下文/文件冲突 | 覆盖丢失 | 文件所有权 + 只写自己范围 + Lead 集成 | ⚠️ |

## 13. 下一步

1. **执行中**：Lead 落地 F0（工程配置 + 类型/事件总线/config/balance），随后并行派发数据、实体、系统、技能、UI、场景六组。
2. Lead 集成 GameScene → `npm run build` → 修复类型/接线问题。
3. QA 浏览器 + 手机仿真验收（含四种技能释放）→ 修复 → 交付 README + dist。
