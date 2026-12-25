# Y2-NAV-006 角色互穿/相遇停顿回归

这是可单独运行的真实 OfficeScene WebGL 浏览器隔离验收，不使用生产数据、实际 Muse SDK 或 AI。观察器只存在于测试构建：采集坐标、渲染帧、实际命中与固定步；不改真实碰撞、地图、导航、座位或角色。固定相机仅用于选择真实屏幕像素。交叉、地面点击、摇杆和对话由 Chromium 原生输入触发。旧的相遇预设不允许出现在自然行走；点击人物后测试回调故意拒绝，既不发真实 AI 请求也不冒充真实回复。

## 运行
1. 从期望产品提交建立干净的隔离工作树（不要使用生产 Muse 工作区）。记录 `git rev-parse HEAD`。
2. 在此测试目录安装 package.json 的独立审计依赖（或链接同版本审计 node_modules；不修改产品依赖），提供 Playwright 支持的 Chromium。没有私有 Muse SDK 时使用脚本自带的明确隔离 fields stub，不绕过正式构建。
3. 在产品工作树执行已有生成器 `node scripts/generate-compiled-delivery.mjs`，仅生成忽略的懒加载资源；不要执行正式 Muse build，也不要读 app.db。
4. 在此目录运行：

~~~sh
export PRODUCT=/absolute/path/to/isolated/checkout
export PRODUCT_SHA=$(git -C "$PRODUCT" rev-parse HEAD)
export AUDIT_OUT=out-candidate
node build.mjs "$PRODUCT"
# 无真实非loopback IPv4时使用显式的隔离 DevTools HTTPS route。
# 真实 WebGL、PC鼠标和触摸事件仍由Chromium执行，不代表实体机或正式Muse。
export FREE_LOCAL=1
DEVICE=desktop EXPECT=candidate node crossing-browser.mjs
DEVICE=mobile EXPECT=candidate node crossing-browser.mjs
~~~

CASE 可定向选择 click/stick/same-point/solid-wall/stairs/dialogue；REPORT_SUFFIX 让原红与定向证据分别保存。仅在确切旧 main 2dd518c4e1720ba4e300eda50ed18ae644afbc08 上使用 EXPECT=baseline（同条件复现旧碰撞门槛/自动反应）。脚本用固定合法存档和隔离 SDK 响应，禁止把旧红为新版放宽门槛。

另外运行新纯规则用例：`bun test tests/station-occupancy.test.ts`（在产品工作树执行）。真实原生摇杆撞咖啡吧实体负例要求 x 不越过1.381m（实体起点1.57m，角色半径0.20m），而不是仅证明角色能互穿。实际椅占用、普通/高椅出入、咖啡领取/300秒期限、墙家具/楼板楼梯、锁定和解锁相机、真实NPC连续180秒及忙/会议/减少动画状态等历史用例仍要独立回归。不能用此测试替代真实本人回执/正式 Muse 或真实实体手机验收。

原始验收：baseline 2dd518c4、产品 8122bbc67f2a22067635cd74acde8f978f724592 的同条件真实双端交叉。真实测试判据：交叉需同层顺序翻转、实际重叠<0.25m、主人推进>3m/NPC>1.25m、零阻塞、每采样位移<0.75m、无自动反应/调用；上/下楼保留原踏面0.19m与x安全边界；真实保存与同profile重开四角同点。显式点击对话必须对应NPC本人ID且未发送不调用，模拟拒绝原错误可见，关闭不重复。出错保留 JSON/截图/日志并停止合并。测试脚本固定 SHA 及每轮产品 pin 实际记录在输出。

### Y2-NAV-007 反向楼梯（新增同一实际踏面测试）

`CASE=stairs-reverse DEVICE=desktop EXPECT=candidate node crossing-browser.mjs` 和 mobile。用合法中间踏面存档，桌面原生 W/S 键、手机同根手指不抬起切换摇杆上下，上→反向下→再反向上。每条实际已接受移动固定步的世界 yaw 和视觉 yaw 都必须朝对应楼梯轴向，禁止倒走与横向穿模；真实高度仍为0.19m踏面、原横向栏杆边界、最大单步0.15m；松手停且 Idle，镜头 yaw/elevation/手动缩放未变。旧产品同一门槛可复现红，不用 EXPECT=baseline 接受坏结果。

首次原主线真实PC测试原生W/S倒走16/16、松手位置静止但为正常会议Wave（原fixture attentionCount=1）；mobile倒走16/16、松手Idle。后来仅给反向场景attentionCount=0，并实际等待4.2秒迎宾结束后校验空闲状态，让Idle断言前提真实成立；其它场景、原始红报告和方向/碰撞阈值不变。

额外：`STAIR_UNLOCKED=1 REPORT_SUFFIX=manual CASE=stairs-reverse ...` 原生点击解锁，人物反向移动期间世界相机位置、旋转和FOV必须完全冻结；默认锁定亦维持yaw/pitch/zoom。`CASE=flat-reverse ...` 使用真实空闲开放中心走道验证PC/手机普通地面反转朝向最终正确、单帧实际转角<0.95rad和平滑合理位移，保证楼梯轴向直接转身不会伤及平地。
