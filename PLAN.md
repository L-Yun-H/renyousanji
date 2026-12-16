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

**🟢 真机“横屏卡请横屏”已修复：遮罩改为多信号 + 多事件 + 300ms 轮询 + 纯 CSS 横屏兜底 + “已横屏？点此进入”手动按钮；旋转/全屏后强制 `Scale.refresh()` 重排画布（此前 Phaser 不会自动重排）。CDP 390×844⇄844×390 自动隐藏/铺满复验通过，已推送 GitHub Pages。**

**🟢 自适应布局完成并已上线：逻辑高度固定 720、宽度按设备横屏比例 960–1920 动态（`Scale.FIT` 宽高铺满无黑边）；844×390 手机、1024×768 平板、1280×800 桌面三档均经 CDP 实测通过；弹窗/选角/结算/暂停/替换/长按移除/再来一局/双指触控全部正常。已推送 GitHub Pages（自动部署）。**

- 文档 00–08 已同步自适应方案；PLAN 持续更新。
- F0 + M0–M3 已实现并通过 `npm run build`；M4/M5 剩余为真机手感/3 分钟耐久/数值调优。
- 历史修复：自动普攻压资源、资源不足反馈、满槽拾取锁、臭屁拖尾、瞄准 360° 自由落点、普攻免费+蓝条、生产调试口子、自适应布局。

## 进度总览

| 阶段 | 内容 | 进度 |
|---|---|---|
| 文档 | 00–08 职责文档 + PLAN | 10 / 10 ✅ |
| F0 | 工程基础与契约落地 | 7 / 7 ✅ |
| M0 | 项目骨架可跑 | 10 / 10 ✅ |
| M1 | 核心循环 | 9 / 9 ✅ |
| M2 | 技能系统 | 9 / 9 ✅（四种释放经 CDP 实测） |
| M3 | 道具与反应 | 10 / 10 ✅ |
| M4 | 内容与数值 | 3 / 7 ✅（Boss/上限已实测；调优待真机） |
| M5 | 打磨与交付 | 7 / 9 ✅（真机手感/耐久待做） |
| 合计（实现） | — | 55 / 61 ✅ + 6 🟡 |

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
| DOC-09 | 独立 QA 验收报告 | `docs/07-QA验收报告.md` | qa-agent + Lead | ✅ 已产出 |

---

## 1. F0 工程基础（Lead）

| ID | 功能 | 主要文件 | 负责人 | 状态 | 验收点 |
|---|---|---|---|---|---|
| F0-01 | 工程配置（依赖/TS/Vite/页面/CSS） | `package.json` `tsconfig.json` `vite.config.ts` `index.html` `src/styles.css` | Lead | ✅ | `npm install` 后 `npm run dev` 可打开 |
| F0-02 | 全局类型契约 | `src/types/index.ts` | Lead | ✅ | 与 `03` 第 1 节一致，tsc 通过 |
| F0-03 | 事件总线/存档/工具 | `src/utils/EventBus.ts` `Storage.ts` `MathUtils.ts` | Lead | ✅ | 类型安全，localStorage 失败静默 |
| F0-04 | 运行配置与 UI 布局常量 | `src/config.ts` | Lead | ✅ | GAME_CONFIG / UI_LAYOUT / COLORS 完整 |
| F0-05 | 全局数值 | `src/data/balance.ts` | Lead | ✅ | 与 `04.9` 一致 |
| F0-06 | 入口与场景注册 | `src/main.ts` | Lead | ✅ | 游戏启动、RotateHint 挂载 |
| F0-07 | 版本基线 | git 仓库 | Lead | ✅ | `git init` + 基线提交 |

## 2. M0 项目骨架（可跑）

