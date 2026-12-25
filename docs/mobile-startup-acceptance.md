# 移动端启动：阶段候选与验收

基线 ae8641585e202e3d70027013b8e9958d6d7d9729。独立分支 fix/mobile-startup-and-loading。未推送、未合 main、未发布 Muse。云工作区重建前阶段2本地提交 e7f168e1cb2f0bda842c3562104b883f49b3022a，原 Git 对象不可得；恢复后用项目生成器对原精确归档与重放编辑重新计算源身份，阶段2 **2efd628a277913f3**、阶段3 **4795ddc4f03e8d93** 与此前实际编译一致；新提交不冒充旧 SHA。

## 改动
- 静态 HTML/CSS/SVG 开屏先于 JS，保留唯一入口、明确等待/失败/重试。自动构建标识由轻入口读取，SDK provider/root/资产清单动态 bootstrap。私有 buildClient 无调整：只读产物门禁检查真实 JS 静态闭包和动态图。
- 必要建筑/物件、相机、当前实际控制人物、有效绘制帧才可提前操作；背景角色补载，失败可原地重试，完整 worldReady 保持 AI 与 staged 地图发布原边界。
- 当前 HTTP 流可比长度才显示百分比、实测均速/估计；未知模块不编造大小。生成器报告压缩 GLB/JPEG 的包体长度，按当前地图/标准角色的验证结果区分内存/持久缓存、本次读取、待确认。包体不是线上下载量。HD 在完整资源之后补载，动态电脑屏后置。
- 缓存仍只存经验证的字节。同一完整 HTTP(S) 页面身份、所有候选无签名且同源、生成器注册可信 SHA pin 才使用跨 build 编译字节键；改变空间/查询、hash 或来源不共用，opaque/blob/CDN/signed 保持原 URL 绑定。读取会验证 hash，损坏删除后正常重取。旧精确 URL cache 可安全验证迁入。未改接口、数据库、私有 SDK、用户存档/身份/原始资源、DPR。

## 实跑证据（隔离环境，不是 Muse 正式构建）
- 阶段2生成器后 Bun 114/114；阶段3 116/116（同一公共依赖夹具）。5个针对性用例覆盖知道/未知进度、解析/cache、同hash/跨空间/签名/opaque与包账本单位。
- 公共 SDK/RPC 隔离 Bun 1.3.10 生产 ESM编译，实际 bundled Actions getOffice schema 成功，两代生成 ID 如上。原24个lazy文件，12,928,515B包体。初始静态闭包约3KB；未拆包仍约18.8MB，门禁拒绝。正式 Muse 的拆包需实际私有 SDK/宿主产物。
- 阶段2真实Chromium PC1366×768、手机390×844 touch，入口前品牌可见、故意断入口后失败/重试可见2/2；非控制角色延迟到实际位移才放行，两端1/7进入，分别0.8m、1.2m，再放行7/7、0失败；故意多啦A纹理 raw/module 503，恢复 raw 后在同 canvas、建筑解析仍1、7/7，0失败、不重下地图，两端2/2。
- 阶段3真实浏览器持久字节缓存5/5：86,979B同hash、不同build URL新页面时资源网络请求0、persistent cache；同长度损坏缓存必须重新获取；91,942B改变hash需重新获取；不同空间同hash也重新获取。
- 阶段3真实隔离TLS流慢读：实际读取238,273B、8次分块（32,768→238,273）；知道总数显示估计，未知总数同8次、不报假 ETA。途中断连接不进入 parser；恢复同 Session 单包成功，已完成包未重下。
- 阶段3 build 4795ddc4f03e8d93 实际Chromium冷/热各两轮PC/手机共8/8。12Mbps/50ms，SwiftShader，非实体设备。秒（中位，两次样本）：

|环境|建筑挂载|首个可玩帧|全七人完整帧|
|---|---:|---:|---:|
|手机冷|5.45|11.51|13.37|
|手机热|2.67|5.59|10.06|
|PC冷|5.22|11.19|12.50|
|PC热|2.19|6.22|6.57|

此前同源码原基线单组手机冷/热完整帧16.42/9.29秒，PC42.78/20.97秒；未得到同轮重复基线（云工作区重建），不能视为充分的严格 A/B 性能结论。实际位移及7/7均通过。后台完成提示已看到，但窗口采样有时错过；仍需验证慢渲染时提示完整显示，不声称全完成。

## 未完成及合并门槛
公开锁定 Bun/React type依赖曾成功安装；正式私有 @hatch/space-sdk 不在云机，项目严格 tsc 不能通过。当前 Muse 真实入口 ERR_FAILED 的请求原因、私有 SDK 分包与模板保留、实体手机、完整新镜头/跨地图/楼梯/座椅/咖啡回归、纯 opaque native module失败恢复未验。环境恢复后需要最新主线整合再验；禁止覆盖其他候选、在旧base直接push或合并。缓存只复用已验证同源包，不许冒充全场景跨租户通用。回滚仅候选源补丁，无须重置存档或影响正式环境。

