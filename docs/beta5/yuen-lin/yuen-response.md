# Yuen Lin 对 Linghan 预跑清单的回应（2026-12-10）

对应文件：[to-fill-request.md](to-fill-request.md)。本页只记录我已实际完成/复核的内容；未执行项保持待办，不代填本人工时与体会。

## 一、已复核并签认（预跑数据）

| 交付件                | 我的动作                                          | 结果                                                                      | 证据                                                                                                                                                                                               |
| --------------------- | ------------------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 全量门禁日志（12/10） | 在独立克隆 `fe8bac0` 复跑同一组命令               | 定向 36/36；check 1,863/1,863；team:check:production 8/8；diff-check 干净 | [evidence/gates-20261210-yl-rerun/](evidence/gates-20261210-yl-rerun/README.md)                                                                                                                    |
| 五期缺陷收敛台账      | 逐条回链 P2–P4；核对 P1 外部来源边界；补来源列    | 15 条：12 修复、2 销项、1 观察待验；P5 待登记                             | [defect-ledger.csv](defect-ledger.csv)                                                                                                                                                             |
| 收敛统计与图          | 按台账条目数计算并绘制                            | 已完成 CSV、SVG、PNG、口径说明                                            | [defect-convergence.csv](defect-convergence.csv) / [defect-convergence.svg](defect-convergence.svg) / [defect-convergence.png](defect-convergence.png) / [口径](defect-convergence-methodology.md) |
| Release Notes         | 复核并更新 v0.2 候选                              | 数据已更新；版本建议 v0.9.1；封版 commit/tag 与调研处置留待 12/12         | [release-notes-draft.md](release-notes-draft.md)                                                                                                                                                   |
| 调研痛点分诊          | 基于 12/09 中期快报完成 Top 5 分诊                | 4 项立即微调、1 项待真机复现；正式报告 12/11 复核                         | [survey-triage-20261210.md](survey-triage-20261210.md) / [.csv](survey-triage-20261210.csv)                                                                                                        |
| PR #323               | 范围、CI、台账、Release Notes、smoke 预检表述复核 | 见复核意见；建议先修正 3 处证据/数字问题                                  | [review-linghan-pr323.md](review-linghan-pr323.md)                                                                                                                                                 |

**预跑数据可引用**：`fe8bac0` 上预跑与我的独立复跑一致；最终封版 commit 确定后仍需按同一组命令终跑。

## 二、仍需本人完成（不能代填/不能提前写）

1. **博客 #5 个人行**：实际工时、困难、体会、下一阶段计划。草稿与建议见 [blog-personal-row-draft.md](blog-personal-row-draft.md)，待本人确认后填入博客。
2. **12/12 封版终跑**：冻结 commit 确定后复跑全量门禁，替换/新增终跑日志，并在 Release Notes 写定版本号与 tag。
3. **12/12 演示核验**：按 `demo-day-checklist.md` 核对“冻结版本号与 commit 与演示构建一致”，参与三方演示路径与备用录屏核验。
4. **调研收口验证**：12/09 中期快报已分诊（4 项立即微调、1 项待真机）；正式报告 12/11 到达后复核数字，待 Linghan 微调落地后跑回归并把新发现登记到 P5 行；复核前不得写“已闭环”。
5. **PR 评论/签认**：已在 PR #323 发布复核与签认（2026-12-10，review 6276016917：https://github.com/HX-Jan/MoodSky/pull/323#pullrequestreview-6276016917）。

## 三、我发现的需要两人对齐的口径

1. **包体数字**：v0.9.0 为 1,561.1 KiB；`fe8bac0` 为 1,561.3 KiB。Release Notes 与博客应统一并注明来源，避免答辩口径不一。
2. **版本基线**：执行方案写 0.8.0 / v0.8.1，实际已是 0.9.0 + `fe8bac0`，v0.9.0 tag 已存在；建议封版 v0.9.1，最终由团队确认。
3. **环境准备**：执行方案缺 `npm ci`、`npm ci --prefix cloudfunctions/moodsky`、`npm run setup`；隔离环境不执行会失败。建议补进 README/方案，终跑前统一照此准备。
4. **P1 外部来源**：P1 五条“第一组实测”缺原始记录链接；在补链前，只能引用 Beta 3 的 SOC/GAR 回归与修复 PR，不能写“已核原件”。
5. **smoke #18**：需要两台设备/账号与明确时段；如安排我参与，请提前给出集合时间、网络和账号。

## 四、结论

- Linghan 的预跑方向正确、范围克制，门禁数据与我的复跑一致；修正截图证据表述与版本/包体数字后可作为第五期基線材料。
- 第五期最终完成标准仍未满足：调研报告、36 项真机、冻结 commit 终跑、版本号/博客数字、演示录屏均待 12/11–12/12 执行。
- 本页不代替 Linghan 的个人签字、工时或组长批准。
