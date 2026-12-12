# 接口约定 v1

## 2026-11-07普通任务跨日恢复返修候选

本分支的新任务操作在 `tasks.transition` payload 中固定 `expectedDate`（北京时间真实 YYYY-MM-DD），与原 requestId/taskId/transition/可选 replacementTaskId 一起持久保存，重试不改日期。它是防止旧请求落入新一天的围栏，不是回填历史的权限。客户端只有收到匹配 taskId、目标 state 和 expectedDate 的回执才清除待确认请求。

服务端先在原账号事务内查原回执：digest 匹配即返回原日期结果；无回执且 expectedDate 与本次服务器业务日不符时返回 CONFLICT，不写历史、回执或任务修订。页面清除经服务端明确拒绝的原请求后显示跨日提示，用户另行读取当天状态，再明确选择新操作和新 requestId。未知结果继续保留原请求，不自动重放或生成新请求。

expectedDate 纳入新回执 digest；三列旧 digest/旧客户端输入仍按原协议处理，已有回执不迁移。新版持久 outbox 对缺日期或日期无效的旧本机记录保留原内容并阻止发送，不猜日期；需核对原版本及历史后按授权处理。日期来自客户端仅作等值比较，服务端不接受将旧操作回写过去或预写未来。旧后端不支持此字段时明确拒绝，部署前须协调前后端版本。

此项只改变普通任务，地点手动打卡协议保持原样。详见[跨日返修与分层证据](week4/qizhen-chen/task-recovery.md)。

## 2026-11-04手动地点打卡

私有接口 `campus.checkIn` 接收 `{placeId}` 并返回 `{placeId,date,completedAt,replayed}`。`campus.checkins` 接收 `{}` 并返回服务器北京时间当天的 `{date,items:[{placeId,date,completedAt}]}`，暂停新增时附带 `writesPaused: true`。0.5.5起可附 `unavailablePlaceIds: string[]`，表示后台 `places.enabled=false` 的内置地点；省略表示无停用覆盖。通过业务placeId查目录，再在打卡事务重读真实文档ID的状态；缺行保留内置资料，重复映射、坏状态或读取失败不假称开放。下架须保留行并设置enabled=false，不能用物理删除表达。停用地点的新请求返回INVALID_INPUT，已有成功requestId仍可重放，本人历史继续可读。用户自行到达后点击完成，归属与日期取服务端。原 requestId 跨日重试可取回已提交回执，同账号、地点和日期去重。完整约定见[手动打卡](week4/xiang-hong/manual-checkin-20261104.md)。

0.5.6起，小任务入口携带公共模板`taskId`；`campus.checkIn`和当天查询`campus.checkins`接受可选`taskId`，并在结果与记录中原样返回。服务端核对本人当天的确定性任务行，新打卡要求任务仍为已选；归属、日期始终取服务器。同账号、任务、地点、北京时间日期去重，散心与阅读同地点各存一条；省略任务时保持原自由到访语义及旧ID。原成功请求在跨日、任务完成或地点下架后仍可重放，不能改任务复用requestId。历史查询仍接受`page/pageSize`，包含各任务与自由到访；记录、JSON和Markdown导出保留可选taskId，注销继续按owner清理同一集合。旧记录不猜测任务、不迁移、不恢复成新任务成果。后端先更新，再上传带taskId的客户端；来源与验证见[任务打卡修复](releases/0.5.6-task-campus.md)。

## 2026-11-02当前装配范围

以下为v0.4.0源码核对，优先于后文带日期的早期候选状态：production/backend.js已经装配account.session/profile/preferences/导出/注销、journal与review读取、公开任务和私人任务事务服务。普通默认开发入口、独立private-pilot与release:package生成的生产入口不同，不能据旧“默认未接入”描述判断最新生产装配。

