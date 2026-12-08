# MoodSky Beta 3｜团队博客写作支撑

成员于 12 月 7 日回填了团队博客链接，指向此前登记的同一篇 CSDN 帖子。补证是否已经写入公开页面，待团队复核。[团队 Beta 第 3 期博客](https://bbs.csdn.net/topics/620635719?spm=1001.2014.3001.6377)

## 可直接引用的材料

- [SOC 用例结果](soc-results.csv)与 [GAR 用例结果](gar-results.csv)共 18 条。初测结果来自成员回填，SOC-06 已有双端完成证据。
- [设备矩阵](device-matrix.csv)记录 iPhone 15 Pro、Xiaomi 14 Ultra、微信 8.0.80 与体验版 0.9.0（fe211f0）。[录像时间索引](native-video-index.md)可用于定位窗台、回顾、折页、拖动、快门倒数等片段。
- [M6 复测表](retest-beta-p3-01.md)索引了 11 张内部附件及建议图注。[GAR-08 存档材料](evidence/gar-08/)含合成 v2/v3 注入前后 JSON、日志和复跑脚本。照片墙截图留在团队内部，账号隔离来自离线模拟。
- [M9 权限证据](m9-cloud-evidence.md)记录此前 A/B/C 画面及新增 EXCLUDE 四图。INCLUDE 和 EXCLUDE 的同轮对照均已确认。补图显示有权限时按编号查到天气卡，失权及撤回后按原编号均提示暂时无法查看。撤回后列表按成员实测确认。

## 三节点配图与建议英文图注

| 用例            | 原图                                             | 建议图注                                                                                                                                                                             |
| --------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| SOC-06          | [06]（团队内部支撑包）、[07]（团队内部支撑包）   | The recipient sees the invitation and accepts it. The Campus Walk moves to In Progress.                                                                                              |
| SOC-06          | [08]（团队内部支撑包）、[09]（团队内部支撑包）   | The recipient view shows the first check-in and later shows both participants at 2/3.                                                                                                |
| SOC-06          | [10]（团队内部支撑包）、[11]（团队内部支撑包）   | Both phones show the same Campus Walk as Completed. Both participants reached 3/3.                                                                                                   |
| BETA-P3-01 / M6 | [停用、恢复及实际打卡五图](retest-beta-p3-01.md) | When Fuyou Pavilion was disabled, check-in was unavailable and progress stayed at 0/3. After it was enabled, the button returned and a successful check-in advanced progress to 1/3. |

原图和录像仅供内部写作取证。公开前遮盖邀请码、账号显示名、完整卡号、日记正文，以及云端截图中可识别的账号或环境信息。此前 A/B/C 部分原图只有文件名和观察记录，本包附新增 EXCLUDE 四张原图。

## PR 与验证结果

- #314 新增审查文档和两项回归测试。成员 A 在 0.8.0 标签归档报告 1,845 项通过、生产装配 8/8。B 侧已确认复测范围，左右折页手感一致。 [审查 PR #314](https://github.com/HX-Jan/MoodSky/pull/314)
- #315 将好友邀约和节点打卡资格检查分开。修复定向回归 28/28，成员报告合并后邀约能发出，并登记了福友阁停用与恢复的 M6 结果。阳光园先个人打卡再做好友打卡的完整真机路径待单独登记。[修复 PR #315](https://github.com/HX-Jan/MoodSky/pull/315)
- #316 整合提交按团队清单为 fe211f0，记录全量 1,852 项、定向 31 项、生产装配 8/8 均通过。 [整合 PR #316](https://github.com/HX-Jan/MoodSky/pull/316)
