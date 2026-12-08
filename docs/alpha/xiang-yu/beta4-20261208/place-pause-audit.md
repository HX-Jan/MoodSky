# 地点停用审查（CLD-06）

- 目标：后台停用的地点在界面标「暂停打卡」，新建行动与行动内打卡都不能写入；历史记录与旧回执只读可看。
- 环境：`local-static-analysis` + 仓库测试（内存库）；无真实云函数、无真机。
- 证据：`audit-summary.json` 的 `places`、`tests/manual-campus-checkin.test.js`、`tests/campus-week-one.test.js`。

## 1. 状态判定

`miniprogram/modules/campus/presentation.js:9-32`：

| 条件                                                                     | 结果                             |
| ------------------------------------------------------------------------ | -------------------------------- |
| 今天不是合法业务日期                                                     | `unknown`                        |
| `enabled !== true` 或 `openState === 'closed'`                           | `closed`（界面显示「暂停打卡」） |
| `verificationState/verificationStatus === 'expired'` 或 `stale === true` | `expired`                        |
| `validUntil < 今天`                                                      | `expired`                        |
| `openState !== 'open'` 或 `validUntil` 非法                              | `unknown`                        |
| 其余                                                                     | `open`                           |

本地用例（`beta4-audit.cjs`）：`paused→closed`、`closed-state→closed`、`expired→expired`、`verified→open`、非法日期→`unknown`，5/5 一致。

## 2. 写入阻断

- 新建行动：`miniprogram/shared/expansion-collaboration.js:191-206` 要求 `template.nodes.every(({id}) => canCheckIn(id))`，否则抛 `FORBIDDEN`「这项行动有地点暂停打卡，请重新选择。」。
- 行动内打卡：同文件 `:262` 对命中节点抛 `FORBIDDEN`「这个地点目前暂停打卡。」。
- 列表状态：`:331` 在返回的活动节点上注入 `available: canCheckIn(node.id)`，`components/mood-workspace/index.js:528-533` 据此显示「（有地点暂停打卡）」。
- 维护期只读：`modules/campus/checkin-controller.js:216` 读取 `data.writesPaused === true` 进入只读态；`pages/account` 与云函数返回的暂停标志一致才展示。

本地实证（`audit-summary.json` 的 `places`）：

- `startBlocked` = 「这项行动有地点暂停打卡，请重新选择。」
- `checkInBlocked` = 「这个地点目前暂停打卡。」

## 3. 历史与回执保留

`node tests/manual-campus-checkin.test.js` 29/29 通过，相关用例：

- `a retired place rejects new checkins but keeps its owner history`
- `campus pause preserves the original receipt, day status and export while blocking new writes`
- `disabled catalogue fzu-qishan-fuyou-pavilion blocks new writes while preserving receipts and history`
- `disabled catalogue synthetic_legacy_catalogue_doc blocks new writes while preserving receipts and history`
- `ambiguous or unreadable catalogue status cannot silently allow new check-ins`

`node tests/campus-week-one.test.js` 19/19 通过，覆盖 `expired/closed/unknown` 不能成为推荐、地图与筛选不泄漏。

“旧记录只读可看”在代码上由两处保证：历史查询只读（不做状态过滤），以及导出仍包含历史打卡行（`place_checkins` 白名单）。界面“暂停打卡”标签与灰态需真机确认。

## 4. 真机补验步骤

1. 在小程序后台把一个已发布地点改为停用（`enabled=false` 或 `openState=closed`）。
2. 真机进入该地点详情：应显示「暂停打卡」，打卡按钮不可用。
3. 从行动模板创建含该地点的新行动：应提示「这项行动有地点暂停打卡，请重新选择。」。
4. 打开停用前已完成的行动并尝试补打卡：应提示「这个地点目前暂停打卡。」。
5. 打开历史记录与旧回执：仍可查看，不出现空白或报错。
6. 记录机型、微信版本、操作录屏；写入 `handoff.md` 的待补表。

## 5. 边界

- 本机只验证了前端状态函数、行动校验与仓库测试；真实云端的地点状态下发、缓存刷新与多端一致性待真机与云环境。
- `CLD-06` 的“旧记录只读可看”需在第 5 组真机回归中与截图一并归档。
