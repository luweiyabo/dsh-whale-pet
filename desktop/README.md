<div align="center">

<img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/assets/plugin-logo.png" width="180" alt="WhalePet Desktop Logo">

# WhalePet Desktop

让大肥鱼住进 Windows 桌面：感知 Codex、Claude Code 与 DSH 状态，常驻陪你写代码。

[![GitHub Release](https://img.shields.io/github/v/release/78percent/dsh-whale-pet-desktop?include_prereleases&style=flat-square&logo=github&label=release&color=2ea44f)](https://github.com/78percent/dsh-whale-pet-desktop/releases)
[![GitHub Downloads](https://img.shields.io/github/downloads/78percent/dsh-whale-pet-desktop/total?style=flat-square&logo=github&label=downloads)](https://github.com/78percent/dsh-whale-pet-desktop/releases)
[![GitHub Stars](https://img.shields.io/github/stars/78percent/dsh-whale-pet-desktop?style=flat-square&logo=github)](https://github.com/78percent/dsh-whale-pet-desktop/stargazers)
[![GitHub Issues](https://img.shields.io/github/issues/78percent/dsh-whale-pet-desktop?style=flat-square&logo=github)](https://github.com/78percent/dsh-whale-pet-desktop/issues)
[![Windows x64](https://img.shields.io/badge/Windows-x64-0078D6?style=flat-square&logo=windows&logoColor=white)](#支持范围)
[![Electron](https://img.shields.io/badge/Electron-Desktop-47848F?style=flat-square&logo=electron&logoColor=white)](#从源码构建)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow?style=flat-square)](./LICENSE)
[![Upstream](https://img.shields.io/badge/Upstream-dsh--whale--pet-2f81f7?style=flat-square)](https://github.com/luweiyabo/dsh-whale-pet)

[动作预览](#动作预览) · [支持范围](#支持范围) · [快速上手](#快速上手) · [接入 AI 工具](#接入-ai-工具) · [从源码构建](#从源码构建) · [许可与版权](#许可与版权)

</div>

本桌面端基于 [luweiyabo/dsh-whale-pet](https://github.com/luweiyabo/dsh-whale-pet) 适配，由社区独立维护（非官方预览版，与 DSH Desktop 不同）。角色素材、95 个透明动画与核心播放逻辑来自上游，桌面版负责 Windows 透明置顶窗口、系统托盘以及多工具状态接入。

## 动作预览

内置上游全部 **16 个分类、95 个透明动画**，悬停可看动作名（[查看完整 95 个动作展示](https://github.com/luweiyabo/dsh-whale-pet#动作展示)）：

<div align="center">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/idle/breathing.gif" width="150" alt="待机呼吸休闲" title="待机呼吸休闲">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/work/coding.gif" width="150" alt="写代码" title="写代码">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/work/deep_thought.gif" width="150" alt="深度思考碎碎念" title="深度思考碎碎念">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/work/taking_notes.gif" width="150" alt="轻快记录文字" title="轻快记录文字">
  <br>
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/clicks/happy_hop.gif" width="150" alt="开心跃动" title="开心跃动">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/clicks/shy_surprise.gif" width="150" alt="害羞惊讶" title="害羞惊讶">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/clicks/tsundere_pout.gif" width="150" alt="傲娇生气" title="傲娇生气">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/clicks/cheerful_wave.gif" width="150" alt="元气挥手" title="元气挥手">
  <br>
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/moves/floating_steps.gif" width="150" alt="原地漂浮踏步" title="原地漂浮踏步">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/moves/crab_walk.gif" width="150" alt="螃蟹走路" title="螃蟹走路">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/moves/target_point_run.gif" width="150" alt="预备姿势奔跑" title="预备姿势奔跑">
  <img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/actions/drag/dragged_in_midair.gif" width="150" alt="被鼠标拖拽悬空反馈" title="被鼠标拖拽悬空反馈">
</div>

## 支持范围

| 项目 | 说明 |
|---|---|
| 系统 | Windows 10 / 11（x64） |
| Codex | 桌面端与 CLI（一键配置用户级 Hooks） |
| Claude Code | 一键配置用户级 Hooks（建议 v2.1.295+） |
| DeepSeek Harness | 通过桥接插件接入 **Web profile（`--profile web`）**，区别于 DSH Desktop 的 `desktop` profile；`engines.dsh` 声明覆盖 `0.1.x` / `0.2.x` / `0.3.0-rc.1`（其中 `0.3.0-rc.1` 目前为按上游协议静态对齐，尚未在 DSH 0.3.0 实机验证） |

## 快速上手

1. 从 [Releases](https://github.com/78percent/dsh-whale-pet-desktop/releases) 下载 `WhalePet-<版本号>.exe`，双击即可运行（无需安装 Node.js 或 Python）。安装包目前未签名，可通过 Release 页的 SHA256 核对文件。
2. 首次启动会打开设置页；之后**右键点大肥鱼**或**双击托盘图标**都能随时打开设置。
3. 升级时先从托盘退出旧版再运行新版，设置和自定义动画会自动保留。

### 常用操作
- **拖动与切屏**：按住大肥鱼随意拖，拖到另一块屏幕松手自动切换，也可在右键菜单里选择显示器。
- **互动**：单击回应、双击播特殊动作，透明空白区域自动鼠标穿透。
- **指路**：右键 → **选择目的地** → 点击桌面任意位置（`Esc` 取消）。
- **自定义动画**：在设置 → **动作** 页管理动作池、状态映射，或导入透明背景 WebM / MP4。

## 接入 AI 工具

状态监听仅在本机 `127.0.0.1` 完成，只传输状态与会话标识，不读取或上传提示词、代码和模型回复。

### Codex（桌面端 / CLI）
打开 **设置 → 连接 → Codex → 一键配置**，程序会自动查找本机 Codex、备份原配置并完成钩子配置，新开会话即可生效。若未自动找到路径，点击 **选择 codex.exe…** 手动指定原生 `codex.exe`；自定义了 `CODEX_HOME` 时，在同一环境下启动桌宠即可。

### Claude Code
打开 **设置 → 连接 → Claude Code → 一键配置**，程序会备份并合并 `.claude/settings.json`，新开会话即可生效。自定义了 `CLAUDE_CONFIG_DIR` 时，在同一环境下启动桌宠即可。

### DeepSeek Harness（Web profile）
打开 **设置 → 连接 → 导出桥接插件**，选择导出目录后安装命令会自动复制到剪贴板，在 DSH 终端执行：

```powershell
dsh plugin --profile web add "你的导出目录/whale-pet-dsh-bridge"
```

注意这里使用的是 `--profile web`（Web profile），不是 DSH Desktop 的 `desktop` profile。安装后重启该 profile，保持至少一个本机 `localhost` / `127.0.0.1` 的 DSH 页面连接即可。

## 数据目录

配置、自定义动画和配置备份保存在 `%APPDATA%\WhalePetDesktop`：
- `connection.json`：本机通信端口与随机 token，请勿分享给他人。
- `hook-backups/`：一键配置前自动备份的原配置文件，默认最多保留最近 20 份（可能包含你的个人配置/凭据，请勿分享）。

## 从源码构建

需要 Windows x64 与 Node.js 24+，在 `desktop/` 目录执行：

```powershell
npm ci --ignore-scripts --no-audit --no-fund
node node_modules/electron/install.js
node node_modules/esbuild/install.js
npm run package
```

产物输出到 `desktop/release/`。

## 许可与版权

- **源代码**：上游项目与桌面端代码采用 MIT License（双版权声明与混合许可摘要见 [LICENSE](./LICENSE)）。
- **动画素材**：遵循上游非商用素材许可，见 [ASSET-LICENSE.md](../ASSET-LICENSE.md) 与 [THIRD_PARTY_ASSETS.md](../THIRD_PARTY_ASSETS.md)。
- **第三方组件**：内置 Electron、React 等开源声明见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。

以上 4 份文件均随安装包打包在 `resources/notices/` 目录中。