除上方11月4日新增手动打卡源码外，生产校园原范围为公开读取，收藏与纠错写入返回NOT_IMPLEMENTED；review.decorations只有显式候选注入服务器目录时可用，生产未注入。私人任务源码已接线，但正式模板、共同规则与真实验收仍缺，不以服务存在证明产品已开放。逐模块修订、导出与清理见[H04接缝表](week4/xiang-hong/h04-data-seams.md)，版本与手机包差异见[H01](week4/xiang-hong/h01-version-capabilities.md)。

记录控制器在本周候选中订阅账号绑定：已建立账号退出或换号，立即清空其内存草稿与旧请求；相同绑定仍保留原requestId/payload。该客户端修复不会自动撤销已发出的服务器写入。此项不改变v1接口字段或授权策略。

接口版本仍为1。下文区分已固定的约定、显式候选与尚待共同评审的部分；当前功能/体验范围见[首页](../README.md)，源码接线见[架构](architecture.md)，后续提交状态见[增补记录](collaboration/updates.md)。职责或源码收录不代表正式入口已启用。

唯一注册表为 miniprogram/shared/contracts.js，类型提示为 shared/types.d.ts。调用统一使用 wx.cloud.callFunction，函数名 moodsky，data 为下面的请求对象；前端模块不得各自创建通信格式。

2026-10-25 本人受限测试新增私人动作 `account.session`（空 payload）和 `tasks.mine`（空 payload）；默认正式函数仍未接入。只有显式选择独立 `moodsky-private-pilot` 的预览包使用 `{request: 原v1请求, sessionScope?: 服务器账号范围}` 传输层，原 v1 信封保持严格。范围标记不代替本次平台身份，重试固定原函数/环境/账号范围。服务端测试账号使用明确标记的加密伪名，不复用或迁移正式账号；详见[受限测试接口与边界](deployment/private-pilot-20261025.md)。

```json
{
  "apiVersion": "1",
  "requestId": "req_example_001",
  "action": "journal.upsert",
  "payload": {
    "date": "2026-10-11",
    "weather": "SUNNY",
    "tags": ["REST"],
    "text": "",
    "expectedVersion": 0
  }
}
```

requestId 是8—80个字母、数字、下划线或短横线；每次新的逻辑操作一个 ID。同一次失败重试复用原对象，不能改变 payload 或生成新 ID。它是去重标识，不是访问凭证；不要放正文、身份或密钥。

成功示例：

```json
{
  "apiVersion": "1",
  "requestId": "req_example_001",
  "ok": true,
  "data": { "app": "MoodSky", "version": "0.2.3", "stage": "foundation" }
}
```

失败示例：

```json
{
  "apiVersion": "1",
  "requestId": "req_example_001",
  "ok": false,
  "error": { "code": "NOT_IMPLEMENTED", "message": "此功能正在开发，尚未保存或修改任何数据。" }
}
```

无有效 requestId 的非法请求返回 requestId:null。客户端校验版本和 requestId，拒绝串请求或不完整结果。错误不能暴露平台堆栈、原始账号、私人输入或下载凭证。失败由 AppError 传给页面，页面保留本次输入；当前未实现任何自动写入重试。

2026-10-23 声明同步：共享 `ApiResult` 的失败 requestId 为 `string|null`，成功仍为 string；`JournalEntry` 是不含 ownerId 的客户端投影，和输入、回顾标记一起复用自定义天气判别联合。`npm run typecheck` 检查正常及禁止样例，并纳入本地和 GitHub quality；它只验证声明，不取代运行时校验、云端实测或成员共同评审。

## 已固定的记录输入

journal.upsert 的 payload 只允许 date、weather、weatherName、tags、text、expectedVersion。日期必须真实；天气和标签按共享白名单校验；正文按码点计数，允许为空。新建 expectedVersion:0，编辑传当前版本；tags/text 缺省为空数组/空字符串。

2026-10-22天气扩展：晴天SUNNY、多云PARTLY_CLOUDY、阴天CLOUDY、雨天RAINY、雷雨STORMY、台风TYPHOON、自定义CUSTOM。风雨、雷雨和原暴雨占位合为STORMY，不增加HEAVY_RAIN编码，不修改既有STORMY记录。CUSTOM必须提供weatherName：去除首尾空白后1—20个Unicode码点、单行，不接受控制字符；其他天气不接受weatherName。标签/正文仍可留空。

