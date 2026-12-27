# Before / After evidence — 桌宠气泡与文字可爱风优化（含云端配色/小云朵尾巴/渐进动画二轮调整）

- 基线（Before）：`b1936a8`（分支起点，也是当时 `main`）
- 修改（After）：PR [#19](https://github.com/luweiyabo/dsh-whale-pet/pull/19) 的 HEAD `93fb0d0`（含首轮 `9bc7817`），分支 `agent/cute-bubble-text-3ff7b96fc873`
- 桌面端：`desktop/` 目录相对 `b1936a8` **零改动**（首轮改动已全部撤回）

## 改了什么

- **气泡文字**：随包分发的站酷快乐体（ZCOOL KuaiLe，SIL Open Font License 1.1，`assets/thumb/fonts/ZCOOLKuaiLe-Regular.woff2`，872 KB），免费可商用、无版权顾虑；许可全文随字体分发在 `assets/thumb/fonts/OFL.txt`，并在 `THIRD_PARTY_ASSETS.md` / `THIRD_PARTY_ASSETS_EN.md` / `ASSET-LICENSE.md` 说明。字号 15px、深蓝墨色 `#22355e`；`text-wrap: balance` + `word-break: keep-all` 让多行文案在词/标点处均衡换行；缺字语言（日文假名、西里尔、带重音拉丁字母）按字体栈回退到系统字体。
- **云朵配色调浅**：
  - 浅色：云朵/余额气泡渐变由 `#e6f2ff → #c4e1ff` 调浅为 `#fbfdff → #dcecff`，描边由 `#6da9ec` 调柔为 `#9cc5f4`，阴影更轻；
  - 深色：由 `#3d5080 → #232e4e` 调亮为 `#455a8d → #2a385d`，描边 `#8fb0ee`；
  - 文字对比度：浅色主文字 10.06–11.84:1、次要文字 5.74–6.76:1；深色主文字 6.31–10.73:1、次要文字 4.58–7.79:1。
- **尾巴不再是圆形描边气泡**：两颗标准圆点 + 描边改为**两朵无描边的小云朵**（`PUFF_SMALL` / `PUFF_MEDIUM`，46×34 viewBox），填充独立的天空蓝渐变（浅色 `#ddeeff → #bfdfff`，深色 `#4a6096 → #33466f`）并共用柔光投影，形状与大云朵协调。
- **渐进冒出动画**：按 `小云朵（0.04s）→ 中云朵（0.30s）→ 大云朵（0.58s）+ 文字（0.74s）→ 小星星（1.02s）` 依次弹出，每段带回弹；结尾整体淡出（88%–100%）。常驻余额气泡（sticky）与 `prefers-reduced-motion` 下不播放动画，内容静态可见。
- **余额气泡与面板**：同色系奶油胶囊（渐变、22px 圆角、描边、内高光、小星星与小云朵尾巴）；展开面板虚线分隔、胶囊币种标签、蓝粉渐变额度条；套餐面板不再重复摘要文案。
- **未改动**：`desktop/` 全部文件（相对 `b1936a8` diff 为空）。

## 截图来源与环境

- Chromium（Playwright 1.65.1，headless，2× 像素密度），固定视口 **1400×900**；浅色/深色均直接加载 DSH 的 `base.css` 与 `design-platform.css` 主题 token，深色通过 `body[data-ds-dark-theme]` 切换。
- **Before** 加载基线 `b1936a8` 的构建产物 `lib/client.js` 与对应 `src/client/pet-bubbles.js`；**After** 加载 `93fb0d0` 的产物；两侧使用同一套取景与同一份示例文字、同一张桌宠帧；静态截图等待入场动画（约 1.5s）播完后截取。
- 静态取景：真实组件（`createPetBubbles` 的 `NotificationBubble` / `BalanceBubble`）挂在真实 `.wp-root` / `.wp-stage` 结构中，桌宠帧用内置 `assets/thumb/static/idle/breathing.webp`，文字、配色与动画由真实 `PLUGIN_CSS` 驱动。
- 动态 GIF：加载完整 `WhalePet` 组件与真实内置动作 `idle/breathing.webm`，通过 `api.subscribeActivity` 注入一条 `tool/call`（`bash`）事件帧，走真实意图仲裁触发气泡「写代码中…」；After 侧可看到小云朵 → 中云朵 → 大云朵的渐进冒出过程。
- **验证限制（重要）**：本环境没有运行完整 DSH Web 外壳（本机 DSH Web 需要 pairing 口令），也没有启动 Windows Electron 窗口；截图是把真实构建产物里的组件与 CSS 放进 Chromium 页面渲染，而不是整页应用截图。`desktop/` 未做任何改动，也未纳入本次验证范围。
- 示例文案来自内置气泡文案池（`写代码中…`、`加油加油！`、`这个 bug 有点意思`）与状态文案（`Codex · 写代码 / 执行工具`）；通知气泡文案 `Codex · 写代码中 · 回合完成，点击返回会话` 为按通知文案格式拼出的示例；余额气泡使用 `余额 DeepSeek · CNY 128.00` 与 Codex 套餐（5h 42% / 周 68% / 月 21%）示例数据。未使用任何真实账户、会话或私密内容。

## 文件

- `screenshots/before-after-light.png`：浅色主题五组 Before/After 对比——短句文字气泡、中英混排文字气泡、两行可点击通知气泡、余额气泡收起、余额气泡悬停展开（展开面板不再重复摘要文案）。
- `screenshots/before-after-dark.png`：深色主题五组 Before/After 对比。
- `screenshots/live-pop.gif`：同一意图事件下 Before/After 实时弹出气泡的并排动图（约 18fps，共 82 帧；After 为小云朵 → 中云朵 → 大云朵的渐进冒出）。
- `screenshots/states-gallery.png`：After 细节与边界状态——屏幕上角气泡（尖角朝上，浅色/深色）、余额查询失败长文案省略（浅色/深色），以及 7 种其他内置语言的字体回退效果。

## 验证摘要

- `npm run verify`（`93fb0d0`）：`build:check`、`format:check`、ESLint、`node --test` **368 tests 全通过**、`check-pack` 通过（217 个文件 / 54.56 MiB，上限 60.00 MiB）。
- 字体授权：ZCOOL KuaiLe（站酷快乐体）采用 SIL Open Font License 1.1，允许免费使用、修改、再分发及商业使用（不可单独出售字体本身）；许可全文 `assets/thumb/fonts/OFL.txt` 随包分发。
- `git diff b1936a8 -- desktop/` 为空：桌面端未改动。
- 未做：真实 DSH Web 全页 e2e 冒烟、真实 Windows Electron 窗口运行（见上方验证限制）。
