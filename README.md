# Before / After evidence — AI 自制动作抠像与首尾帧修复

- 基线（Before）：`f3b964f`（v0.4.1，`main`）
- 修复（After）：`89de188`
- 关联分支：`agent/fix-ai-animation-sprites-6397ff333d1e`
- 涉及动作：`arrival_wave`（原地挥手打招呼）、`attentive_listening`（侧耳倾听）、`target_point_run`（预备姿势奔跑）、`turn_into_ball`（变成球）

## 截图来源

- 使用 Chromium（Playwright 1.65.1，headless）在固定视口 **1400×900**、深色主题下截取。
- `edge-full.png`、`edge-zoom.png`、`shadow-zoom.png`：浏览器加载真实 Before/After 透明 WebM 资产（VP9-alpha），按页面标注的时间点 seek 并暂停后截取；页面底色 `#17171f`，用于暴露绿色残边和脚下阴影残留。两列分别标注 `Before · f3b964f` 与 `After · 89de188`。
- `loop-check.png`：用 ffmpeg 从真实 WebM 解码首帧（n=0）与末帧（n=240），右侧差异图为逐像素最大通道差（含 alpha）= 0（纯黑）表示首尾帧逐像素一致；Before/After 两列使用同一渲染与差异放大规则（×4）。

## 关键实测数据（解码真实 WebM）

| 动作 | 首尾帧最大通道差 Before | 首尾帧最大通道差 After | 半透明边缘 G 溢色 > 5 的像素占比 Before | After |
|---|---:|---:|---:|---:|
| arrival_wave | 146 | 0（逐像素一致） | 55.4% | 0.4% |
| attentive_listening | 162 | 0（逐像素一致） | 49.7% | 0.6% |
| target_point_run | 227 | 0（逐像素一致） | 37.2% | 0.7% |
| turn_into_ball | 133 | 0（逐像素一致） | 3.5% | 0.2% |

- 修复后 4 个动作的末 5 帧（n=236–240）均与首帧逐像素一致；`turn_into_ball` 等动作的脚下绿色阴影残留已去除。
- 全部资产保持 640×360、24fps、241 帧 / 10.042s、VP9-alpha（`alpha_mode=1`）；修复后 4 个动作首帧统一使用参考首帧，站立边界框均为 `(213, 64, 426, 331)`，与 `breathing` 的 `(213, 63, 426, 330)` 基本一致（修复前个别动作因源视频构图不同，边界框为 `(210–213, 63–64, 426–429, 330–331)`）。
