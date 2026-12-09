# Beta 第 4 期 · Xiang Yu 部分：隐私合规审查与导出/停用证据（阶段稿）

- 交付周期：Beta 第 4 期（2026-12-09—12-10），本地执行 2026-12-08
- 账号：Xiang Yu / @Phoenix-Yx
- 冻结基线：`a87de2018fa5c0e4147f93047a35b6421d4e1f3d`（`v0.8.0`）
- 审查所在提交：`73508e730ee55396e2c9c828691ae2d690be419d`（0.9.0，`docs(beta3)` 收件）
- 环境：`local-static-analysis` + `local-simulated`；无真实云函数、无真机、无微信控制台、无真实账号

本目录只记录**本地可复现**的输出。凡标“通过（本地代码）”的结论仅代表仓库源码、仓库测试与合成数据断言成立，不代表云端、设备与平台侧已验收。

## 1. 分工与本期交付

执行方案把第 4 组拆成两位成员：Jiawei Fang 负责账号生命周期、云端版本一致、多机型与弱网；Xiang Yu 负责数据导出脱敏、注销清理隔离、`docs/privacy-development-rules.md` 合规逐条审查与 Beta 博客 #4。本目录覆盖后者：

| 交付件                       | 位置                                                                          | 状态                                     |
| ---------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------- |
| 隐私合规核查表 SEC-01—SEC-06 | [privacy-checklist.md](privacy-checklist.md)、`privacy-checklist-results.csv` | 已完成（SEC-01/02 标“部分通过”，待真机） |
| 脱敏导出审查证据（CLD-03）   | [export-content-audit.md](export-content-audit.md)、`evidence/export/`        | 已完成（本地合成）                       |
| 地点停用审查证据（CLD-06）   | [place-pause-audit.md](place-pause-audit.md)                                  | 已完成（代码 + 仓库测试）                |
| 包体积与控制台体检           | [package-budget.md](package-budget.md)                                        | 包体积已完成；控制台待真机               |
| Beta 博客 #4                 | [beta-blog-04.md](../../../beta4/beta-blog-04.md)                             | 初稿，待负责人确认发布                   |
| 交接清单                     | [handoff.md](handoff.md)                                                      | 已列待补项                               |

## 2. 执行命令（可重复）

```bash
# 0) 生成 cloud 侧 shared 副本（该目录被 gitignore）
node scripts/prepare-cloud.js

# 1) 合成账号导出证据（64 条访问用例 + 脱敏样例）
node tools/alpha-xy/c2-access.cjs \
  --out docs/alpha/xiang-yu/beta4-20261208/evidence/export

# 2) 本目录核查表与审计摘要（只读上面样例与仓库源码）
node tools/alpha-xy/beta4-audit.cjs

# 3) 地点停用相关仓库测试
node tests/manual-campus-checkin.test.js
node tests/campus-week-one.test.js

# 4) 源码包体积守卫
node scripts/mini-program-package-budget.js
```

`beta4-audit.cjs` 连跑两次，`privacy-checklist-results.csv` 逐字节一致；`audit-summary.json` 除 `generatedAt` 外一致，并以 `scope: "static-only"` 与 `disclaimer` 标明本工具只做静态源码与合成样例审计，不含真机、云函数运行期、微信后台与控制台验证。

## 3. 结果总览

| 项目                                     | 结果                                                                                                                                                                                               | 证据                                                         |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| 导出内容不含密码/恢复码/OpenID（CLD-03） | JSON 2 篇日记、3 个收藏、2 条任务、3 条打卡、1 个月份装饰；Markdown 计数逐项一致；键名与值扫描 0 命中                                                                                              | `audit-summary.json` 的 `export`、`evidence/export/samples/` |
| 地点停用（CLD-06）                       | `closed/expired/open/unknown` 四种状态判定正确；新建含暂停地点行动被 FORBIDDEN「这项行动有地点暂停打卡，请重新选择。」；行动内打卡被 FORBIDDEN「这个地点目前暂停打卡。」；历史与回执由仓库测试覆盖 | `audit-summary.json` 的 `places`、`place-pause-audit.md`     |
| 分享与二级页隔离（SEC-03）               | `shareQuery` 仅 `fromShare/date/month/days/view`；`pages/me/section/index` 与 `pages/campus/index` 分享入口单页化，描述为「请从「回顾」或「我的」查看个人记录。」                                  | `app-share.js:87-127`、`:206-250`                            |
| 客户端不直连私人集合（SEC-04）           | miniprogram 无 `wx.cloud.database`／`.collection(`；云调用经 `services/api.js` 与 `services/expansion-api.js`，`modules/system/health.js` 只是包装                                                 | `audit-summary.json` 的 `clientDbHits`、`callFunctionFiles`  |
| 云端日志不含正文/OpenID（SEC-05）        | 非 node_modules 源码只有 `production/worker.js` 一处 `console.info`，输出布尔与计数                                                                                                                | `audit-summary.json` 的 `consoleHits`                        |
| 零外网与离线资源（SEC-06）               | 非 vendor 源码无 `http(s)://`；GSAP 与字体 data URI 随包                                                                                                                                           | `audit-summary.json` 的 `remoteHits`                         |
| 包体积                                   | v0.8.0 主包 1,638.7 KiB、garden 1,282.7 KiB，均低于 1,800 KiB；源码守卫退出码 0                                                                                                                    | `package-budget.md`                                          |

与 0.8.0 基线相比，受审查路径的差异只有 `cloudfunctions/moodsky/production/config.js` 1 行，以及 `components/mood-workspace/index.js` 的两处文案/空态守卫；分享、剪贴板、导出、清理实现未变，因此 0.8.0 的审查结论可平移到审查提交。

## 4. 本地能证明与不能证明

能证明：

- 导出白名单与格式化器不会写入密码、密码哈希、恢复码、他人正文或原始 OpenID；样例 JSON 与 Markdown 可解析且计数一致。
- 停用地点在状态判定、行动创建、行动内打卡三处都有明确阻断，并有仓库测试覆盖历史与回执保留。
- 分享参数仅保留 `fromShare=page` 与白名单参数；二级页分享入口只展示固定文案。
- 客户端源码没有直接读写数据库；云端日志只输出计数。
- 源码包体积低于守卫上限。

不能证明（已列入 `handoff.md` 待补）：

- 真实云函数部署后的接口行为、定时维护与清理、真实 jobId 领取。
- 真机上的剪贴板声明缺失、隐私授权拒绝、分享卡片外观、二级页返回路径。
- 微信控制台的 0 报错、0 404 与真机性能数据。
- `CLD-04` 注销与隔离：与 Jiawei 联合，使用其真机与云环境证据。

## 5. 交接

- 第 5 组（Yuen Lin / Linghan Chen）与 Qizhen Cai：按 `handoff.md` 取用核查表与样例；SEC-01/02、CLD-03/06 的真机与云端补验项不得视为已完成。
- 负责人：[beta-blog-04.md](../../../beta4/beta-blog-04.md) 为初稿，需确认后发布；本目录不写“已验收”，只说本地断言通过。