| ID | 功能 | 主要文件 | 负责人 | 状态 | 验收点 |
|---|---|---|---|---|---|
| M0-01 | 纹理工厂 + Boot 场景 | `utils/TextureFactory.ts` `scenes/BootScene.ts` | scene-agent | ✅ | 全部纹理 key 生成，无缺失 |
| M0-02 | 主菜单 | `scenes/MenuScene.ts` | scene-agent | ✅ | 标题/开始/最佳分/全屏 |
| M0-03 | 选角场景 | `scenes/CharacterSelectScene.ts` | scene-agent | ✅ | 三卡可选并传 characterId |
| M0-04 | 地图/相机/玩家移动 | `scenes/GameScene.ts` `entities/Player.ts` | Lead + entity-agent | ✅ | 2400 地图、跟随、摇杆+键盘移动 |
| M0-05 | 虚拟摇杆 | `ui/Joystick.ts` `systems/InputSystem.ts` | ui-agent | ✅ | 死区 0.15、回中、pointerId 独占 |
| M0-06 | 自动普攻/刷怪/接触伤害 | `systems/CombatSystem.ts` `SpawnSystem.ts` | system-agent2 | ✅ | 自动索敌、敌人追击、受伤 i-frame |
| M0-07 | HUD 骨架 + 空技能栏 | `ui/HUD.ts` `ui/SkillBar.ts` `scenes/UIScene.ts` | ui-agent | ✅ | 血/资源/倒计时/击杀/暂停 |
| M0-08 | 结算场景骨架 | `scenes/GameOverScene.ts` | scene-agent | ✅ | 展示统计并重开 |
| M0-09 | 横屏提示 + 全屏 | `ui/RotateHint.ts` `styles.css` | ui-agent | ✅ | 竖屏遮罩、全屏按钮 |
| M0-10 | 首轮构建通过 | `dist/` | Lead | ✅ | `npm run build` 绿 |

## 3. M1 核心循环

| ID | 功能 | 主要文件 | 负责人 | 状态 | 验收点 |
|---|---|---|---|---|---|
| M1-01 | 三角色配置与普攻差异 | `data/characters.ts` `systems/CombatSystem.ts` | data-agent + system-agent2 | ✅ | 便便减速/尿柱穿透/屁雾区域 |
| M1-02 | 资源系统 | `entities/Player.ts` `systems/CombatSystem.ts` | entity-agent + Lead | ✅ | 消耗/延迟回复/不足停火；已修普攻压回复 |
| M1-03 | 经验/等级/自动加成 | `entities/Player.ts` `systems/DropSystem.ts` | entity-agent | ✅ | 10 级封顶、必掉经验球 |
| M1-04 | 5 怪物 + AI | `data/enemies.ts` `entities/Enemy.ts` | data-agent + entity-agent | ✅ | 冲刺/分裂/减速/Boss |
| M1-05 | 波次系统 | `data/waves.ts` `systems/SpawnSystem.ts` | system-agent2 | ✅ | 6 段波次、上限 80、150s Boss |
| M1-06 | 180s 计时与胜负 | `scenes/GameScene.ts` | Lead | ✅ | 死亡即时结束、存活胜利 |
| M1-07 | 打击反馈 | `scenes/GameScene.ts` `systems/CombatSystem.ts` | Lead + system-agent2 | ✅ | 飘字/闪白/震屏 |
| M1-08 | 计分/结算/最佳记录 | `systems/ScoreSystem.ts` `utils/Storage.ts` | system-agent2 + Lead | ✅ | 公式正确、刷新保留 |
| M1-09 | 暂停/重开/回菜单 | `ui/PauseMenu.ts` `scenes/UIScene.ts` | ui-agent | ✅ | 世界冻结、无状态残留 |

## 4. M2 技能系统

