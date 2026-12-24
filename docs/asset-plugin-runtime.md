# Y2 游戏式资源核心（候选 v1）

## 边界与组件

沿用 Three.js 0.161 / React / Muse TypeScript Space，不替换整个引擎。不执行远程 JS 插件；本版插件是编译进程序的可信数据清单 + 同源模型资源（类似 Unreal Asset Manager 的 Primary Asset / soft references）。

- `plugins/types.ts`：资源 ID、版本、类型、必需性、传输/解码预算；插件能力/依赖注册与循环、重复、缺依赖检查。新增地图只写 `maps/*.ts` 清单和 `maps/index.ts` 注册行，无需修改 `OfficeScene.tsx`。当前不是远程热装任意代码。
- `plugins/assetRuntime.ts`：World 所有资源使用独立 AssetSession，优先队列、并发限流、进度、失败重试、同源限制、gzip 流解压与长度校验。GLB 不允许外部 URI。按资源 ID/版本/URL 管理最近使用的已校验原始字节，24 MiB 上限；活动租约避免缓存驱逐。关闭时取消队列/网络，晚到的解码对象销毁。缓存不是 GPU 缓存。
- `plugins/characters.ts`：7 人共用一份 Mint 蒙皮、26 骨和 30 动作，共享几何；角色包包含独立贴图、骨骼饰件、岗位映射与共享模板依赖。地图成功挂载后加载共享骨架及岗位数据，带贴图/配件校验；失败时维持已有程序化角色，并明确提示资源失败，不把错误的白模当完整角色。头像是原创本地 SVG 替代头像，不是假冒实际 Muse 头像。
- `maps/types.ts` / `maps/compatibility.ts`：地图统一契约 v1、engine v1、米/Y-up/+Z 前向、能力 requirements、楼层、出生点、导航栅格、碰撞体、站位、热点、相机、内部节点组。旧包不符合契约时排除并显示诊断或安全回退。三张现有兼容地图：Y2 双层办公室、晴屿度假岛、星环观测站。星环沿用原始地图/碰撞配置，34 个保守站立锚点，尚未校准专属座椅动画。
- `plugins/mapPack.ts`：对实际 GLB 所有节点建本地地址索引，以命名组验证必需资源，仅可选组可显隐。**原来一体式 GLB 内家具仍共享同一物理下载包**；地址可查，但不能宣称已每件独立下载或物理拆包。新增独立 GLB 物件见下一条。
- `maps/sceneObjects.ts` / `plugins/sceneObjectsRuntime.ts`：地图所属的唱片机/人员牌可独立挂载、更新、卸载；支持独立 GLB、位置/楼层、旋转、缩放、交互标识。每个物件用自己的租约；地图退出移除点击目标并释放资源。完整独立流式地块、远程 JSON 插件清单、在线热更新为后续扩展，不在本轮假报完成。
- `OfficeScene.tsx`：场景生命周期，先画当前世界，再用独立 staging session 下载、解码下一地图，确认必需节点与独立模型后再切换。快速重选会取消旧候选，预检失败保留旧场景/选择。此保证覆盖资源预检，不保证已经通过预检后的 GPU/浏览器崩溃也能无缝回滚。旧地图退出停止动作、移除监听，释放几何/材质/贴图/骨架/PMREM/GPU context。

## 新增地图与独立模型

复制 `maps/lumenStation.ts` 的数据契约，替换 `id`、`name`、`modelAsset`、版权信息、**实际**导航/楼层/碰撞/站位、`nodeGroups`、`sceneObjects`。在 `maps/index.ts` 添加该清单，不修改渲染器。必需节点组必须用真实 GLB 名称，匹配失败时不会隐式略过。独立物件用现有 manifest 类型：

```ts
import { glbResource, MiB } from "../plugins/types";
import bench from "../assets/demo-bench.glb.gz";
// 在地图的 sceneObjects 中；先填真实安全坐标并校验碰撞。
{
  kind: "model", id: "bench", floor: 0,
  asset: glbResource("map/new-map/bench", bench, 2*MiB, 8*MiB),
  x: 1, y: 0, z: -2, hotspot: "sofa"
}
```

图片/模型更新时增加资源版本，确保资源身份与原路径一致。不允许外部 URL 引入附件、贴图、可执行脚本。所有素材先核许可证与再分发权限。

## 性能与视觉

