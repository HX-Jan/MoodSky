# C4-XY 最终候选复验（阶段稿）

- 交付周期：W8 C4（2026-11-25—28，实际执行 11-29）
- 账号：Xiang Yu / @Phoenix-Yx
- 原任务：AS-XY01、AS-XY02
- 基线：`9348256a88dabaae83ff83d7dbc057cbf7eb4d68`（含 C1–C3 已整合材料）
- 环境：本地内存库 + 生产业务入口（`local-simulated`），无真实云函数、无真机、无自然时间流逝

本目录汇总四期最终结论，不代表云端或设备已验收；所有“通过”均指本地受控环境断言通过。

## 1. 复验命令

```bash
node scripts/prepare-cloud.js
node tools/alpha-xy/c1-baseline.cjs --out docs/alpha/xiang-yu/c4-20261129/evidence/c1
node tools/alpha-xy/c2-access.cjs --out docs/alpha/xiang-yu/c4-20261129/evidence/c2
node tools/week6-xy/verify-export-cleanup.cjs --out docs/alpha/xiang-yu/c4-20261129/evidence/cleanup
node tools/alpha-xy/c4-final.cjs --dir docs/alpha/xiang-yu/c4-20261129
```

三套工具在最终候选上分别输出 `cases=9 checks=15`、`cases=64 passed=64`、`14/14 scenarios passed`；`c4-final.cjs` 会核对 64 条用例与 14 个场景全部通过后才生成结果表，任一失败即中止。

## 2. 结果

`final-lifecycle-results.csv` 共 24 行，覆盖：申请（JSON/Markdown）、领取、内容归属、公共地点、跨账号与未知任务、夹带归属字段、记录与偏好改动后的旧回执、到期边界、停用与 B 隔离、注销回执、分批清理、清理后范围与恢复、凭回执查询、重新注册隔离、领取凭证策略、样例泄露检查。24/24 通过（本地）。

关键数字：C2 64 用例、清理 11 批 30 行、到期残留 6 条、回执长度 151、最终样例 JSON 2875 字节 / Markdown 1834 字节。

## 3. 最终脱敏样例

`samples/export-sample-json.json`（2875 字节，SHA256 `a492f79508cb9b640f6667be46fa9348048e5bf742d35b3a91078f0b8820deab`）与 `samples/export-sample-markdown.md`（1834 字节，SHA256 `27119c0c787d523c471b19c98cf52cb06dffa333a2885a07e74101933cce75ab`）。

样例只含 `SIMULATED_C2XY` 合成账号的记录、收藏、任务与偏好；正文中的 jobId、entryId 为生成的合成值，不含 openid、ownerId 或凭证。

## 4. 与包、界面、独立意见的一致性

- 状态与提示口径对照当前源码：`miniprogram/modules/account/production.js:10`（状态映射）、`:34`（提示文案）、`:437`（CONFLICT 回查后仍 ready 的重试提示），`miniprogram/pages/me/index.js:385`（已过期标签）。C2 的 64 条回执按同一口径断言，未出现服务端状态与界面标签矛盾。
- 与 C1/C2/C3 阶段稿的结论一致：C1 的格式与排除字段、C2 的访问与失效矩阵、C3 的批次与回执链在本轮复跑中数字未变。
- 独立意见：蔡奇真、Yuen 的复核仍待回传，本阶段稿不代签；Linghan 的 DD-07 界面对齐已在 PR #216 评论中给出样例与回执。

## 5. 外部数据与未完成项

见 [external-data-checklist.md](external-data-checklist.md)：真实云函数、定时触发器、自然到期、多实例并发、备份恢复、真机送达、300 秒领取凭证接入、成员独立复核，均未在本地成立，不得当作已验收。演示与复现步骤见 [demo-synthetic-data.md](demo-synthetic-data.md)，个人总结见 [personal-summary.md](personal-summary.md)，过程记录见 [progress.md](progress.md)。

## 6. 交接

- 结果与最终样例交 Yuen、蔡奇真、Linghan；
- 外部补验清单与总结交洪翔（维护者统一收件，按 2026-11-28“基本符合”口径登记，冻结源码、quality、隐私与外部证据边界保留）。