| ID | 功能 | 主要文件 | 负责人 | 状态 | 验收点 |
|---|---|---|---|---|---|
| M2-01 | 24 主动技能配置 | `data/skills.ts` | data-agent | ✅ | id/消耗/CD/tags/params 完整 |
| M2-02 | SkillSystem（4 槽/冷却/次数/资源/替换/移除） | `systems/SkillSystem.ts` | skill-agent | ✅ | 流程与 `03.4.10` 一致 |
| M2-03 | 技能栏 UI（4 主动槽） | `ui/SkillBar.ts` | ui-agent | ✅ | 冷却遮罩/次数/置灰 |
| M2-04 | 24 技能行为 | `data/skillBehaviors.ts` | skill-agent | ✅ | 每技能可见效果、不崩 |
| M2-05 | 满槽替换流程 | `scenes/GameScene.ts` `ui/ReplaceModal.ts` `scenes/UIScene.ts` | Lead + ui-agent | ✅ | 暂停/暗化/替换或丢弃/恢复（浏览器实测） |
| M2-06 | 长按移除资源技能 | `ui/SkillBar.ts` `scenes/UIScene.ts` | ui-agent | ✅ | 800ms 长按 + 二次确认（UI 逻辑测试） |
| M2-07 | 技能状态同步 | `scenes/GameScene.ts` `scenes/UIScene.ts` | Lead + ui-agent | ✅ | 10Hz HUD、冷却/次数正确 |
| M2-08 | 四种技能释放方式 | `data/skills.ts` `systems/SkillSystem.ts` `ui/SkillBar.ts` | skill-agent + ui-agent | ✅ | CDP 真实鼠标验证：targeted/tap/drag point/drag direction/hold 全部释放；拖回 36px 取消不扣费 |
| M2-09 | 瞄准指示器/蓄力条/取消 | `scenes/UIScene.ts` `ui/SkillBar.ts` | ui-agent | ✅ | UI 逻辑测试 78 项 + QA CDP 手势验证 |

## 5. M3 道具与反应

| ID | 功能 | 主要文件 | 负责人 | 状态 | 验收点 |
|---|---|---|---|---|---|
| M3-01 | 18 被动配置 | `data/items.ts` | data-agent | ✅ | 12 通用 + 6 限定 |
| M3-02 | 被动拾取/属性重算/6 格 | `systems/ItemSystem.ts` `entities/Player.ts` | skill-agent + entity-agent | ✅ | 满格转 +15 经验 |
| M3-03 | 被动图标 HUD | `ui/HUD.ts` | ui-agent | ✅ | 6 格、点击说明 |
| M3-04 | 4 道具技能配置 | `data/itemSkills.ts` | data-agent | ✅ | 次数/CD/标签完整 |
| M3-05 | 道具技能栏（2 槽） | `ui/ItemBar.ts` | ui-agent | ✅ | 与主动栏同一网格 |
| M3-06 | 4 道具技能行为 + 角色变体 | `data/itemSkillBehaviors.ts` | skill-agent | ✅ | 葫芦/打火机/电池/夹 |
| M3-07 | 标签状态系统 | `systems/StatusSystem.ts` | system-agent2 | ✅ | 7 标签、时长、毒伤 |
| M3-08 | 7 标签反应 | `data/reactions.ts` `systems/ReactionSystem.ts` | system-agent2 | ✅ | 组合触发、600ms 冷却 |
| M3-09 | 反应反馈 | `systems/ReactionSystem.ts` | system-agent2 | ✅ | 飘字/爆炸/眩晕可见 |
| M3-10 | 掉落系统（技能/被动/经验/资源） | `systems/DropSystem.ts` | system-agent2 | ✅ | 概率/权重/上限/满槽（浏览器实测满槽面板） |

## 6. M4 内容与数值

| ID | 功能 | 主要文件 | 负责人 | 状态 | 验收点 |
|---|---|---|---|---|---|
| M4-01 | 每角色 8 技能全量验证 | 全部技能文件 | skill-agent + QA | ✅ | 24/24 已注册，三职业 demo 各释放 6 技能无报错 |
| M4-02 | Boss 完整行为 | `entities/Enemy.ts` `data/enemies.ts` | entity-agent | ✅ | `?start=170&end=260&god=1&boss=1` 实测 Boss 刷新、90s 同屏无报错 |
| M4-03 | 精英怪 | `systems/SpawnSystem.ts` | system-agent2 | 🟡 | 代码已实现，待概率/视觉实测 |
| M4-04 | 掉落权重/构筑节奏 | `data/balance.ts` | Lead | 🟡 | 已实测可掉落与满槽；3 分钟构筑待调 |
| M4-05 | 数值首轮调优 | `data/*` | Lead | 🟡 | 已修资源回复；生存/输出待真机体感 |
| M4-06 | 对象池/上限验证 | 全系统 | QA + Lead | ✅ | `?fps=1` 实测同屏敌人 80 封顶、投射物/区域/掉落在上限内 |
| M4-07 | 三角色平衡 | `data/characters.ts` | Lead | 🟡 | 均可开局；强度待实测 |

