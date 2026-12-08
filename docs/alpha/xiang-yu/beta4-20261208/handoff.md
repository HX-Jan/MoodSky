# Beta 第 4 期交接：清单、证据与待补项

交接对象：第 5 组（Yuen Lin / Linghan Chen）、Qizhen Cai、负责人。
交接时间：2026-12-08；证据目录：`docs/alpha/xiang-yu/beta4-20261208/`。

## 1. 可直接取用的材料

| 材料           | 文件                                                    | 用途                                       |
| -------------- | ------------------------------------------------------- | ------------------------------------------ |
| 隐私合规核查表 | `privacy-checklist.md`、`privacy-checklist-results.csv` | SEC-01—SEC-06 逐条结论与代码行号           |
| 导出脱敏证据   | `export-content-audit.md`、`evidence/export/samples/`   | CLD-03：JSON/Markdown 计数一致、零敏感字段 |
| 地点停用证据   | `place-pause-audit.md`                                  | CLD-06：状态判定、写入阻断、历史保留       |
| 包体积         | `package-budget.md`                                     | 0.8.0 与 0.9.0 的每包体积与守卫结果        |
| Beta 博客初稿  | `../../../beta4/beta-blog-04.md`（相对本目录）          | 发布前由负责人确认                         |
| 审计脚本       | `tools/alpha-xy/beta4-audit.cjs`                        | 重算核查表与摘要，不依赖真机               |

## 2. 必须由真机/云端补验的项

| 编号        | 待补内容                                              | 建议执行人    | 通过标准                                 |
| ----------- | ----------------------------------------------------- | ------------- | ---------------------------------------- |
| SEC-01      | 删除剪贴板声明后的 errno 112 降级、长按复制、8 秒超时 | 第 5 组真机   | 提示文案与 `copyCodeStatus` 一致，无卡死 |
| SEC-02      | 拒绝隐私授权、二次拒绝、系统设置往返                  | 第 5 组真机   | 只弹一次授权，无循环弹窗，不伪造“已复制” |
| SEC-03      | 分享卡片外观、二级页返回栈、群聊打开                  | 第 5 组真机   | 卡片无私人内容，返回路径为原页面         |
| SEC-04      | 云开发控制台集合权限                                  | 负责人/维护者 | 私人集合仅有云函数可读写                 |
| SEC-05      | 云函数日志抽样、UGC 声明入口                          | 负责人/维护者 | 无正文、无 OpenID、无完整请求体          |
| SEC-06      | 开发者工具 Network 与真机抓包                         | 第 5 组真机   | 除必要云调用外无外网请求                 |
| CLD-03      | 真实云环境导出、领取、下载与到期                      | Jiawei/负责人 | 摘要条数与文件一致，无敏感字段           |
| CLD-04      | 注销、清理、隔离（与 Jiawei 联合）                    | Jiawei        | 停用后拒绝、B 不受影响、公共数据完整     |
| CLD-06      | 真机地点停用 UI 与历史只读                            | 第 5 组真机   | 显示「暂停打卡」，历史与回执可看         |
| 包体积/性能 | 开发者工具代码依赖分析与 ≥2 台真机帧率、安全区        | Jiawei        | 每包 ≤1,800 KiB，控制台 0 报错/0 404     |

真机截图与录屏请按 `docs/beta3` 的命名习惯归档，并在本表回填文件名与机型。

## 3. 交接时不要写成“已通过”的表述

- 本地核查表中的“通过（本地代码）”只代表源码与仓库测试；SEC-01/02 明确写“部分通过”，未执行真机。
- `CLD-03` 的样例来自 `SIMULATED_C2XY_A/B` 合成账号；真实 OpenID 与云端返回值未接触。
- `CLD-04` 不在本目录，需以 Jiawei 的联合证据为准。
- 包体积是源码口径，不等于体验版上传体积；控制台与性能未执行。

## 4. 复现入口

```bash
node scripts/prepare-cloud.js
node tools/alpha-xy/c2-access.cjs --out docs/alpha/xiang-yu/beta4-20261208/evidence/export
node tools/alpha-xy/beta4-audit.cjs
node tests/manual-campus-checkin.test.js
node tests/campus-week-one.test.js
node scripts/mini-program-package-budget.js
```

## 5. 联系与归属

- 审查与本地证据：Xiang Yu / @Phoenix-Yx。
- 导出/清理历史证据：`docs/week6/XiangYu/`、`docs/alpha/xiang-yu/c1-20261121/`—`c3-20261127/`。
- 真机与云端补验完成后，请把结果交回本目录 `progress.md` 的“待确认”段落，不要覆盖本地结论。
