# Before / After evidence — AI 自制动作抠像与首尾帧修复

- 基线（Before）：`f3b964f`（v0.4.1，`main`）
- 上次修复（仅作边缘清晰度对照）：`89de188`（软 alpha 反解）
- 最终修复（After）：`d620652`（二值紧致轮廓 + 最近干净前景色传播）
- 关联分支：`agent/fix-ai-animation-sprites-6397ff333d1e`（PR #14）
- 涉及动作：`arrival_wave`（原地挥手打招呼）、`attentive_listening`（侧耳倾听）、`target_point_run`（预备姿势奔跑）、`turn_into_ball`（变成球）

## 为什么第一次修复后边缘仍显模糊

- 4 段源 MP4 的绿幕并非纯 `#00FF00`（实测均值约 RGB(97–101, 134–140, 109–112)，带噪点/渐变），人物深色描边与绿幕之间被 AI 生成与 H.264 压缩糊成 2–4px 过渡带。
- 上游 `breathing` 等动作是手工抠像的硬轮廓（深色描边直接贴透明背景）。
- 第一次修复（`89de188`）按颜色做软 alpha 反解，把过渡带保留成半透明灰青/灰绿像素，在浅色或深色背景上都呈现一圈模糊毛边。
- 最终修复（`d620652`）先用 HSV 绿色相取紧致二值轮廓，再把受污染轮廓像素替换为最近干净前景色（BFS 颜色传播，等价于把深色描边铺到轮廓边），参考首帧也收紧为二值轮廓并做同样处理，最后以预乘 alpha 盒式降采样得到接近手工遮罩的紧致抗锯齿边。

## 截图来源

- 使用 Chromium（Playwright 1.65.1，headless）在固定视口 **1400×900**、深色主题下截取。
- `edge-full.png`、`edge-zoom.png`、`shadow-zoom.png`、`edge-threeway.png`：浏览器加载真实 Before/Prev/After 透明 WebM 资产（VP9-alpha），按页面标注的时间点 seek 并暂停后截取；页面底色 `#17171f`，用于暴露绿色残边、灰青毛边和脚下阴影残留。
- `edge-threeway.png`：同一时间点三列对照：原始基线 `f3b964f` / 上次修复 `89de188`（软 alpha）/ 最终修复 `d620652`（紧致轮廓）。
- `loop-check.png`：用 ffmpeg 从真实 WebM 解码首帧（n=0）与末帧（n=240），差异图为逐像素最大通道差（含 alpha）×4；纯黑表示首尾帧逐像素一致。

## 关键实测数据（解码真实 WebM）

第 120 帧（t=5.0s）边缘指标：

| 动作 | 灰青/灰绿过渡像素占半透明边缘比例：Before → 上次修复 → After | 水平轮廓 alpha 过渡宽度（px）：Before → 上次修复 → After |
|---|---:|---:|
| arrival_wave | 57.9% → 37.0% → **5.2%** | 1.66 → 1.54 → **1.37** |
| attentive_listening | 58.8% → 32.1% → **3.0%** | 1.54 → 1.45 → **1.29** |
| target_point_run | 54.7% → 36.5% → **5.6%** | 1.72 → 1.71 → **1.29** |
| turn_into_ball | 42.7% → 23.3% → **7.6%** | 1.79 → 1.68 → **1.59** |

首帧与末帧：

| 动作 | 首尾帧最大通道差 Before | 上次修复 / After |
|---|---:|---:|
| arrival_wave | 146 | 0（逐像素一致） |
| attentive_listening | 162 | 0（逐像素一致） |
| target_point_run | 227 | 0（逐像素一致） |
| turn_into_ball | 133 | 0（逐像素一致） |

- 最终修复后 4 个动作的末 5 帧（n=236–240）均与首帧逐像素一致，首帧/末帧边界框与 `breathing` 等上游动作对齐。
- 全部资产保持 640×360、24fps、241 帧 / 10.042s、VP9-alpha（`alpha_mode=1`）；静态 WebP 640×360 RGBA；预览 GIF 240×135 / 50 帧 / 200ms / 透明。
- 半透明边缘 G 溢色（`G - max(R,B) > 2`）占比：Before 13.2%–70.5% → 上次修复 0.5%–1.3% → After 0.0%–0.2%。
