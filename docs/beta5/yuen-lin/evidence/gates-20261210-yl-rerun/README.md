# 第五期全量门禁独立复跑（Yuen Lin，2026-12-10）

- 执行人：Yuen Lin（成员 A，全量自动化门禁与缺陷收敛统计主责）
- 运行提交：`fe8bac02957cbe9e762c28f1942f5c06c3abd80f`（main = 0.9.0 + Beta 2/3/4 修复整合 #313/#316/#317/#322）
- 运行环境：Windows 11 10.0.26300；Node v24.16.0；npm 11.13.0；Git 2.54.0；详细见 [00-environment.txt](00-environment.txt)
- 隔离方式：专用克隆 `E:\MoodSky\beta5-yuen-lin-work`，detached HEAD 到 `fe8bac0`；未修改产品源码，未部署、未上传、未调用真实云。

## 一、准备步骤（Beta 5 执行方案未列，但隔离环境必需）

1. `npm ci`（根目录）：84 packages，审计 4 项 dev 依赖告警，不影响门禁。
2. `npm ci --prefix cloudfunctions/moodsky`：97 packages，0 漏洞。
3. `npm run setup`：创建被 `.gitignore` 忽略的 `miniprogram/config/environment.local.js`，并同步云函数共享契约。

说明：不做第 3 步时，`expansion-foundation.test.js` 会因缺少 `environment.local` 报 `MODULE_NOT_FOUND`；不做第 2 步时，依赖 `wx-server-sdk` / `@cloudbase/node-sdk` 的用例会失败。第一次未装云函数依赖时的失败日志保留在 [03a-npm-check-before-cloud-deps.txt](03a-npm-check-before-cloud-deps.txt)，用于说明准备条件不是通过结果。**建议把这三条准备命令补进第五期执行清单与 README 的复跑步骤。**

## 二、执行结果

| 步骤 | 命令                                                                                                                                                                                   | 结果                                                                                                                                          | 原始日志                                                     |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| 1    | `npm run cloud:prepare`                                                                                                                                                                | 通过；输出 `Prepared cloud shared contracts from miniprogram/shared.`                                                                         | [01-cloud-prepare.txt](01-cloud-prepare.txt)                 |
| 2    | `node --test tests/mini-program-package-budget.test.js tests/garden-photo.test.js tests/garden-sill-navigation.test.js tests/garden-studio.test.js tests/expansion-foundation.test.js` | **36/36 通过**，0 失败，0 跳过；698.8ms                                                                                                       | [02-targeted-tests.tap](02-targeted-tests.tap)               |
| 3    | `npm run check`                                                                                                                                                                        | **1,863/1,863 通过**，0 失败，0 跳过；24,594.95ms；含 ESLint、Prettier、structure（含单包 1,800 KiB 守卫）、docs、typecheck、全量 `node:test` | [03-npm-check.txt](03-npm-check.txt)                         |
| 4    | `npm run team:check:production`                                                                                                                                                        | **8/8 组生产离线装配通过**；日志明确“真实微信登录、云和手机：未检查”                                                                          | [04-team-check-production.txt](04-team-check-production.txt) |
| 5    | `git diff --check`                                                                                                                                                                     | 无输出（干净）                                                                                                                                | [05-git-diff-check.txt](05-git-diff-check.txt)               |
| 6    | `git status --short`                                                                                                                                                                   | 仅本次新增的未跟踪证据目录；无源码改动                                                                                                        | [06-git-status.txt](06-git-status.txt)                       |
| 7    | `node` 调用 `scripts/mini-program-package-budget.js` 的测量函数                                                                                                                        | main **1,561.3 KiB**、garden **1,541.3 KiB**，上限 1,800 KiB/包；均通过                                                                       | [07-package-budget.txt](07-package-budget.txt)               |

补充：PR #323 的 GitHub Actions `quality` 检查在预跑 head 通过（1m11s），在推送复核证据后的 head `8e962ad` 通过（51s，run 48501274953），在记录 head `97ee97d` 通过（53s，run 48501587985），记录见 [08-pr323-ci-checks.txt](08-pr323-ci-checks.txt)。该 CI 证明文档分支的通用质量检查通过，不替代本目录在 `fe8bac0` 上的产品门禁实跑。

## 三、与 Linghan 预跑（12/10）对照

| 项目                    | Linghan 预跑                                  | Yuen 本次复跑              | 判定                                              |
| ----------------------- | --------------------------------------------- | -------------------------- | ------------------------------------------------- |
| 定向回归                | 36/36                                         | 36/36                      | 一致                                              |
| `npm run check`         | 1,863/1,863                                   | 1,863/1,863                | 一致                                              |
| `team:check:production` | 8/8                                           | 8/8                        | 一致                                              |
| `git diff --check`      | 干净                                          | 干净                       | 一致                                              |
| 主包源码                | 文档/Release Notes 引用 v0.9.0 的 1,561.1 KiB | `fe8bac0` 实测 1,561.3 KiB | 差异 0.2 KiB，来自 0.9.0 后的补丁；均 < 1,800 KiB |
| garden 分包             | 1,541.3 KiB                                   | 1,541.3 KiB                | 一致                                              |
| 环境                    | Windows，Node v24.18.0                        | Windows，Node v24.16.0     | 均满足 `>=24 <25`                                 |

**结论：预跑数据可引用。** Release Notes/Blog 若继续写 1,561.1 KiB，应注明那是 v0.9.0 的测量值；`fe8bac0` 的门禁值按 1,561.3 KiB 记录。

## 四、边界与未完成项

1. 本轮为**本地/离线/合成**门禁，不含真实云、真实微信身份、真机、平台后台或部署；`team:check:production` 也是离线装配检查。
2. 冻结 commit 尚未确定。本复跑只验证 `fe8bac0` 预跑结果；**不能替代 12/12 在最终封版提交上的终跑**。终跑必须使用同一组命令并替换本目录或新增终跑目录。
3. P5 调研痛点与 36 项真机 Smoke Test 尚未执行，本目录不包含 P5 缺陷或设备结果。
4. npm 审计在根目录 dev 依赖报告 4 项告警（3 moderate / 1 critical）；云函数目录 0 漏洞。该告警不影响本轮测试结果，但应在 Release Notes 的已知限制或依赖跟进中保留，不得写成“0 漏洞”。

## 五、签认

- 复核人：Yuen Lin（成员 A）
- 签认语（待本人在提交/PR 中确认）：**经本人复核，预跑数据与本轮复跑一致；最终封版 commit 确定后按同一组命令复跑并归档。**
- 日期：2026-12-10
