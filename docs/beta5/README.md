# Beta 第 5 期交付（12/11–12/12）

成员：**Yuen Lin**（832401211，@Yuminu，成员 A：调研收口验证、全量自动化门禁与五期缺陷收敛统计、Release Notes）＋ **Linghan Chen**（832401201，@chenlinghan82-debug，成员 B：低风险前端微调、36 项真机 Smoke Test、演示环境交接与 Beta 博客 #5 主责）。

测试基线：起草时主干为 `v0.9.0`（`73508e7`，含 `#302`–`#309` 与 Beta 2/3 修复 `#313`/`#316`/`#317`）；最终封版以第五期执行时主干为准（`v0.9.x`，`⟨待第五期确定⟩`）。

## 本目录内容

- [beta-blog-05.md](linghan-chen/beta-blog-05.md)：Beta 博客 #5 英文草稿（对齐已发布的第 1–3 期 Scrum 报告格式；`⟨TO-FILL⟩` 占位项在执行后以真实数据替换）。
- [linghan-chen/smoke-test-36.csv](linghan-chen/smoke-test-36.csv)：36 项真机终验清单，结果列留空，逐条实跑后填 `PASS/FAIL`、日期与证据。
- [linghan-chen/evidence/](linghan-chen/evidence/)：第五期执行期间的截图与日志归档位。

## 提前准备状态（起草于 12/08，第 4 期进行中）

已完成：

1. 博客 #5 全框架与双人分工信息（课程表头、成员学号/账号、五期引用链接）。
2. 36 项终验清单骨架（依据《总览手册》第五期条目逐条转写）。
3. 第五期门禁执行顺序备忘——**先环境准备再跑检查**（按复核意见补充，缺云函数依赖时 check 会误报失败）：`npm ci` → `npm ci --prefix cloudfunctions/moodsky` → `npm run setup` → `npm run cloud:prepare` → 定向单测 → `npm run check` → `npm run team:check:production` → `git diff --check`。

**12/10 更新（第 4 期已交付，基线更新为 `fe8bac0` = #322 整合，#318 已并入主干）**，以下已完成：

1. ~~第 4 期缺陷台账与博客 #4 链接收录~~ —— 已收录进 [yuen-lin/defect-ledger.csv](yuen-lin/defect-ledger.csv)（P4 期 4 项）与博客 #5 引用（[CSDN](https://bbs.csdn.net/topics/620642143) / [repo 草稿](../beta4/beta-blog-04-en.md)）。
2. 全量门禁已在候选基线 `fe8bac0` **实跑全绿**并归档：[yuen-lin/evidence/gates-20261210/](yuen-lin/evidence/gates-20261210/)（定向 36/36、check 1,863/1,863、team:check 8 组、diff-check 干净）。
3. 五期缺陷收敛台账预建：[yuen-lin/defect-ledger.csv](yuen-lin/defect-ledger.csv)（P1:5、P2:4、P3:2、P4:4，P5 行留空）。
4. Release Notes 草稿：[yuen-lin/release-notes-draft.md](yuen-lin/release-notes-draft.md)（含已知限制清单）。
5. 需林予恩本人确认/填写的清单：[yuen-lin/to-fill-request.md](yuen-lin/to-fill-request.md)。

仍待执行（12/11–12/12）：

1. Jiaqi Zhu《用户使用调查报告》痛点分级表接收与分类处置（12/11 18:00 交付）——低风险微调项由 Linghan 主改、Yuen 复核，大项登记延后。
2. 冻结 commit 确定后在最终提交上**复跑**全量门禁（预跑日志不可替代终跑）。
3. 36 项真机逐条执行（需冻结体验版二维码），含 Beta 4 交接的设备轨重点：分享、剪贴板拒绝、二级页返回、停用首屏。
4. 收敛曲线图、Release Notes 定稿（补调研处置结果与版本号）。
5. 与 Qizhen Cai 的演示账号/备用录屏联合核验（12/12 下午）。

公开材料遵循脱敏原则：合成账号与演示数据入仓库，含真实个人信息的截图不入主干。
