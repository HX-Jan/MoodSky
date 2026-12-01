# AS-YL02 · C3/C4 最终包、入口与指纹核对

- 任务：[Issue #208](https://github.com/HX-Jan/MoodSky/issues/208) AS-YL02
- 装配人：Yuen Lin / @Yuminu
- 来源：`00c59a1af7ccd27e9c2ae4bc77f6b65fc66b117c`（冻结产品，`0.5.3`）
- 产品树：`22be47ad17520215fc3d81d23536deaa3d98a8af`
- 候选目录（工作区外）：`E:\MoodSky\alpha-c3-candidate-00c59a1`
- 命令：`npm.cmd run release:package -- E:\MoodSky\alpha-c3-candidate-00c59a1 closed`
- 状态：**本地候选，不是部署包、不是微信版本、不是真机或平台结果。**

## 一、候选摘要

| 项                                  | 实际值                                                               |
| ----------------------------------- | -------------------------------------------------------------------- |
| 客户端 / 服务构建版本               | `0.5.3` / `0.5.3`                                                    |
| 任务模式                            | `closed`                                                             |
| 新增校园打卡默认暂停                | `true`                                                               |
| 手机号登录开关                      | `phoneLoginEnabled=false`                                            |
| `sourceCommit`                      | `00c59a1af7ccd27e9c2ae4bc77f6b65fc66b117c`                           |
| `sourceWorktreeDirty`               | `false`                                                              |
| 客户端文件哈希                      | 185                                                                  |
| 云函数                              | `moodsky-release`（3 文件）、`moodsky-release-maintenance`（4 文件） |
| 文件总数 / 字节                     | 195 / 1,195,240                                                      |
| 页面 / 底栏                         | 13 / 4                                                               |
| 上传/部署/云生命周期/真机/提审/公开 | 全部 `false`                                                         |
| 备案 / 微信认证                     | `not-checked-by-packager`                                            |

原始证据：[candidate-summary.txt](artifacts/yl03/candidate-summary.txt)、[candidate-manifest.json](artifacts/yl03/candidate-manifest.json)、[candidate-hashes.txt](artifacts/yl03/candidate-hashes.txt)、[release-package.txt](artifacts/yl03/release-package.txt)。

## 二、关键 SHA-256

| 文件                                             | SHA-256                                                            |
| ------------------------------------------------ | ------------------------------------------------------------------ |
| `manifest.json`                                  | `711deb7e5f20c1c0c7473b3b9de4e0a52fafc8aea5e9c67524a2746abcd1edb0` |
| `project.config.json`                            | `060408913afc89e252e2f8e42853e6c87f0bddd6307e7af0de985a56fc855a2e` |
| `client/project.config.json`                     | `85e0ee5954198bab8b10e85d0a0085c2c8680b35a476a303f7f9f0b452bef92f` |
| `cloud/moodsky-release/index.js`                 | `3668827f99163fbae86d86da4a9fce9101841ab1e82ab4394f0417d43860781a` |
| `cloud/moodsky-release-maintenance/index.js`     | `8030d81a6af978f5e77202ab7c019c671d65ac71fd329ad21b2844ec599620d7` |
| `client/miniprogram/config/environment.local.js` | `d4b7610a63676be14c105458eb6e4a60821b9c6435a736d9d2699d6f1d6b08b3` |

`environment.local.js` 固定：`buildCommit=00c59a1…`、`taskMode=closed`、`cloudEnabled=true`、`journalDemo=false`、`phoneLoginEnabled=false`。

## 三、入口（13 页 / 4 底栏）

底栏：`pages/today/index`（今天）、`pages/tasks/index`（小任务）、`pages/universe/index`（天气宇宙）、`pages/me/index`（我的）。

其余页面：`pages/record/index`、`pages/campus/index`、`pages/review/archive|month|detail|insights/index`、`pages/account/index`、`pages/login/index`、`pages/profile/index`。机器可读见 [entry-table.csv](artifacts/yl03/entry-table.csv)。

## 四、预览步骤

1. 用微信开发者工具导入候选根目录；根 `project.config.json` 指向 `client/miniprogram/` 与 `cloud/`。
2. 核对 4 个底栏与 13 个页面可进入；`closed` 下任务入口与新增打卡按关闭/暂停表现，不改 `enabled` 混记。
3. 使用合成数据；不登录真实账号、不上传云函数、不写数据库、不发布体验版。
4. 若需联调，另建独立预览配置并登记与候选的差异；不得把联调结果写成本候选的端云通过。
5. 真机与云验证另列；本候选未上传、未部署。

## 五、C3 静态候选差异

C3 交接写明“干净 closed 静态候选 `29b31dd…`、191 指纹”。本次用现有 `scripts/package-production.js` 复装：

| 源码              | 实际 manifest | 客户端哈希 |
| ----------------- | ------------- | ---------: |
| `7feca53`         | `62aba808…`   |        183 |
| `dde127c`         | `a4b50efe…`   |        183 |
| `00c59a1`（本次） | `711deb7e…`   |        185 |

**未复现 `29b31dd…`**。因此本报告只把 `00c59a1` 的 `711deb7e…` 作为当前冻结产品的本地候选指纹；`29b31dd…` 保持“待说明”，不作为 C4 冻结依据。请洪翔提供该候选的目录、工具或源码 SHA。

## 六、边界

- 未上传、未部署、未调用 `system.health`、未写数据库、未清理、未真机、未提审。
- 185 客户端哈希与两支云包哈希只证明本地包内文件一致，不证明云端部署或真实旧客户端兼容。
- `0.5.3`、`closed`、打卡暂停、手机号关闭均为候选配置；微信后台实际版本与开关需另核。
