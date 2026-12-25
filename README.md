# Before / After evidence — 甩出节奏两个已复现问题修复

- **Before（基线）**：`dbe8a9d`（已合并 PR #16 后的 main；`lib/client.js` 构建产物）
- **After（本次改动）**：`fc6d456`（代码提交 `31460a9`；`lib/client.js` 重新构建）
- 关联分支：`agent/sync-throw-animation-cb4d9387ba98`
- 关联 PR：见该分支上的 PR

## 修复 1：甩动后停住再松手仍触发甩出

- 原因：`src/client/interactions.js` 在 pointerup 调用 `estimateVelocity(dragSamplesRef.current)` 时未传入松手时刻；`motion.js` 默认以最后采样时间为 now，忽略停顿时间。
- 复现方式：真实 DSH Web 中向左快速拖动 180px 后保持静止 1200ms，再松开鼠标。
- Before 实测：松手前 left=734、anim=dragged_in_midair；松手后仍进入 turn_into_ball（2x），left 从 734→-98。
- After 实测：松手后 left=734 不变，anim=breathing，不再甩出。
- 证据：`screenshots/fix-contact-sheet.png` 第一行（Before 左 / After 右）。

## 修复 2：变球视频加载晚于物理落定导致落定后原地重播完整变球

- 原因：`motion-runtime.js` 落定时仅当变球控制器已就绪（视频已加载）才切到起立段；若视频仍在加载，落定状态丢失，视频就绪后仍从 0.8s 蹲下变球段起播。
- 复现方式：Playwright 路由延迟 `turn_into_ball.webm` 响应 5000ms（模拟资源加载慢于约 3.5s 的物理滑行），其余手势与正常甩出相同。
- Before 实测：物理落定后变球视频才出现，仍在落定位置原地从变球段起播：left=653、vt=0.823、rate=2（350ms 后 vt=1.53、rate=2）。
- After 实测：落定状态被记录，视频就绪后直接定位到起立恢复段：left=630、vt=6.029、rate=1。
- 证据：`screenshots/fix-contact-sheet.png` 第二行（Before 左 / After 右）。

## 环境与限制

- 真实 DSH Web（`http://127.0.0.1:3082`，superagent profile 安装 0.4.1）+ Playwright Chromium headless，固定视口 1400×900、浅色主题；仅替换插件 combo bundle 中的 `@luweiyabo/dsh-whale-pet/client.js` 为对应提交构建产物；隐藏其余界面与气泡，中性背景 `#f2f5fa`。
- 延迟 5000ms 为人工注入的加载延迟，用于确定性复现“加载晚于落定”路径，不代表正常本地加载耗时。
- 未在 Electron 桌面窗口做交互实测；桌面 overlay 补丁已刷新，桌面端 17 项测试与语法检查通过。
- 回归验证：`npm run verify` 通过（337 tests，全部通过，含新增 4 项回归测试）；正常甩出四阶段节奏未受影响。
- 说明：Before 延迟场景截图为变球视频刚出现后 350ms（t≈4.65s）的画面；After 延迟场景截图为视频出现后约 0.4s（t≈5.6s）的画面。