## 7. M5 打磨与交付

| ID | 功能 | 主要文件 | 负责人 | 状态 | 验收点 |
|---|---|---|---|---|---|
| M5-01 | UI 视觉打磨 | `ui/**` | ui-agent | ✅ | 面板/动效/层级统一（浏览器观感通过） |
| M5-02 | 文案与提示 | `ui/**` `scenes/**` | ui-agent | ✅ | 中文文案完整 |
| M5-03 | 结算页完善 | `scenes/GameOverScene.ts` | scene-agent | ✅ | 新纪录/最佳/按钮完整（实测） |
| M5-04 | 手机仿真验收 | — | QA + Lead | ✅ | 844×390 横屏 FIT + CDP 触摸摇杆/技能通过；竖屏遮罩正确（真机手感待用户） |
| M5-05 | 性能优化 | 全系统 | Lead | 🟡 | headless FPS 145、敌人 80 封顶；真机 60fps/发热待测 |
| M5-06 | README | `README.md` | Lead | ✅ | 启动/构建/部署/调参/扩展/调试参数 |
| M5-07 | 部署产物 | `dist/` | Lead | ✅ | `npm run build` 通过，可静态托管 |
| M5-08 | 全量验收清单 | `docs/06.5` | QA | 🟡 | QA 已验 11 类；真机/Boss/反应视觉待补 |
| M5-09 | 反馈修复 | 按缺陷 | 对应 owner | ✅ | P1 资源不足反馈、P2 连环弹窗已修；P2 chunk 警告保留 |

---

## 8. 验收清单（镜像 `docs/06.5`）

