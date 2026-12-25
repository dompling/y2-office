# Y2 浏览器回归入口索引

请先按 [稳定ID/回归矩阵](../../docs/regression-matrix.md) 选本轮适用项。盘点以 4d5f9d8 的实际文件树和 GitHub 24 条 test refs 为依据；后续产品候选必须重新核 PRODUCT_SHA、脚本SHA及源码/产物，而不是把这次入口盘点写成全部重跑。主线有现存的浏览器入口，也有完整旧专项仍保留在 test refs；本次不迁移、不删除任何历史分支，不增加生产依赖。

## 1. 准备与最低自动化（独立云电脑工作树）

- 读项目 `AGENTS.md`，不要使用原工作区的生产DB、账号或正式 `.space-build`。正式构建只由授权的真实builder执行，不用本地 `bun run build` 替代。
- 真实公共审计依赖来自 [actor-passthrough/package.json](actor-passthrough/package.json)：Three0.161.0、Playwright1.56.1、TS5.6.3、React19.2.5等；实际 Bun1.3.10。用独立fixture dependency目录安装/复用这些版本并提供真实 Chromium，不能用公开依赖伪造私有Muse SDK。请不要把审计node_modules/symlink、生成文件或测试输出提交仓库。
- 以下命令中的 PRODUCT 是**实际存在的独立产品 checkout**，不要为了运行选旧未知版本。固定当前分支、测试脚本版本和产物pin。历史运行回放仅给真实模拟时钟输入，不直接设导航、坐姿、碰撞、材质/画面成功。

~~~sh
export PRODUCT=/absolute/path/to/isolated-product-checkout
export PRODUCT_SHA="$(git -C "$PRODUCT" rev-parse HEAD)"
git -C "$PRODUCT" status --short
# 已存在合法项目依赖或隔离公共依赖时，真实生成资源和身份，再跑纯单元。
(cd "$PRODUCT" &&
 node scripts/generate-compiled-delivery.mjs &&
 node scripts/generate-build-identity.mjs &&
 bun test tests)
# 仅读取真实已构建独立产物；entry相对路径须来自实际HTML，不猜。
bun "$PRODUCT/scripts/check-startup-delivery.mjs" /actual/client/artifacts main.js
~~~

公开fixture的严格引擎TS、实际ESM/CSS编译在 `actor-passthrough/build.mjs` 自带执行；它只枚举已存在的相关单测文件，不等于全部项目测试。另补当前 `tests/notice-theme.test.ts`、`tests/station-occupancy.test.ts`、`tests/startup-status.test.ts`、`tests/camera-transition.test.ts`（4d5f9d8同源实际合计139/139），以后按真实仓库枚举增加覆盖。私有SDK项目完整tsc/正式编译若缺环境标阻塞，不把独立公开严格类型检查说成正式SDK全绿。

## 2. 主线已有真实浏览器入口

### NAV-006/007、AI-001本地路径、ACT-001/002、UI-003.NAV

具体复现和既有命令见 [actor-passthrough/README.md](actor-passthrough/README.md)。在独立fixture安装 `npm install --ignore-scripts --no-audit --no-fund --no-package-lock` 后使用 `npx --no-install playwright install chromium` 或配置实际可用同版本Chromium；无需修改产品package。构建脚本先严格检验PRODUCT_SHA，实际写入evidence/product-sha.txt。使用真本地安全TLS；环境没有可用非loopback地址时显式 FREE_LOCAL=1 使用真实DevTools HTTPS route，等价于受控浏览器，不冒充线上网络。

~~~sh
cd "$PRODUCT/tests/browser/actor-passthrough"
export PRODUCT_SHA="$(git -C "$PRODUCT" rev-parse HEAD)"
export AUDIT_OUT=out-regression
node build.mjs "$PRODUCT"
export FREE_LOCAL=1
# 原生真实点击/互穿/同点保存/墙碰撞/楼梯/显式点击失败callback
for device in desktop mobile; do
  for scenario in click stick same-point solid-wall stairs stairs-reverse flat-reverse dialogue; do
    DEVICE="$device" CASE="$scenario" EXPECT=candidate \
      REPORT_SUFFIX="$scenario" node crossing-browser.mjs || exit 1
  done
  DEVICE="$device" CASE=stairs-reverse STAIR_UNLOCKED=1 EXPECT=candidate \
    REPORT_SUFFIX=manual node crossing-browser.mjs || exit 1
  DEVICE="$device" node nav-coffee-browser.mjs || exit 1
  # 普通motion真空椅：用现有合法busy成员各自实际工位，不能关闭占位。
  DEVICE="$device" NAV_CASE=free NORMAL_MOTION=1 BUSY_MEMBERS=1 \
    REPORT_OUT="$PWD/$AUDIT_OUT/evidence/seat-free-$device" node nav-seat-browser.mjs || exit 1
  # 负例：保持实际被占椅条件，记录真实占用或预约/命中；不得伪造固定成功。
  DEVICE="$device" NAV_CASE=occupied NORMAL_MOTION=1 \
    REPORT_OUT="$PWD/$AUDIT_OUT/evidence/seat-occupied-$device" node nav-seat-browser.mjs || exit 1
