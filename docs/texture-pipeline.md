# Y2 纹理素材管线：离线审核与 KTX2 预检（不启用运行时）

状态：**仅开发工具/规范，不启用 KTX2 或任何新材质。** 基线 f15ff85（2026122502 · d3792de55f5536a4）；生产 GLB、纹理、地图、首屏、权限、CSP 和 decoder 都不改。真正的 GPU / Muse 浏览器验证是后续独立候选。

## 一、当前资产核查（真实交付字节）
脚本读取当前实际 assets 目录49项，其中10个交付GLB gzip、对应可选原GLB和29张独立图片。gzip解压后才是运行读取的GLB。对每图记录 MIME、尺寸、SHA-256、字节、材质slot（包括扩展）、fallback / KTX2 / WebP source索引；估算RGBA全mip和4×4块16bytes/块的理论字节。**这些不是实测GPU占用、压缩后传输体积，也不计全部几何、额外纹理实例/渲染目标。**

|地图/角色|真实嵌入图数与图字节|baseColor/normal/MR/AO 材质slot数|估计RGBA mip / 4×4 block mip|
|---|---|---|---|
|Y2 双层办公室|69（66 JPEG、3 PNG），1,451,028 B|46 / 25 / 6 / 2|59.51 / 14.90 MiB|
|晴屿岛|42 JPEG，763,476 B|23 / 14 / 7 / 0|49.41 / 12.36 MiB|
|光能站|18（16 JPEG、2 PNG），1,389,436 B|14 / 3 / 1 / 0；另3 emissive|101.64 / 25.42 MiB|
|Mint 模板|3 JPEG，118,555 B|1 / 1 / 1 / 0|12.00 / 3.00 MiB|
|六个 accessory|0|0|0|

办公室多数512或256，部分387×512、512×205/102等非2次幂；晴屿3张512×181；光能站3张2048²及4张960×340。不得粗暴拉伸NPOT。六张独立 tex-*.webp（640或768方图）只留资产目录，当前无运行时import，不能宣称已用在墙地家具或有对应Normal/ORM。原始包装缺失/不一致禁止静默修：
- 办公室、晴屿、Mint 原始与gzip解压完全一致。
- 光能站只有gzip（缺独立原GLB）。
- 六个角色 accessory 原GLB和gzip解压SHA/大小不同；实际核对BIN payload同字节，JSON差异仅asset generator/extras 与 bufferViews.target（交付有target）。不覆盖原文件、不重新gzip；审计输出保留两份SHA/大小和差异。

## 二、真实调用链与阻塞
1. 源码 client/src/maps 与 plugins 静态import资产 → scripts/generate-compiled-delivery.mjs 只识别 .glb.gz/.jpg，独立lazy payload和SHA pin → plugins/assetRuntime.ts AssetSession / contentManifest.ts / HTTP及编译模块回退。既有 textureResource 是JPEG，manifest v2仅asset.jpeg，字节和HTTP MIME亦限制JPEG。不能只改后缀/放宽白名单；新variant要单独类型、完整内容哈希/字节限额、明确 capability/schema兼容，保留跨端可达候选与安全校验。
2. plugins/embeddedTextures.ts parseEmbeddedGltf 注册r161 parser plugin并覆盖 loadImageSource，用validate bytes→createImageBitmap或HTML data image解码，只接受PNG/JPEG。即使注册 KTX2Loader，当前覆盖方法仍忽略加载器实参、会拒 image/ktx2；不得让白纹理替代失败。Three r161 的 KHR_texture_basisu 扩展依赖 setKTX2Loader，再走 parser.loadTextureImage(textureIndex,extension.source,loader)；普通PNG/JPEG路径必须保留。
3. engine/assetStreamer.ts 的 TextureManifestEntry / selectTextureVariant 是预留合同，现仅测试引用，运行时未接。不能把参数 detectTextureSupport(true) 当设备实际支持；必须等实际renderer探测、Worker/WASM和解码成功。r161 可能落到RGBA32，不能因此声称GPU节约。
4. 锁定Three版本为0.161.0（公开复现依赖与原文件依赖对应；正式私有SDK文件不可访问）。同版本 Basis 包含 basis_transcoder.js 62,337 B，SHA-256 48a0ef319a28bf0224ee88ded34f74eaf97c175bba9eb18b47fb9720510ad6c4；basis_transcoder.wasm 499,935 B，SHA-256 79ae97d781e10a566659c689b7bb1de91726453f55f9f5e3bcc07a4e3904070f（相应Apache-2.0许可，未来引入须按实际发行版保留许可证/归因）。合计562,272 B raw，不是网络下载实测。r161 init按路径FileLoader读取二进制和JS，再构造Blob Worker；实际Muse iframe/CSP、MIME、Worker/WASM权限未知。r161不可直接照抄最新Loader parse API；其buffer传入Worker可能转移所有权，不能detach AssetSession持久缓存中的byte lease。源文件/正确版本/哈希/缓存/取消/资源回收需受控。

## 三、离线审核和 staged variant 合同
只需 Node 或项目Bun，不需要Three、图形设备、SDK或联网；本工具不改文件、不自动压缩、不产生可加载资源、不进入编译入口。

    node scripts/texture-pipeline-audit.mjs audit client/src/assets > /tmp/y2-texture-inventory.json
    node scripts/texture-pipeline-audit.mjs inspect staging/wood-normal.ktx2 normal
    node scripts/texture-pipeline-audit.mjs preflight staging/texture-plan.json staging
    bun test tests/texture-pipeline-audit.test.mjs

