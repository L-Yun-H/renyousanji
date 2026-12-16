# 《人有三急》

一局 3 分钟、手机横屏、自动普攻 + 手动技能的恶搞肉鸽生存小游戏。三角色：大便超人 / 滋尿超人 / 臭屁超人。

> **在线试玩（手机/电脑均可）**：<https://l-yun-h.github.io/renyousanji/>
> 仓库：<https://github.com/L-Yun-H/renyousanji>
> 推送 `main` 后由 GitHub Actions 自动构建并部署 GitHub Pages。

- 引擎：Phaser 3 + TypeScript + Vite
- 平台：手机浏览器横屏优先（iOS Safari 15+ / Android Chrome 100+），PC 浏览器可调试
- **自适应布局**：逻辑高度固定 720，逻辑宽度按设备横屏比例在 960–1920 间动态计算（16:9→1280、20:9→约1600、4:3→960），`Scale.FIT` 后宽高同时铺满视口、无黑边；弹窗/选角/结算自动居中
- 单局：180 秒，存活到倒计时结束即胜利，死亡立即结束
- 无后端：纯静态站点，localStorage 保存最佳记录

## 快速开始

```bash
npm install
npm run dev       # 本地开发，默认 http://localhost:5173
npm run build     # tsc --noEmit && vite build → dist/
npm run preview   # 本地预览 dist/
```

要求 Node 18+。

### 调试参数（仅 `npm run dev` 开发模式生效，生产构建会忽略）

- `?debug=1`：预置四种释放方式各 1 个主动技能 + 2 个道具技能 + 6 个被动，便于验收。
- `?demo=1`：按时间自动释放技能，并关闭掉落（避免满槽弹窗打断）。
- `?fast=1`：单局时长缩短为 20 秒，便于测试结算/重开。
- `?res=N`：开局资源设为 N（如 `?debug=1&res=5`），便于验证资源不足置灰。
- 耐久/Boss 测试（QA）：`?debug=1&demo=1&start=170&end=260&god=1&boss=1` —— 从 170s 开始、到 260s 结束、玩家无敌、立即刷 Boss；用于快速验证 150s 后波次与 Boss。
- `?fps=1`：底部显示 `FPS / 敌人 / 投射物 / 区域 / 掉落` 计数（性能与上限验收）。
- 可组合，例如：`http://localhost:5173/?debug=1&demo=1&fast=1`。

## 玩法与操作

- **移动**：左下虚拟摇杆（PC：WASD / 方向键）。
- **普攻**：自动索敌、自动释放，不占技能槽、不消耗资源，攻速固定。
- **资源（蓝条）**：只供技能消耗，每秒自动回复；不足时技能按钮变灰、消耗数字标红。
- **技能**：4 个主动槽 + 2 个道具技能槽，按技能配置有四种释放方式：
  - **指向性**：点击（松手）自动锁定射程内最近敌人；无目标不释放、不扣费。
  - **拖拽**：按住按钮拖出方向或落点，松手释放；拖回按钮中心 = 取消。
  - 地面类技能（打火机/陨石/水洼等）可在角色周围 360°、射程内自由选点，距离由拖动距离控制。
  - **点击**：点击直接释放（朝当前朝向或自身）。
  - **长按蓄力**：按住蓄力（0–1），松手释放；伤害/范围随蓄力提升。
- **取消**：拖拽/蓄力时拖回按钮中心 36px 内松手，不扣费、不进 CD。
- **长按移除**：仅资源型技能，按住 800ms 弹出移除确认。
- **手机横屏**：竖屏显示“请横屏游玩”，旋转到横屏后遮罩自动消失、画布自动重排铺满；个别内置浏览器若仍拦截，点遮罩上的“已横屏？点此进入”即可继续。
- **暂停/全屏**：右上角按钮；切后台自动暂停。
- **被动**：最多 6 格，满格再拾取转 +15 经验。
- **满槽拾取**：世界暂停 + 暗化 + 替换面板，选择槽位替换或丢弃新技能。

### 三角色

| 角色 | 资源 | 普攻 | 定位 |
|---|---|---|---|
| 大便超人 | 便意 | **丢便便**：0.9s/发、16 伤、命中减速 35% + 污渍；12% 硬便（32 伤 + 定身） | 慢速高单发、控场、铺地 |
| 滋尿超人 | 水量 | **对最近敌人撒尿**：0.12s/发、1.5 伤、无穿透；12% 大水刀（3.75 伤 + 穿透 3） | 高频低单发、远程、导电 |
| 臭屁超人 | 屁量 | **移动拖尾浓雾**：走过留雾，2.2s 消散；雾内每 0.5s 2 范围伤害 + 减速 15% | 走位铺雾、范围压制、沼气爆发 |

### 标签反应

`sticky / wet / stinky / flammable / fire / electric / explosive` 两两组合触发 7 种反应：爆炸、电击、蒸汽、干硬、沼气爆炸、稀释、沼气淤泥。

## 部署（静态托管）

`npm run build` 后把 `dist/` 上传即可，`vite.config.ts` 已设置 `base: './'`，可部署到：

