# 包体积与控制台体检（Beta 第 4 期）

- 守卫：`scripts/mini-program-package-budget.js`，每包上限 1,800 KiB（源码口径，不含 `config/environment.local.js`）
- 基线：`v0.8.0`（`a87de20`）；审查提交：`73508e7`（0.9.0）
- 本机：Windows 11 + Node.js v24.21.0，未安装/未启动微信开发者工具

## 1. 包体积

| 包            | v0.8.0      | 占上限 | 审查提交    | 占上限 | 变化       |
| ------------- | ----------- | ------ | ----------- | ------ | ---------- |
| 主包          | 1,638.7 KiB | 91.0%  | 1,561.1 KiB | 86.7%  | −77.6 KiB  |
| `garden` 分包 | 1,282.7 KiB | 71.3%  | 1,541.3 KiB | 85.6%  | +258.6 KiB |

两版均低于 1,800 KiB；`node scripts/mini-program-package-budget.js` 退出码 0，输出 `main 1561.1 KiB, garden 1541.3 KiB (limit 1800.0 KiB per package)`。

v0.8.0 的数字来自冻结树：

```bash
git ls-tree -r -l v0.8.0 miniprogram   # 按 app.json 的 subPackages 归属后求和
```

观察：主包在 0.9.0 下降，`garden` 分包上升约 259 KiB，仍留有约 259 KiB 余量。后续若继续加花园素材，应优先检查 `garden/assets` 的图片是否压到 1,800 KiB 以内；#305 的压缩图与包体守卫已覆盖这一风险。

## 2. 控制台体检（未执行）

本机没有微信开发者工具与真机，因此下面几项**没有**执行，不得在交接时写成通过：

| 项目                  | 状态         | 说明                                                       |
| --------------------- | ------------ | ---------------------------------------------------------- |
| 控制台 0 报错 / 0 404 | 待补验       | 需开发者工具“真机调试”或预览版控制台                       |
| 首屏与花园页帧率      | 待补验       | 与 Jiawei 的多机型/性能记录合并                            |
| 弱网首屏与图片加载    | 待补验       | 2G/3G 模拟与离线包                                         |
| 安全区/刘海屏适配     | 待补验       | 至少 2 台真机截图                                          |
| 域名与外网请求        | 本地静态通过 | 非 vendor 源码无 `http(s)://`；运行期仍需 Network 面板确认 |

## 3. 复现

```bash
npm run structure:check        # 或 node scripts/mini-program-package-budget.js
node -e "const path=require('path');const {measureSourcePackages}=require('./scripts/mini-program-package-budget.js');console.log(measureSourcePackages(path.join(process.cwd(),'miniprogram'),require('./miniprogram/app.json')).map(p=>p.name+' '+(p.bytes/1024).toFixed(1)+' KiB'))"
```

## 4. 边界

- 源码体积不等于上传后的体验版体积（有编译压缩与分包预下载策略），最终以开发者工具“代码依赖分析”为准。
- 控制台与性能数据必须由真机执行；本目录仅记录包体守卫结果与待补清单。
