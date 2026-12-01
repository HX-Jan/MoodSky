# AS-YL01 · C3 共同回归与持续检查

- 任务：[Issue #208](https://github.com/HX-Jan/MoodSky/issues/208) AS-YL01
- 补交执行：2026-12-01（Asia/Shanghai）；C3 计划窗口为 2026-11-25—11-26
- 冻结产品基线：`00c59a1af7ccd27e9c2ae4bc77f6b65fc66b117c`（产品树 `22be47ad17520215fc3d81d23536deaa3d98a8af`，`0.5.3`）
- 当前 `main`：`20f615665f56b69d3ff15607e2c2881c64107f00`（相对冻结提交仅文档变化）
- 环境：Windows 11 `10.0.26200`、Node `v24.16.0`、npm `11.13.0`、Git `2.54.0`；本地合成／SDK 离线；无目标云、真机与平台后台
- 原始日志：[artifacts/yl01](artifacts/yl01)、[artifacts/yl02](artifacts/yl02)

## 一、结论

| 检查                           | 实际结果                                           | 证据                                                                                                                                                           |
| ------------------------------ | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 完整检查 `npm run check`       | **1730/1730**，0 失败/跳过，退出 0                 | [npm-run-check-full.txt](artifacts/yl01/npm-run-check-full.txt)；加入本目录后 [npm-run-check-final.txt](artifacts/yl01/npm-run-check-final.txt) 仍为 1730/1730 |
| 7 组定向（子集，不重复相加）   | **1260** 项全部通过                                | [targeted-summary.txt](artifacts/yl02/targeted-summary.txt)                                                                                                    |
| `team:check`                   | 9/9                                                | [team-check.txt](artifacts/yl01/team-check.txt)                                                                                                                |
| `team:check:production`        | 8/8                                                | [team-check-production.txt](artifacts/yl01/team-check-production.txt)                                                                                          |
| `check-cloud` / 云依赖审计     | 通过；0 漏洞                                       | [check-cloud.txt](artifacts/yl01/check-cloud.txt)、[npm-audit-cloud.txt](artifacts/yl01/npm-audit-cloud.txt)                                                   |
| `git diff --check`             | 退出 0                                             | [git-diff-check.txt](artifacts/yl01/git-diff-check.txt)                                                                                                        |
| 本地 A/B 工具（Bug #232 夹具） | **16/16**，干净工作树，`sourceWorktreeDirty=false` | [ab-clean/results.json](artifacts/yl02/ab-clean/results.json)                                                                                                  |
| C2-XY 导出访问                 | **64/64**                                          | [xy-clean/export-access-results.csv](artifacts/yl02/xy-clean/export-access-results.csv)                                                                        |

**失败记录**：本轮没有新增本地测试失败。C3 交接的静态候选 `29b31dd…` 仍无法由现有工具复现，作为待说明问题登记，不写成通过（见 [w3-yl01-issues.md](w3-yl01-issues.md)）。

## 二、命令与退出码

在干净工作树（文档移出后）依次执行：

```text
npm.cmd ci
npm.cmd run setup
npm.cmd ci --prefix cloudfunctions/moodsky
npm.cmd run cloud:prepare
npm.cmd run check
node scripts/check-cloud.js
npm.cmd audit --audit-level=high --prefix cloudfunctions/moodsky
npm.cmd run team:check
npm.cmd run team:check:production
git diff --check
node tools/alpha-h/ab-workbench.cjs --out <外部新目录>
node tools/alpha-xy/c2-access.cjs --out <外部新目录>
```

全部退出码 0。A/B 与 XY 工具在文档移出、工作树干净时运行，A/B 结果明确记录 `sourceWorktreeDirty=false`；工具输出保留在 `artifacts/yl02/`。

## 三、定向分组

| 组                 | 用例数 | 结果 | 日志                                              |
| ------------------ | -----: | ---- | ------------------------------------------------- |
| 记录               |    177 | 全过 | [r01-journal.txt](artifacts/yl02/r01-journal.txt) |
| 回顾               |    155 | 全过 | [r02-review.txt](artifacts/yl02/r02-review.txt)   |
| 账号/登录/分享     |    272 | 全过 | [r03-account.txt](artifacts/yl02/r03-account.txt) |
| 导出/清理/生命周期 |    124 | 全过 | [r04-export.txt](artifacts/yl02/r04-export.txt)   |
| 校园/打卡          |    244 | 全过 | [r05-campus.txt](artifacts/yl02/r05-campus.txt)   |
| 任务               |    220 | 全过 | [r06-tasks.txt](artifacts/yl02/r06-tasks.txt)     |
| 生产装配/配置      |     68 | 全过 | [r07-package.txt](artifacts/yl02/r07-package.txt) |

合计 1260 项是完整 1730 的子集，**不与 1730 相加**，也不换算成覆盖率。

## 四、CI 与历史数量

- 产品提交 `00c59a1` 来自 [#263](https://github.com/HX-Jan/MoodSky/pull/263)，其 `quality` run [45924102968](https://github.com/HX-Jan/MoodSky/actions/runs/45924102968) 成功。
- 当前文档 `main` `20f6156` 的 `quality` run [46099203967](https://github.com/HX-Jan/MoodSky/actions/runs/46099203967) 成功。
- 历史数量分列，不合并：W6 `5b27753` 1634（2026-11-20）；C1 `11a34159` 1662；C2 `7feca53` 1693；C3 交接 `dde127c` 1695；冻结产品 `00c59a1` **1730**（2026-12-01 复跑）。

## 五、成员材料复核增量

C1 的共同复核见 [w1-yl03-reviews.md](../c1-20261122/w1-yl03-reviews.md)，覆盖 #198/#199/#200—#207、#22、#209。C2/C4 已补齐：

- #199 / #236 YF01：本地代码路径通过，但材料返修与 AS-YF02 未闭合；
- #206 QC01/02：24 行矩阵通过，C2—C4 与 Jiawei/Yuen 独立验收另列；
- #204 JH：样例可复现，动态停用传播仍未实现；
- #207 XY：64/64 可复现，真实文件/到期/维护未测；
- #200—#203、#205、#198：本地/合成范围通过，原生、云、真机与最终冻结另列。

本轮不新增成员完成点，也不代替成员本人签认。

## 六、边界

- 上述“通过”仅限本地源码、离线 SDK、合成夹具和工具层；不等同于真实云、真机、微信平台或独立放行。
- 未部署云函数、未写数据库、未执行清理/恢复、未上传体验版/正式版。
- 未使用真实账号、真实日记、令牌或位置轨迹。
- 补交日期为 2026-12-01；不把补交时间写成 C3 计划窗口内的 11/25—26。