- **Vercel**：Import 项目 → Build Command `npm run build` → Output Directory `dist`
- **Netlify**：Build Command `npm run build` → Publish directory `dist`
- **GitHub Pages**：把 `dist/` 推到 `gh-pages` 分支（或用 Actions），无需改 base

> 本仓库只提供可部署产物与说明；真实发布需你自己的平台账号。

## 目录结构

```text
src/
  main.ts              # 入口：注册场景、挂载横屏提示
  config.ts            # Phaser 配置 + UI 布局 + 输入常量
  types/index.ts       # 全局类型契约
  data/                # 角色/技能/行为/道具/反应/怪物/波次/数值
  entities/            # Player/Enemy/Projectile/AreaEffect/Pickup
  systems/             # 输入/刷怪/战斗/技能/道具/反应/状态/掉落/排序/计分
  scenes/              # Boot/Menu/CharacterSelect/Game/UIScene/GameOver
  ui/                  # 摇杆/技能栏/道具栏/HUD/替换/暂停/横屏提示
  utils/               # 事件总线/存档/数学/纹理工厂
docs/                  # 职责拆分文档（00–06）
PLAN.md                # 功能清单 + 进度
```

## 调数值

| 想调什么 | 位置 |
|---|---|
| 单局时长/等级/掉落/计分/上限 | `src/data/balance.ts` |
| 三角色普攻/资源/移速 | `src/data/characters.ts` |
| 24 主动技能（含释放方式/range/params） | `src/data/skills.ts` + `src/data/skillBehaviors.ts` |
| 4 道具技能 | `src/data/itemSkills.ts` + `src/data/itemSkillBehaviors.ts` |
| 18 被动 | `src/data/items.ts` |
| 7 标签反应 | `src/data/reactions.ts` + `TAG_DURATION` |
| 怪物/精英/Boss | `src/data/enemies.ts` |
| 波次节奏 | `src/data/waves.ts` |
| UI 坐标/字号/颜色 | `src/config.ts`（`UI_LAYOUT`/`COLORS`）+ `src/ui/**` |

## 已知范围与限制（v1）

- 无 PVP/联机/账号/云存档/排行榜后端；无内购/广告/多语言。
- 美术全部为代码几何图形；无外部音效/BGM。
- 障碍物仅视觉、无碰撞；敌人无需绕障。
- 横屏提示为 DOM 遮罩；游戏内 UI 全部为 Phaser 对象。遮罩含多信号检测、300ms 轮询、纯 CSS 横屏兜底与手动进入按钮；旋转/全屏后强制 `Scale.refresh()` 重排画布。
- 内部高度固定 720 渲染，逻辑宽度按设备比例自适应（960–1920）；不按 devicePixelRatio 放大画布（性能优先）。
- 真机兼容性以浏览器仿真 + 需求方真机复测为准；若手机仍显示旧版页面，请强制刷新（GitHub Pages 的 `index.html` 可能有缓存）。

## 后续扩展点

1. 联机/PVP：GameScene 逻辑与渲染分离，可把 tick 状态序列化后走 WebSocket 房间；但当前无网络层，需新增服务端。
2. 新角色/技能：加 `CharacterId` + `data/` 配置 + 行为注册表即可。
3. 真等距/更多地图：替换 TileSprite 与坐标映射，保留实体/系统。
4. 音效：WebAudio 合成提示音（无外部资源约束下可行）。
5. 局外成长/排行：需后端账号体系，超出 v1 范围。
6. 手机真机适配：读取 `env(safe-area-inset-*)` 做刘海安全区偏移。

## 文档

- `docs/00` 需求基线与关键决策
- `docs/01` 产品与玩法
- `docs/02` 技术架构
- `docs/03` 接口契约
- `docs/04` 数据配置
- `docs/05` 移动端与 UI
- `docs/06` 里程碑分工与验收
- `docs/07` 独立 QA 验收报告
- `docs/08` 三超人技能详解（数值/机制/触发条件/范围）
- `PLAN.md` 进度

## 验收截图

- `docs/screenshots/mobile-adaptive-menu.png`：手机 844×390 横屏首页（铺满无黑边）
- `docs/screenshots/mobile-adaptive-select.png`：手机横屏选角（三卡居中）
- `docs/screenshots/mobile-adaptive-game.png`：手机横屏战斗（HUD/摇杆/技能栏随宽度自适应）
- `docs/screenshots/mobile-adaptive-pause.png`：手机横屏暂停面板（居中）
- `docs/screenshots/mobile-adaptive-replace.png`：满槽替换面板（宽屏居中）
- `docs/screenshots/mobile-adaptive-gameover.png`：手机横屏结算（居中）
- `docs/screenshots/mobile-adaptive-4x3-select.png`：4:3 平板 1024×768 选角
- `docs/screenshots/mobile-portrait-hint.png`：竖屏提示遮罩
- `docs/screenshots/rotate-portrait-button.png`：竖屏提示 + “已横屏？点此进入”手动兜底按钮
- `docs/screenshots/rotate-landscape-auto.png`：竖屏加载后旋转到 844×390，自动隐藏遮罩并铺满
- `docs/screenshots/aim-indicator-drag2.png`：拖拽瞄准指示器（角色为圆心、左上落点）

## License

仅供朋友间免费游玩，无商业用途。
