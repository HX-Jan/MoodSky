# MoodSky Beta 封版 Release Notes（v0.2 候选）

> 起草：2026-12-10，Linghan Chen（代第五组预写）。复核与门禁数据签认：Yuen Lin。最终版本号、冻结 commit 与 tag 在 12/12 封版时确定；本文所有“截至 12/10”的数据已在 main `fe8bac0` 实测，标注“待封版”的条目不得提前写成完成。
>
> 建议版本号：**v0.9.1**（`v0.9.0` tag 已存在；`fe8bac0` 相对它只含 Beta 2/3/4 修复与文档，无新产品功能，按补丁版处理）。若团队决定把 `v0.9.0` 视作未发布预览并在同一提交重发稳定版，需要单独说明 tag 已存在的事实，不能静默改写历史。

## 版本概览

- 冻结候选基线：`fe8bac02957cbe9e762c28f1942f5c06c3abd80f`（0.9.0 + Beta 2/3/4 修复整合，#313/#316/#317/#322）
- 上一冻结版：`v0.8.0`（`a87de20`）；`v0.9.0`（`73508e7`）已包含到 #309
- 最终封版 commit / tag：`⟨待 12/12 确定⟩`
- 变更范围：Beta 2–4 的修复、0.9.0 的花园主题与窗台互动；无核心数据流或存档结构变更

## 新增与修复（自 v0.8.0 起）

1. **花园主题与窗台互动**（#309，0.9.0）：野餐、海边、睡衣三套主题衣裙；窗台摆件与风铃小阁/首页窗台联动。
2. **窗台引导与离页保护加固**（#311/#313，Beta 2）：游客窗台快捷入口登录提示；离页守卫失败后的待重试状态。
3. **约伴规则修复**（#316，Beta 3）：地点暂停不再误拦好友邀请（邀请查好友关系/路线/截止时间，打卡查地点状态）；约伴交付补齐。
4. **注销清理加固**（#321/#322，Beta 4）：可选集合结构化检测与明确错误码；旧清理任务修复与固定窗口重试；清理日志固定事件、计数与错误码（SEC-05 配套）；清理空进度与客户端状态修复。
5. **0.8.0 既有高光**（沿用 v0.9.0 Release Notes）：软陶立体折纸房间与窗台近景（#302）、日记四档权限联动天气卡（#303）、包体瘦身与 1,800 KiB 守卫（#305）、好友码复制加固（#306）、二级页原生返回（#307）。

## 质量数据（截至 2026-12-10，基线 fe8bac0）

| 检查                                                           | 结果                                                                                | 证据                                                                                                                                 |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 全量门禁 `npm run check`                                       | **1,863/1,863 通过**，0 失败                                                        | [Linghan 预跑](evidence/gates-20261210/03-npm-check.txt) / [Yuen 独立复跑](evidence/gates-20261210-yl-rerun/03-npm-check.txt)        |
| 定向回归（包体预算 / 大头贴 / 窗台导航 / 花园工坊 / 约伴基础） | **36/36 通过**                                                                      | [预跑](evidence/gates-20261210/02-targeted-tests.tap) / [复跑](evidence/gates-20261210-yl-rerun/02-targeted-tests.tap)               |
| `npm run team:check:production`                                | **8/8 组生产离线装配通过**                                                          | [预跑](evidence/gates-20261210/04-team-check-production.txt) / [复跑](evidence/gates-20261210-yl-rerun/04-team-check-production.txt) |
| `git diff --check`                                             | 干净                                                                                | [复跑](evidence/gates-20261210-yl-rerun/05-git-diff-check.txt)                                                                       |
| 包体预算（源码，fe8bac0）                                      | 主包 **1,561.3 KiB**（86.7%）、花园分包 **1,541.3 KiB**（85.6%），上限 1,800 KiB/包 | [复跑测量](evidence/gates-20261210-yl-rerun/07-package-budget.txt)                                                                   |
| 五期缺陷台账                                                   | P1 5、P2 4（2 修复 2 销项）、P3 2（1 修复 1 观察）、P4 4（全修复）；P5 待登记       | [台账](defect-ledger.csv) / [收敛图](defect-convergence.svg) / [口径](defect-convergence-methodology.md)                             |