- [x] 主流程无死路；竖屏遮罩已实现（真机待测）。
- [x] 三角色可玩且差异明显（浏览器实测）。
- [x] 180 秒胜负判定与结算正确（`?fast=1` 20 秒等价验证）。
- [x] 4+2+6 构筑、满槽替换正常；长按移除经 UI 逻辑测试。
- [ ] 7 反应可触发，被动生效（待 QA 逐项触发）。
- [ ] 手机横屏多点触控正常，不重叠（待真机/仿真）。
- [ ] 上限/复用/重开无残留（待 3 分钟耐久）。
- [x] `npm run build` 通过，dist 可部署。
- [x] localStorage 最佳记录持久化（实测 5,161 刷新保留）。
- [x] README 完整（含调试参数/部署说明）。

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
| 2026-12-06 | 六组交付：数据/实体/系统/技能/UI/场景 44 个源文件 | ✅ |
| 2026-12-06 | Lead 集成 GameScene，`tsc --noEmit` 与 `npm run build` 全绿 | ✅ |
| 2026-12-06 | 浏览器实测：菜单/选角/战斗/满槽替换/暂停/结算/最佳记录；三职业 demo 各释放 6 技能无报错 | ✅ |
| 2026-12-06 | 修复：普攻不再压住资源回复（滋尿保留停火回复）、臭屁回复 9/s、污渍遮挡、Vite watcher 临时文件崩溃；加 `?debug/?demo/?fast` 调试参数 | ✅ |
| 2026-12-07 | 独立 QA（qa-agent）：构建/主流程/三职业/四种释放/替换/暂停/重开/结算/存档/资源经济；无 P0，1 P1 + 2 P2 | ✅ |
| 2026-12-07 | 修复 P1（次数技能资源不足无反馈、消耗不显示）与 P2（满槽连环弹窗）；最终 build 绿 | ✅ |
| 2026-12-07 | 追加测试钩子（`start/end/god/boss/fps`），90s 高波次 + Boss 同屏实测：无报错/崩溃，滋尿 wet+火反应特效可见，FPS 145（headless）、敌人 80 封顶 | ✅ |
| 2026-12-07 | 手机仿真：844×390 横屏 FIT、CDP 触摸摇杆（+120px）与技能释放（3→2、CD 8.73、区域+1）、竖屏遮罩；截图归档 | ✅ |
| 2026-12-07 | 用户反馈修复：其他角色技能保底 10 杀 + 掉率 6% + 掉落漂移 300px；臭屁普攻改移动拖尾浓雾；相机硬跟随 + 瞄准以屏幕中心为原点 | ✅ |
| 2026-12-07 | 实测：滋尿 30s 可拾取技能/道具；臭屁触摸移动生成 6 团雾、玩家屏幕坐标 (641,360)、FPS 129 | ✅ |
| 2026-12-14 | 深度回归（CDP）：四模式/7 反应/上限/Boss 召唤/精英/长按移除确认/满被动/重开/结算再来一局/双指触控全部通过 | ✅ |
| 2026-12-14 | 修复生产调试口子：`?debug/god/start/fast` 等仅开发模式生效，生产不暴露 `window.__game`；dist 实测参数失效 | ✅ |
| 2026-12-14 | 用户反馈：打火机等地面技能改回按钮方向拖拽（360° 自由落点）；瞄准指示器跟随角色实际屏幕位置；释放瞬间相机对齐角色 | ✅ |
| 2026-12-15 | 资源机制改为“蓝条”：普攻完全免费、攻速固定；资源每秒自动回复，仅技能消耗；硬便/水刀改为 12% 概率触发 | ✅ |
| 2026-12-15 | 新增 `docs/08-三超人技能详解.md`（24 主动 + 4 道具 + 18 被动：数值/机制/触发/范围） | ✅ |
| 2026-12-15 | 实测普攻免费/蓝条回复：滋尿自动射击 8s 资源 100；设 50→1.5s 后 68；设 10 时技能全灰且释放失败；补满后释放扣至 75/CD 8.3 | ✅ |
| 2026-12-15 | 普攻定位重做：大便 0.9s/16 伤/减速35%；滋尿 0.12s/1.5 伤/无穿透；臭屁拖尾雾 2.2s 消散；实测 2.2s 76 伤 vs 1.6s 25 伤，雾 5 团→0 团 | ✅ |
| 2026-12-16 | 用户反馈手机横屏两侧大黑边、要求高度也自适应 → 逻辑高度 720 固定 + 逻辑宽度按设备比例 960–1920 动态；`UI_LAYOUT` 动态锚点；选角/暂停/替换/移除/结算整体居中适配 | ✅ |
| 2026-12-16 | CDP 实测：844×390（canvas 843.9×390、逻辑 1558×720）、4:3 1024×768（960×720）、桌面 1280×800（1152×720）；菜单/选角/战斗/双指/暂停/替换/长按移除/结算/再来一局全部通过；文档 00/02/05/07、README 同步 | ✅ |
| 2026-12-16 | 自适应版提交并推送，GitHub Pages 自动重建；线上 mobile 视口复验 | ✅ |
| 2026-12-16 | 真机反馈：已横屏仍卡“请横屏”。定位：旧遮罩仅靠 resize/orientationchange + innerWidth/innerHeight；且竖屏加载后旋转，Phaser canvas 不会自动重排（实测 displaySize 仍 390×180） | ✅ 已修复 |
| 2026-12-16 | 修复：`isPortrait` 以视口为主；多事件+多档延时+300ms 轮询；旋转/全屏后强制 `scale.refresh()`；CSS 横屏媒体查询兜底；新增“已横屏？点此进入”按钮。CDP：竖屏→横屏自动隐藏并铺满 844×390，转回竖屏恢复；按钮/误判/CSS 兜底均通过；截图 `rotate-*.png` | ✅ |
| 2026-12-16 | 真机修复版提交推送并复验线上（竖屏→横屏自动进入、手动按钮、画布铺满）；提醒用户强刷缓存。提交 `a74f0d4`，run `49784215138` 成功；线上新包 `index-V72ViGiA.js` | ✅ |
| 2026-12-16 | 体验加固：`index.html` 竖屏提示不再默认 `hidden`（无需等 JS 即显示，横屏由 CSS 媒体查询立即隐藏）；提交 `8a227c4`，run `49784945092` 成功；线上新包 `index-HEvtusqu.js`，CDP 复验竖屏提示/横屏自动铺满/进入战斗/转回竖屏恢复均通过 | ✅ |
| 2026-12-07 | 待真机：横屏触控/多点、3 分钟耐久 FPS/内存、精英与 7 反应逐项、数值调优 | 🟡 |

