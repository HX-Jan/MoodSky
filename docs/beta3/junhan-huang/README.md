# Beta 第 3 期：Junhan Huang（成员 A）审查与小修交付

日期：2026-12-06　任务：Beta 第 3 期「校园社交约伴 + 0.8.0 软陶立体花园」　角色：成员 A（后端/状态机/存档/折纸与定时器审查、小修与回归）
测试基线：`v0.8.0` / `a87de2018fa5c0e4147f93047a35b6421d4e1f3d`（GitHub tag archive）；Qinghan Zhang 负责双端实测与 Beta 博客 #3。

## 一、结论

- **静态审查未发现需要修改产品代码的高危缺陷**：折纸时间线、Canvas/音频、`setTimeout` 清理、存档迁移、好友码复制并发均有对应清理或并发锁；未做产品改动。
- 新增 2 项加固回归（折纸帧有限性与方向、注销后移除成员结束约伴），在 0.8.0 上通过；全量 **1845/1845**、生产离线装配 **8/8**、`git diff --check` 通过。
- 真实 iOS/Android 折页手感、双账号约伴、GAR 全玩法与博客仍由 Qinghan 执行；本报告不替代其真机证据或独立复核。

## 二、审查范围与结果

| 范围                                       | 检查点                                                                                      | 结果                                                                                              |
| ------------------------------------------ | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `garden/fold-rooms.js`                     | `_foldTween`、`_greetingTimer`、`_roomTouch`、`folding` 连点拦截                            | `closeFold()` kill tween、清 greeting、清 touch；`unfoldTo()` 在 `folding` 时直接返回；通过       |
| `garden/index.js`                          | `_gardenDayTimer`、`_timer`、`_audio`、`release()`/`onHide`/`onUnload`                      | `release()` 清日切定时器、停 studio；`stopGardenFeedback()` 清反馈定时器并 destroy 音频；通过     |
| `garden/studio-page.js`                    | `_dripTimer`、`_photoTimer`、`_beatTimer`、`_tapTimer`、`_studioAudio`、`_visit`            | `stopStudio()` 全部 clear/destroy；拍照、滴露、风铃回调均校验 `_visit`/`current()`/`screen`；通过 |
| `components/cloud-sill/index.js`           | `_relax`、`_live`、Canvas 创建失败降级                                                      | `detached`/`hide` 清 `_relax`；`paint()` 无 ctx 或非 live 直接返回；通过                          |
| `garden/store.js` + `studio.js`            | v1/v2/v3 迁移、无 `date` 照片、穿搭/摆件字段                                                | `validFrame` 允许 `date === undefined`；v2 迁移补 `body/face`；测试 `garden-studio` 已覆盖；通过  |
| `mood-workspace/index.js` `copyFriendCode` | 8s/60s 超时、`copyingFriendCode` 并发锁、`hidden`/`detached`/`readSequence`/`actorRevision` | 已有并发锁与 `current()` 校验；隐藏态/切号/迟到授权由既有测试覆盖；通过                           |

### 审查中保留的观察（非缺陷）

1. `paper-fold.js` 的 `direction` 只改变外层容器 `outer` 的 `rotateY` 符号，7 个图层的 `layerStyle` 不随方向镜像；视觉上依赖外层透视翻转。真机左右扫动是否对称需 Qinghan 在 iOS/Android 目测，若不对称再按缺陷单处理。
2. `formatDeadline` 对恰好 24:00 的截止显示为「今天/明天 24:00 前」，是既有约定；现有测试覆盖 18:00/24:00/02:00 与 2 小时间隔，无 `17:59` 错位。
3. 动态停用 `places.enabled=false` 与约伴地点可用性仍由服务端/静态目录边界决定，不在本期小修范围。

## 三、新增回归

`tests/beta3-review-regressions.test.js`：

1. `paper fold frames stay finite and mirror by direction`：0/0.25/0.5/0.75/1 五个时间点，7 层样式、外层、actor、阴影均为有限值；方向只在外层产生镜像（与当前实现一致）。
2. `removing a profile ends its running companion activity and clears private rows`：A/B 好友后发起约伴，移除 B 后活动变 `ended`，B 无法再读取。

两项均在 0.8.0 源码上通过；原全量 1843 项 + 2 = **1845 项通过**。

## 四、执行记录

```powershell
npm ci
npm run setup
npm ci --prefix cloudfunctions/moodsky
npm ci --prefix admin --ignore-scripts
npm run cloud:prepare
npm run check
npm run team:check:production
git diff --check
```

- `npm run check`：1845 通过、0 失败；
- `npm run team:check:production`：8 组生产装配核对全部通过；
- `git diff --check`：退出 0。

日志见 [`evidence/`](evidence)。

## 五、边界与交接

- 源码来自 GitHub tag `v0.8.0` 的 codeload archive；由于本机 git 直连 GitHub 失败，解压目录初始化了**仅用于 packaging 测试**的本地 Git 元数据，产品文件未改。上游提交为 `a87de2018fa5c0e4147f93047a35b6421d4e1f3d`。
- 未执行真实 iOS/Android、真实云、双账号约伴、GAR-01—GAR-10 全玩法；这些属 Qinghan 的真机实测与 Beta 博客 #3。
- 未取得 Qinghan、Yuen、蔡奇真的独立复核；不代签。
- 交给 Qinghan：审查结论、保留观察与新增测试；交给 Yuen：全量/生产检查结果；交给洪翔：本期 A 侧完成情况与阻塞。