补充说明：

- `fe8bac0` 的主包实测为 **1,561.3 KiB**；0.9.0 发布时的记录为 1,561.1 KiB，差异来自 0.9.0 后的补丁。两者均远低于 1,800 KiB 上限。
- 截至 12/10，P1–P4 共 **15 条**缺陷：**12 条已修复、2 条已销项、1 条观察待验**（BETA-P3-02 折页镜像方向，待 smoke #21 真机评估）。
- 以上全部为本地/离线/合成门禁结果；**不含真实云、真机、平台后台或部署**。最终封版 commit 确定后必须复跑同一组命令，预跑和本次复跑都不能替代终跑。

## 已知限制与后续规划

1. **最终封版与终跑**：冻结 commit、tag 和同提交门禁日志待 12/12 确定；在此之前不得把 `fe8bac0` 的日志写成“最终封版已通过”。
2. **真实云与真机验收**：Beta 2–4 的云端一致性、账号生命周期与 36 项真机终验在 12/11–12/12 执行（含真实云注销清理与平台后台核对）；36 项结果以 `docs/beta5/linghan-chen/smoke-test-36.csv` 签核为准。
3. **微信正式提审**：隐私指引、剪贴板声明与 UGC 生效状态由发布人复核后方可提审；客户端侧审查证据见 Beta 4 交付（[beta-blog-04](../../beta4/beta-blog-04.md)）。
4. **调研处置**：已收到 Jiaqi Zhu 12/09《MoodSky Beta 中期痛点快报》（11 份有效答卷），并完成 Top 5 痛点分诊（见 [survey-triage-20261210.md](survey-triage-20261210.md)）：4 项列为低风险微调（其中 SP-02/SP-05 含真机核查），1 项待真机复现后定。正式《用户使用调查报告》计划 12/11 18:00 交付，数字若变化需复核；在 Linghan 完成微调并经 Yuen 回归前，不写“已闭环”。新功能愿望（新小游戏、社交广场、导出格式扩充等）不进入封版，归入后续路线图。
5. **P5 缺陷与收敛数字**：第五期新发现待调研与 36 项真机 Smoke Test 后登记；P0/P1 立即叫停并热修，再复跑全量门禁。
6. **`mood-workspace/index.js` 模块化拆分**与首页小屏信息密度优化：列入下一迭代。
7. **依赖审计**：根目录 dev 依赖在本机 `npm ci` 时报告 4 项告警（3 moderate / 1 critical），云函数目录 0 漏洞；不阻塞本次门禁，但需在下一迭代跟进，不能写成“0 漏洞”。

## 封版检查清单（12/12 使用）

- [ ] 冻结 commit 确定并记录完整 SHA；工作区干净（`git status --short` 仅允许预期的导出/忽略文件）
- [ ] 在最终提交上按顺序复跑：`npm run cloud:prepare` → 定向 36 项 → `npm run check` → `npm run team:check:production` → `git diff --check` → 包体测量，并归档真实输出
- [ ] 36 项真机 Smoke Test 全部签核；0 个未关闭 P0/P1；若有热修，重新复跑全量门禁
- [ ] 调研痛点完成“小修闭环”或“明确规划说明”，并回填分级表
- [ ] 版本号与 tag 确认（建议 `v0.9.1`）；Release Notes 把 `⟨待封版确定⟩` 替换为真实值
- [ ] 演示账号、网络、备用录屏与冻结构建一致（Yuen / Linghan / Qizhen Cai 三方核验）
- [ ] 博客 #5 的团队数字与本文件、台账、收敛图一致

## 附件

- 门禁预跑日志：[evidence/gates-20261210/](evidence/gates-20261210/)
- 门禁独立复跑日志：[evidence/gates-20261210-yl-rerun/](evidence/gates-20261210-yl-rerun/README.md)
- 五期缺陷台账：[defect-ledger.csv](defect-ledger.csv)
- 收敛统计与口径：[defect-convergence.csv](defect-convergence.csv) / [defect-convergence-methodology.md](defect-convergence-methodology.md) / [defect-convergence.svg](defect-convergence.svg) / [defect-convergence.png](defect-convergence.png)
