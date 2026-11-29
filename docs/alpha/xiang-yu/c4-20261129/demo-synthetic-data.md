# C4-XY 演示用合成数据说明

演示只用合成账号与合成记录，不需要真实微信账号、openid、手机号或云环境。

## 1. 账号与时钟

| 名称     | 值                                                                                                   | 说明                                             |
| -------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| 账号 A   | `SIMULATED_C1XY_A` / `SIMULATED_C2XY_A`                                                              | 演示主体，可申请、领取、注销、被清理             |
| 账号 B   | `SIMULATED_C1XY_B` / `SIMULATED_C2XY_B`                                                              | 对照账号，用于跨账号拒绝与清理隔离               |
| 时钟起点 | C1：`2026-11-21T02:00:00.000Z`；C2：`2026-11-23T02:00:00.000Z`；清理工具：`2026-11-19T03:00:00.000Z` | 注入时钟，不依赖系统时间；到期用 +24h ± 1ms 推进 |
| 请求号   | `req_c1xy_0001` / `req_c2xy_0001` / `req_dd07_0001`                                                  | 确定性递增，便于回执对照                         |

## 2. 合成数据规模

- C1：A 12 行（journals 3 含 1 条 deleted、favorites 3、task_history 3、place_checkins 2、campus visits 2、month_decorations 1 含悬空贴纸）、B 5 行、公共 places 3 / task_templates 2；导出样例 A 的 JSON 3255 字节、Markdown 2022 字节。
- C2：A 12 行（内容与 C1 不同，含有效/无目标/悬空三种贴纸）、B 5 行、公共 places 5；最终样例 JSON 2875 字节、Markdown 1834 字节。
- 清理工具：A 30 行业务数据、B 9 行、公共 places 1 / task_templates 1；11 批清完。

所有记录文本带 `SIMULATED` 前缀，便于一眼分辨合成数据。

## 3. 复现命令

```bash
node scripts/prepare-cloud.js
node tools/alpha-xy/c1-baseline.cjs --out <任意空目录>
node tools/alpha-xy/c2-access.cjs --out <任意空目录>
node tools/week6-xy/verify-export-cleanup.cjs --out <任意空目录>
node tools/alpha-xy/c4-final.cjs --dir docs/alpha/xiang-yu/c4-20261129
```

三套工具都可重复执行且不覆盖默认证据路径；`c4-final.cjs` 只读 `evidence/` 下的产物，不重新跑场景。

## 4. 界面演示要点

- 状态标签：`miniprogram/modules/account/production.js:10`，ready→「可领取」、expired→「已过期」、failed→「失败」、pending/processing→「处理中」。
- 提示文案：同文件 `:34`；CONFLICT 回查后仍 ready 的重试提示在 `:437`；个人页过期标签在 `miniprogram/pages/me/index.js:385`。
- 演示时先申请导出拿到 jobId，再改动一条记录，界面应显示「已过期（请重新申请）」并拒绝领取；注销后界面显示「账号已停用」，清理进度只能凭回执查询。

## 5. 边界

演示数据全部在内存库中，进程结束即丢弃；不写入真实云数据库、不涉及真实用户身份。真实云与真机演示需按 `external-data-checklist.md` 另行补验。
