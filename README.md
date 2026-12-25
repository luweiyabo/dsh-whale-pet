# Before / After evidence — 大范围审查问题修复

- **Before（基线）**：`165e796`（PR #17 合并后的 main；`lib/client.js` 构建产物）
- **After（本次改动）**：`4f6a40d`（代码提交 `cc2554b`；`lib/client.js` 重新构建）
- 关联分支：`agent/sync-throw-animation-cb4d9387ba98`
- 关联 PR：见该分支上的 PR

## 复查结论：21 条中 20 条确认真实并修复，1 条为误报

- 第 5 条（通知气泡 hover/focus 在替换/卸载时不重置导致新气泡永久卡住）：重新检查 `src/client/whale-pet.js` 发现已有 `useEffect(..., [bubble && bubble.seq])` 在气泡替换时重置 `bubbleHovered`/`bubbleFocused`；使用包含该真实 effect 的修正版复现脚本实测：B2 在替换后按 TTL 正常消失，不再卡住。审查时使用的简化 harness 遗漏了该 effect，因此该条不成立，未改代码。
- 其余 20 条均按“先复现、再修复、补回归测试”处理，详见 `test/review-fixes.test.js`、`test/settings-conflict.test.js`、`test/actions-limits.test.js`、`test/quota-routing.test.js`、更新后的 `test/runtime-regressions.test.js` / `test/balance-quota.test.js` / `test/balance-providers.test.js` / `test/deepseek-balance.test.js` 等；`npm run verify` 360 tests 全通过。

## 视觉证据（真实 DSH Web + 规则编辑器 CSS/DOM 复现）

截图来源：真实运行中的 DSH Web（`http://127.0.0.1:3082`）+ Playwright Chromium headless，固定视口 1400×900、浅色主题；为在测试中显示桌宠与避免改动用户配置，测试通过路由把 `GET/POST /api/settings/describe` 响应中的 whale-pet `visible` 临时改为 true，并拦截 `/api/settings/update` 不做落盘；插件 bundle 替换为对应提交的 `lib/client.js`。

1. **隐藏后右缘召回条跟随指针**（实测数据）：
   - Before：从右缘外松手后仍显示召回条（left=1201）；指针沿右缘 y=200→600 移动时，root top 一直停在 270。
   - After：从右缘外（x=1945）松手后完全隐藏（left=1400）；指针 y=200→600→760 时 root top 依次为 70→470→630，跟随指针。
2. **插件页规则动作下拉裁剪**（真实 `PLUGIN_CSS` + 实际规则编辑器 DOM 结构）：
   - Before：picker 高 291.06px，被 `.wp-sf-card` 底部裁剪后仅 132px 可见。
   - After：`.wp-sf-cardBare{overflow:visible}` 后 picker 291.06px 全部可见。

其余修复的实测证据（摘要）：

- 设置冲突重试：`test/settings-conflict.test.js`（保存期间改 `visible=false`，冲突重试补丁为 `{size:500}` → `{visible:false,size:500}`，新编辑不再丢失）。
- 正则回溯：`('.*a').repeat(4)+'b'` 与 `('a?\\B').repeat(20)+'c'` 均被 `isSafeRegexPattern` 拒绝（修复前被接受并导致 >8s 卡死）。
- 自定义动作名：上传 `breathing.webm` 返回 409 `file-exists`；65 字符 id 返回 400 `invalid-file-name`；扫描过滤内置同名与超长文件。
- 抛掷惯性/通知：`onIntent` 与通知动作在 `FLING`/惯性期间不再抢占（源码装配测试 + 真实浏览器抛掷回归）。
- 停止移动位置：移动途中 `stopDrive` 提交当前比例位置，下一次移动从视觉当前位置起跳。
- 通知隐私与后台：隐藏主标签保留 `visible:false` 租约以保持事件订阅（真实浏览器模拟 visibilitychange 已验证 leader 记录与桌宠保持），`visible=false`/设置页时通知降级为系统通知/提示音。
- 规则模板：`tplToolErr` 自动展开高级模式并显示 `data.error` 条件；冷却秒数改用 NumInput 草稿（清空再输入 5 不再变 15）；相对时间每秒刷新。
- 额度：Codex 多文件按事件时间戳取最新样本；resetAt 已过窗口整窗过期；跨服务商 baseURL 拒绝发送 API key（handler 实测无 fetch）；额度错误保留 errorCode 并显示具体错误；钱包金额支持 `5e-7` 等指数展开。
- 其他：`ended` 竞态、配置命名空间缺失不再提前发布默认配置（`posX/posY` 可恢复）、`normalizeRules` 原型属性 id、损坏 usage 归一化、确认文案 `$&` 安全替换均已有回归测试。

## 限制

- 未在 Electron 桌面窗口做交互实测；桌面 overlay 补丁已刷新，桌面端 17 项测试与语法检查通过。
- 规则编辑器裁剪截图使用真实 `PLUGIN_CSS` 与实际规则编辑器 DOM 结构（因 DSH 设置页入口未自动化），其余为真实 DSH Web 捕获。