活动地图按需加载，不同时解析三张地图；角色共享骨架/动画/几何，不解压七个同质大 GLB。先降低可选动态阴影，再依据实测帧时间调整像素负载；手机像素预算 110 万、桌面 230 万、软件渲染 42 万，高 DPR 不盲目全分辨率。隐藏标签页暂停渲染。提供 canvas `data-map-loaded`, `data-map-meshes`, `data-bundle-addresses`, `data-bundle-groups`, `data-role-models`, `data-asset-failures`, `data-cache-leases`, `data-cache-bytes`, `data-render-calls`, `data-render-triangles`, `data-frame-ms`, `data-actual-frame-ms`, `data-pixel-ratio` 等验收数据。

原先普通 Web 源代码缺 13 份运行时角色文件（7 JPG + 6 GLB 配件）及 7 个头像引用，干净仓库无法完整打包；现用此前授权的 Mint V4 成品恢复 7+6 资源，保留共同模板。另一个可从代码/实际 GLB 位置确证的缺失原因是上帝视角全局 Z>5.88 切面和附件隐藏：门廊/书架/电梯/墙画/人物位于切面外。已移除全局深度切面，保留明确 envelope 背景剖切规则、KEEP 窗和 F02 楼板，不能以降低质量为由移除必需节点。视觉验收仍需按后面的真实运行项。

## Y2 办公室精细卡通美术配置

地图可选 `artDirection` 数据清单与已有 `environment` 共同定义风格。在加载地图模型后一次性应用名字前缀匹配的PBR色彩与粗糙度/金属度；纹理仍采样原来的图像，透明/镂空材质不变，不增加渲染 pass、几何或贴图下载。办公室美术 profile `y2-light-oak-studio-v3`：46条规则匹配原始53个材质，以奶油微水泥、浅白蜡木色人字拼、浅木桌面、灰蓝框架及淡珊瑚色形成层次。原地板、桌面保留真实UV、法线贴图和粗糙度贴图；对已采样的漫反射RGB进行受限线性空间提亮、降低饱和度和白场混合，保留纹理明暗关系，并提高木地板漫反射粗糙度底线以避免过于油亮。不是重新采购浅橡木纹理，也没有将原512²贴图放大冒充高清。室内增加暖中性半球漫射光，以缓解顶面的暗棕色。纹理中的绿色标牌用受控RGB增益向灰蓝过渡，仍保留纹理像素、字形与可读性，不能将原始图片的每个绿色像素都替换；植物、状态灯和安静角色原色保留。可选 `hudPalette` 统一该地图齿轮/菜单的灰蓝底与珊瑚选中态，其他地图继续原有默认色，不改角色、布局、碰撞或拾取。保留门廊、墙画、标牌、家具及全部地图节点。人物模型、七人动作和两张非办公室地图的材质清单不改。配置超出允许的色值/增益/粗糙度范围会被地图兼容检查明确拒绝。最终视觉质量以真实同机位截图为准，不宣称重新建模。

## 视角与输入

`engine/cameraInput.ts` 提供独立的镜头输入规则。移动使用实际显示 yaw，FPS 可调俯仰与焦距；第三人称为固定肩后追随：向下约19.5°、65°FOV、4.15m期望距离、0.38m肩偏，水平拖转航向，垂直拖动/滚轮/捏合不会改变俯角及期望距离，横移/后退/跑动不反向驱动镜头。障碍立即收短距离，按真实可用距离和屏幕宽度收回肩偏，近景FOV最多98°以保留角色主体；实际已挂载角色以头/胸骨骼位置定位视点；恢复空旷时回到65°并平滑拉远。近距离空间不足不能保证完整全身，但不穿墙、不强制切FPS、不隐藏角色。上帝视角独立保存状态；从旧版极端角度迁移到舒适斜俯视，按地图米制边界及楼层高度投影同时适配宽高，旋转限制在约27.5°–67°，楼层按钮同步实际建筑、人物、气泡、独立物件和点击目标。地图信息、操作状态、视角、楼层、地图和画质全部集中到唯一齿轮图标；展开为44px可键盘/触屏操作的纯图标按钮，aria-label/title保留说明，点击物件/摇杆不穿透，地图切换及画质故障通知默认仍可见。更换控制人物、视角或场景重建时清除摇杆/键盘状态，捕获丢失和失焦停止移动。鼠标右键和修饰键、拖动再返回、按下到松开位移大于6px均不触发物件点击。第三人称沿用现有Walk/Run动作，尚无专门横移/倒走动画；真实设备的相机贴墙和操控需要实测。

