# Mood Aura UI 风格包 v5.0.0 (`mood-aura-ui` · 云纱融境)

> 深度融合小红书 [《情绪 APP 设计灵感｜把心情做成界面》](https://www.xiaohongshu.com/explore/6affedef000000001f017b00) 的暮光云朵天幕与五层云纱融境升级：**柔和云海渐层画布 × 无边框云雾漫射毛玻璃 × 离线可爱圆润中文字体 × 3D 软陶 Q 弹角色图标**。

## 一、核心视觉系统

1. **云朵渐变天幕画布（`assets/cloud-sky-bg.jpg`）**：顶部导航 `#636EA0` 无缝融进轻柔卷云与暮色积云，中下部呈现奶油薰衣草、柔杏与浅玫瑰霞光云层。
2. **云纱融境无痕玻璃态（`--surface-veil`）**：移除生硬描边与人工斜纹，卡片、底栏与天气格子采用低对比乳白暮紫半透明渐变叠加 `backdrop-filter: blur(28px) saturate(135%) brightness(1.06)` 与内外双层羽化微光，让组件自然溶解进云层背景。
3. **离线可爱圆润中文字体（`assets/mood-cute-display.woff` / `assets/mood-cute-body.woff`）**：小程序的标题、正文、日期和控件统一使用 OFL 开源站酷快乐体（`MoodCuteDisplay`）。离线字库覆盖小程序源码中的汉字；风格包另保留霞鹜漫黑体素材。
4. **定制 3D 软陶情绪角色（`assets/`）**：7 种天气 256×256 透明底 3D 软陶小精灵与 16 枚圆润界面图标。

字体子集以 MoodCuteDisplay 和 MoodCuteBody 名称分发。许可与版权声明见[站酷快乐体](../../miniprogram/assets/mood-aura/licenses/zcool-kuaile-OFL.txt)和[霞鹜漫黑](../../miniprogram/assets/mood-aura/licenses/lxgw-marker-gothic-OFL.txt)。

## 二、校验

```bash
node --test ui-style-pack/mood-aura-ui/tests/style-pack.test.js
```
