# 07　W0–W1 架构实现与云端复测

[开发清单](06-delivery.md) · [方案入口](../README.md)

2026-12-26，基线 00fa6adb。独立分支 feat/world-architecture-w0-w1。W0 [3f53863](https://github.com/dompling/y2-office/commit/3f53863c2386ca14e166984dfab16c31e23b7100)，W1 [f57ebc5](https://github.com/dompling/y2-office/commit/f57ebc551cdcf5098bc4e7e4bf9cf5e6a8b7dc93)。当前阶段为云端 CPU 验证，未发布 Space。

## 本轮实现

| 边界 | 代码与用途 |
|---|---|
| 现有场景 | [OfficeScene](../../client/src/OfficeScene.tsx) 继续管理画面、相机、输入和角色。场景初始化调用独立的碰撞与分配模块，原 A* 和楼梯行走逻辑保留。 |
| 导航输入 | [navigation](../../client/src/world/runtime/navigation.ts) 只依赖边界、障碍和通行规则。空地不需要绑定办公室 GLB、员工和任务区。 |
| 固定站位 | [legacyStations](../../client/src/world/runtime/legacyStations.ts) 保留旧图分配顺序、老板优先级及仅玩家可用的站位。 |
| 文档 | [blueprint](../../client/src/world/domain/blueprint.ts) 提供空地和 v1 解析；[draft](../../client/src/world/domain/draft.ts) 提供批量编辑、版本冲突、复制、撤销和重做。一次失败不提交部分更改。 |
| 编译 | [compile](../../client/src/world/domain/compile.ts) 将毫米坐标变成米制墙段、开口、家具包围盒和坐点。按楼层高度排序，保留稳定 ID。 |
| 预览 | [parcel](../../client/src/world/runtime/parcel.ts) 将灰盒接入同一碰撞模块；[session](../../client/src/world/runtime/session.ts) 按世界及地块隔离修订，只接纳最新预览。 |

运行时没有创建新菜单。只有调用方显式传入 enabled 为 true 才准备候选地块，现有四图没有自动开启新世界模式。预览候选的 commit 只切换内存数据，正式渲染接入时必须先试绘和检查通行；被拒绝的候选资源由渲染端释放。关闭会话不写入旧存档。

### 参考源码与取舍

- [Pascal 的场景文档](https://github.com/pascalorg/editor/blob/main/packages/core/src/document/scene-document.ts) 与 [开口操作图](https://github.com/pascalorg/editor/blob/main/packages/core/src/document/operation-graph.ts) 提供了版本冲突和宿主墙约束的设计参考。Y2 首版按地块保存内存修订，每批完整校验，旧预览不能覆盖新结果。
- [openPlan3D 类型定义](https://github.com/laanlabs/openPlan3D/blob/main/src/lib/models/types.ts) 与 [家具旋转测试](https://github.com/laanlabs/openPlan3D/blob/main/test-furniture-rotation.ts) 用于对照楼层、墙引用和旋转关系。Y2 同步变换人物进入点，并在输出时转换米与弧度。
- [Three.js House Builder 存档解析](https://github.com/zane-solver/threejs-house-builder/blob/main/components/room-organizer/lib/schema.ts) 用于参考独立的文档入口。Y2 对未知版本拒绝写入，不猜测旧数据含义。以上为独立实现，没有引入这些项目的运行时依赖。Morti 的参数化柜体留在 W3。

## 复测方法

从仓库根目录运行。环境为 Node 24.24.0、Three.js r161，使用已有 Three.js 依赖和受版本控制的办公室资源。Node 的类型转换仅用于运行测试，不是类型检查。

```sh
node --experimental-transform-types --test tests/world/*.test.mjs tests/studio-layout.test.mjs tests/dispatch-policy.test.mjs
sha256sum client/src/assets/y2-office.glb.gz
```

办公室压缩模型 SHA-256 为 `9ecb9558ac05736715e0370b42473df5f849f8e57899464821ab7334158287e8`。

| 检查 | 结果 | 可复查范围 |
|---|---|---|
| 原有测试 | 14/14 | [派发策略](../../tests/dispatch-policy.test.mjs)和[森间几何](../../tests/studio-layout.test.mjs)，包含读取原始 GLB、跳过纹理解码的射线测试 |
| W0 | 10/10 | [四图对照](../../tests/world/legacy.test.mjs)，资产 URL 由测试钩子替代。覆盖地图选择读写、碰撞、站位、过期切图及资源租约；不含真实相机或 GPU |
| W1 | 20/20 | [领域测试](../../tests/world/domain.test.mjs)，空地、书房、非法输入、批量命令、角度与坐标、门窗、跨层、世界隔离和过期候选 |
| 总计 | 44/44 | 无跳过。另对 12 个变更源码及测试文件做语法解析 |

拆分前从 00fa6adb 的 OfficeScene.free 获取布尔结果摘要。每层取 101 × 101 个点，比较默认角色半径、导航半径和 0.45 米查询，并在每个矩形中心附近取 4 个座位豁免边界样本。原办公室 61,322，晴屿 30,639，星环 30,647，森间 61,382，共 183,990 次；重构后四组摘要一致。首次回归发现保存未知地图 ID 会覆盖上次有效选择，现改为忽略该写入。

书房测试从门外沿直线取样到椅子入口，移除门后原门洞阻挡，旧快照保持可通行。这只验证碰撞与坐标，不代表角色已能自动规划路线或播放坐下动作。

## 待验与回退

- 云电脑仅有 Chromium 启动脚本，缺少浏览器内核和完整私有 SDK。未执行正式类型检查、完整应用构建、GPU、真机、四图实景切换及真实员工派发。验收期间不接触生产数据库。
- 初版只接收测试占位资产、正交墙、直角旋转和坐姿。地块内先放一份建筑草稿。家具与墙体互穿检查、完整房间闭合识别、楼梯、跨层导航、任意角度、真实资源目录和持久化仍在后续阶段。
- 旧候选分支名未出现在本轮远端分支列表，四个快照提交仍能按 SHA 读取。见[历史交接](../y2-resume.md)。本轮未删除或重建这些分支。
- W1 无正式入口，可单独回退 f57ebc5；W0 如需撤回，先回退依赖它的 W1 再回退 3f53863。保留旧蓝图与存档，不强推。
