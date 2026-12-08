# 隐私合规核查表（SEC-01—SEC-06）

- 依据：`docs/privacy-development-rules.md`（`:24-31` 剪贴板、`:82-86` 分享与路由、`:90-94` 导出与注销、`:96-103` UGC、`:109` 日志）
- 审查提交：`73508e730ee55396e2c9c828691ae2d690be419d`；冻结基线 `a87de20`（v0.8.0）
- 本地证据：`privacy-checklist-results.csv`、`audit-summary.json`、仓库测试
- 结论口径：“通过（本地代码）”= 源码与仓库测试成立；“部分通过”= 代码与单测成立但缺真机步骤；“待补验”= 本机无法执行

| 编号   | 核查点                                                                                                                        | 结论             | 关键证据                                                                                                                                                                                                                                                                                                                              | 仍缺                                                               |
| ------ | ----------------------------------------------------------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| SEC-01 | 微信后台隐私指引与剪贴板声明：未声明时 errno 112 或超时，`clipboardDeclarationUnavailable` 与降级文案清晰，不死锁、不伪造成功 | 部分通过         | `components/mood-workspace/index.js:98-103` 判定 `errno===112` 或 “not declared in the privacy agreement”；`:105-124` 平台调用带 8,000ms 超时；`:902-999` 授权 60,000ms、`getPrivacySetting` 4,000ms；文案「微信隐私指引暂不可用，可长按好友码复制」；`tests/expansion-foundation.test.js:446-488`                                    | 真机删除剪贴板声明后的 toast 与 `copyCodeStatus`；微信后台声明截图 |
| SEC-02 | 拒绝隐私授权后的温和降级：`copyCodeStatus` 与 toast 同源，无循环弹窗、死锁或偷偷上传                                          | 部分通过         | 仅在 `privacy permission is not authorized` 时重试一次；声明缺失不重复弹授权；8,000ms 迟到成功不显示“已复制”；未同意文案「请先同意隐私指引，或长按好友码复制」                                                                                                                                                                        | 真机两次拒绝、系统设置往返、弱网下的计时表现                       |
| SEC-03 | 分享、二级页（#307）与路由参数零泄漏                                                                                          | 通过（本地代码） | `modules/share/app-share.js:87-127` `shareQuery` 只允许 `fromShare`、`date`、`month`、`days`∈{7,30,90}、`view`；`:63-73` 私人集合；`:206-250` `pages/me/section/index` 与 `pages/campus/index` 的 `fromShare=page` 走 `shareSinglePage`，描述固定为「请从「回顾」或「我的」查看个人记录。」；`:174-205` `parseShareReturn` 白名单重建 | 真机转发卡片外观、二级页返回栈、群聊打开表现                       |
| SEC-04 | 客户端权限隔离：不得绕过云函数直接读写私人集合                                                                                | 通过（本地代码） | miniprogram 无 `wx.cloud.database`、无 `.collection(`；`wx.cloud.callFunction` 仅出现在 `services/api.js`、`services/expansion-api.js`、`modules/system/health.js`、`app.js`                                                                                                                                                          | 云开发控制台的集合权限规则与自定义安全规则                         |
| SEC-05 | UGC 声明与敏感信息日志：不打印正文、完整请求体、原始 OpenID、`runtime.local.json`                                             | 通过（本地代码） | 非 node_modules 源码唯一 `console.info` 在 `production/worker.js:70`，输出 `{event, result, checks}` 的布尔与计数；注释明确“Booleans and counts only”                                                                                                                                                                                 | 云函数日志实抽样、UGC 审核入口与声明文案                           |
| SEC-06 | 0.8.0 离线字体、GSAP 随包与零外网请求                                                                                         | 通过（本地代码） | 非 vendor 源码无 `http(s)://` 引用；`garden/vendor/gsap-core.js` 与 `NOTICE.txt` 随包；`styles/cute-font.wxss:4` 字体为 base64 data URI                                                                                                                                                                                               | 开发者工具 Network 面板与真机抓包复核                              |

## 真机补验步骤（SEC-01/02）

1. 在微信公众平台“用户隐私保护指引”中删除「剪贴板」用途，保存并发布新版本（或使用测试版）。
2. 真机打开好友邀请码面板，点“复制好友码”：应在 8 秒内给出「微信隐私指引暂不可用，可长按好友码复制」，长按可手动复制，页面不卡死。
3. 恢复声明后再次进入，首次点击应弹隐私授权；点“拒绝”，toast 应为「请先同意隐私指引，或长按好友码复制」，且不会循环弹窗。
4. 关闭网络后重复第 2 步：应出现「未能自动复制，可长按好友码手动复制」，不出现“已复制”状态。
5. 记录：机型、系统版本、微信版本、录屏或连续截图；写入 `handoff.md` 的待补表。

## 说明

- `beta4-audit.cjs` 的静态结论每次运行都会重算；`privacy-checklist-results.csv` 中“部分通过”的 SEC-01/02 不应被下游当作真机通过。
- SEC-05 的日志扫描覆盖 `cloudfunctions/moodsky`（排除 `node_modules`），不含微信平台自身日志。
