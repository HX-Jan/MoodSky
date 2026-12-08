# Beta 第 4 期 · Jiawei Fang 部分：CLD-04 注销、清理与隔离（本地证据）

- 交付周期：Beta 第 4 期（2026-12-09—12-10），本地执行 2026-12-08
- 账号：Jiawei Fang / @Karl-syst3m
- 审查基线：`73508e730ee55396e2c9c828691ae2d690be419d`（0.9.0，`docs(beta3)` 收件）
- 环境：Windows 11 / Git Bash；Node v24.15.0；npm 11.12.1；本地合成夹具 + 离线 SDK
- 上游材料：Xiang Yu 的 Beta4 目录 `docs/alpha/xiang-yu/beta4-20261208/`；对应 [PR #319](https://github.com/HX-Jan/MoodSky/pull/319)（尚未合并时以 PR 为准）

本目录补的是 `CLD-04` 的**本地可复现证据**：停用后拒绝、B 不受影响、公共数据完整。它不替代真实云、真实定时器、真机和控制台验收，也不把本地合成结果写成“已验收”。

## 1. 本期交付

| 交付件              | 位置                                                       | 状态               |
| ------------------- | ---------------------------------------------------------- | ------------------ |
| CLD-04 本地证据说明 | [cld-04-account-isolation.md](cld-04-account-isolation.md) | 已完成（本地合成） |
| 逐项结果表          | [cld-04-results.csv](cld-04-results.csv)                   | 已完成             |
| 原始 TAP            | [evidence/cld-04-local.tap](evidence/cld-04-local.tap)     | 43/43 通过         |
| 环境记录            | [evidence/environment.txt](evidence/environment.txt)       | 已完成             |
| 外部待补            | 本文第 4 节                                                | 未执行             |

## 2. 执行命令（可重复）

```bash
# 基线：73508e7（0.9.0）
node scripts/prepare-cloud.js

# CLD-04 定向：账号边界、重注册、校园清理、身份回执、导出围栏、清理隔离
node --test --test-reporter=tap \
  tests/week6-jf-account-boundaries.test.js \
  tests/account-reregistration.test.js \
  tests/campus-personal.test.js \
  tests/account-identity.test.js \
  tests/export-account-fence.test.js \
  tests/week4-jf05-cleanup-isolation.test.js
```

依赖：`cloudfunctions/moodsky` 下 `npm install --omit=dev`（`wx-server-sdk@4.0.2`、`@cloudbase/node-sdk@3.17.2`）；测试本身不调用网络或真实云。

## 3. 结果

| 测试文件                                     | 通过/总数 | 覆盖点                                                                                                         |
| -------------------------------------------- | --------- | -------------------------------------------------------------------------------------------------------------- |
| `tests/week6-jf-account-boundaries.test.js`  | 6/6       | 偏好隔离；关闭即停用；A 清理后 B 与公共模板保留；回执只读本 job；失败关闭不留孤儿；重复关闭复用 job            |
| `tests/account-reregistration.test.js`       | 7/7       | 重注册空数据/新 scope；旧请求、旧导出、旧清理不可达；并发确认复用同一新账号；旧 scope 拒绝                     |
| `tests/campus-personal.test.js`              | 5/5       | 个人校园数据按 owner 清理；其他账号与 places/supportResources/taskTemplates 保留；停用账号仍可被可信调用方清理 |
| `tests/account-identity.test.js`             | 12/12     | 清理进度回执无登录可读、错 job/伪造 token 拒绝                                                                 |
| `tests/export-account-fence.test.js`         | 7/7       | 导出围栏与账号边界                                                                                             |
| `tests/week4-jf05-cleanup-isolation.test.js` | 6/6       | 清理隔离                                                                                                       |

汇总：**43 通过 / 0 失败**（Node TAP，2026-12-08）。

## 4. 本地能证明与不能证明

**能证明（本地合成）：**

- 关闭账号后，账号状态为 `disabled`，私人动作被 `ACCOUNT_DISABLED` 拒绝；公共建议仍可读。
- 清理只删除关闭 owner 的私人行；B 的私人行、B 的账号状态与偏好读取不受影响。
- 清理不删除公共 `places`、`supportResources`、`task_templates`；A 关闭后公共建议读取仍成功。
- 清理回执是 job 绑定的能力，错 job、伪造 token、无 token 的 B 均被拒绝。
- 旧导出在关闭/重注册后不可下载；旧 scope 的私人请求被 `UNAUTHENTICATED` 拒绝；旧清理不会删除新账号写入。
- 失败关闭保留 active 且无孤儿 job；重复关闭复用同一 job，清理幂等。

**不能证明（外部待补）：**

- 真实云函数部署后的 `account.close`、`account.cleanupStatus`、导出下载与定时清理行为。
- 真实 `OPENID`、真实 jobId 领取、多实例并发清理、触发器重试与告警。
- 真机上的停用首屏、退出/切号、弱网重试与“注销后仍可登录”的交互。
- 微信控制台 0 报错/0 404、真实数据保留策略与平台侧删除证明。

## 5. 交接与边界

- 本文只补 `CLD-04` 的本地证据；真实云与真机仍按 Xiang Yu 的 `docs/alpha/xiang-yu/beta4-20261208/handoff.md` 第 2 节执行。
- `CLD-04` 的联合签认仍需 Jiawei（本地/云端）与负责人（真实环境）共同完成；本文不写“已验收”。
- 上游 PR：[#319](https://github.com/HX-Jan/MoodSky/pull/319)（Xiang Yu 的 Beta4 文档/证据）；本文是独立的 Jiawei 部分，避免把两份责任混成一个 PR。