预检 manifest 是**独立开发合同**，非运行时插件清单。结构为 schemaVersion=1、entries数组（最多64）；每条严格 id/channel/provenance/alpha/source/fallback/ktx2，不接受未知字段、URL、绝对路径、父目录或symlink。三文件对象分别含 file（该阶段目录内的简单文件名）、sha256（真实已计算的64位hex）、bytes/width/height（真实值）。channel允许 baseColor、emissive、normal、orm、occlusion、metallicRoughness、data；provenance须真实来源/license和对应材质/UV/channel说明，明确alpha是否有实际用途。禁止拿同一张diffuse换标签冒充normal/ORM；同哈希不跨语义重复，来源真实性仍须由作者/原GLB引用与人工校验，不用文件名证明整个法线语义。

- 颜色贴图 baseColor/emissive: sRGB transfer + BT.709 primaries；优先 ETC1S，英雄面/透明和压缩质量不够用 UASTC。
- 几何法线/ORM/其它独立数据：线性 transfer、unspecified primaries、UASTC；主材质法线和ORM保留完整RGB（ORM R=AO、G=roughness、B=metallic），无真实来源就暂时用原有材质，不凭空造法线或假AO；新数据母版和fallback要求无损PNG。现有JPEG数据资产保持不变，不自动转PNG冒充原始无损。
- fallback必须同尺寸的本地PNG/JPEG（颜色可JPEG，alpha/data用PNG）；真实KTX DFD源索引、alpha-channel声明、colorSpace、尺寸、mip pyramid、ETC1S/UASTC supercompression、字节区域和内容SHA严格校验。可选glTF扩展没有PNG/JPEG source视为不合法；要求扩展且无回退只能记录警告（当前不激活）。不接受替代来源静默套用。
- 提案默认512小道具/1024常规/2048英雄面；跨端可移植profile限制2次幂、4倍数、完整mip pyramids（NPOT重采样须保留UV/比例并看图）。每组fallback+KTX2候选配对总传输≤25MiB，最保守RGBA全mip估计≤64MiB，超则拆包；这些是离线预算，不是现有 GPU budget / 64MiB持久缓存重定义。完整PNG/JPEG/压缩payload真正解码、图像语义、alpha像素、normal向量和GPU质量不能仅靠头部证明。
- 离线返回 activationReady=false：测试用自制最小KTX2**结构头部**不是真实Basis bitstream，不得拿它宣称解码通过。官方CC0 FlightHelmet真实样例已查证授权（见下），二个官方raw端点503/连接超时，未获文件，不引入任何样例或假素材。后续正式转码用锁定版本Khronos KTX-Software或现有合法离线工具，记录版本/参数/输入输出哈希，另做真实硬件验收。

## 四、独立运行时候选设计与门槛（尚未实施）
- 先为办公室/晴屿少量明确材质准备真实BaseColor/Normal/ORM原始图和fallback，遵循许可；大面积材质分区域/lazy状态，不一次换全图，不把2套贴图都传入首屏。基线当前asset cache 24MiB内存原字节、64MiB持久LRU；Streamer视觉 residency默认手机48MiB/PC128MiB。RGBA fallback时估测真实GPU+所有Map/角色占用，勿把压缩传输预算误作GPU预算；光能站纹理预计最高，先独立测。
- future decoder按版本/内容哈希、可信编译资源加载，禁止任意远程脚本、宽松CSP、不安全eval或全局blob策略放行；以真实Muse允许且可复验输运方式单独实现。JS/WASM首选同源/可信宿主资源供给，确保明确 JS / application/wasm MIME、实际HTTP(S)、真实sha pin、无混合内容、错hash/403/404超时/不支持Worker时清楚失败并保留原PNG/JPEG路线。仅首次KTX2用时加载；单loader、手机1Worker/PC2先测，释放Worker/Blob URL、map lease取消，避免交互卡顿、重复下载、已取消结果污染新图。
- 若方式与当前r161封装不兼容，优先单独证明API边界和安全fallback，再评估版本升级；不得让KTX2 extension路径绕开当前已验证的嵌入字节校验或白色fallback保护。每层保持source cache、sampler、UV transform、flipY与slot正确颜色空间。加入严格src/decoder哈希、每资源预算、优雅旧插件能力迁移。
- 真实硬件 WebGL A/B（正式Muse/iOS Safari和Android/PC），检查actual compressed internal format或RGBA降级、实际冷/热传输、GPU纹理峰值、frame p95/低端手机、点椅/咖啡/人物/地图/镜头等历史回归、同机位材质/PBR/normal/ORM/alpha视觉、失败/离线缓存隔离、切图/Worker disposal。只有真浏览器解码和预算通过才启用。当前不因理论估计下调画质、不把纯CPU验收混为GPU验收。

## 五、官方参考
- Khronos KTX 2.0 specification: https://github.khronos.org/KTX-Specification/ktxspec.v2.html
- Khronos ratified KHR_texture_basisu: https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Khronos/KHR_texture_basisu/README.md
- Khronos Data Format codes: https://github.com/KhronosGroup/DataFormat/blob/main/headers/khr_df.h
- pinned Three r161 GLTFLoader: https://github.com/mrdoob/three.js/blob/r161/examples/jsm/loaders/GLTFLoader.js
- pinned Three r161 KTX2Loader: https://github.com/mrdoob/three.js/blob/r161/examples/jsm/loaders/KTX2Loader.js
- Khronos KTX Artist/Developer guides: https://github.com/KhronosGroup/3D-Formats-Guidelines
- official CC0 FlightHelmet example: https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/FlightHelmet （仅参考，不入生产；二地址未下载成功）。