## 12. 问题与风险

| ID | 问题 | 影响 | 处理 | 状态 |
|---|---|---|---|---|
| R-01 | 文档审查未通过 / 要求变更 | 实现范围与契约需调整 | 已确认 D07 修改，其余默认 | ✅ 已解决 |
| R-02 | 并行实现接口漂移 | 集成返工 | 契约冻结 + Lead 集成修复，build 0 error | ✅ 已解决 |
| R-03 | 手机真机不可用（本会话） | 真机验证缺失 | 浏览器实测已做；真机反馈“横屏仍卡请横屏”已修复并上线，待用户真机复测 | ⚠️ 待复测 |
| R-04 | 无部署账号 | 无法给链接 | 已用 GitHub 账号 `L-Yun-H` 建仓并开启 Pages（自动部署），在线可玩：https://l-yun-h.github.io/renyousanji/ | ✅ 已解决 |
| R-05 | 首轮数值不理想 | 手感/难度偏差 | 已修资源经济；QA 后集中调 `data/*` | ⚠️ |
| R-06 | 多人并行导致文件冲突 | 覆盖丢失 | 文件所有权 + 分工完成，无越界 | ✅ 已解决 |
| R-07 | Vite watcher 被原子写临时目录崩溃 | dev server 退出 | `vite.config.ts` 忽略 `*.tmpdir/*.tmp` | ✅ 已解决 |
| R-08 | 首个子智能体跑题（系统组） | 该组未产出 | 重派 system-agent2 完成 | ✅ 已解决 |

## 13. 下一步

1. **真机复测**：手机横屏触控（摇杆 + 拖拽/蓄力 + 多点）、竖屏提示、不同机型（20:9/19.5:9/16:9）铺满与刘海安全区；把线上链接发给朋友试玩。
2. **数值调优**（按真机体感）：`data/balance.ts`、`data/skills.ts`、`data/characters.ts`。
3. **可选 v1.1**：WebAudio 合成音效、`env(safe-area-inset-*)` 刘海偏移、PvP/排行（需后端）。

## 14. QA 缺陷闭环

| 编号 | 级别 | 现象 | 处理 | 状态 |
|---|---|---|---|---|
| QA-01 | P1 | 次数型技能资源不足时静默失败、按钮不置灰、不显示资源消耗 | `SkillSlotView/ItemSkillSlotView` 增加 `resourceCost/hpCost`；SkillSystem 填充实际消耗；SkillBar 用其置灰 + 抖动，按钮显示 `×3/20` | ✅ 已修复 |
| QA-02 | P2 | 多个技能掉落连续拾取时替换面板连环弹 | GameScene 增加 `pickupLockUntil`（0.8s），DropSystem 在锁定期跳过技能类拾取 | ✅ 已修复 |
| QA-03 | P2 | 构建 chunk 1.62MB（gzip 385kB）超 500kB 警告 | Phaser 单包体积；不阻塞。可后续 `manualChunks` 或提高警告阈值 | ⚠️ 接受 |
| QA-04 | 未覆盖 | 真机触控/多点、3 分钟耐久、Boss/反应视觉、150s 实战 | 代码审查已确认；需真机复测 | 🟡 待用户 |
| QA-05 | 未覆盖 | 300 经验/移动端节流下场景切换 800ms 延时 | 桌面实测正常；真机复测 | 🟡 待用户 |
| QA-06 | P0 | 真机已横屏仍卡“请横屏游玩” | 多信号判定 + 多事件/轮询 + 强制 `Scale.refresh()` + CSS 横屏兜底 + 手动进入按钮；CDP 复验通过 | ✅ 已修复 |
