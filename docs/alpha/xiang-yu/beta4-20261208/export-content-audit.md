# 脱敏导出审查（CLD-03）

- 目标：本地合成账号导出的 JSON／Markdown 与界面摘要条数一致，且不出现密码明文、密码哈希、恢复码、他人日记正文、原始 OpenID。
- 环境：`local-simulated`（WX 形态内存库 + 生产业务入口 `createProductionEntry`），无真实云函数与登录态。
- 样例：`evidence/export/samples/export-sample-json.json`（2,875 字节，SHA256 `a492f795…20deab`）、`evidence/export/samples/export-sample-markdown.md`（1,834 字节，SHA256 `27119c0c…cce75ab`）。
- 工具：`tools/alpha-xy/c2-access.cjs`（64 条访问用例全过）＋ `tools/alpha-xy/beta4-audit.cjs`（只读样例与源码，重算断言）。

## 1. 字段白名单

`cloudfunctions/moodsky/domains/export.js` 的 `SOURCES` 决定可导出字段：

| 集合                    | 字段                                                                           | 说明                                                               |
| ----------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `journals`              | `ownerId,date,weather,weatherName,tags,text,version,state,createdAt,updatedAt` | `state=deleted` 不导出；`ownerId` 只用于归属复核，不进入格式化产物 |
| `campus_checkin_states` | `ownerId,owner,visits,requests,revision`                                       | 只导出 `visits` 展开的校园打卡                                     |
| `place_checkins`        | `ownerId,placeId,date,completedAt,taskId`                                      | 打卡行没有 `placeName`，界面需回查公共地点                         |
| `favorites`             | `ownerId,placeId,placeName,createdAt`                                          | 按 `placeId` 去重、按 `createdAt` 排序                             |
| `task_history`          | `ownerId,taskId,taskTitle,date,state,createdAt`                                | 只导 selected/completed/replaced/skipped                           |
| `preferences`           | `ownerId,cardTextPreview,decorationsEnabled,profile,updatedAt`                 | `profile` 为本人资料视图                                           |
| `month_decorations`     | `ownerId,month,version,stickers,backgroundId`                                  | 悬空 `targetEntryId` 的贴纸被丢弃                                  |

`task_checkin_links` 属 `CANDIDATE_SOURCES`，只有显式 `includeCandidateSources:true` 才读，生产默认路径不查询。账号表、回执、凭证、日志、`runtime.local.json` 不在任何导出集合中。

## 2. 实际样例内容

| 项目     | JSON | Markdown               | 一致 |
| -------- | ---- | ---------------------- | ---- |
| 日记     | 2    | 「天气记录（2 条）」   | 是   |
| 收藏     | 3    | 「收藏地点（3 个）」   | 是   |
| 任务历史 | 2    | 「任务历史（2 条）」   | 是   |
| 地点打卡 | 3    | 「地点打卡（3 条）」   | 是   |
| 月份装饰 | 1    | 「月份装饰（1 个月）」 | 是   |

顶层键为 `exportVersion/exportedAt/data`，`data` 键为 `journals/favorites/taskHistory/preferences/monthDecorations/checkins`，没有额外字段。

## 3. 泄露扫描

`beta4-audit.cjs` 对样例做两层扫描：

1. 键名匹配 `password|passwd|pwd|hash|recovery|backup code|token|secret|openid|unionid|session|credential`（递归到数组元素）；命中即失败。
2. 字符串值匹配 `acct_<64 hex>`、`scope_<64 hex>`、`v1.<token>`、`SIMULATED_C2XY`、`wx<16 hex>`；命中即失败。

本次结果：键名 0 命中、值 0 命中；`audit-summary.json` 的 `export.keyHits` 与 `export.valueHits` 均为空数组。

界面侧：`components/mood-workspace/index.wxml:398-406` 的摘要直接取 `entries/cards/activities/campusPublications` 的数组长度，`toggleExport()` 内 `JSON.stringify(data)` 展示同一对象，因此不存在“摘要缓存与实际内容不一致”的第二份计数。

## 4. 复现

```bash
node scripts/prepare-cloud.js
node tools/alpha-xy/c2-access.cjs \
  --out docs/alpha/xiang-yu/beta4-20261208/evidence/export
node tools/alpha-xy/beta4-audit.cjs
```

`c2-access.cjs` 跑完会输出 `cases=64 passed=64 failed=0`；`beta4-audit.cjs` 输出 `rows=8 failed=0` 并重写 `privacy-checklist-results.csv` 与 `audit-summary.json`。

## 5. 边界

- 样例账号为 `SIMULATED_C2XY_A/B`，数据全部合成；不代表真实账号的云端导出。
- 真实导出还涉及 `export_jobs` 正文存储、24 小时到期与领取校验；这些在 C3 与 `tests/` 中已有内存库证据，真实云环境仍待补验。
- 扫码/手机号登录、真实 OpenID 与 `wx-server-sdk` 的云端返回值不在本机证明范围。