## 当前验证与限制

- 资源运行时 6/6：预算、无效资源、重试、引用/释放、取消和兼容性逻辑。
- 真实资源包 4/4：原始 GLB 节点（Y2 251 地址/11 条必需组，晴屿 292/7，星环 151/8），共享骨架和七角色字段，真实独立配件 GLB 挂载/卸载，星环 34 安全锚点/3617 个连通栅格。节点结构检查并非画面截图。
- `tests/camera-input.test.ts` 验证上述独立输入计算。全场景 React 入口可用公开依赖隔离编译（测试 fixture `tests/fixtures/office-scene-preview.tsx`，Muse 字段宏替身，无真实用户数据/AI 请求）。
- 严格 TS 子集覆盖插件、地图、角色头像和镜头输入；完整 Muse SDK 类型检查与 builder 构建仍需真实 Muse 运行时。遵守 AGENTS.md，未在运行中 Space 执行 `bun run build`，未操作 `.space-build` 或 app.db。
- 隔离 Chromium 最小 WebGL2 探针通过；实际 OfficeScene 候选和旧主线（仅补齐缺失资源以便编译）在 1366×768 / 390×844 均报 `Target crashed`，因此没有可靠手机/PC 截图或帧率对比，不能宣称解决全部视觉问题或真实设备性能已达标。独立预览环境需跑办公室→晴屿→办公室→星环、快速切图/缺资源回退、点击门廊/电梯/书架/墙画、七角色动作/材质、第一/第三人称/手机摇杆、GPU 内存反复进出稳定性。实际 Muse 空间还未部署本候选，需授权的非生产预览入口或维护者按 AGENTS 构建后验收。
- 真正 Muse 角色 AI 对话明确延后，当前代码的本地 ambient bubbles 和已有对话行为保留，不是已认证的独立 agent 实时回复；本轮未改变后端代理/对话 API、数据库、安全权限或生产数据。

## 素材出处

