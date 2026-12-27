# W31 · 全屏直接三维建造

基线：`b36da25ea709475c5f0ba532966e0fb8bdb76b58`。用户要求：不是弹窗式平面编辑器，而是在整个 Space 中通过三维地块直接拖建和装修，工具贴边，PC/手机均可操作，退出返回原地图。

## 调用链与边界

- 原入口仍由 `WorkshopEntry`、`canBuildHere` 控制主人权限和地图可用性，业务权限未放宽。
- `Workshop` 通过 React Portal 将独立全屏 `main` 挂到 body，保留原场景和原 `buildingOpen` 暂停标志；背景设为 inert，退出恢复其原交互和焦点。取消、地图切换和未保存退出确认保留。
- `BuildSurface` 使用当前 WorldSession 草稿经 `prepareParcel`、`buildScene` 生成真实 Three.js 地块，不要求未完成草稿已经可居住。仅编辑当前“小院”蓝图，不会直接破坏/修改既有固定 GLB 办公室或海岛地图。
- PC 左侧工具、手机安全区底部工具。画布 viewport 100%；相机根据工具区域取景、滚轮/两指缩放、右拖/两指旋转、两指平移，镜头模式可单指操作。默认直接三维，二维平面图是主动选择的高级工具，原导入/归档/群组/楼层/楼梯/生活交互入口保留。
- `buildRoom` 将矩形地块扩建成原子结构命令：新房自动保留共有墙、避免重叠，给第一间外墙或新共墙开门；旧墙 ID 和原门窗保留，拓扑/草稿/真正入住导航仍按原验证器。单次松开是单个 undo 历史项。家具沿用既有 placement/fits、移动与旋转命令；地板墙色走现有整层材料字段。
- 活动预览不写入蓝图，正常指针释放才提交；双指、取消、失去捕获均不能变成落位。实测某些触摸拖建后浏览器有 pointerdown/up、touchstart/end 却没有兼容 click，工具出现看得见点不动。短且静止的工具触摸先等浏览器普通 click，75ms 无 click 才补激活；滚动/拖动不补、迟到兼容 click 去重。只影响建造工具（不改变在线商店面板或服务端）。
- 只在输入、画布大小或蓝图修订变化时请求绘制，DPR≤1.5，不加额外动画常驻循环；模型、纹理、预览材质、renderer 在离开该画布时释放。正式宿主中已有世界的 GPU 占用/实际设备性能仍必须专门测量；云软件 GPU 功能测试不是实体硬件 FPS 门槛通过。

## 回归 ID 与可执行入口

| ID | 原失败/门槛 | 自动化 |
|---|---|---|
| WORLD-UI-001 | 原版 `showModal()`、dialog[open] = 1，限宽920px/94dvh。新建造模式不得存在打开的 dialog/backdrop；3D canvas (0,0) 等于实际 viewport；原场景 DOM 不卸载、背景 inert、返回恢复。 | `tests/world/fullscreen-browser.cjs`，Chromium PC1366×768、touch390×844，真实截图；可指定 `Y2_FULLSCREEN_BASELINE=b36da25` 复现旧失败。 |
| WORLD-BUILD-001 | 新手直接拖两房、保持原墙、只有一条共墙且门真正可走；重叠/越界拒绝不污染历史。 | `tests/world/fullscreen-room.test.mjs`、真实3D浏览器测试；原 room/partition/storey/seat 套件保留。 |
| WORLD-UI-002 | 拖建后真实触摸工具短点必须生效；双指捏合、touchcancel、滚轮不能变成编辑；单次撤销/重做一次修订且静置无连续渲染。 | 新 fullscreen 浏览器 PC/触控；保留 `Y2_BUILD_ONLY=1 node tests/world/workshop-browser.cjs` 历史平面拖动/取消/墙吸附/家具碰撞/旋转/复制/连续摆放/键盘。旧高级平面图由测试主动选入而不是改变默认体验。 |

## 实验范围与复验

2026-12-27，隔离云环境 Chromium 158 Software WebGL（SwiftShader）：
- 实际原版红：`construction must not use a popup dialog`，dialog count 1 != 0，exit 1。
- 最终双端真实路径 exit 0：两个面积合计18㎡房间、共墙/门、移动与旋转椅子、开窗、本地盆栽、地板材质、undo/redo、缩放+取消误触、进入已有第一人称漫游并返回、切2D并返回、确认退出和地图切换。每端10次编辑修订；静置350ms前后 renderer.render 计数不增加；场景24 draw calls；无JS异常或外部资源请求。截取拖建、两房、手动放大、漫游的真实运行画面。MCP 会议与派发是未修改的 main 上的隔离夹具，不涉及真实员工通信。
- 新入口回归使用实际生产组件与测试宿主，不冒充正式 Muse；官方私有 SDK 的字段宏在隔离浏览器中用已生成的本地 UI 字段形状夹具。商店不打开、不搜索、不填 key、不运行业务测试。明确排除混合含商店的 world-actions.test 和 poly-store.test。禁止把两组功能结果写成模型商店通过。

执行示例（已有React/Three、esbuild/playwright测试依赖，Chrome可用时）：

```sh
CHROME=/path/to/chromium node tests/world/fullscreen-browser.cjs
CHROME=/path/to/chromium Y2_BUILD_ONLY=1 node tests/world/workshop-browser.cjs
CHROME=/path/to/chromium Y2_WORLDS_ONLY=1 node tests/world/workshop-browser.cjs
```

正式 SDK 编译、真实 Space 整体页面、实体机 GPU/内存、长建造压力、不同物理触屏系统及宿主地图实际恢复效果仍需安静隔离构建并验收。当前三维全屏版并非整个固定办公室可拆墙建筑或完整模拟人生引擎；现有高级楼层/生活模式入口仍可切换，整层材质更改不是独立每房材质；不更改数据库、真实AI/会议/派发或任何模型商店逻辑。

## 2026-12-27 主人决定：砍界面，留引擎

全屏建造界面未达到主人要求。已从场景移除建造入口与工坊挂载（地图菜单不再有「自由建造 · 试验」），建造引擎（domain/editor/runtime、蓝图、家具目录）保留。以后建造作为**扩建功能**直接在现有地图上扩建，不再做独立地块/独立界面。回归：`tests/building-ui-removed.test.ts`。
