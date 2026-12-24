# Y2 数据内容包 v2（第 1 批）

这是一层独立于 Three.js 渲染和 React 的资源契约，**不是远程 JavaScript 插件**。当前三张地图仍使用已验证的 v1 地图几何/米制 Y-up 坐标/导航/碰撞/房间地址契约。v2 内容清单与 v1 地图几何 schema 分开；v2地图元数据需要建筑/物理/导航能力及必需GLB；注册一个地图资产包不等于自动提供可走的地图，不将未校准模型宣称成完整地图。

## 内容清单

参考 `examples/content-packs/hana-emblem.pack.json`。这份独立场景物件示例复用仓库中 Hana 角色既有授权 GLB；没有增加新下载素材，也没有向正式地图、角色或任务数据添加物件。它的 `assetKey` 由构建方提供的 URL 映射绑定，不是文件系统路径。允许同源明确 URL 替代 builder key，但不能同时提供两个。

- `schemaVersion: 2`：内容清单版本；`engine: {min,max}` 为闭区间整数 API 版本（当前1）。
- `id/version/kind/label`、`requiredCapabilities`：明确定义可用能力，如 `asset.glb`、`asset.jpeg`、`scene-object.model`。未知能力直接拒绝。现有编译期插件可继续使用 v1 结构。
- `dependencies`：每项明确 id、minVersion、maxVersion。缺失、版本不兼容、循环、重复、资源地址冲突，先在临时注册表验证，失败不修改当前注册表。
- `assets`：声明资源 id、版本、类型、同源 URL 或 builder key、SHA-256、必需性、压缩传输与解码后字节预算（单包总声明传输≤25MiB、解码≤64MiB，超限拆成依赖包）。SHA-256 针对解码后的 GLB/JPEG 字节；允许真实 gzip 或 gateway 已解码响应。缓存身份包含 hash，获取与缓存命中均验证，哈希出错不进入 GLTF parser/不产生租约。Hash 是内容校验，不是作者签名或权限认证；WebCrypto 不可用时 v2 拒绝。
- `model`：仅独立场景物件支持本阶段数据摆放，引用本包必需 GLB；坐标楼层、缩放、yaw 受范围校验。可选 hotspot 只能使用现有白名单功能；正式地图仍需由作者确认模型真实位置与碰撞、导航/锚点。示例 hotspot 仅供隔离渲染/拾取验证，不触碰任务数据库。
- `credits`：必填来源许可说明。内容清单未知字段拒绝；JSON 和单批资源数有上限；注册结果不可变。添加包时由可信 Host 提供 builder binding，不执行清单自带脚本，也不访问外部 URL。

## 使用

```ts
import {registerContentPacksJson} from "./plugins/contentManifest";
import {pluginRegistry} from "./plugins";
import {mountSceneObject} from "./plugins/sceneObjectsRuntime";
// packText 为可信来源的 JSON 文本，assetUrl 为构建器生成 URL。
const [pack]=registerContentPacksJson(packText,pluginRegistry,{
  pageHref:location.href,baseHref:document.baseURI,
  assetUrls:new Map([["hana-accessory",assetUrl]])
});
if(!pack?.model)throw Error("No model placement");
// context 使用现有 world-owned AssetSession、scene、targets 及几何资源。
const mounted=await mountSceneObject(pack.model,context);
// World 或独立物件卸载：
mounted.unmount();
pluginRegistry.unregister(pack.plugin.id);
```

模型工厂及资产队列无需因新包修改。现有地图的内嵌节点仍共享一个 GLB 物理租约；完整房间切块、地图导航资产分块、角色清单迁移、版本升级 UI 和远程安装流程留后续。不要将内容 hash 当作同源边界替代品或当作已有地图全部升级。