done
~~~

CASE的实际支持：click/stick/same-point/solid-wall/stairs/stairs-reverse/flat-reverse/dialogue。缺省CASE运行所有；分别用REPORT_SUFFIX保存报告避免覆盖。EXPECT=baseline仅为原确定旧2dd基线动态碰撞/自然反应红的特定复现，在新候选不使用。普通motion出现真实其它NPC预约，保留实际target/dest/ray/事件/真实拒绝，不能关闭碰撞或随便循环跑到空椅。历史真实高椅完整离座、180秒NPC墙钟、锁定全部长距离等还要按对应H/E历史脚本跑，而不把此夹具说成全部覆盖。

### UI-003/004 完整App Toast、夜间和混合指针

[notice-theme-browser.mjs](notice-theme-browser.mjs) 是当前主线实际入口，需提供同一产品的真实公开隔离Bun splitting App输出：client/目录、fixture-office.json（真实bundled Actions getOffice在隔离测试DB响应取得）、fixture-tailwind.css。**负责生成这份full-App构建的原真实compile.mjs不在main**，从验收附件《Y2-buildIdentity-清理候选公共冷构建证据.zip》内 `fixture/compile.mjs` 获取当前已实际运行版本（仅临时复制内负例/生成恢复，不是正式SDK；其同目录需可访问审计node_modules）。历史 H08 `ci/y2-compiled-fallback/build-identity-real-bun.mjs` 也是原真实公共编译入口，按实际当前App启动结构适配并记录脚本pin，不能把旧脚本未经试运行当同版本。编译产物与实际App必须同构建ID，先核版本文件和真实JS，不能直接造一份假的UI DOM。

~~~sh
export PRODUCT=/absolute/path/to/isolated-product-checkout
export BUN_FIXTURE_OUTPUT=/absolute/path/to/actual-isolated-bun-output
export AUDIT_NODE_MODULES=/absolute/path/to/public-audit/node_modules
# 将原验收compile.mjs和相同审计依赖置于隔离目录后：
BUN_FIXTURE_OUTPUT="$BUN_FIXTURE_OUTPUT" bun /isolated/audit/compile.mjs "$PRODUCT"
# 只读取实际公共Bun output。私有SDK与真实服务器权限仍待M。
for device in desktop mobile narrow landscape; do
  DEVICE="$device" LAYOUT_ONLY=1 \
    PLAYWRIGHT_MODULE="file://$AUDIT_NODE_MODULES/playwright/index.mjs" \
    EVIDENCE_OUT="/isolated/notice-layout-$device" \
    node "$PRODUCT/tests/browser/notice-theme-browser.mjs" || exit 1
done
# 不延迟3D的实际混合双指，不能用LAYOUT_ONLY代替。
DEVICE=mobile GESTURE_ONLY=1 \
  PLAYWRIGHT_MODULE="file://$AUDIT_NODE_MODULES/playwright/index.mjs" \
  EVIDENCE_OUT=/isolated/notice-gesture \
  node "$PRODUCT/tests/browser/notice-theme-browser.mjs"
~~~

默认完整页面（不传LAYOUT_ONLY或GESTURE_ONLY）可测完整App+3D三态和持久。LAYOUT_ONLY只证明真实App抽屉/Toast界面、尺寸/主题等，不称3D/实体手机首帧。GESTURE_ONLY必须截图/读取真Canvas事件、检查两种起手与实际zoom、不导航，普通按钮仍可点击。现有原动态气泡专项仍为H15历史；真正消息流以后新增独立B而不是混入已有Toast test。

### CAM-006 显式镜头自然过渡与历史锁定/自由相机

[camera-transition-browser.mjs](camera-transition-browser.mjs) 实际使用与上节一致的公开隔离 full-App Bun产物，外加由实际编译器生成的 `product-sha.txt`、`build-identity.json`；真实脚本严格核对产品与编译ID，再使用实际底部头像、视角按钮、原生滚轮/手机捏合和渲染帧。原4d5f9d8证据各13/13，独立实时过渡CPU样本各78，p95 .80/.70ms；原先God离开缩放/安全距离恢复红及滑动过渡结束后才输入的错误测试前置保留，不能删重叠断言。前置构建脚本仍由真实验收附件的compile.mjs提供，并不在主线。

~~~sh
# 前置：同PRODUCT已真实编译得到上述 BUN_FIXTURE_OUTPUT 中的五类文件。
export PRODUCT_SHA="$(git -C "$PRODUCT" rev-parse HEAD)"
export BUN_FIXTURE_OUTPUT=/absolute/path/to/actual-isolated-bun-output
# 有合法可用的non-loopback接口时不设Y2_ROUTE_ONLY；否则明确受控HTTPS route。
for device in desktop mobile; do
  DEVICE="$device" Y2_ROUTE_ONLY=1 \
    PLAYWRIGHT_MODULE="file://$AUDIT_NODE_MODULES/playwright/index.mjs" \
    EVIDENCE_OUT="/isolated/camera-transition-$device" \
    node "$PRODUCT/tests/browser/camera-transition-browser.mjs" || exit 1
