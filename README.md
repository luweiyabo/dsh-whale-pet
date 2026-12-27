# Before / After evidence — 桌宠气泡与文字可爱风优化

- 基线（Before）：`b1936a8`（`agent/cute-bubble-text-3ff7b96fc873` 分支起点，也是当时 `main`）
- 修改（After）：`9bc7817`（`agent/cute-bubble-text-3ff7b96fc873`）
- 关联 PR：[#19](https://github.com/luweiyabo/dsh-whale-pet/pull/19)（`agent/cute-bubble-text-3ff7b96fc873`）

## 改了什么

- **气泡文字**：改用随包分发的站酷快乐体（ZCOOL KuaiLe，SIL OFL 1.1，`assets/thumb/fonts/ZCOOLKuaiLe-Regular.woff2`，872 KB），字号 13px → 15px，深蓝墨色（`#22355e`），支持 `text-wrap: balance` + `word-break: keep-all` 让多行文案在词/标点处均衡换行；缺字语言（日文假名、西里尔、带重音拉丁字母）按字体栈回退到系统字体。字体由 DSH 路由 `/whale-pet/fonts/...` 与桌面 `whalepet://` 协议提供（新增 `.woff2` MIME）。
- **云朵文字气泡**：重新绘制更圆润对称的云朵轮廓，填充天空蓝渐变（`#e6f2ff → #c4e1ff`）、2.4px 天蓝描边、顶部白色高光弧、右上角四角星；小泡泡尾巴带回弹高光；出场动画增加一次轻微回弹。深色主题（`body[data-ds-dark-theme]`）切换为夜空蓝渐变 + 亮蓝描边 + 白色文字。
- **余额气泡**：由普通白底圆角卡片改为同色系的奶油胶囊气泡（渐变填充、22px 圆角、天蓝描边、内高光、小星星与泡泡尾巴）；悬停面板使用虚线分隔、胶囊币种标签、圆角渐变额度进度条；套餐额度已逐条列出时不再重复显示同一句摘要文案。
- **桌面端**：移除 `desktop/renderer/styles.css` 对 `.wp-bubble` 的矩形 `box-shadow` 覆盖；桌面协议补充 `.webp` / `.woff2` MIME；字体与 OFL 许可随 `assets/thumb/fonts/` 打入桌面包。
- **许可与测试**：`THIRD_PARTY_ASSETS.md` / `THIRD_PARTY_ASSETS_EN.md` / `ASSET-LICENSE.md` / `desktop/THIRD_PARTY_NOTICES.md` 补充字体来源与 OFL 许可；新增 `test/bubble-style.test.js`（7 个用例）。

## 截图来源与环境

- Chromium（Playwright 1.65.1，headless，2× 像素密度），固定视口 **1400×900**；浅色/深色均直接加载 DSH 的 `base.css` 与 `design-platform.css` 主题 token，深色通过 `body[data-ds-dark-theme]` 切换。
- **Before** 加载基线 `b1936a8` 的构建产物 `lib/client.js` 与对应 `src/client/pet-bubbles.js`；**After** 加载 `9bc7817` 的产物；两侧使用同一套取景与同一份示例文字、同一张桌宠帧。
- 静态取景：真实组件（`createPetBubbles` 的 `NotificationBubble` / `BalanceBubble`）挂在真实 `.wp-root` / `.wp-stage` 结构中，桌宠帧用内置 `assets/thumb/static/idle/breathing.webp`，文字与动效由真实 `PLUGIN_CSS` 驱动。
- 动态 GIF：加载完整 `WhalePet` 组件与真实内置动作 `idle/breathing.webm`，通过 `api.subscribeActivity` 注入一条 `tool/call`（`bash`）事件帧，走真实意图仲裁触发气泡「写代码中…」。
- **验证限制（重要）**：本环境没有运行完整 DSH Web 外壳（本机 DSH Web 需要 pairing 口令），也没有启动 Electron 窗口；截图是把真实构建产物里的组件与 CSS 放进 Chromium 页面渲染，而不是整页应用截图。桌面端卡片是把 `desktop/build.mjs` 产出的 `desktop/dist/pet.js` / `pet.html` 在 Chromium 中加载并模拟 `window.desktop` API 后截取。字体加载用 `document.fonts.check('15px "ZCOOL KuaiLe"')` 在 Web 与桌面渲染里都实测为 `true`。
- 示例文案来自内置气泡文案池（`写代码中…`、`加油加油！`、`这个 bug 有点意思`）与桌面端状态文案（`Codex · 写代码 / 执行工具`）；通知气泡文案 `Codex · 写代码中 · 回合完成，点击返回会话` 为按通知文案格式拼出的示例；余额气泡使用 `余额 DeepSeek · CNY 128.00` 与 Codex 套餐（5h 42% / 周 68% / 月 21%）示例数据。未使用任何真实账户、会话或私密内容。

## 文件

- `screenshots/before-after-light.png`：浅色主题五组 Before/After 对比——短句文字气泡、中英混排文字气泡、两行可点击通知气泡、余额气泡收起、余额气泡悬停展开（可见展开面板不再重复摘要文案）。
- `screenshots/before-after-dark.png`：深色主题五组 Before/After 对比。
- `screenshots/live-pop.gif`：同一意图事件下 Before/After 实时弹出气泡的并排动图（约 18fps，共 82 帧）。
- `screenshots/states-gallery.png`：After 细节与边界状态——屏幕上角气泡（尖角朝上，浅色/深色）、余额查询失败长文案省略、桌面端渲染，以及 7 种其他内置语言的字体回退效果。

## 验证摘要

- `npm run verify`（`9bc7817`）：`build:check`、`format:check`、ESLint、`node --test` **367 tests 全通过**、`check-pack` 通过（217 个文件 / 54.55 MiB，上限 60.00 MiB；字体使包体积增加约 0.84 MiB）。
- `desktop/`：`npm run build` 成功（overlay patch 仍能干净应用），`npm test` **17 tests 全通过**。
- 浏览器对比度实测：文字墨色/次要文字在亮色与深色气泡渐变的最浅/最深背景上对比度均 ≥ 5.1:1（亮色主文字 8.95–10.64:1，深色主文字 7.36–12.44:1）。
- 未做：真实 DSH Web 全页 e2e 冒烟、真实 Windows Electron 窗口运行（见上方验证限制）。
