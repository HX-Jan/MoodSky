# Beta 第 2 期 · 缺陷卡片（成员 B：Zhifeng Dai）

- 基线：0.8.0 @ a87de20（tag v0.8.0）
- 执行窗口：2026-12-05 ~ 2026-12-06
- 说明：本期成员 B 实测建卡 2 张（P2-01/02）；成员 A 自查销项 2 张（P2-03/04）由本登记人复核确认不构成缺陷，一并归档以便追溯。

---

## BETA-P2-01｜游客点小云窗台入口静默无反馈

- **等级**：P2（体验瑕疵，非阻断）
- **模块**：`pages/today/index.js` `onSillRoom` / `components/mood-workspace/index.js` `openSillRoom`
- **前置**：未登录（isGuest）状态进入「今天」页
- **现象**：点击小云窗台四个快捷入口（换衣服/翻月历/写两句/进小屋）无任何 toast、无跳转、无视觉反馈，表现为「点了没反应」
- **预期**：游客点击应给出明确引导，例如「登录后可使用小云窗台」
- **建卡人**：Zhifeng Dai（2026-12-05 下午，REC-11 游客路径实测）
- **修复**：Yifan Ji PR #311 —— today/index.js `onSillRoom` 与 mood-workspace `openSillRoom` 两处 isGuest/!actor 分支加 `wx.showToast({ title: '登录后可使用小云窗台', icon: 'none' })`
- **回归（Zhifeng Dai）**：2026-12-06 上午用更新分支实测，游客点击四入口均出现 toast 且未跳转 ✅
- **状态**：✅ 已修复并回归通过

## BETA-P2-02｜disableAlertBeforeUnload 失败后原生警告可能残留

- **等级**：P2（容错瑕疵）
- **模块**：`modules/system/leave-guard.js`
- **前置**：写日记保存成功或清空草稿后，解除离页保护的 `disableAlertBeforeUnload` 调用失败
- **现象**：下一轮 sync 提前 return，导致原生返回确认弹窗残留，用户「写日记→保存→立即返回→再进入」仍可能看到不该出现的确认弹窗
- **预期**：解除失败时下一轮 sync 应重试，不留残留弹窗
- **建卡人**：Yifan Ji（源码审查②），Zhifeng Dai 在 REC-12 回归路径复核确认现象描述属实
- **修复**：Yifan Ji PR #311 —— leave-guard.js disable 的 fail 分支置 `_leaveGuardNeedsSync = true`（带注释），下轮 sync 重试解除
- **回归（Zhifeng Dai）**：2026-12-06 上午按「写日记→保存→立即返回→再进入」路径连测 3 次，无守卫残留弹窗 ✅
- **状态**：✅ 已修复并回归通过

## BETA-P2-03｜record 页无登录回跳入口（销项）

- **等级**：—（不构成缺陷）
- **核查人**：Yifan Ji 自查（2026-12-05 15:49）；Zhifeng Dai 复核
- **结论**：record 页（js/wxml）无任何 openLogin 调用与登录入口；登录仅发生在「我的/今天」页且先于进入 record 页。未登录保存仅服务端拒绝、不清草稿 → 非缺陷，不纳入小修。
- **状态**：✅ 销项归档

## BETA-P2-04｜today 页底部胶囊 TabBar 遮挡（销项）

- **等级**：—（不构成缺陷）
- **核查人**：Yifan Ji 自查（2026-12-05 15:53）；Zhifeng Dai 复核
- **结论**：record 页为压栈页不渲染胶囊；today 页 `.page` 底部 `padding: calc(196rpx + env(safe-area-inset-bottom))` 大于胶囊实际占用 ≈132rpx，无遮挡。
- **状态**：✅ 销项归档

---

## 本期建卡小结

| 卡号       | 等级 | 来源        | 状态              |
| ---------- | ---- | ----------- | ----------------- |
| BETA-P2-01 | P2   | 成员 B 实测 | 已修复 + 回归通过 |
| BETA-P2-02 | P2   | 成员 A 审查 | 已修复 + 回归通过 |
| BETA-P2-03 | —    | 成员 A 自查 | 销项              |
| BETA-P2-04 | —    | 成员 A 自查 | 销项              |

- 本期未发现 P0/P1 级阻断缺陷；四档权限、窗台防重入、二级页原生返回主链路在演示/模拟器下行为符合预期。
- 云端三人权限矩阵（REC-03/04）与真机首屏（REC-08/11/12）留痕见 `rec-matrix.csv` 的 PENDING-CLOUD / PENDING-NATIVE 标注，不在本期伪造为已通过。