## 恢复后新增窄修验收
公共依赖与 Chromium 141.0.7390.37 已正常恢复。Bun 1.3.10 的隔离生产构建 bbe0638873b7c3d7：完整实际绘制帧启动完成提示、背景进度不拦点击，按角色成功完成全部绑定计数。真实双端延迟其他角色资源，均为1/7可玩且实际移动、最终7/7；后台完成文字真实可见且 CSS pointer-events=none。另用隔离故障注入构建在已赋 model、完成完整绑定前对控制人抛错，PC/手机均6/7且不进入可玩、无摇杆，明确提示安全重建；真实点击后换 canvas、7/7、0资产失败，无 pageerror。产品无故障注入代码。

## 锁定镜头主线整合（验收待按本次精确头完成）
真实远端 main 564ed03b7e51bddae0561a377b6a5fa7f42d28c4 已包含锁定＋扩大缩放。以该基线三方移植已批准差量；两个冲突均在 OfficeScene：保留主线安全初始化/手动缩放和锁定阻挡逻辑，仅将首次初始化/输入/锁定平移许可接入经过实际装配和绘制的可玩门。锁定偏好、镜头算法、相机/高躺椅引擎、AutoPanel FIELDS、clearGesture null guard 保留不动。worldReady 继续验证完整场景及真实 AI/地图事务。正式 SDK/Muse 宿主构建分包依主人最新决定在合并后由安静单独核，本地验收仍必须通过。

## 最终集成候选实跑验收（2026-12-25）

精确源码 `e9be1248cf8f42581e0e8764cd911b7429475bc2`，父 `564ed03b7e51bddae0561a377b6a5fa7f42d28c4`，生成的构建标识 **2026122502 · be96bfa07332d055**。下列隔离验收均钉此源码，文档收尾不进入生成指纹。Bun 1.3.10、Three.js 0.161.0、Chromium Headless Shell 141.0.7390.37（实际 WebGL2/SwiftShader）；公开依赖夹具替代私有 SDK host/RPC，不替代场景引擎、资产解析、真实浏览器输入或绘制。PC 1366×768、手机 390×844 触控；软件 GPU 性能与实际手机不同。

### 构建、分包和真实开屏

- `bun test`：122/122（20个测试文件）。实际 Bun bundle 的服务端 getOffice 响应 schema 和自动构建 ID 核对通过，生成器改内容则 ID 变化、恢复内容一致、幂等、排除 `.env`、stale `--check` 挡住。
- `bun scripts/check-startup-delivery.mjs <artifactDir> main.js` 读实际 Bun ESM splitting 产物：旧主线入口 327,937B、初始静态闭包 723,555B；新入口 490B、静态闭包 4,126B（**初始静态 JS 图**约减 99.43%，不包括随后的 UI/3D/模型/样式或线上传输）。新产物可达31个 JS，24个独立 payload 模块，合计原压缩资源文件12,928,515B；非拆包仍约18.8MB，不宣称整体下载少99%。门禁要求初始静态闭包 ≤128KiB 且存在独立动态图。
- 一致生成24资源后的全量客户端 `tsc --noEmit -p client/tsconfig.json`：基线和候选各210项诊断，按来源文件/错误码/原文（入口移动归一）无新增、无删除；实际私有 SDK 缺失、原生成扩展名宏规则导致 exit2，不声称全项目严格类型全绿。独立引擎/场景公开类型和 CSS 渲染编译通过。
- 实际阻塞入口模块：PC、手机2/2，先看见静态品牌「正在请求应用入口」，主动中断 JS 请求后仍看见「应用入口加载失败」与重试链接，无 JS pageerror。宿主若替换模板、CSP 剥内联脚本，仍需正式 Muse 验；上面不是生产入口 ERR_FAILED 根因已确认。
- 真实延迟其它角色资源：两端1/7时 worldPlayable、完整 worldReady尚未出，当前控制人native摇杆实际移动（PC1.0m、手机0.7m），锁定镜头已跟随且 user yaw/pitch/FOV/zoom不变；放行到7/7，0资产失败；显示后台完成提示且 pointer-events:none。
- 原真实47资源未删改，异图与游戏插件按需，不主动预抓全世界。前台必须 map/碰撞/props/控制角色完整绑定/实际提交帧才可操作；HD只在完整可见场景和对应画质条件下触发，动态电脑屏推迟到可玩；适配沿用原 quality/AA 预算，未基于软件 GPU 武断降低移动画质。

### 浏览器交叉回归