例如：`{"date":"2026-10-22","weather":"CUSTOM","weatherName":"雨后彩虹😀","expectedVersion":0}`。get及保存结果的entry保留名称；私人月历、档案和时间线标记在CUSTOM时增加weatherName，继续排除正文/标签/身份。分布固定返回七类，自定义名称归入CUSTOM计数，不为每个名字新增类别。删除墓碑、删除账本和回执不保留名称；导出JSON保留名称，Markdown按文本转义。详见[实现与兼容边界](week2/xiang-hong/weather-options-20261022.md)。

接口版本仍为1，旧五类请求字段和存储无需改写；旧客户端无法识别新增编码，实际启用前须统一前后端版本，不能先向旧客户端写入新类别。正式入口的身份/存储门禁仍保留，本次没有云端部署。

创建成功的最终类型仍需评审；ownerId 由服务器写入，不作为客户端输入或公共投影。服务端必须区分新建30天窗口与旧记录编辑，并用原子唯一/版本规则处理竞争。正式入口仍只执行校验并返回未实现；2026-10-18 的显式注入候选已实现本地版本、去重及删除闭环，尚未完成真实数据库验收，见 [候选说明](local-journal-backend.md)。

## 校园资料接口（第二周显式候选）

2026-11-02产品方向已调整为[福大地点推荐与手动打卡](week4/campus-recommendation-checkin.md)：本周不接地图/定位/导航，照片上传后续安排。下文location等字段保留已实现协议的历史兼容说明，不要求客户端采集或地图展示。地点关联打卡的新写入/私人历史契约仍需相关负责人PR确认；现有tasks.transition/history不能据名称推定支持placeId，本次没有新增action或开放生产能力。