Mint chibi (CC0) 与团队已交付 V4 衍生岗位贴图/配件/30 动作；原始 V4 文件不重复提交进仓库，`scripts/restore-role-assets.py` 可从持有的授权源恢复（512px 纹理、提取独立饰件），保留母版。Y2 / 晴屿原 CC BY4.0 / CC0 归属继续见 README。星环观测站采用原有成品：Space Station Hub [vinish.dev](https://vinish.dev/free-3d-models/sci-fi-game-worlds/space-station-hub) CC BY 4.0；Cartoon Rocket Ship [Mint](https://mint.gg/free-3d-models/cartoon-rocket-ship) CC0；团队修改为星环展馆（附原创地面/标识等），压缩入库。许可：[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。


### Ground navigation and interaction contracts

The owner can click/tap a visible, walkable ground triangle instead of using a joystick. Mouse drag/touch gestures keep camera control; object and person picking take precedence. The navigation target is not a teleport. Existing grid/A* routes, occupancy checks and bounded substeps drive the actor; a repeated click replaces the destination. The visible ring and brief outcome notice communicate accepted, arrived, blocked and unavailable states. PC keyboard remains an optional control; the HUD has an explicit resume-patrol control.

Map manifests may declare `wallClearance`, collider clearance, `stair.treads` / `stair.railClearance`, and `cameraOcclusion` identifying physical mesh/material addresses. The authored office stair has twenty actual steps at 0.19 m, a central safe lane and matching landing edges. The runtime rejects side entry/exit and floor jumps, uses the real selected surfaces, and checks first/third-person camera rays against the office enclosure, staircase and safety glass, independently of the overview's floor visibility. The real east-wall seam at the stair opening (y=3.60–3.80 m) has a narrow authored closure using the original enclosure material, with no change to legitimate windows or walkable stair width. In third person on the actual stairs, the rendered orbit stays within the physical railing and is gently aligned toward the nearest forward/back direction; the requested horizontal yaw resumes outside the stair interior. Other map packages retain their authored geometry and do not require this optional contract.

The optional `interactions` array addresses real station IDs (work/meeting/coffee/rest). At most five nearby, unoccupied, reachable, same-floor actions display a small ring; tapping runs the normal path and existing action clip rather than pretending that arbitrary furniture supports a new action. Existing object and person targets remain available. The current office seats use Typing, SitDown and Coffee; the two original Lounge_Set_107 armchairs use an authored upright rest pose, measured cushion height, and corrected XZ anchors (the previous three sofa anchors and lifted recline caused floating). The saved seated station ID resolves its current real anchor; obsolete seated points are not restored as floating seated characters. The island's high sunlounger mount/dismount still requires dedicated safe approach/exit and validated animation anchors, so those objects are not misleadingly marked as a fully playable lie-down action. Real installed Muse and hardware-device behaviour requires separate verification.

### Y2 圆角家具与任务电视机

办公室插件的可选 `artDirection.furniture` 数据仅用于原始 GLB 精确局部尺寸兼容的家具，核心不按地图 ID 分支。利用本项目已有 MIT 许可 Three.js r161 RoundedBoxGeometry 生成真正柔边轮廓，而非仅调整材质颜色。七条规则经 GLTFLoader 对原资产的 44 个网格 primitive 应用：工位桌面和支架、显示器壳/支架、键盘底板、工位椅软垫/靠背及会议椅座/靠背。保留原始模型节点名称、矩阵、材质纹理资源、屏幕显示内容及所有导航/碰撞配置。每项局部包围盒与原资产差异 <3mm；会客组合椅保留原圆角几何，通过原GLB光线检测两个锚点的座面高度在重塑前后同为 0.552960m。圆桌本身已有圆形倒角，不替换为方盒；原休息椅亦保持原形状和精确座位。被替换的原网格资源在不再被引用时释放，新网格随地图生命周期释放。原任务板的任务纹理平面与交互锚点不动，在其后增加圆角电视外壳与状态灯（额外2个 draw mesh），不另设假的任务数据。原模型文件不变，局部家具增加 25,152 个三角面，电视壳/灯另加 600 个面；不新增外部模型资产或贴图下载。源节点数量、顶点数、局部尺寸不匹配明确拒绝，避免套错家具。运行指标 `data-map-furniture=44`、`data-map-task-tv=1`。实际画风和帧率由真实 WebGL Actions 截图及回归核定。

### 原生抗锯齿与高画质采样

在每个正常创建或恢复的 WebGL context 上请求原生抗锯齿，并实际读取默认帧缓冲的 `getContextAttributes().antialias`、`SAMPLES`。不因画质档变化重建 context；仅对原生 MSAA ≥2 的非透明、有深度写入的 GLB alpha-mask 材质启用 Three r161 的 alpha-to-coverage，保持原材质贴图、碰撞、透明材质与几何。Auto 仍按真实帧时间动态降低分辨率；精细/高清仍受像素预算（手机高清 150 万、桌面高清 260 万）、最大渲染缓冲尺寸及连续慢帧/设备丢失保护。低物理 DPR (≤1.25) 的 PC 高清档可在预算内使用 1.25 倍物理采样（物理 DPR 1 时 backing DPR 1.25）；明确没有原生 MSAA 的手机高清档可在预算内小幅增加采样至最多 DPR 2.15。只有实际 backing pixels 超过物理显示像素时才标记超采样，借浏览器正常 canvas 缩小显示，不使用模糊滤镜、图片后处理或额外渲染通道。画质菜单与 canvas `data-aa-context`、`data-aa-samples`、`data-aa-drawing-buffer`、`data-aa-mode`、`data-aa-supersample`（实际 backing / 物理显示像素比例）及 `data-aa-coverage-materials` 如实显示状态。硬件未提供 MSAA 或超采样受预算限制时，不声称启用了原生抗锯齿。

### Measured body/furniture contact

The original armchair geometry stays unchanged. The two authored rest stations now use the measured front support point (approximately 0.540m rather than the deeper 0.553m cushion), a 0.34m character offset, and a clear floor approach at x=-3.88. Entry and exit routes explicitly include that approach. The model root no longer needs a separate forward translation which would otherwise sweep the shins through the upholstery. The chair-tail offset (+35°) and the stair-tail offset (+65°) are local scene-pose constraints, restored before each original animation mixer update so non-animated Tail1 does not accumulate rotation. They do not edit, hide, or replace any V4 role data. The retained mesh/body contact samples cover the actual rest pose and sampled stair poses; full continuous cloth/body IK and physical-device acceptance remain outside those assertions.
