This is by an automated agent, not a human.

## 改了什么

用户反馈：气泡和文字还不够贴近桌宠的可爱风格；第二轮反馈：云朵颜色偏深、尾巴的两颗圆形描边气泡突兀，希望改成「先小 → 再中 → 最后大云朵」的渐进冒出动画，字体必须免费可商用，且桌面端（desktop）不要改。本 PR 已按两轮反馈完成：

- **气泡文字**
  - 随包分发 **站酷快乐体**（ZCOOL KuaiLe，**SIL Open Font License 1.1**，免费可商用、无版权顾虑；`assets/thumb/fonts/ZCOOLKuaiLe-Regular.woff2`，872 KB，离线可用）；许可全文 `assets/thumb/fonts/OFL.txt` 随包分发，来源与授权写入 `THIRD_PARTY_ASSETS.md` / `THIRD_PARTY_ASSETS_EN.md` / `ASSET-LICENSE.md`。
  - 字号 13px → 15px，墨色深蓝 `#22355e`（深色主题 `#f3f7ff`）；`text-wrap: balance` + `word-break: keep-all` 让多行文案在词/标点处均衡换行（例如「Codex · 写代码 / 执行工具」不再把「具」单独挤到第二行）。
  - 缺字语言（日文假名、西里尔字母、带重音拉丁字母）按字体栈回退到系统字体，不出现方框；7 种其他内置语言效果见细节图。
- **云朵气泡配色调浅**
  - 浅色：云朵/余额气泡渐变 `#e6f2ff → #c4e1ff` 调浅为 `#fbfdff → #dcecff`，描边 `#6da9ec → #9cc5f4`，阴影更轻；深色：`#3d5080 → #232e4e` 调亮为 `#455a8d → #2a385d`，描边 `#8fb0ee`。
  - 文字对比度仍满足无障碍：浅色主文字 10.06–11.84:1、次要文字 5.74–6.76:1；深色主文字 6.31–10.73:1、次要文字 4.58–7.79:1。
- **尾巴：圆形描边气泡 → 两朵无描边小云朵**
  - 移除旧的两颗标准圆点（`::after` 径向渐变 + 2px 描边），改为 `pet-bubbles.js` 里的两朵小云朵（`PUFF_SMALL` / `PUFF_MEDIUM`，46×34 viewBox），没有描边，使用与气泡同色系的天空蓝渐变（浅色 `#ddeeff → #bfdfff`，深色 `#4a6096 → #33466f`）+ 柔光投影，与大云朵协调。
  - 文字气泡与余额气泡共用同款小云朵尾巴，屏幕上角位置自动向上翻转。
- **渐进冒出动画**
  - 按 `小云朵（0.04s）→ 中云朵（0.30s）→ 大云朵（0.58s）+ 文字（0.74s）→ 小星星（1.02s）` 依次弹出，每段带回弹；结尾整体淡出（88%–100%）。
  - 常驻余额气泡（sticky）与 `prefers-reduced-motion` 下不播放动画，内容静态可见；通知气泡悬停仍暂停淡出。
- **余额气泡与展开面板**
  - 同色系奶油胶囊气泡（渐变、22px 圆角、描边、内高光、小星星与小云朵尾巴）；展开面板虚线分隔、胶囊币种标签、蓝粉渐变额度条；套餐额度已逐条列出时不再重复同一句摘要文案。
- **桌面端不改动**
  - 已把 `desktop/` 下的全部改动（`main.mjs`、`renderer/styles.css`、`THIRD_PARTY_NOTICES.md`）撤回；`git diff b1936a8 -- desktop/` 为空。
- **测试**
  - 更新 `test/bubble-style.test.js`（8 个用例）：字体资源与 OFL 免费可商用条款、宿主 `.woff2` MIME、调浅后的亮/深色配色、云朵渐变/高光/轮廓、无描边小云朵尾巴（通知 + 余额气泡共用）、入场动画先后顺序、sticky/减少动态效果静态显示、可点击通知气泡语义、套餐面板去重。

## 视觉证据（Before / After）

- **Before（基线）**：`b1936a8`
- **After（本次 PR HEAD）**：`93fb0d0`（分支 `agent/cute-bubble-text-3ff7b96fc873`，含首轮提交 `9bc7817`）
- 证据分支：`evidence/cute-bubble-text-3ff7b96fc873`（`EVIDENCE_SHA`）

### 浅色主题：5 组同场景对比（左 Before · 右 After）

![浅色主题 Before/After](https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/evidence/cute-bubble-text-3ff7b96fc873/screenshots/before-after-light.png)

### 深色主题：5 组同场景对比（左 Before · 右 After）

![深色主题 Before/After](https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/evidence/cute-bubble-text-3ff7b96fc873/screenshots/before-after-dark.png)

### 实时弹出气泡（左 Before · 右 After；After 为小云朵 → 中云朵 → 大云朵渐进冒出，约 18fps）

![实时气泡弹出 Before/After](https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/evidence/cute-bubble-text-3ff7b96fc873/screenshots/live-pop.gif)

### 细节与边界状态（After）：上角气泡翻转、查询失败省略、其他语言回退

![细节与边界状态](https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/evidence/cute-bubble-text-3ff7b96fc873/screenshots/states-gallery.png)

## 验证

- `npm run verify`（`93fb0d0`）：`build:check`、`format:check`、ESLint、`node --test` **368 tests 全通过**、`check-pack` 通过（217 个文件 / **54.56 MiB**，上限 60.00 MiB）。
- `git diff b1936a8 -- desktop/` 为空（桌面端零改动）。
- Chromium（Playwright 1.65.1 headless）实测：同一组文字与取景下 Before/After 截取；完整 `WhalePet` 通过真实 `subscribeActivity` 事件帧触发意图气泡并录制渐进冒出动画；`document.fonts.check('15px "ZCOOL KuaiLe"')` 为 `true`。
- 证据与复现说明：`evidence/cute-bubble-text-3ff7b96fc873/README.md`。

## 验证限制（如实说明）

- 本环境**没有**运行完整 DSH Web 外壳（本机 DSH Web 需要 pairing 口令，且插件尚未升级到本次修改），也没有启动 Electron 窗口；截图是把真实构建产物 `lib/client.js` 里的组件与 CSS 放进 Chromium 页面渲染真实桌宠帧得到，**不是整页应用截图**；真实 DSH Web 端到端冒烟仍建议合并后人工过一眼。
- 站酷快乐体只覆盖常用简体中文与基本拉丁字母；日文假名、西里尔字母、带重音拉丁字母按字体栈回退到系统字体（效果见细节图，无方框）。
- 字体是唯一新增的二进制资源（872 KB woff2 + OFL 文本），包体积余量约 5.44 MiB。
