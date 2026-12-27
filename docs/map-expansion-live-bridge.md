# 办公室扩建在线桥接（候选）
## 真实生产入口
原候选的共享蓝图、地图门洞和 OfficeScene staged 首帧事务已具备；本轮新增三项原生 Space action，并通过原 App 的 typed RPC 读入生效版。
- readActiveExpansion({knownRevision})：读已生效版本；未变时无正文，变化时返回 committed snapshot 或新 revision 的 null（回滚原地图）。不读出草稿/审批/其他私有数据。App 2.5秒定期检查，失焦停止、返回重验，不重构整个页面或重复构建。
- expansionTool({tool,argumentsJson})：实际认证的本地主人方可调用，固定15工具名、严格参数/地图围栏/资产目录、原子追加CAS、预览指纹。现有 settings 独立键空间，无数据库迁移；不允许直接文件、shell、配置、密钥、任意DB键、调用者身份字段。
- approveExpansionPreview({kind,base,targetRevision,digest})：独立的真实本地主人批准动作。服务器从 ctx.viewer.isOwner 和 source=local 验证身份，重新取得精确预览并检查指纹/修订；只有确认有效才创建不可变批准回执，审批本身不生效。commit/rollback 再校验并读回真实批准回执。禁止外部服务用传入的 owner/approved 或模拟 viewer 替代。

## 外部MCP服务接入（由实际宿主安静执行）
实际 Y2测试 旧工具列表无 map_status/commit。外部服务设计文件不在当前已授权读取的工作区。仓库提供 server/src/world/expansionMcpBridge.ts 的 createExpansionMcpBridge(transport)：tools 为严格15工具定义，invoke 通过实际认证的 Space action transport 只调用 expansionTool。批准动作不暴露为普通扩建MCP工具。宿主必须使用自己已验证的 owner-bound Space action 传输，不能接受工具用户的身份/Token/任意 action 名称；失败明确报错，不回退到本地成功。

## 正式首次构建和已经获批布局的生效顺序
1. 先正式 SDK 构建并核对候选源码 SHA/新 buildId；此时不自动创建或激活任何扩建。确认证明三项 action 注册，实际 MCP 宿主注册 15 工具并对账 list/map_status。
2. 从实际扩建工具 map_status 读 revision，生产若已有新数据必须保全，禁止覆盖已存在的私人或生效版本。只在空状态 base=0 创建样板 draft_create(sample=cardroom)，真实 preview 验证10/10座位并核对已获批的双端预览/蓝图及 digest。
3. 若真实预览与用户认可的布局一致，在真实 Space 用户/其已授权 owner 代理的身份中调用 approveExpansionPreview(kind=commit, base=实际draft revision, targetRevision=base+1, digest=实际preview)。然后实际 MCP commit 使用同一准确 base/digest，保存实际回执；不能将测试夹具的来源字段复制给生产。
4. readActiveExpansion/map_status 读回实际新 activeRevision，Space 真实页面应自动检查修订及首帧事务，不需要第2次构建；实际设备截图与网络版本、坐点、移位、失败处理、防回退需核对。测试回滚使用隔离数据库，不为了测试摧毁已经确认的线上房间。生产若失败，使用明确批准的 rollback 新回滚版本恢复原楼。

## 共同导航和服务器编译边界
原地图的实际 colliders/circles/stair/bounds 被原样提取到 server/src/world/y2OfficeNavigation.ts；客户端地图引用同一份数据。原 pure compile、route、navigation、navigationIndex、navigationSurface 以及已校准座点 kitSeats 迁到 server/src/world 并在旧客户端路径 re-export，避免重复坐标和服务端引入 DOM/Three 或 GLB。实际视觉站点扩展在 client/src/world/runtime/expansionMap.ts，服务器验证使用相同 expandedNavigation，不参与渲染。

## 固定牌桌机位
纳入已测试 cardroomView.ts、固定镜头/退出精确复位的独立实际构图fixture。现有仓库没有真实德州或川麻牌局生命周期/服务端牌局状态，因此尚不能声称开局真实游戏事件已接通。后续真实游戏主持验证玩家实际到座，发出局ID、已生效地图修订、本人桌位及结束事件，接到该契约并拦截正式 OfficeScene 的相机输入；现有相机平滑过渡必须实测，不能用构图演示冒充牌局。

## 测试边界
实际 isolated Bun SQLite/Drizzle handler 与真实浏览器使用同一 polling hook、OfficeScene，独立夹具 transport 不包含真实 Muse 身份或外部员工。原 SDK 私有依赖未装在云电脑，只做 public Bun 外部化SDK bundle/strict共享模块；正式 SDK 构建及实际 MCP 宿主/真机GPU仍待核对。当前提交绝不自动部署或生效任何蓝图。禁止真钱交易、恢复商店或建造弹窗。