- 锁定：PC原始12项中10项实过，两项初版断言把地图范围错认110/89；按真实独立地图尺寸公式修正测试（未改产品）PC单独5/5。手机更正后完整14/14。实际最小0.95m，默认5.2m，岛屿上限89m，办公室53m，God110m；PC FOV72°、手机80°。实际native长走约6.883m，两端相机目标精确跟等距离、胸部在屏采样PC59/59、手机61/61，保留手动角度、期望缩放。解锁PC44/手机45实际渲染帧相机变换0、几何检测0；重锁/准星、墙边几何安全、God暂挂起锁定并恢复偏好均通过。两端触发真实上/下楼路径，Y3.8/0、35/36斜坡样本及全部投影帧仍在屏，相机角度和期望缩放不变。移动/楼梯使用真实输入+固定步长回放验证轨迹，不能称实体手机性能测量。
- 恢复场景：两端Hana作为控制人+晴屿度假岛非默认缩放，分别保存锁定/解锁重开，并持住其他资源后台；首可玩1/7为Hana，native摇杆实际位移PC0.978/0.778m、手机0.732/0.366m，重开控制人、地图、期望距离和角度不被未加载老板角色覆盖；解锁target不动。7/7完成后仍原人。故障注入星环观测站HTTP503，保持旧岛同canvas/位置/角色/相机，PC、手机6/6。
- 原自由镜头核心：PC19/19、手机20/20（初始独立视角、滚轮/捏合/拖拽/旋转、不误触、点击移动及箭头、摇杆、切人、resize、同profile恢复、地图来回、沙发实际 SitDown）；均无未捕获JS/资产4xx。
- 原咖啡机：两端各7/7，真实三角面/原生输入、到机前没有杯、取后站立喝、骨骼挂杯、再取不延长、带杯走、刷新保留真实绝对期限、实验时钟+300s后杯子消失。
- 原高躺椅：PC/手机各7/7，真实模型pick、上椅→LoungeIdle→完整离座→地面支撑。真实 runtimeClock 1/30s（没有时钟加速或固定6.5s超时跳过），等待最长7.6s离座动作实际完成；模型支撑、安全终点与锁定镜头yaw/pitch/zoom/FOV正常，均无browser crash/JS/4xx。
- 当前角色资源raw和惰性模块故意HTTP503：两端各通过，6/7、失败提示具体资产与路径，恢复后原生点单包重试，始终同canvas/建筑解析仍1，最终7/7；Context离线实测两端同样通过、明确「当前离线」、恢复后原场景成功。
- 单独故障夹具（不进产品）令Hana在model赋值后、其他装配完成前抛错：两端各通过，6/7失败，未给半成品开操作/摇杆，显示安全重建，native点后换canvas恢复同选中Hana、7/7、0失败，无重复半绑定重试。
- 持久内容缓存真实浏览器5/5：A86,979B；同页面、不同build URL但同可信hash→persistent，资产HTTP网络0（故意阻断资产网络）；同长度缓存损坏必须重新下载；改变hash91,942B重取；同hash不同space页不共用。范围限经验证普通同源、非签名 URL；opaque/blob/签名/CDN 保留旧安全边界，暂不承诺跨版本复用。
- 实际TLS慢流HTTP：同一238,273B JPEG真实8次read进度32,768→238,273；可比Content-Length才显示百分比/均速/ETA；未知长度同8次但无伪估计。中段断连接不进入parser，恢复同Session单包成功，已完成包不重传。浏览器 Fetch 提供的读取字节与复制的压缩包大小、HTTP wire大小严格区分。

### 待正式验证、风险、回滚

现行 Muse 私有 SDK 是否保留静态HTML并实际分别发布独立chunk、2026122502 · 14817d3a7618d938旧版审计 `ERR_FAILED` 的直接传输原因、实体手机GPU/峰值内存/蜂窝、真实AI权限与 opaque宿主动态模块极限仍未得到证据；不称已修复生产白屏。主人已明确在本地验收正常后合主线，安静再拉取正式构建并运行实际产物门禁（传入真实artifact目录与HTML唯一入口相对路径），核对版本、分包数量、HTTP请求、页面加载与实体设备。若实际正式宿主打成单包，应停于产物门禁，不发布。此次无数据库结构、配置依赖、真实AI、交互碰撞引擎或镜头算法变更；不发布、不发版、不跑Actions。回滚用普通revert新增性能提交，保留其父锁定/缩放，不改用户存档、不重置历史、不清全站缓存；失败缓存按完整SHA验证定向剔除。若只需回退阶段，入口/场景调度/缓存范围可独立审查；不使用force push。

### 最终同条件 A/B：功能均完成，性能目标未达（未合 main）