done
~~~

运行后保留每设备真实 `*-result.json` 及原图/日志，检查13项断言、实际连续轨迹、唯一采样p95门槛1.25ms和错误清单。此入口不代替历史锁定/解锁长距离、气泡、楼梯、座椅/高椅、开屏/换图全套：按矩阵E5使用实际历史脚本与证据，按改动复验。旧头红使用 EXPECT_BASELINE=1 作为有预期失败的独立旧版复现；新候选不能设置。God双层场景可读性与开窗p95独立验收，绝不以CAM-006的CPU结果替代。

### ASSET-003 浏览器持久化 LRU

[persistent-cache-lru.mjs](persistent-cache-lru.mjs) 在真实Chromium/IndexedDB独立安全origin进行实际立即/在途touch、同key代际、删除不复活、兼容与并发readonly，脚本内部两端。旧V4真正错误A被淘汰的反例保留，不能增加人为sleep代替修复。

~~~sh
cd "$PRODUCT"
Y2_TEST_MODULES="$AUDIT_NODE_MODULES" BUN_BIN=bun \
  node tests/browser/persistent-cache-lru.mjs
~~~

完整跨scope/hash/冷HTTP+warm IDB/实际模型解码和host异常仍按H22、H08及E1历史入口验证，不以这个LRU fixture代替全部缓存/真实网络。

## 历史测试分支

以下是从真实GitHub `ls-remote` 和独立浅裸仓库 `git ls-tree` 再核的24个实际远端test refs及可见入口（路径相对对应ref）。没有将它们推入main、删除、改写、触发Actions，亦不称本次全部运行。H01–H24为文档别名而非新分支/新ID。对同一维护阶段，固定完整 script SHA 与产品 PRODUCT_SHA 分开。保留历史测试中的旧矛盾业务规则/原红，后继按最新用户规则修改真正错误前置保留原门槛。

