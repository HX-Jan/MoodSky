# 审查④ WXML/WXSS 与 0.8.0 二级页（Yifan · Beta 第2期）

基线：0.8.0 @ a87de20 ｜ 日期：2026-12-05 ｜ 审查人：Yifan Ji
性质：源码审查（遮挡/空态走查项由 JQ 界面走查与 B 真机覆盖，结论回填本表）

| 检查项                  | 文件                        | 结论                                                      |
| ----------------------- | --------------------------- | --------------------------------------------------------- |
| 二级页无双返回按钮      | pages/me/section/index.wxml | 通过（无自定义返回按钮，纯原生返回箭头，REC-12 前提满足） |
| 二级页底部安全区        | pages/me/section/index.wxss | 通过（36rpx + env(safe-area-inset-bottom)）               |
| 二级页无 TabBar 遮挡    | 同上                        | 通过（非 tab 页不渲染 custom-tab-bar）                    |
| 窗台触控目标            | cloud-sill/index.wxss       | 通过（.object/.hit/.sill-links 均 ≥44px）                 |
| 长文本换行              | cloud-sill .bubble          | 通过（overflow-wrap: anywhere）                           |
| 小屏适配                | cloud-sill .near .portrait  | 通过（clamp(190px, 55vw, 270px)）                         |
| 列表底部 vs 胶囊 TabBar | today/record 页样式         | **待确认 → BETA-P2-04**                                   |
| 空态文案                | 各页                        | **待确认**（由 JQ 走查覆盖，结果回填）                    |

## 发现的问题

- ~~BETA-P2-04~~ **已销项（12-05 代码核查）**：记录页为 navigateTo 压栈页、不在 tabBar
  列表，不渲染 custom-tab-bar，「谁可以看」列表无遮挡；今天页 .page 底部预留
  196rpx + env(safe-area-inset-bottom)，大于胶囊实际占用（≈132rpx），无遮挡。

## 附录：关键代码摘录

```css
/* cloud-sill/index.wxss —— 触控目标与自适应 */
.object {
  min-height: 44px;
  min-width: 44px;
}
.near .portrait {
  width: clamp(190px, 55vw, 270px);
}
```
