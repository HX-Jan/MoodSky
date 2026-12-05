# 审查② 离页保护（leave-guard）（Yifan · Beta 第2期）

基线：0.8.0 @ a87de20 ｜ 日期：2026-12-05 ｜ 审查人：Yifan Ji
性质：源码审查

| 检查项                        | 文件                                            | 结论                                                     |
| ----------------------------- | ----------------------------------------------- | -------------------------------------------------------- |
| dirty 计算含四档权限+勾选好友 | mood-workspace updateLeaveGuard                 | 通过                                                     |
| 全部输入入口触发守卫          | 同上                                            | 通过                                                     |
| 保存/清空后解除               | saveEntry→clearEntry / clearEntry / deleteEntry | 通过                                                     |
| 组件销毁解除                  | detached（record/profile scope）                | 通过                                                     |
| 返回键拦截                    | leave-guard.js enableAlertBeforeUnload          | 通过（序列号防迟到回调复活守卫）                         |
| 不支持 API 的客户端           | leave-guard.js                                  | 通过（优雅降级 inline warning）                          |
| 切 Tab                        | custom-tab-bar onSelect                         | 通过（记录页不渲染 tab-bar；tab 页切走不销毁，草稿不丢） |
| disable 失败容错              | leave-guard.js fail 分支                        | **问题 → BETA-P2-02**（已提小修）                        |
| 登录回跳前暂存草稿            | workspace openLogin                             | BETA-P2-03 按当前日记入口销项                            |

## 发现的问题

- **BETA-P2-02（P2 容错）**：disable 失败后下轮 sync 提前 return，原生警告可能残留。
  成员建议在 fail 分支设置 `_leaveGuardNeedsSync`。维护者在 0.9.0 整合分支补齐解除失败与同步异常的重试。
- **BETA-P2-03（成员复核）**：当前会话存在时才显示扩展日记草稿。游客进入日记页时看到登录提示，当前入口无法先编辑草稿再跳登录。此项按当前入口销项。

## 附录：关键代码摘录

```js
// dirty 计算（mood-workspace updateLeaveGuard）
const dirty = this.entryBaseline
  ? JSON.stringify(entry) !== this.entryBaseline
  : Boolean(
      weather ||
      weatherName ||
      text ||
      tags.length ||
      cardAudience !== 'SELF' ||
      cardFriends.length,
    );
syncLeaveGuard(this, wx, dirty ? '有未保存的内容，确定离开吗？' : '');
```