| 别名 / 实际 ref | 完整核实 SHA（公开目录） | 真实脚本目录/文件，workflow | 作用 |
|---|---|---|---|
| H01 `test/y2-adaptive-aa` | [`eb00a0aa37a150de8ba44dde5d67f0ea7d987ef1`](https://github.com/dompling/y2-office/tree/eb00a0aa37a150de8ba44dde5d67f0ea7d987ef1) | [ci/y2-audit](https://github.com/dompling/y2-office/tree/eb00a0aa37a150de8ba44dde5d67f0ea7d987ef1/ci/y2-audit)：`audit-client.mjs`, `browser.mjs`, `build.mjs`, `package.json`；workflow [`y2-adaptive-aa.yml`](https://github.com/dompling/y2-office/blob/eb00a0aa37a150de8ba44dde5d67f0ea7d987ef1/.github/workflows/y2-adaptive-aa.yml) | Adaptive AA、画质、真实渲染矩阵 |
| H02 `test/y2-asset-plugin-verification` | [`89c5e91d94ff0e153dfe9078bd9a17fd2faae09f`](https://github.com/dompling/y2-office/tree/89c5e91d94ff0e153dfe9078bd9a17fd2faae09f) | [ci/y2-audit](https://github.com/dompling/y2-office/tree/89c5e91d94ff0e153dfe9078bd9a17fd2faae09f/ci/y2-audit)：`audit-client.mjs`, `browser.mjs`, `build.mjs`, `package.json`；workflow [`y2-asset-plugin-verification.yml`](https://github.com/dompling/y2-office/blob/89c5e91d94ff0e153dfe9078bd9a17fd2faae09f/.github/workflows/y2-asset-plugin-verification.yml) | 插件/资产兼容、场景/模型/拾取 |
| H03 `test/y2-asset-same-origin` | [`87d08ebd6cb6cb36847dbdd6eefe9de5f26b1bc1`](https://github.com/dompling/y2-office/tree/87d08ebd6cb6cb36847dbdd6eefe9de5f26b1bc1) | [ci/y2-audit](https://github.com/dompling/y2-office/tree/87d08ebd6cb6cb36847dbdd6eefe9de5f26b1bc1/ci/y2-audit)：`audit-client.mjs`, `browser.mjs`, `build.mjs`, `package.json`；workflow [`y2-adaptive-aa.yml`](https://github.com/dompling/y2-office/blob/87d08ebd6cb6cb36847dbdd6eefe9de5f26b1bc1/.github/workflows/y2-adaptive-aa.yml) | 真实同源候选URL与解析安全 |
| H04 `test/y2-bounded-runtime-clock` | [`1cc0257aed2d0262a8aa0e0fb447924875dc3a56`](https://github.com/dompling/y2-office/tree/1cc0257aed2d0262a8aa0e0fb447924875dc3a56) | [ci/y2-audit](https://github.com/dompling/y2-office/tree/1cc0257aed2d0262a8aa0e0fb447924875dc3a56/ci/y2-audit)：`audit-client.mjs`, `browser.mjs`, `build.mjs`, `package.json`；workflow [`y2-adaptive-aa.yml`](https://github.com/dompling/y2-office/blob/1cc0257aed2d0262a8aa0e0fb447924875dc3a56/.github/workflows/y2-adaptive-aa.yml) | 有界固定步、真实导航/时钟 |
| H05 `test/y2-camera-zoom` | [`2b361d2e27db4d41c84ad9ad17ecb066bdcbd35a`](https://github.com/dompling/y2-office/tree/2b361d2e27db4d41c84ad9ad17ecb066bdcbd35a) | [ci/y2-audit](https://github.com/dompling/y2-office/tree/2b361d2e27db4d41c84ad9ad17ecb066bdcbd35a/ci/y2-audit)：`app-refresh.mjs`, `audit-client.mjs`, `browser.mjs`, `build-id-fixture.mjs`, `build.mjs`, `content-pack-client.mjs`, `package.json`；workflow [`y2-camera-zoom.yml`](https://github.com/dompling/y2-office/blob/2b361d2e27db4d41c84ad9ad17ecb066bdcbd35a/.github/workflows/y2-camera-zoom.yml) | 真实远近、版本/刷新、相机 |
| H06 `test/y2-click-navigation` | [`848d7ed84136a8b50f6f47eab0202a5a620c57b3`](https://github.com/dompling/y2-office/tree/848d7ed84136a8b50f6f47eab0202a5a620c57b3) | [ci/y2-audit](https://github.com/dompling/y2-office/tree/848d7ed84136a8b50f6f47eab0202a5a620c57b3/ci/y2-audit)：`audit-client.mjs`, `browser.mjs`, `build.mjs`, `package.json`；workflow [`y2-click-navigation.yml`](https://github.com/dompling/y2-office/blob/848d7ed84136a8b50f6f47eab0202a5a620c57b3/.github/workflows/y2-click-navigation.yml) | 点击/楼梯/导航实体碰撞 |
| H07 `test/y2-collapsible-hud-shoulder` | [`65a30a8c11cb5fcb40190867a1ac709e27fd6265`](https://github.com/dompling/y2-office/tree/65a30a8c11cb5fcb40190867a1ac709e27fd6265) | [ci/y2-audit](https://github.com/dompling/y2-office/tree/65a30a8c11cb5fcb40190867a1ac709e27fd6265/ci/y2-audit)：`audit-client.mjs`, `browser.mjs`, `build.mjs`, `package.json`；workflow [`y2-collapsible-hud-shoulder.yml`](https://github.com/dompling/y2-office/blob/65a30a8c11cb5fcb40190867a1ac709e27fd6265/.github/workflows/y2-collapsible-hud-shoulder.yml) | 可折叠HUD与肩后视角历史 |
| H08 `test/y2-compiled-fallback` | [`8b6d4025dbd71bbba4f53c511de695125cc03417`](https://github.com/dompling/y2-office/tree/8b6d4025dbd71bbba4f53c511de695125cc03417) | [ci/y2-compiled-fallback](https://github.com/dompling/y2-office/tree/8b6d4025dbd71bbba4f53c511de695125cc03417/ci/y2-compiled-fallback)：`build-identity-real-bun.mjs`, `bun-http-browser.mjs`, `fallback-probe-browser.mjs`, `package.json`, `tls-transport.mjs`；workflow [`y2-compiled-fallback.yml`](https://github.com/dompling/y2-office/blob/8b6d4025dbd71bbba4f53c511de695125cc03417/.github/workflows/y2-compiled-fallback.yml) | 公开实际Bun、编译HTTP/opaque/fallback |
| H09 `test/y2-compiled-https` | [`724a82d1822808bb0428d26317bcadb46bbd5b1d`](https://github.com/dompling/y2-office/tree/724a82d1822808bb0428d26317bcadb46bbd5b1d) | [ci/y2-compiled-https](https://github.com/dompling/y2-office/tree/724a82d1822808bb0428d26317bcadb46bbd5b1d/ci/y2-compiled-https)：`audit-client.mjs`, `browser.mjs`, `build-identity-real-bun.mjs`, `build.mjs`, `bun-http-browser.mjs`, `content-pack-client.mjs`, `package.json`, `tls-transport.mjs`；workflow [`y2-compiled-https.yml`](https://github.com/dompling/y2-office/blob/724a82d1822808bb0428d26317bcadb46bbd5b1d/.github/workflows/y2-compiled-https.yml) | 编译产物独立HTTPS原型 |
| H10 `test/y2-content-pack-v2` | [`55232e4a26818e9a26d0501deb8e64d4c24c572f`](https://github.com/dompling/y2-office/tree/55232e4a26818e9a26d0501deb8e64d4c24c572f) | [ci/y2-audit](https://github.com/dompling/y2-office/tree/55232e4a26818e9a26d0501deb8e64d4c24c572f/ci/y2-audit)：`audit-client.mjs`, `browser.mjs`, `build.mjs`, `content-pack-client.mjs`, `package.json`；workflow [`y2-adaptive-aa.yml`](https://github.com/dompling/y2-office/blob/55232e4a26818e9a26d0501deb8e64d4c24c572f/.github/workflows/y2-adaptive-aa.yml) | 数据内容包注册/卸载/哈希 |
| H11 `test/y2-fixed-rear-camera` | [`dfaf935ef22af3df7419b103f00d5e8a862be2d0`](https://github.com/dompling/y2-office/tree/dfaf935ef22af3df7419b103f00d5e8a862be2d0) | [ci/y2-audit](https://github.com/dompling/y2-office/tree/dfaf935ef22af3df7419b103f00d5e8a862be2d0/ci/y2-audit)：`app-refresh.mjs`, `audit-client.mjs`, `browser.mjs`, `build-id-fixture.mjs`, `build-texture-fixture.mjs`, `build.mjs`, `content-pack-client.mjs`, `package.json`, `rear-browser.mjs`, `texture-browser.mjs`, `version-status.mjs`；[ci/y2-compiled-fallback](https://github.com/dompling/y2-office/tree/dfaf935ef22af3df7419b103f00d5e8a862be2d0/ci/y2-compiled-fallback)：`build-identity-real-bun.mjs`, `bun-http-browser.mjs`, `fallback-probe-browser.mjs`, `package.json`, `tls-transport.mjs`；workflow [`y2-camera-zoom.yml`](https://github.com/dompling/y2-office/blob/dfaf935ef22af3df7419b103f00d5e8a862be2d0/.github/workflows/y2-camera-zoom.yml), [`y2-fixed-rear-camera.yml`](https://github.com/dompling/y2-office/blob/dfaf935ef22af3df7419b103f00d5e8a862be2d0/.github/workflows/y2-fixed-rear-camera.yml) | 历史后背相机、纹理、版本状态 |
| H12 `test/y2-game-core-profile-batching` | [`3c5457d4a20342ff6324839f7d6c341a0e51d732`](https://github.com/dompling/y2-office/tree/3c5457d4a20342ff6324839f7d6c341a0e51d732) | [ci/y2-audit](https://github.com/dompling/y2-office/tree/3c5457d4a20342ff6324839f7d6c341a0e51d732/ci/y2-audit)：`audit-client.mjs`, `browser.mjs`, `build.mjs`, `package.json`；workflow [`y2-adaptive-aa.yml`](https://github.com/dompling/y2-office/blob/3c5457d4a20342ff6324839f7d6c341a0e51d732/.github/workflows/y2-adaptive-aa.yml) | 性能probe、静态合批A/B |
| H13 `test/y2-gear-hud-shoulder` | [`7fff1987e153e5f2fc9a7c6641e4536f9bc22e80`](https://github.com/dompling/y2-office/tree/7fff1987e153e5f2fc9a7c6641e4536f9bc22e80) | [ci/y2-audit](https://github.com/dompling/y2-office/tree/7fff1987e153e5f2fc9a7c6641e4536f9bc22e80/ci/y2-audit)：`audit-client.mjs`, `browser.mjs`, `build.mjs`, `package.json`；workflow [`y2-gear-hud-shoulder.yml`](https://github.com/dompling/y2-office/blob/7fff1987e153e5f2fc9a7c6641e4536f9bc22e80/.github/workflows/y2-gear-hud-shoulder.yml) | 齿轮HUD与相机历史 |
| H14 `test/y2-island-static-batching` | [`11268c0d9d184608f0f9df75175ac5f2b480d990`](https://github.com/dompling/y2-office/tree/11268c0d9d184608f0f9df75175ac5f2b480d990) | [ci/y2-audit](https://github.com/dompling/y2-office/tree/11268c0d9d184608f0f9df75175ac5f2b480d990/ci/y2-audit)：`audit-client.mjs`, `browser.mjs`, `build.mjs`, `content-pack-client.mjs`, `package.json`；workflow [`y2-adaptive-aa.yml`](https://github.com/dompling/y2-office/blob/11268c0d9d184608f0f9df75175ac5f2b480d990/.github/workflows/y2-adaptive-aa.yml) | 岛屿静态合批、真实咖啡拾取 |
| H15 `test/y2-manual-camera` | [`5b53b09acd47928166f17613b82624981fe69a03`](https://github.com/dompling/y2-office/tree/5b53b09acd47928166f17613b82624981fe69a03) | [ci/y2-audit](https://github.com/dompling/y2-office/tree/5b53b09acd47928166f17613b82624981fe69a03/ci/y2-audit)：`app-refresh.mjs`, `audit-client.mjs`, `autonomy-db.mjs`, `autonomy-race-db.mjs`, `autonomy-ui-cross.mjs`, `autonomy-ui-races.mjs`, `autonomy-ui.mjs`, `browser.mjs`, `build-id-fixture.mjs`, `build-texture-fixture.mjs`, `build.mjs`, `coffee-browser.mjs`, `content-pack-client.mjs`, `display-browser.mjs`, `fixture-transport.mjs`, `island-lounger-browser.mjs`, `island-rest-browser.mjs`, `manual-camera-browser.mjs`, `next-browser.mjs`, `npc-browser.mjs`, `npc-wall-clock.mjs`, `occupied-browser.mjs`, `package.json`, `persistent-cache-browser.mjs`, `physical-browser.mjs`, `pickup-only-browser.mjs`, `portrait-ui.mjs`, `rear-browser.mjs`, `role-resume-browser.mjs`, `scrollbar-browser.mjs`, `seat-reroute-browser.mjs`, `taskboard-browser.mjs`, `texture-browser.mjs`, `version-status.mjs`；[ci/y2-compiled-fallback](https://github.com/dompling/y2-office/tree/5b53b09acd47928166f17613b82624981fe69a03/ci/y2-compiled-fallback)：`build-identity-real-bun.mjs`, `bun-http-browser.mjs`, `fallback-probe-browser.mjs`, `package.json`, `tls-transport.mjs`；workflow [`y2-camera-zoom.yml`](https://github.com/dompling/y2-office/blob/5b53b09acd47928166f17613b82624981fe69a03/.github/workflows/y2-camera-zoom.yml), [`y2-fixed-rear-camera.yml`](https://github.com/dompling/y2-office/blob/5b53b09acd47928166f17613b82624981fe69a03/.github/workflows/y2-fixed-rear-camera.yml), [`y2-manual-camera.yml`](https://github.com/dompling/y2-office/blob/5b53b09acd47928166f17613b82624981fe69a03/.github/workflows/y2-manual-camera.yml), [`y2-persistent-motion.yml`](https://github.com/dompling/y2-office/blob/5b53b09acd47928166f17613b82624981fe69a03/.github/workflows/y2-persistent-motion.yml) | 手动视角、气泡、家具、咖啡、高椅、头像 |
| H16 `test/y2-mobile-render-transaction` | [`698d2e01ae278be9b869634d7fc3597031750e7d`](https://github.com/dompling/y2-office/tree/698d2e01ae278be9b869634d7fc3597031750e7d) | [ci/y2-audit](https://github.com/dompling/y2-office/tree/698d2e01ae278be9b869634d7fc3597031750e7d/ci/y2-audit)：`audit-client.mjs`, `browser.mjs`, `build.mjs`, `package.json`；workflow [`y2-mobile-render-transaction.yml`](https://github.com/dompling/y2-office/blob/698d2e01ae278be9b869634d7fc3597031750e7d/.github/workflows/y2-mobile-render-transaction.yml) | 移动渲染事务/回退 |
| H17 `test/y2-mobile-selectable-hd` | [`51437ae09e5c26a5d17b71e1bd74a12cd55b8ab0`](https://github.com/dompling/y2-office/tree/51437ae09e5c26a5d17b71e1bd74a12cd55b8ab0) | [ci/y2-audit](https://github.com/dompling/y2-office/tree/51437ae09e5c26a5d17b71e1bd74a12cd55b8ab0/ci/y2-audit)：`audit-client.mjs`, `browser.mjs`, `build.mjs`, `package.json`；workflow [`y2-mobile-selectable-hd.yml`](https://github.com/dompling/y2-office/blob/51437ae09e5c26a5d17b71e1bd74a12cd55b8ab0/.github/workflows/y2-mobile-selectable-hd.yml) | 移动独立HD与采样 |
| H18 `test/y2-motion-controls` | [`107753e5d12853818ce8c07326c726c8dd6ac3ca`](https://github.com/dompling/y2-office/tree/107753e5d12853818ce8c07326c726c8dd6ac3ca) | [ci/y2-audit](https://github.com/dompling/y2-office/tree/107753e5d12853818ce8c07326c726c8dd6ac3ca/ci/y2-audit)：`app-refresh.mjs`, `audit-client.mjs`, `browser.mjs`, `build-id-fixture.mjs`, `build.mjs`, `content-pack-client.mjs`, `package.json`；workflow [`y2-adaptive-aa.yml`](https://github.com/dompling/y2-office/blob/107753e5d12853818ce8c07326c726c8dd6ac3ca/.github/workflows/y2-adaptive-aa.yml) | 移动、摇杆、构建/版本 |
| H19 `test/y2-navigation-spatial-index` | [`aaa307268c9c6f5061cec32b8e08e9baa1e4563e`](https://github.com/dompling/y2-office/tree/aaa307268c9c6f5061cec32b8e08e9baa1e4563e) | [ci/y2-audit](https://github.com/dompling/y2-office/tree/aaa307268c9c6f5061cec32b8e08e9baa1e4563e/ci/y2-audit)：`audit-client.mjs`, `browser.mjs`, `build.mjs`, `package.json`；workflow [`y2-adaptive-aa.yml`](https://github.com/dompling/y2-office/blob/aaa307268c9c6f5061cec32b8e08e9baa1e4563e/.github/workflows/y2-adaptive-aa.yml) | 路径/碰撞空间索引 |
| H20 `test/y2-office-almond-slate` | [`b5042a8e4bc36e0e7f517a2c941a6641ee90ac28`](https://github.com/dompling/y2-office/tree/b5042a8e4bc36e0e7f517a2c941a6641ee90ac28) | [ci/y2-audit](https://github.com/dompling/y2-office/tree/b5042a8e4bc36e0e7f517a2c941a6641ee90ac28/ci/y2-audit)：`audit-client.mjs`, `browser.mjs`, `build.mjs`, `package.json`；workflow [`y2-office-almond-slate.yml`](https://github.com/dompling/y2-office/blob/b5042a8e4bc36e0e7f517a2c941a6641ee90ac28/.github/workflows/y2-office-almond-slate.yml) | 办公室色板真实材质 |
| H21 `test/y2-office-cozy-cartoon` | [`b116f799c230950d41522c0a10455bc26aa6f9de`](https://github.com/dompling/y2-office/tree/b116f799c230950d41522c0a10455bc26aa6f9de) | [ci/y2-audit](https://github.com/dompling/y2-office/tree/b116f799c230950d41522c0a10455bc26aa6f9de/ci/y2-audit)：`audit-client.mjs`, `browser.mjs`, `build.mjs`, `package.json`；workflow [`y2-office-cozy-cartoon.yml`](https://github.com/dompling/y2-office/blob/b116f799c230950d41522c0a10455bc26aa6f9de/.github/workflows/y2-office-cozy-cartoon.yml) | 办公室圆角/TV/美术 |
| H22 `test/y2-persistent-motion` | [`51740f42de5afbcf245cfb124daecbd8258be0c1`](https://github.com/dompling/y2-office/tree/51740f42de5afbcf245cfb124daecbd8258be0c1) | [ci/y2-audit](https://github.com/dompling/y2-office/tree/51740f42de5afbcf245cfb124daecbd8258be0c1/ci/y2-audit)：`app-refresh.mjs`, `audit-client.mjs`, `autonomy-db.mjs`, `autonomy-race-db.mjs`, `autonomy-ui-cross.mjs`, `autonomy-ui-races.mjs`, `autonomy-ui.mjs`, `browser.mjs`, `build-id-fixture.mjs`, `build-texture-fixture.mjs`, `build.mjs`, `content-pack-client.mjs`, `display-browser.mjs`, `next-browser.mjs`, `npc-browser.mjs`, `npc-wall-clock.mjs`, `package.json`, `persistent-cache-browser.mjs`, `rear-browser.mjs`, `role-resume-browser.mjs`, `scrollbar-browser.mjs`, `seat-reroute-browser.mjs`, `taskboard-browser.mjs`, `texture-browser.mjs`, `version-status.mjs`；[ci/y2-compiled-fallback](https://github.com/dompling/y2-office/tree/51740f42de5afbcf245cfb124daecbd8258be0c1/ci/y2-compiled-fallback)：`build-identity-real-bun.mjs`, `bun-http-browser.mjs`, `fallback-probe-browser.mjs`, `package.json`, `tls-transport.mjs`；workflow [`y2-camera-zoom.yml`](https://github.com/dompling/y2-office/blob/51740f42de5afbcf245cfb124daecbd8258be0c1/.github/workflows/y2-camera-zoom.yml), [`y2-fixed-rear-camera.yml`](https://github.com/dompling/y2-office/blob/51740f42de5afbcf245cfb124daecbd8258be0c1/.github/workflows/y2-fixed-rear-camera.yml), [`y2-persistent-motion.yml`](https://github.com/dompling/y2-office/blob/51740f42de5afbcf245cfb124daecbd8258be0c1/.github/workflows/y2-persistent-motion.yml) | 持续缓存、移动、NPC、角色恢复、AI竞态 |
| H23 `test/y2-world-manager-core` | [`c18ada5d552992c36894ec4196750b1e9e105915`](https://github.com/dompling/y2-office/tree/c18ada5d552992c36894ec4196750b1e9e105915) | [ci/y2-audit](https://github.com/dompling/y2-office/tree/c18ada5d552992c36894ec4196750b1e9e105915/ci/y2-audit)：`audit-client.mjs`, `browser.mjs`, `build.mjs`, `package.json`；workflow [`y2-adaptive-aa.yml`](https://github.com/dompling/y2-office/blob/c18ada5d552992c36894ec4196750b1e9e105915/.github/workflows/y2-adaptive-aa.yml) | WorldManager切图事务、真实HUD/触控 |
| H24 `test/y2-world-prepared-assets` | [`7076c62ea338080cace9a082492ddcacc8d0ae9b`](https://github.com/dompling/y2-office/tree/7076c62ea338080cace9a082492ddcacc8d0ae9b) | [ci/y2-audit](https://github.com/dompling/y2-office/tree/7076c62ea338080cace9a082492ddcacc8d0ae9b/ci/y2-audit)：`audit-client.mjs`, `browser.mjs`, `build.mjs`, `package.json`；workflow [`y2-adaptive-aa.yml`](https://github.com/dompling/y2-office/blob/7076c62ea338080cace9a082492ddcacc8d0ae9b/.github/workflows/y2-adaptive-aa.yml) | 预解析、资源租约与世界交接 |

## 3. 安全复用某一历史套件

历史fixture的 scripts/workflow 会读取自身源与精确产品路径，部分脚本参数和schema是旧版本。先在独立审计clone检出完整脚本SHA、读取它自己的 package/README/真实 workflow 命令，再将 PRODUCT 指向需要验收的独立产品。旧默认镜头/动态NPC 0.48m规则已明确被取代，不能用删除断言、改变业务或换设备取结果通过。若没有同代图片/实际资源/正式SDK、先标阻塞。不要直接派发旧Actions或改workflow以绕过权限；用户要求真实本地即可，只有必需才Actions。

~~~sh
# 示例：取得历史 H15 精确测试源，产品仍是你当前独立 checkout。
# 先在临时隔离目录准备审计仓库（公共 repo，不抄生产数据）。
git clone --filter=blob:none --no-checkout https://github.com/dompling/y2-office.git /isolated/y2-audit-scripts
git -C /isolated/y2-audit-scripts checkout --detach 5b53b09acd47928166f17613b82624981fe69a03
export PRODUCT_SHA="$(git -C "$PRODUCT" rev-parse HEAD)"
cd /isolated/y2-audit-scripts/ci/y2-audit
npm install --ignore-scripts --no-audit --no-fund --no-package-lock
npx --no-install playwright install chromium
# 原真实工作流已使用下列命令；针对当前候选先核每个观察钩子与旧预期。
node build.mjs "$PRODUCT"
DEVICE=desktop node physical-browser.mjs
DEVICE=mobile node occupied-browser.mjs
DEVICE=mobile node coffee-browser.mjs
MANUAL_DEVICE=mobile MANUAL_PHASE=speech-gestures node manual-camera-browser.mjs
# 真实高椅/独立地图入口原脚本接受产品目录，保留每合法椅/完整时间轴：
DEVICE=desktop node island-rest-browser.mjs "$PRODUCT"
DEVICE=mobile node island-lounger-browser.mjs "$PRODUCT"
# H22对应脚本位于同路径，以其完整脚本SHA和实际workflow为准：
Y2_TEST_MODULES="$PWD/node_modules" Y2_CACHE_OUT="$PWD/cache-out"   node persistent-cache-browser.mjs "$PRODUCT"
NPC_OUT="$PWD/npc-out" PRODUCT_SHA="$PRODUCT_SHA" node npc-browser.mjs "$PRODUCT"
PRODUCT_SHA="$PRODUCT_SHA" node npc-wall-clock.mjs "$PWD/npc-out/site" "$PWD/npc-out/wall"
~~~

H08/H09正式编译隔离旧入口：进入实际钉H08的ci/y2-compiled-fallback或H09的ci/y2-compiled-https，按其package/真实工作流执行 `BUN_FIXTURE_OUTPUT=... bun build-identity-real-bun.mjs "$PRODUCT"`、`BUN_HTTP_DEVICE=mobile node bun-http-browser.mjs "$PRODUCT"`，H08还包含 `FALLBACK_PROBE_DEVICE=mobile node fallback-probe-browser.mjs "$PRODUCT"`。这些实际脚本/命令源已核，不称在新版本重复执行通过。当脚本依赖旧入口/生成文件/外部SDK时必须如实适配和重新实测，不悄悄模拟成功。

新回归发现缺口：先查[矩阵稳定ID](../../docs/regression-matrix.md)，保留旧真实失败脚本pin和业务规则变化，再加入新红→绿可复现测试，更新矩阵/入口索引、README、实际测试报告。测试证据如环境重建保全zip/patch/树hash，不能把丢失的旧commit元数据假称仍存在；同精确树重建另记真实新SHA。

### God 双层观察（隔离真实渲染夹具）

先按 actor-passthrough 目录 README 构建并核对精确 product SHA。使用 `PRODUCT_SHA=<sha> FREE_LOCAL=1 DEVICE=desktop|mobile|small node god-floor-browser.mjs` 分别验 1366×768、390×844、320×568。默认 transport 按已有规范，FREE_LOCAL 仅隔离 HTTPS route，不是正式 Muse 网络；输入为真实鼠标/触摸事件，时钟 replay 只供原有固定步物理输入。对照基线可用 `EXPECT_BASELINE=1`，原真实红保留。结果包含实际楼层根、投影角点、原生旋转轨迹、用户手动pan/zoom、原生地面拾取和楼梯轨迹、截图及 pin，任何断言失败 exit 非零。