在同一软件 GPU 云机、公共 Bun splitting 产物、受控隔离 HTTPS/实际 Chromium 12Mbps 下行、50ms延迟，以 `564ed03b · 60e9964cd24f7795` 与 `e9be1248 · be96bfa07332d055` 每版本每端分别两轮冷/热（共16次），HTTP cache冷profile/热同profile，实际读取角色和原生输入；16/16进入及完成真实位移，0请求/JS错误。以下均为同条件两样本中位数、从导航起算的秒数。旧版没有独立可玩事件，旧worldReady是实际可操作门；新worldPlayable早于完整worldReady。实际输入到位移证据是测试观察上界，不代表确切最早可交互。未尝试以少量数据声称p95。

|端/条件|建筑挂载（旧→新）|可玩门（旧→新）|全七人帧（旧→新）|实际位移观察（旧→新）|
|---|---:|---:|---:|---:|
|手机冷|4.02→3.96|7.68→7.05|7.68→8.43|8.38→8.78|
|手机热|1.92→1.91|4.75→4.23|4.75→5.02|6.51→6.41|
|PC冷|4.04→4.38|9.45→8.60|9.45→9.87|12.23→12.36|
|PC热|1.44→1.94|4.65→5.28|4.65→6.30|7.59→8.50|

- 冷开当前全场实际 ResourceTiming `transferSize` 中位约4.207→4.212MiB（两个构建均独立分包、不等同 Muse 单包18MB）；温开同址HTTP缓存约1,739B（不含所有页面文档开销，非IDB凭证），异地图payload未进入首场景。独立跨build字节缓存与故障测试通过，不用 HTTP cache transferSize=0 推断 IDB。
- 实际 engine milestones：`roles-start→roles-complete` 手机冷2.33→4.11s、手机热0.96→2.89s，PC冷2.26→5.18s、热1.59→3.66s。当前先完整控制人、等PI可玩帧才启动后台，能真实抵抗后台模型卡住；旧版并行更快完成全七人。普通网络这道分阶段等待有可量化代价。手机冷模型初始 `building-fetching→building-decoding` 1.88→1.77s，decode含解gzip、校验及模型解析0.64→0.37s；`world-assets-ready→first-ready-frame` 1.31→0.36s。手机冷纹理WebGL同步API调用CPU总时约98.9→74.1ms（不代表GPU上传完成），DecompressionStream观察重叠时长142.8→77.0ms（非独立CPU占比）；存在重叠与总首帧等待，不能直接相加。无独立JS编译/解析事件计时、实体机纹理GPU完成/峰值内存证据，不编造百分点。
- 新的首可玩门在一般网络手机冷仅约缩短8%、手机热11%、PC冷约9%，PC热反增约13%；七人完整帧各组不快于本轮基线。原诊断提的目标首可玩中位至少缩短30%**没有达到**，实际位移观察也不是全面加速。1/7弱网控制人物真实先玩、静态入口负担骤减、回退与缓存功能成立，不能拿来宣称真实整体加载已经全面优化。因此先保留本地候选和全部原始证据、**不推送/合并/发布**，向主人如实报告。下阶段如主人允许，优先在不阻塞控制人装配和保留可玩门的前提下研究后台仅传输预取与解析调度，尤其热缓存可安全并行的路径；不能盲删安全等待、画质或交互。官方Muse生产18MB请求根因仍独立待诊断。

## LRU immediate eviction regression (Y2-ASSET-003)

The existing historical browser test caught a real regression: with a 64 MiB
budget, A/B/C of 24 MiB each, reading A immediately before writing C still
evicted A. A pending 100 ms best-effort touch had not reached the stored
metadata. A queued/in-flight flush and a same-key replacement exposed two
more ordering cases.

Run the durable real Chromium regression from the repository root with the
audit environment's existing Playwright and Bun (no extra product dependencies):

```sh
Y2_TEST_MODULES=/path/to/audit/node_modules BUN_BIN=bun \
PLAYWRIGHT_BROWSERS_PATH=/path/to/browsers node tests/browser/persistent-cache-lru.mjs
```

The suite uses real IndexedDB on an isolated secure origin for both PC and
mobile emulation. Its stale-record clock subcase uses an explicitly controlled
clock to prove same-size and same-write-time replacement safety. It checks
immediate and in-flight touch ordering, replacement, deletion/no revival,
legacy metadata compatibility, and concurrent readonly reads. Never replace
the pressure test with a delay that allows the deferred touch to complete.
Existing storage security checks, 750 ms deadlines, 64 MiB/128-entry limits and
hash validation remain unchanged. Write-generation fields are optional
non-sensitive metadata for local cache-record identity, not content identity
or a schema/store/version migration.

Raw historical performance and failure evidence is kept separately; the
previously accepted warm full-roster completion trade-off is not a passing
claim for unrelated regression tests or official Muse bundling.
