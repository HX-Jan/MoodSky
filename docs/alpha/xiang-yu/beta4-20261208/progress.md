# Beta 第 4 期进展日志（Xiang Yu）

## 2026-12-08

### 今日输入

- 第四组 Beta 第 4 期执行方案：本人负责数据导出脱敏、注销清理隔离、`privacy-development-rules.md` 逐条审查与 Beta 博客 #4。
- 冻结基线 `a87de20`（v0.8.0）；当前主干 `73508e7`（0.9.0）。
- 既有工具：`tools/alpha-xy/c2-access.cjs`（64 条访问用例）、`tools/week6-xy/verify-export-cleanup.cjs`、仓库测试 `tests/manual-campus-checkin.test.js`、`tests/campus-week-one.test.js`。

### 实际执行

1. `git diff v0.8.0..origin/main` 核对受审路径：只有 `production/config.js` 1 行与 `components/mood-workspace/index.js` 两处文案/空态守卫，分享、剪贴板、导出、清理实现未变。
2. `node scripts/prepare-cloud.js` 生成 cloud 侧 `shared` 副本。
3. `node tools/alpha-xy/c2-access.cjs --out docs/alpha/xiang-yu/beta4-20261208/evidence/export` → `cases=64 passed=64 failed=0`。
4. 新写 `tools/alpha-xy/beta4-audit.cjs`：扫描导出样例键名/值、比对 JSON 与 Markdown 计数、用 `placeStatus` 与 `createCollaboration` 验证停用地点三处阻断、扫描客户端数据库调用与云端日志、检查离线资源与剪贴板分支。
5. `node tests/manual-campus-checkin.test.js` 29/29、`node tests/campus-week-one.test.js` 19/19 通过。
6. `node scripts/mini-program-package-budget.js` 退出码 0；另算 v0.8.0 的每包体积用于对照。
7. 写本目录 README、SEC 核查表、CLD-03/CLD-06 证据说明、包体说明、交接清单，以及 `docs/beta4/beta-blog-04.md` 初稿。

### 结果

- SEC-01/02：代码与单测通过（errno 112、8 秒超时、单次重试），真机未执行，标“部分通过”。
- SEC-03—06：源码与静态扫描通过（分享白名单、无客户端数据库、唯一维护日志、零外网引用）。
- CLD-03：2 篇日记、3 个收藏、2 条任务、3 条打卡、1 个月份装饰；JSON 与 Markdown 计数一致；敏感键名/值 0 命中。
- CLD-06：`closed/expired/open/unknown` 判定正确；新建含暂停地点行动与行动内打卡均被 FORBIDDEN 阻断；历史与回执由仓库测试覆盖。
- 包体积：v0.8.0 主包 1,638.7 KiB、花园分包 1,282.7 KiB；0.9.0 主包 1,561.1 KiB、花园分包 1,541.3 KiB，均低于 1,800 KiB。

### 过程中的判断

- 审查放在 `73508e7` 而不是强制切回 `a87de20`：受审路径差异已逐文件核对，导出/分享/剪贴板/清理代码一致；包体积同时给出两版数字，避免把 0.9.0 的体积当成 0.8.0。
- 不把停用地点只当 UI 文案：同时核对状态函数、行动创建、行动内打卡与历史保留，防止“显示了但还能写”。
- 剪贴板只做静态与单测：真机 errno 112 无法在本机复现，因此结论拆成“部分通过 + 真机步骤”，不写“已通过”。
- 导出样例复用 C2 合成账号：数据可控、可复现、无真实 OpenID；同时用 Markdown 计数交叉验证，避免只看 JSON 结构。

### 待确认

- 真机剪贴板声明删除、授权拒绝、分享卡片外观与二级页返回，需第 5 组补验。
- 真实云环境下导出领取、清理进度与控制台日志抽样，需 Jiawei 与负责人补验。
- 包体积是源码口径，体验版体积以开发者工具代码依赖分析为准。
- Beta 博客 #4 为初稿，需负责人确认后发布。

### 下一步

- 收集真机截图与云端日志，回填 `handoff.md` 的待补表。
- 如 0.9.0 继续加花园素材，复查 `garden` 分包余量。
- 与 Jiawei 合并 CLD-04 的注销隔离证据，统一交第 5 组。

### 工时与签认

- 工时：本地审查、脚本与文档约 4 小时（待负责人确认口径）。
- 签认：Xiang Yu；独立复核与真机执行待回传，不在本阶段写“已验收”。
