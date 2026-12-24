# Before / After evidence — DSH Web 快速拖动「变成球」撞边不反弹修复

- 原始基线（Before）：`0.4.1` 当前安装版（对应主分支 `a5dd8c6` 源码，插件包 0.4.1）
- 最终修复（After）：`05f35a2`（修复 `useFxRuntime` / `useMotionRuntime` 装配顺序，恢复惯性滑行与撞边反弹）
- 关联分支：`agent/fix-web-drag-bounce-90eba41a9152`
- 关联 PR：见该分支上的 PR

## 问题根因

- `useMotionRuntime` 在调用当下按值解构 deps，而 `fxBounce` / `fxCoast` / `fxSettle` 来自后面的 `useFxRuntime` 返回值。
- 惯性滑行闭包捕获到的是 `undefined`：松手后首帧调用 `fxCoast`（靠近边缘时先调用 `fxBounce`）抛 `TypeError`，`requestAnimationFrame` 循环中断，球停在松手处或边缘，不再滑行/反弹。
- 这与前一个 `tryFollowPointer is not a function` 缺陷属于同一类装配顺序问题；桌面端 overlay 补丁也从同一份 `src/client` 构建。

## 截图来源与环境

- 在真实运行中的 DSH Web（`http://127.0.0.1:3082`，superagent profile 已安装 `@luweiyabo/dsh-whale-pet@0.4.1`）中，用 Chromium（Playwright 1.65.1，headless）抓取。
- 固定视口 **1400×900**、浅色主题；两次独立浏览器会话：
  - **Before**：不拦截任何资源，运行当前安装版 0.4.1；
  - **After**：仅通过 Playwright 路由把插件 combo bundle 中的 `@luweiyabo/dsh-whale-pet/client.js` 替换为本次修复分支构建出的 `lib/client.js`，其余宿主代码与配置完全相同。
- 同一手势：先用低速拖拽把桌宠停到舞台左缘 `x=50`，再向右快速甩动 180px（约 2.2 px/ms）后松手；`t=0` 为松手瞬间。
- 隐私处理：截图时仅保留 `.wp-root` 桌宠层，隐藏 DSH 其余界面与气泡（避免暴露会话内容）；中性底色 `#f2f5fa` 为页面背景。桌宠渲染、动画、碰撞与反弹逻辑未做任何修改；红线标注视口右缘。

## 实测结果

- **Before（0.4.1）**：松手后控制台抛 `TypeError: fxCoast is not a function`（靠近右缘时先抛 `TypeError: fxBounce is not a function`）；舞台左缘始终停在松手位置 `x≈237px`，从未到达视口右缘（同一次捕获中约 900ms 起播放「变成球」，但球停在原地）。0–2.1s 采样期间位置无变化。
- **After（修复后）**：球从 `x≈235px` 向右滑到视口右缘（`x≈1068px` 接触碰撞边界，`wp-squash-x` 挤压），随后反向向左滑回（`x≈1027 → 967 → 848px`）并落定；控制台无报错。
- 同一场景单元测试与真实 DSH Web 实测均通过，详见 PR 描述。

## 文件

- `screenshots/drag-bounce-comparison.gif`：同时间轴（80ms/帧）并排对比，Before 停在原地，After 撞右缘后反弹滑回。
- `screenshots/drag-bounce-contact-sheet.png`：关键时刻联系表（t = 0 / 300 / 550 / 700 / 2000 ms），标注位置与 `wp-squash-x` 挤压状态。