第二周把 `campus.*` 从占位推进到显式候选，并为运营后台补了五个只读 action；错误枚举同时新增 `NOT_FOUND`。这些兼容增加经[PR #72整合审查](reviews/2026-10-28-pr72-integration.md)，只可由服务端`createCampusBackend(cloud)`注入；默认`index.js`不连接仓库。真实云端、资料核验与Web身份未完成，不能宣称后台可真实运营。

### 公开接口

| action                    | payload                                           | 结果                                            |
| ------------------------- | ------------------------------------------------- | ----------------------------------------------- |
| `campus.listPlaces`       | `campus`、`tags`、`openState`、`page`、`pageSize` | `{items,page,pageSize,total,hasMore,truncated}` |
| `campus.getPlace`         | `placeId`                                         | 地点详情                                        |
| `campus.supportResources` | 无参数；传任何字段即 `INVALID_INPUT`              | `{items,total,emptyState,truncated}`            |
| `campus.weatherPreview`   | 无参数                                            | 固定模拟说明，未变                              |

- 分页：`page` 从 1 起，`pageSize` 为 1—20，默认 10；越界返回 `INVALID_INPUT`。
- `tags` 为「任一命中」筛选（最多5个，每个1—40个Unicode码点、不含控制字符）；缺省或空数组表示不筛选，兼容既有中文标签。`campus` 精确匹配；`openState` 取 `OPEN`、`CLOSED`、`LIMITED`、`UNKNOWN`。
- 排序固定为 `campus`、`name`、`placeId` 三级，保证翻页稳定。
- 空结果返回 `items: []`、`total: 0` 且 `ok: true`，不是错误。
- `truncated: true` 表示单次读取达到上限，结果可能不完整，客户端不得当作全量。

### 公开可见规则

只有同时满足以下条件的资料才进入公开列表：`enabled === true`、`isSynthetic === false`（必须显式标记为真实）、`source` 非空白、`verifiedAt` 可解析且不晚于服务器当前时间、`validUntil` 未过期。`verificationState` 取值为 `verified`、`expiring`（14 天内到期，仍可发布）、`expired`、`unverified`、`synthetic`、`disabled`。

- 合成、未核验或已停用的资料对公开接口一律按 `NOT_FOUND` 处理，不返回半条记录。
- 过期资料仍可 `getPlace`，但标记 `stale: true`，且不再返回 `contact` 与 `location`，避免把过期联系方式发给学生。
- 公开摘要只含 `placeId`、`name`、`campus`、`tags`、`openState`、`openHours`、`address`、`recommendationReason`、`directions`、`entryRestrictions`、`accessible`、`verificationState`及公开溯源字段`source`、`verifiedAt`、`validUntil`；`_id`、`verifiedBy`、`isSynthetic` 等维护字段不对外，摘要也不含联系方式。
- `supportResources` 无已核验资料时返回空态 `emptyState.code = NO_VERIFIED_RESOURCE`，不填占位联系方式。

学生service将地点详情包装为既有页面所需`{place}`，将`tags`、开放状态、核验状态和ISO时间适配为既有页面字段与北京时间业务日期。支持资源增加`description`、`verificationState`及`verifiedAt`公开投影，service从原描述或原分类/时间/联系方式构建展示，不编造资源。没有`verificationState`的既有页面形状保持兼容；经纬度不等于坐标系已核验，适配层不开放导航。任何`truncated:true`均作为不完整响应拒绝。

### 收藏（`campus.favorites`，private）

以下为显式候选协议，学生`privateActionsReady`仍为false；正式启用前还需接入请求回执、停用竞争、导出失效和完整注销清理，并验证真实唯一索引。仅构造该工厂不代表这些生命周期条件已完成。

| operation | payload            | 结果                                                                  |
| --------- | ------------------ | --------------------------------------------------------------------- |
| `list`    | `page`、`pageSize` | `{items,page,pageSize,total,hasMore,availableCount,unavailableCount}` |
| `add`     | `placeId`          | `{favorite:{placeId,createdAt},duplicated}`                           |
| `remove`  | `placeId`          | `{placeId,removed}`                                                   |

- 归属只取服务端 `accountId`；payload 带 `ownerId`、`role` 等身份字段在路由层即被拒（`INVALID_REQUEST`）。
- `add` 以 `favorites` 唯一键 `[ownerId, placeId]` 为保证，重复收藏返回 `duplicated: true` 而非错误；`remove` 幂等，重复取消返回 `removed: false`。
- 只能收藏公开可见的地点。地点之后被停用或过期时，收藏仍保留在列表里但为 `available: false`、`place: null`，并计入 `unavailableCount`，学生仍可取消。

### 纠错（`campus.correctPlace`，private）

- payload 为 `placeId` 与 `text`；`text` 按 Unicode 码点计 1—200，空串或超长返回 `INVALID_INPUT`。
- 写入 `place_corrections`，`status: 'pending'`，`ownerId` 取服务端账号；响应固定 `published: false`，纠错内容不进任何公开接口。

### 运营读取与地点维护（operator）

新增 `admin.listPlaces`、`admin.getPlace`、`admin.listCorrections`、`admin.listTaskTemplates`、`admin.listSupportResources`，全部只读。原因是 15 个集合对客户端全部关闭读写，缺少读取入口时后台保存后无法确认写入结果，也不能查看待审纠错。

- 运营列表可见未核验、合成与停用资料，并返回 `verificationState` 说明原因；筛选支持 `campus`、`enabled`、`verificationState`。
- `admin.updatePlace` 的 `changes` 只接受 `name`、`campus`、`tags`、`openState`、`openHours`、`address`、`recommendationReason`、`directions`、`entryRestrictions`、`contact`、`accessible`、`location`、`source`、`validUntil`、`enabled`、`isSynthetic`。`verifiedAt`、`verifiedBy`、`updatedAt`、`updatedBy` 由服务端按可信账号与服务器时间盖章，客户端传入即 `INVALID_INPUT`。
- 第四周新增 `recommendationReason`、`directions`、`entryRestrictions` 均接受 1—200 Unicode 码点或 `null`，沿用成员地点资料的 `entryRestrictions` 命名；不申请 GPS、地图或照片，不代表到场或开放保证。`admin/places.html` 保存后重读；固定五地点手动打卡清单仍来自共享源码，不因维护候选保存就自动更新。
- `markVerified: true` 写入核验人与核验时间，但要求存在可追溯 `source`，否则 `INVALID_INPUT`。
- `expectedUpdatedAt`在事务内对当前行校验，每次SDK重试重新读取并生成变更；不一致返回`CONFLICT`且不写入。客户端应回传所读版本，省略时只有事务串行保护，不提供旧页面版本检查。`updatedAt`严格递增，同毫秒也产生新版本；写入要求恰好一行。提交后逐字段读回核对，`saved`表示已提交，`verified`表示读回与本次变更一致，读回未确认不能当作保存已验证。
- `admin.reviewCorrection`（第三周实现）只接受 `correctionId`、`decision`（`approved`／`rejected`）与可选 `note`（1—200 码点）。审核人和审核时间由服务端盖章；重复提交同一结论幂等返回 `reviewed: false`，已终态后改判返回 `CONFLICT`。**审核只记录纠错结论，不修改地点资料**，响应固定 `placeUpdated: false`；写入后须实际读回并逐字段确认，读回缺失或不一致为CONFLICT，不拼接假结果。要改地点仍需另走 `admin.updatePlace`。
- `admin.updateTaskTemplate`、`admin.updateSupportResource` 仍为 `NOT_IMPLEMENTED`，不返回假保存。
- 角色门禁仍只在 `router.js` 执行：停用账号返回 `ACCOUNT_DISABLED`，无 `data_operator` 授权返回 `FORBIDDEN`，客户端传入的 `role` 不参与判定。

### 校园私人数据导出与清理（第三、四周，供账号流程接入）

`domains/campus-personal.js` 向账号导出/清理执行器提供两个函数，不是新的公开 action：

| 函数                        | 输入               | 输出                                                                                                                                                                                 |
| --------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `collectPersonalCampusData` | 服务端 `accountId` | `version:2`、`favorites[{placeId,createdAt}]`、`corrections[{correctionId,placeId,text,status,createdAt,reviewedAt}]`、`checkins[{placeId,date,completedAt}]`、`counts`、`truncated` |
| `clearPersonalCampusData`   | 服务端 `accountId` | `favoritesRemoved`、`correctionsRemoved`、`checkinsRemoved`、`sharedRetained: true`                                                                                                  |

- 归属只取服务端账号，不读客户端 `ownerId`；其他账号的行不可请求。
- 重复执行清理返回 0；每条删除在事务中复核ID/归属及实际删除回执。模块不提供持久进度或删除账本，尚未接入完整清理执行器。
- `places`、`support_resources`、`task_templates` 等共享资料不随学生清理删除。
- 打卡是用户自报完成，导出只含地点、业务日期和完成时间，不含经纬度、轨迹、照片或设备位置。
- 停用后的清理由账号流程先解析可信账号再调用；本模块不自行放行或判断账号状态，也不生成导出文件、凭证或恢复标记。

## 预留接口与访问范围

| 模块    | action                                                                         | 访问                                             |
| ------- | ------------------------------------------------------------------------------ | ------------------------------------------------ |
| system  | health                                                                         | public，已实现健康响应                           |
| journal | upsert、get、delete                                                            | private                                          |
| review  | calendar、distribution、timeline、monthArchive、decorations                    | private                                          |
| campus  | listPlaces、getPlace、supportResources                                         | public，显式候选，默认未启用                     |
| campus  | favorites、correctPlace                                                        | private，显式候选，客户端仍关闭                  |
| campus  | weatherPreview                                                                 | public，已实现固定模拟说明                       |
| tasks   | suggestions、quickChoice                                                       | public                                           |
| tasks   | transition、history                                                            | private                                          |
| account | preferences、requestExport、exportStatus、downloadExport、close                | private                                          |
| account | cleanupStatus                                                                  | receipt，只允许进度查询                          |
| admin   | listPlaces、getPlace、listCorrections、listTaskTemplates、listSupportResources | operator，第二周新增的只读入口                   |
| admin   | updatePlace、reviewCorrection、updateTaskTemplate、updateSupportResource       | operator（updatePlace、reviewCorrection 已实现） |

完整 action 为“模块.名称”，如 review.calendar。除 journal.upsert 和已实现响应之外，业务 payload 与结果是待确认约定，尚未提供完整实现。前端 service 中的 date/month/windowDays/placeId/jobId 等为联调起点；后端开工前由双方在同一个接口 PR 中明确字段、空态、分页、版本、幂等与错误并补校验，不能单边改名。

favorites、preferences、decorations 等复合入口的默认正式接线仍关闭；其显式候选按各自文档约定operation，不能因默认关闭而判作没有实现。后续启用时同步客户端、注册表、生命周期和文档。未实现接口不会返回假业务数据。

## 身份门禁与变更

- public 只可返回经核验公开资料或固定模拟说明。
- private 使用可信 OPENID 查询内部 active 账号，操作自己的数据；停用状态先拒绝。
- operator 除 active 账号外还需服务端 data_operator 角色，只可维护校园资料。
- receipt 只能从受限回执解析 cleanup_status 权限，不能导出、恢复或读取日记。

错误枚举统一使用 shared/contracts.js。新增字段、action 或错误更新同一注册表和消费者；兼容增加通常不改 API_VERSION，删除/改义需版本迁移计划，不能直接破坏已合并功能。访问策略只能在接口 PR 中评审变更，不能为了演示临时跳过身份门禁。

## 实现负责人和交接

| 范围                                                                             | 主责                                      |
| -------------------------------------------------------------------------------- | ----------------------------------------- |
| journal、review及公共路由约定                                                    | Xiang Hong；业务字段由模块负责人实现      |
| campus、admin资料业务与运营角色查询                                              | Junhan Huang                              |
| tasks、account.preferences、account.close、account.cleanupStatus及小程序账号解析 | Jiawei Fang                               |
| account.requestExport、exportStatus、downloadExport与清理/到期执行               | Xiang Yu；Jiawei提供共用账号门禁          |
| Web可信身份接入                                                                  | Qizhen Chen；Xiang Hong和Junhan Huang复核 |
| 学生端调用与最终装配                                                             | Linghan Chen；各前端负责自己的模块service |

account.js后续按接口入口和执行模块拆分。Xiang Yu组织导出与清理，各业务负责人提供本人数据查询、导出失效和可重复清理能力；Jiawei先停用账号再发起清理，并校验受限进度回执；Linghan处理客户端缓存；Qizhen Cai验收完整流程。

现有默认入口仍只有微信身份路径。11月7日新增[独立 Web 后台候选](../admin/WEB-ADMIN-CANDIDATE.md)，复用严格 v1 信封和已有 admin actions；默认关闭且默认只读，不自动部署，不接入私人业务。路由的 `resolveWebAccount` 仅由该入口在验证本次平台上下文后注入，现有微信解析不变。Web登录接入须先验证平台可信身份来源，再查询内部账号和运营角色，不能从payload接收uid或角色作为授权依据。后台仅开放规定资料业务，不能读取私人数据；Web适配的字段、SDK和入口在第一周接口PR中明确。

## 微信个人资料补充

2026-11-01按负责人选择补充私有`account.profile`，由当前微信身份确定本人账号，不能传ownerId等归属字段。`{operation:'get'}`返回`{nickname,avatarData,version,updatedAt}`，未设置时为空资料且version=0。`set`只接收operation、nickname、avatarData和expectedVersion；昵称最多20码点，头像为空或最多32KiB的PNG/JPEG图片data URI，旧版本返回CONFLICT，原requestId与原内容可重试。

资料与preferences共用存储、事务围栏、来源修订、导出及注销清理。它不承担身份认证，头像昵称内容不能用于查找或授权账号。用户流程、验证与部署范围见[完整微信登录说明](reviews/2026-11-01-standard-wechat-login.md)。

自 1.0.1 起，生产入口修改非空昵称须经微信内容安全检查通过。原样重试已提交的请求直接返回原结果。已有头像可读取、保留或移除，新设或替换头像暂不可用。审查字段与权限见[隐私与内容安全开发规则](privacy-development-rules.md)。

## 注销后重新注册（2026-11-22）

负责人确认：同一微信可以明确选择重新注册空账号，旧账号仍停用，旧记录、偏好、资料、任务和导出不恢复。原账号的后台清理继续按原owner执行，不等待清理完成才允许建立独立新账号。此为源码行为变更，部署与真机验证另记。

- `account.session`仍为空payload。已注销身份不会通过普通登录静默重新注册；其私人操作继续拒绝。
- `account.registration`接收`{}`。生产入口先验证本次可信微信调用；仅当当前账号已注销且有可恢复清理任务时，返回`{canRegister:true,previousScope}`，否则`{canRegister:false}`。它不返回旧数据，不授予旧账号私人访问权。
- `account.register`仅接受`{confirm:'REGISTER',previousScope}`。生产入口核对当前微信、当前已注销账号范围和清理任务，在同一事务内创建独立账号并推进原始映射的`registrationGeneration`。客户端不能指定ownerId、OpenID、代数或新账号编号。成功返回与`account.session`相同的`authenticated/scope/capabilities`，新scope对应新owner。
- 同一确认范围的重复提交或丢失响应重试返回同一新账号，不重置其后来写入的数据。若新账号又注销，旧代确认返回`CONFLICT`；用户须重新读取状态并明确确认。新代私人操作只接受其当前scope，旧请求和旧注销重试不能落到新账号。
- 原始停用标记仅额外保留必要的`registrationGeneration`整数，以定位当前代数和隔离旧数据；各代私人数据与清理任务仍各自按owner处理。原账号清理完成时必须保留该映射计数，不能清除新账号的路由。恢复旧备份前须同时核对最新停用标记和代数映射，不用旧备份覆盖它们。
- 页面先显示“重新注册”，由用户确认“创建全新的空账号，旧数据不会恢复”并完成必要隐私授权后提交。取消不写入；未知结果保留原请求与原范围供重试；离页或换号后旧响应不能建立登录或跳转。

两个注册action在共享注册表中标记为无需已有会话，**不代表匿名可注册**：正式入口始终校验当前平台身份。默认基础入口仍返回未实现；生产服务端与客户端须配套部署，旧后端缺少注册接口时页面保持限制。验证及信息影响见[本次修复记录](reviews/2026-11-22-account-reregistration.md)。

# 默认关闭的手机号登录候选

`account.phoneLogin` 的 `login`/`bind` 接受原生 `code`；`link`/`register` 接受五分钟签名 `ticket` 和明确 `confirm`。待确认结果 `authenticated: false` 不能视为登录成功；已认证结果含 `phoneSession` 和掩码 `phoneLabel`。首次注册、旧记录关联、注销后空账号重注册及信息影响见[手机号登录候选](phone-login.md)。当前源码默认关闭，未部署，不改变既有微信登录上线状态。

`system.health` 新增 `phoneLoginEnabled`，仅报告业务后端当前有效配置开关；它不读取手机号、不创建账号，也不证明微信平台能力/额度或真实授权可用。采用服务器部署文件时，未设置的手机号环境变量保留文件值，显式 `false` 或无效值关闭；平台完整密钥配置与部署文件仍不混用。微信备用登录及重新注册明确忽略缓存的手机号凭证，避免过期号码会话污染原微信身份流程。适配及实际链路检查见[适配补充](reviews/2026-11-26-phone-adaptation.md)。
