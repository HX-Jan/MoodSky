# CLD-04：注销、清理与隔离（本地证据）

基线：`73508e730ee55396e2c9c828691ae2d690be419d`（0.9.0）。执行日期：2026-12-08。
数据：全部为合成账号 `synthetic_a` / `synthetic_b` 与合成模板；无真实 OPENID、无真实云、无真机。

## 1. 通过标准

按 Beta4 交接的 CLD-04 口径，本地要回答三件事：

1. **停用后拒绝**：关闭后私人读写、导出、清理进度之外的私人入口都拒绝，且不能回退成默认数据。
2. **B 不受影响**：A 关闭/清理/重注册不改变 B 的私人数据、账号状态与可读性。
3. **公共数据完整**：地点、支持资源、任务模板等公共材料不进入个人清理；关闭后公共建议仍可读。

## 2. 停用后拒绝

`W6-JF-C01` 在 A 关闭后逐项断言 9 个私人入口返回 `ACCOUNT_DISABLED`：

| 入口                         | 结果                             |
| ---------------------------- | -------------------------------- |
| `account.session`            | `ACCOUNT_DISABLED`               |
| `account.preferences`（get） | `ACCOUNT_DISABLED`，不回退默认值 |
| `journal.get`                | `ACCOUNT_DISABLED`               |
| `tasks.mine`                 | `ACCOUNT_DISABLED`               |
| `tasks.history`              | `ACCOUNT_DISABLED`               |
| `account.requestExport`      | `ACCOUNT_DISABLED`               |
| `account.exportStatus`       | `ACCOUNT_DISABLED`               |
| `account.downloadExport`     | `ACCOUNT_DISABLED`               |
| `tasks.transition`           | `ACCOUNT_DISABLED`               |

同时：

- `account.close` 返回 `accountStatus=disabled`、`privateActionsDenied=true`，清理 job 为 `pending`，并写 `exportAccessRevoked=true`。
- 关闭后 A 调 `tasks.suggestions` 仍成功：这是无私人状态的公共目录读取。
- B 在同一夹具中继续读取自己的偏好，不受 A 关闭影响。

说明：`account.close` 返回 `sessionRevoked=false`、`sessionRevocation=not_implemented`。这不等于“旧会话还能读私人数据”：私人入口由服务端账号门禁先拒绝；重注册用例进一步验证旧 scope 的请求返回 `UNAUTHENTICATED`。

## 3. B 不受影响

### 3.1 关闭与清理期间

`W6-JF-C02` 为 A/B 各写一份全部私人集合的行，A 关闭后把清理 job 跑到 `completed`：

- A 的每个集合行数为 0。
- B 的每个集合行数为 1。
- A 账号状态为 `disabled`，B 为 `active`。
- 清理进度各集合计数之和等于 `COLLECTIONS.length`。
- 清理完成后 A 仍被 `ACCOUNT_DISABLED` 拒绝，B 仍可读偏好。

### 3.2 重注册期间

`account-reregistration.test.js` 覆盖更严格的跨代隔离：

- A 关闭后 `account.registration` 返回 `canRegister=true` 和旧 scope；该查询本身不写库。
- 显式 `account.register` 后得到新 scope；A 的日记、偏好、昵称、日历均为空/默认。
- 旧导出 `account.downloadExport` 返回 `FORBIDDEN`。
- 旧 scope 调 `journal.get`、`journal.upsert`、`account.close` 返回 `UNAUTHENTICATED`。
- 旧清理 job 跑到完成后，A 的新账号与“SYNTHETIC NEW A”仍在；B 的“SYNTHETIC B”不变。
- 把旧日记文档恢复回库，也不会挂到新 owner 的导出里。

### 3.3 B 的写路径

B 的日记在 A 关闭、清理、重注册后仍可读；清理按 `ownerId` 过滤，不按“当前登录账号”误删。B 的 `account.register` 使用 A 的旧 scope 会被 `CONFLICT` 拒绝，避免跨账号接管。

## 4. 公共数据完整

`W6-JF-C02` 与 `tests/campus-personal.test.js` 分别覆盖两类公共材料：

- 任务模板：A/B 各有私人行时，`task_templates:synthetic_task` 在清理后仍存在；A 关闭后公共建议读取仍成功。
- 校园公共材料：`places`、`supportResources`、`task_templates` 在个人清理前后数量不变；个人清理只删 `favorites`、`corrections`、`checkins` 中属于 A 的行，B 与 `acc_off` 的行保留。
- `campus-personal` 的清理对同一 owner 幂等：第二次删除计数为 0，公共材料仍保留。

## 5. 清理与回执边界

- `W6-JF-C02`：清理 job 完成，A 私人行 0，B 行 1，公共模板保留。
- `W6-JF-C03`：用 A 的回执查另一个 job、伪造回执、B 无 token 查 A 的 job，均 `FORBIDDEN`；回执只绑定签发 job。
- `W6-JF-C04`：关闭提交失败时账号仍 `active`、无孤儿 job；失败后可重试成功。
- `W6-JF-C05`：重复关闭复用同一 job；清理完成后再次关闭仍返回同一 job 与 `completed` 状态。
- `account-identity.test.js`：`account.cleanupStatus` 无回执被拒绝而不是弹登录；受限回执无登录可读；错 job/伪造/过期回执拒绝。
- `export-account-fence.test.js`：导出围栏按 owner 与账号状态隔离。

## 6. 结果与证据

命令与原始输出见 [README.md](README.md) 和 [evidence/cld-04-local.tap](evidence/cld-04-local.tap)。

| 测试文件                                     | 结果      |
| -------------------------------------------- | --------- |
| `tests/week6-jf-account-boundaries.test.js`  | 6/6       |
| `tests/account-reregistration.test.js`       | 7/7       |
| `tests/campus-personal.test.js`              | 5/5       |
| `tests/account-identity.test.js`             | 12/12     |
| `tests/export-account-fence.test.js`         | 7/7       |
| `tests/week4-jf05-cleanup-isolation.test.js` | 6/6       |
| **合计**                                     | **43/43** |

## 7. 未覆盖与交接

| 项目                                                | 状态   | 接手            |
| --------------------------------------------------- | ------ | --------------- |
| 真实云 `account.close` / `cleanupStatus` / 导出下载 | 未执行 | Jiawei + 负责人 |
| 真实定时器、多实例清理、job 重试与告警              | 未执行 | 负责人/维护者   |
| 真实 OPENID、真实 jobId、控制台日志抽样             | 未执行 | 负责人          |
| 真机停用首屏、退出/切号、弱网重试                   | 未执行 | 第 5 组真机     |
| 微信控制台 0 报错/0 404                             | 未执行 | 负责人          |

本文件只写“本地合成通过”；不写“云端已通过”或“已验收”。CLD-04 的最终签认需真实环境证据回填后，由 Jiawei 与负责人共同完成。
