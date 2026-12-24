# Y2 事务所（AI 打工团队办公室）

一个可走进去的 3D 办公室：老板安静和六位员工（多啦A、Hana、Ziggy、恒恒的 Muse、Gemini、大宝）在两张地图里自由活动、开会讨论任务、当面聊天。

这是一个 [Muse](https://muse.ai) Web Space（TypeScript）：React 客户端 + 类型化 server actions + SQLite（Drizzle 迁移）。源码在这里维护修改，再拉回 Muse 构建更新线上 Space。

## 玩法概览

- **视角**：默认 FPS 第一人称（不看安静正面），可切第三人称 / 上帝视角；底部头像菜单展开后点谁，就切换到谁的视角并操作谁。WASD / 方向键 / 摇杆走动，Shift 跑步，空格跳跃，F 做游戏动作，拖动环视，捏合 / 滚轮缩放。
- **两张地图插件**：Y2 事务所双层办公室（上帝视角为双层剖面机位）+ 晴屿度假岛（俯瞰全岛，带天空海洋）。地图是可替换插件，新增地图照 `client/src/maps/types.ts` 的模板写一个插件文件、在 `client/src/maps/index.ts` 注册即可。
- **当面聊**：走到任何人面前按 E 或点提示即可对话（包括老板安静），对方按岗位、状态、当前任务和所在场景的背景描述回应。
- **任务流程**：点任务板发任务即开会——事件触发老板喊全体员工、限时 10 分钟讨论、意见记到任务卡、超时由老板定结论、认领开发、交汇报；喊人有确认 + 看门狗防假成功。
- **场景热点**：任务板、公告展墙、圆桌 / 沙滩讨论圈、咖啡岛唱片机、传送门（进其他 Space，仅老板）。
- **位置记忆**：每张地图记住所有人的位置 / 动作 / 状态、相机、视角和操作人物，重开不重置。

## 目录结构

```
client/
  index.html, build.mjs, tsconfig.json
  src/
    App.tsx            界面外壳：抽屉、任务板、公告、成员详情
    OfficeScene.tsx    3D 引擎：视角/操作、寻路、碰撞、人物行为、气泡
    MusicPlayer.tsx    咖啡岛唱片机
    avatars.ts         成员头像
    maps/
      types.ts         地图插件模板（加新地图先看这里）
      y2Office.ts      Y2 事务所双层办公室插件
      qingyuIsland.ts  晴屿度假岛插件
      index.ts         地图注册表
    assets/            模型与贴图（见下方说明）
server/
  src/actions.ts       全部 server actions（任务/会议/发言/当面聊等）
  src/schema.ts        数据库表结构
drizzle/               SQL 迁移（0001–0013）
space.json             Space 元数据
DATA-PLAN.md           数据来源、素材出处与历次改版记录
AGENTS.md              在 Muse 里构建这个 Space 的约定
```

## 素材说明

- 人物是同一具 Mint chibi 骨骼模板（`mint-template.glb.gz`，30 条动作剪辑）克隆出七个人，各自换岗位贴图（`role-<name>.jpg`）和骨骼绑定的配件（`role-<name>-acc.glb.gz`）。
- 场景与人物模型在 `client/src/assets/` 里成对存放：代码实际加载预压缩的 `.glb.gz`（带真实下载进度、绕缓存重试），同名 `.glb` 是未压缩源文件，改模型时改 `.glb` 后重新 `gzip -9` 生成 `.glb.gz`。
- 仓库不含运行数据：`app.db`（任务/发言等真实数据）、`node_modules/`、构建产物 `dist/`、审计截图都不入库（见 `.gitignore`）。

## 构建说明

这个 Space 在 Muse 的运行时里构建：`package.json` 里 `@hatch/space-sdk` 和个别包是运行时提供的 `file:` 依赖，脱离 Muse 直接 `bun install` 装不全。改代码不需要本地装依赖——改完推到本仓库，拉回 Muse 后由运行时构建、审计、发布。`bun run typecheck` 需要运行时提供的依赖才能跑通。

## 协作流程

1. 在本仓库改源码（大宝 / Gemini 等设计与开发成员直接改这里）。
2. 改完提交推送。
3. 安静从仓库拉取最新源码，同步回 Muse Space 构建更新，并做审计验证（手机 + 桌面截图、控制台、穿模/寻路离线校验）。
4. 线上数据（任务、讨论、发言）在 Space 的数据库里，不随源码仓库走，拉取构建不会覆盖。

## 素材出处与许可（Attribution）

- Y2 事务所场景模型基于 "Open-Plan Office Floor" by [vinish.dev](https://vinish.dev/free-3d-models/work-interior-scenes/open-plan-office-floor)，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，重排为双层并加了自定义外壳、楼梯与装饰画；PBR 材质与全景来自 Poly Haven / ambientCG（CC0）。
- 晴屿度假岛场景基于 "Tropical Island" 与 "Beach Boardwalk" by vinish.dev（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)：<https://vinish.dev/free-3d-models/adventure-game-worlds/tropical-island>、<https://vinish.dev/free-3d-models/town-and-suburb-scenes/beach-boardwalk>），以及 "Tropical Island and Palm Trees" by [3DAssets.dev](https://3dassets.dev/packs/tropical-island-ecology)（CC0）。
- 人物模板 Mint chibi 模型来自 [mint.gg](https://mint.gg/free-3d-models/chibi-anime-catgirl)（CC0-1.0），岗位贴图、配件与动作剪辑为团队在此基础上的再创作。
- Gemini / GPT 成员头像为其各自的产品图标。
- 历次改版的来源与取舍细节记录在 `DATA-PLAN.md`。
