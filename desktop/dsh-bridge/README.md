# WhalePet Desktop · DSH 桥接插件

把本机 **DSH Web 页面（`--profile web`）** 的会话状态同步给 WhalePet Windows 桌宠。桥接直接复用上游 `dsh-whale-pet` 的 `host-api.js` 与 `activity.js`，不绘制网页桌宠也不带动画资源，可与原网页版插件共存。

适用范围：DSH Web profile（`--profile web`，区别于 DSH Desktop 的 `desktop` profile），`engines.dsh` 覆盖 `^0.1.0-rc.6 || ^0.1.2-rc.1 || ^0.2.0-rc.2 || ^0.2.2-rc.1 || ^0.3.0-rc.1`（其中 `0.3.0-rc.1` 为按上游协议静态对齐，尚未实机验证）。

## 安装与移除

先启动 `WhalePet.exe`，再在 DSH 终端执行（替换为实际导出目录）：

```powershell
dsh plugin --profile web add "你的导出目录/whale-pet-dsh-bridge"
```

安装后重启 DSH Web profile，并保持至少一个本机 `localhost` / `127.0.0.1` 页面连接。

移除插件：

```powershell
dsh plugin --profile web remove @whale-pet/desktop-bridge
```

## 工作方式

- 页面通过同源 `POST /whale-pet-desktop/api/bridge` 上报会话快照，DSH 主机读取 `%APPDATA%\WhalePetDesktop\connection.json`（可用 `WHALE_PET_CONNECTION_FILE` 覆盖），转发给本机桌宠的 `POST /events`。
- 仅传输状态与会话标识字段，不发送提示词、工具参数、回复正文或模型凭据。
- 多标签页时由主机端维护单一活跃页租约，所有页面关闭后自动通知桌宠离线。
