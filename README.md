# PR 视觉证据（issue #10 修复）

- 基线：`81807a1`（v0.4.0，Before）
- 修复：`238fc25`（After）
- 环境：DSH Web 0.3.0-rc.4 + 本插件，Chromium，1400×900，浅色主题，同一配置与操作步骤。

## 规则编辑器保留 priority 0 / holdMs 0

1. 设置 → Plugins → Whale Pet → Trigger Rules → New rule → 选择 “At turn end” 模板。
2. 展开 Advanced mode，把 Priority 拖到 0、Hold 设为 0，保存规则。
3. 点击该规则的 Edit 重新打开编辑器（展开 Advanced mode）。

- Before：`screenshots/before-rules-editor.png`（重新打开后 Priority 变回 3、Hold 变回 3）
- After：`screenshots/after-rules-editor.png`（重新打开后 Priority 仍为 0、Hold 仍为 0）

## 告警气泡不再 sticky 盖住余额气泡

1. 打开设置中的 “Show balance”，清除低余额提醒状态后刷新页面。
2. 拦截 `/whale-pet/api/model` 与 `/whale-pet/api/balance`，返回 CNY 1.00（低于默认阈值 5.00）。
3. 页面聚焦，触发一次低余额提醒；鼠标移开气泡，等待约 6 秒后截图。

- Before：`screenshots/before-alert-bubble.png`（6 秒后 “Low balance” 气泡仍常驻，余额气泡被隐藏）
- After：`screenshots/after-alert-bubble.png`（6 秒后告警气泡已按 TTL 消失，显示 “Balance DeepSeek · CNY 1.00”）
