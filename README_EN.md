<div align="center">

<img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/assets/plugin-logo.png" width="180" alt="dsh-whale-pet logo">

# dsh-whale-pet

Bring the whale pet into DeepSeek Harness: react to agent activity, respond to interaction, and roam around the screen.

[![npm version](https://img.shields.io/npm/v/%40luweiyabo%2Fdsh-whale-pet?style=flat-square&logo=npm&label=npm)](https://www.npmjs.com/package/@luweiyabo/dsh-whale-pet)
[![npm downloads](https://img.shields.io/npm/dm/%40luweiyabo%2Fdsh-whale-pet?style=flat-square&logo=npm&label=downloads)](https://www.npmjs.com/package/@luweiyabo/dsh-whale-pet)
[![GitHub stars](https://img.shields.io/github/stars/luweiyabo/dsh-whale-pet?style=flat-square&logo=github)](https://github.com/luweiyabo/dsh-whale-pet/stargazers)
[![GitHub issues](https://img.shields.io/github/issues/luweiyabo/dsh-whale-pet?style=flat-square&logo=github)](https://github.com/luweiyabo/dsh-whale-pet/issues)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/luweiyabo/dsh-whale-pet/blob/main/LICENSE)
[![DeepSeek Harness](https://img.shields.io/badge/DeepSeek_Harness-Web-2f81f7?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness)
[![Awesome DSH Plugin](https://awesome-dsh-plugin.com/badge.svg)](https://awesome-dsh-plugin.com)

[中文](https://github.com/luweiyabo/dsh-whale-pet/blob/main/README.md) · [Preview](#preview) · [Community projects](#community-projects) · [Install](#installation) · [Usage](#usage) · [Features](#features) · [Development](#development) · [Issues](https://github.com/luweiyabo/dsh-whale-pet/issues)

</div>

dsh-whale-pet is an open-source desktop-pet plugin for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). It reacts to agent thinking, coding, tool calls, waiting states, and errors. It also supports click reactions, dragging, screen roaming, custom animations, event-triggered rules, balance/quota lookup, and turn notifications.

The package includes **95 transparent 640×360 WebM animations**, an interface in all eight languages Harness ships (Chinese, English, Japanese, Spanish, French, German, Russian, Portuguese), and settings that save automatically and take effect immediately.

## Preview

### Settings and action management

<table>
  <tr>
    <td align="center"><img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/screenshots/settings-overview.png" width="420" alt="Whale pet settings"><br><strong>Centralized settings</strong></td>
    <td align="center"><img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/screenshots/action-browser.png" width="420" alt="Browse and preview actions"><br><strong>Categories, search, and previews</strong></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/screenshots/custom-actions-and-rules.png" width="680" alt="Custom actions and event rules"><br><strong>Custom actions and trigger rules</strong></td>
  </tr>
</table>

### Desktop interaction and status

<table>
  <tr>
    <td align="center"><img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/screenshots/click-to-move.png" width="300" alt="Click to move the pet"><br><strong>Click to move</strong></td>
    <td align="center"><img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/screenshots/context-menu.png" width="300" alt="Pet context menu"><br><strong>Context menu</strong></td>
    <td align="center"><img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/screenshots/balance-bubble.png" width="300" alt="Account balance bubble"><br><strong>Balance bubble</strong></td>
  </tr>
  <tr>
    <td colspan="3" align="center"><img src="https://raw.githubusercontent.com/luweiyabo/dsh-whale-pet/main/docs/images/screenshots/i18n.png" width="680" alt="Multilingual interface"><br><strong>Multilingual UI (8 languages)</strong></td>
  </tr>
</table>

Browse the [complete gallery of all 95 actions](https://github.com/luweiyabo/dsh-whale-pet/blob/main/README.md#动作展示).

## Installation

### Requirements

| Item | Requirement |
|---|---|
| Plugin | `@luweiyabo/dsh-whale-pet` 0.4.x (npm `latest` wins; `dsh plugin ... add` installs the newest release) |
| DeepSeek Harness | `^0.1.0-rc.6 \|\| ^0.1.2-rc.1 \|\| ^0.2.0-rc.2 \|\| ^0.2.2-rc.1 \|\| ^0.3.0-rc.1 \|\| ^0.4.0-alpha.1` (`engines.dsh` in `package.json`; DSH checks this field for compatibility; verified on the 0.4.0-alpha.1 Web profile) |
| Node.js | `^22.19.0 \|\| >=24.0.0` (the plugin's `engines.node` is only an npm install hint); **DSH 0.3.0 and 0.4.0 themselves require Node 24.22.3+ in the 24.x line, or 26.13.1+** — its own `engines.node` is authoritative |
| pnpm | Available on the command line; `dsh plugin` delegates package management to pnpm |

### Install from npm

The plugin loads as DSH's Web client; Web and desktop share the same UI. The commands below use the `web` profile:

```sh
dsh plugin --profile web add @luweiyabo/dsh-whale-pet
```

Restart the Web profile after installation:

```sh
dsh web
```

The pet appears in the lower-right corner by default.

> The install command does not pin a version: what you get depends on `latest` on [npm](https://www.npmjs.com/package/@luweiyabo/dsh-whale-pet). To pin a version:
>
> ```sh
> dsh plugin --profile web add @luweiyabo/dsh-whale-pet@x.y.z
> ```

Alternatively, install directly from GitHub:

```sh
dsh plugin --profile web add github:luweiyabo/dsh-whale-pet
```

Keep only one installation source in a Web profile. Before switching between the npm, GitHub, and local-checkout variants, uninstall the current variant; otherwise multiple packages declare the same `whale-pet` loader entry and DSH cannot start.

### Install from desktop

DSH Desktop keeps its own `desktop` profile, independent of the Web profile, and can install the plugin directly:

1. Open DSH Desktop and go to the **Plugins** page in the left sidebar.
2. Click **Add plugin** and enter `@luweiyabo/dsh-whale-pet` under "Package name or address" (a GitHub repository address or local directory path also works).
3. Enable it when prompted after installation; if DSH asks for a restart, fully quit and reopen DSH Desktop — the pet appears in the lower-right corner.

The same Plugins page also updates, disables, and uninstalls installed plugins; restart when prompted after an update.

### Install from a local checkout

```sh
dsh plugin --profile web add .
```

### Update

```sh
dsh plugin --profile web update @luweiyabo/dsh-whale-pet
```

### Uninstall

```sh
dsh plugin --profile web remove @luweiyabo/dsh-whale-pet
```

Restart `dsh web` after uninstalling. User-uploaded actions remain in `$DSH_HOME/whale-pet/actions/` and are not removed automatically.

## Development

Client source lives in `src/client/`; the host side lives in `lib/index.js` and `lib/balance-*.js`. Run `npm run build` after editing source and commit the generated `lib/client.js`; `npm run check` verifies that the bundle matches the source. React is supplied by DSH.

```sh
git clone https://github.com/luweiyabo/dsh-whale-pet.git
cd dsh-whale-pet
npm ci
npm run build
dsh plugin --profile web add .
dsh web
```

Run the single pre-submit gate (CI and `prepublishOnly` use the same script):

```sh
npm run verify   # check (bundle freshness) + format + lint + test + pack contents
npm run lint     # ESLint: no-undef / react-hooks

# Optional browser smoke against a real DSH Web (run npx playwright install chromium once)
DSH_WEB_URL=http://127.0.0.1:62704 npm run test:e2e
```

The project uses DSH's split host/client plugin architecture:

- [`lib/index.js`](https://github.com/luweiyabo/dsh-whale-pet/blob/main/lib/index.js): host-side settings, static animations, custom actions, model API, and balance/quota API
- [`lib/balance-source.js`](https://github.com/luweiyabo/dsh-whale-pet/blob/main/lib/balance-source.js): balance-source classification and error diagnostics (host-side pure functions)
- [`lib/balance-quota.js`](https://github.com/luweiyabo/dsh-whale-pet/blob/main/lib/balance-quota.js): plan-quota queries for Codex / OpenCode Go / GLM Coding / MiniMax / Xiaomi MiMo Token Plan
- [`lib/balance-providers.js`](https://github.com/luweiyabo/dsh-whale-pet/blob/main/lib/balance-providers.js), [`lib/deepseek-balance.js`](https://github.com/luweiyabo/dsh-whale-pet/blob/main/lib/deepseek-balance.js): wallet balance endpoints and response parsing
- [`src/client/`](https://github.com/luweiyabo/dsh-whale-pet/tree/main/src/client): browser-side source
- [`lib/client.js`](https://github.com/luweiyabo/dsh-whale-pet/blob/main/lib/client.js): generated browser bundle (do not edit by hand)
- [`cordis.patch.yml`](https://github.com/luweiyabo/dsh-whale-pet/blob/main/cordis.patch.yml): DSH bundle registration
- [`assets/plugin-logo.png`](https://github.com/luweiyabo/dsh-whale-pet/blob/main/assets/plugin-logo.png): plugin logo
- [`assets/thumb/`](https://github.com/luweiyabo/dsh-whale-pet/tree/main/assets/thumb): built-in transparent animations
- [`docs/images/screenshots/`](https://github.com/luweiyabo/dsh-whale-pet/tree/main/docs/images/screenshots): README feature-preview screenshots
- [`docs/images/actions/`](https://github.com/luweiyabo/dsh-whale-pet/tree/main/docs/images/actions): low-frame-rate GIF previews for all 95 actions
- [`materials/references/`](https://github.com/luweiyabo/dsh-whale-pet/tree/main/materials/references): character first frames and visual references
- [`materials/videos/`](https://github.com/luweiyabo/dsh-whale-pet/tree/main/materials/videos): AI-generated source MP4 files for traceability and reprocessing, not runtime playback
- [`materials/prompts/`](https://github.com/luweiyabo/dsh-whale-pet/tree/main/materials/prompts): animation-generation prompts
- [`scripts/process-ai-animations.mjs`](https://github.com/luweiyabo/dsh-whale-pet/blob/main/scripts/process-ai-animations.mjs): regenerates the project-made AI actions from their source MP4 files in `materials/videos/`, including transparent WebM, Safari static frames and preview GIFs

The four project-made AI actions (`arrival_wave`, `attentive_listening`, `target_point_run`, `turn_into_ball`) can be regenerated with `node scripts/process-ai-animations.mjs` (requires `ffmpeg`). The script extracts a tight binary contour by HSV hue, peels contaminated transition pixels along the background side, applies two-pass 3×3 majority smoothing, and propagates the nearest clean foreground color onto remaining boundary pixels to remove grey-green/grey-cyan fringes and white/grey burrs, normalizes the standing pose, closes the loop on [`materials/references/first-frame-transparent.png`](https://github.com/luweiyabo/dsh-whale-pet/blob/main/materials/references/first-frame-transparent.png), and refreshes the static frames and preview GIFs. Bump the matching `BUILTIN_ASSET_REVISIONS` entries in `src/client/animations.js` whenever those assets are replaced.

Contributions are welcome through [issues](https://github.com/luweiyabo/dsh-whale-pet/issues) and [pull requests](https://github.com/luweiyabo/dsh-whale-pet/pulls). Run the tests before submitting and never commit API keys, private configuration, or large source videos.

## Usage

| Action | Result |
|---|---|
| Click | Plays a head, body, or tail reaction; once selected, click the page to send the pet there |
| Double-click | Plays “Blue Whale Appears” |
| Drag | Moves the pet; a quick throw curls it into a ball that spins with its coasting speed, bounces off screen edges, then stands up and recovers when it stops |
| Right-click | Home, refresh balance, open settings, or hide |
| Hover | The pet leans slightly toward the cursor (can be disabled in settings) |

Open **Plugins → Whale Pet → Configure**, or right-click the pet → Settings. Adjust visibility and alerts, effects, size and position, activity, intent actions, action pools, custom actions, and rules; changes apply immediately. See [Configuration and data](#configuration-and-data) for details.

## Features

### Agent-aware animations

The pet reads Harness session activity and picks actions through nine configurable intents:

| Harness activity | Default behavior |
|---|---|
| Coding or file operations | Coding at a computer |
| Thinking and reasoning | Deep thought |
| Reading and research | Taking notes |
| Waiting for approval or an answer | Looking around |
| User message | Attentive listening |
| Tool or agent error | Startled reaction |
| No activity | Idle, turn, random action, or roam |

Debounce and linger avoid rapid switching; errors and user interaction can interrupt the current animation.

### Autonomous behavior and roaming

- Continuous autonomous playback when no session event is active; defaults: idle 30%, turn 10%, action 40%, movement 20%
- Movement follows facing and checks available space; position is stored as window ratios and survives resizing
- Double-buffered video crossfades reduce blank frames
- Effects layer: cursor tilt, click bounce, drag squash, and coast/bounce deformation; globally toggleable and honors `prefers-reduced-motion`
- Calendar awareness is always on: festival/seasonal animations appear only in season, with a fallback to the full pool
- Background tabs pause video and only one pet runs per browser; the dragged position persists and Home clears it

### Custom trigger rules

Drive any built-in or custom animation from event conditions: tool name, tool failure, agent error, turn end, and approval templates; multiple conditions; configurable priority, cooldown, and hold duration; test trigger and last-fired status. Rules share the built-in intent arbitration and support local time and weekday conditions.

### Account balance and low-balance alerts

Turn on **Show balance** to see the balance, and **Balance alert** to be notified when the wallet or plan quota runs low.

- **DeepSeek account** (signed in): uses the DSH account service; no API key.
- **Plans/subscriptions** (Kimi Coding, GLM Coding, Codex, Copilot, MiniMax M Plan, Xiaomi MiMo Token Plan, etc.): shows "plan/subscription billing"; quota is handled below.
- **Plan quota**: Codex reads local logs (5h/week); OpenCode Go, GLM Coding, MiniMax M Plan, and Xiaomi MiMo Token Plan query official endpoints (5h/week/month, 5h/week, 5h/week, and billing-cycle credits with monthly/yearly cycle detection respectively). Bubbles show window percentages; details show bars and reset countdowns; no numbers are fabricated. Only official baseURLs are used; custom ones are unsupported. Kimi Coding, Qwen Token Plan, Copilot, and others do not have quota queries yet and only show the plan billing status.
- **API-key wallets** (DeepSeek / Moonshot): the key stays in the Host and is sent only to official balance endpoints; unknown routes are not guessed.

Default thresholds are CNY 5 / USD 1; each crossing alerts once and resets after a top-up. Weekly/monthly/yearly quota alerts once at ≤5%; the 5h window never alerts. Alerts prefer system notifications and also keep the in-page bubble; when unavailable they fall back to a chime and title dot. Balance refreshes every 60 s by default, can be refreshed from the context menu, and refreshes after each turn. Proxy settings come from `HTTPS_PROXY` / `HTTP_PROXY` / `ALL_PROXY` at DSH launch; SOCKS is unsupported.

### Turn notifications

Notify when a turn finishes, fails, or waits for approval/answer: a bubble and reaction when the page is focused; a system notification when unfocused or minimized; a chime and title dot when notifications are unavailable. Background sessions also notify; subagent sessions do not. The settings page exposes a single "Turn notifications" switch.

## Action configuration

Browse the [complete gallery of all 95 actions](https://github.com/luweiyabo/dsh-whale-pet/blob/main/README.md#动作展示). The selector follows the Harness language and supports search by category, English ID, or name; built-in and custom actions can join action pools, bind to intents, or feed rules.

## Custom actions

Upload a `.webm` / `.mp4` in the settings card, or copy it to:

```text
$DSH_HOME/whale-pet/actions/
```

Recommended format:

| Item | Requirement |
|---|---|
| Canvas | 640×360 |
| Background | Transparent |
| Foot line | y=330 |
| Upload limit | 64 MiB per file |
| Total custom storage | 512 MiB |
| Action ID | Filename; Unicode is supported and existing files are not overwritten |

Uploaded actions appear under "Custom" and can join pools, bind to intents, or feed rules. Before upload, alpha, framing, duration, and metadata are checked; issues are advisory and never block.

## Configuration and data

Settings live under the **profile's `cordis.patch.yml`** in the `whale-pet` entry config; a legacy `settings.yaml` is imported once at startup. Custom animations live in `$DSH_HOME/whale-pet/actions/`; drag position is stored as `posX`/`posY`. Balance thresholds, refresh interval, API-key permission, and similar options can be edited under `whale-pet.config.balance` (restart to apply). The plugin never uploads animations, settings, or API keys.

Common environment variables:

| Environment variable | Purpose |
|---|---|
| `DSH_HOME` | Overrides the DSH data directory |
| `DEEPSEEK_API_KEY` | One credential source for DeepSeek wallet balance queries |
| `MOONSHOT_API_KEY` | One credential source for Moonshot wallet balance queries |
| `STEPFUN_API_KEY` | StepFun wallet balance credential (only reachable through a hand-written custom route; DSH has no built-in StepFun route) |
| `CODEX_HOME` | Codex local session-log directory (used for plan quota); defaults to `~/.codex` |
| `ZAI_API_KEY` | One credential source for z.ai (GLM Coding international) quota queries |
| `ZAI_CODING_CN_API_KEY` | One credential source for GLM Coding CN (Zhipu) quota queries |
| `OPENCODE_API_KEY` | One credential source for OpenCode Go quota queries |
| `MINIMAX_API_KEY` | One credential source for MiniMax M Plan (international) quota queries |
| `MINIMAX_CN_API_KEY` | One credential source for MiniMax M Plan (China) quota queries |
| `XIAOMI_TOKEN_PLAN_CN_API_KEY` | One credential source for Xiaomi MiMo Token Plan (CN) quota queries |
| `XIAOMI_TOKEN_PLAN_AMS_API_KEY` | One credential source for Xiaomi MiMo Token Plan (AMS) quota queries |
| `XIAOMI_TOKEN_PLAN_SGP_API_KEY` | One credential source for Xiaomi MiMo Token Plan (SGP) quota queries |

Credentials come from DSH's credential service first, then the environment variable of the same name.

## Troubleshooting

<details>
<summary><strong>The pet does not appear after installation</strong></summary>

Restart `dsh web`, then open **Plugins → Whale Pet** and ensure the pet is enabled. You can also run `dsh --profile web --dump-config` and confirm the plugin appears in the merged configuration.

</details>

<details>
<summary><strong>The pet disappeared after being dragged off-screen</strong></summary>

Move the pointer to the screen edge where it disappeared. You can also enable it again in settings or use **Home** from the context menu.

</details>

<details>
<summary><strong>The balance bubble says unsupported or failed</strong></summary>

A plan/subscription provider showing “plan/subscription billing” is expected; an API-key wallet showing “needs permission” means querying was disabled in the config file — set `whale-pet.config.balance.allowApiKey: true` in the profile `cordis.patch.yml` and restart (it is on by default). For network/proxy errors, check `HTTPS_PROXY` / `HTTP_PROXY` / `ALL_PROXY` at DSH launch; a TLS-intercepting proxy also needs `NODE_EXTRA_CA_CERTS`.

</details>

<details>
<summary><strong>My custom action plays with a black background</strong></summary>

MP4 (H.264) has no alpha channel, so the pet renders as a black box. Use a WebM with alpha (VP9 + `yuva420p`) instead — the upload warning reports the same reason.

</details>

<details>
<summary><strong>Right-click → Settings does nothing in the desktop app</strong></summary>

Both platforms behave the same: the pet uses the official layout API to open the Plugins panel and
then clicks the Configure control on its own row (the host labels it `Configure <name>`), which opens the
plugin configuration page directly. If another detail page is open, it goes back to the list first. Only
when that fails does it show a hint. Older 0.1.x shells keep the legacy Settings → Plugins path.

</details>

<details>
<summary><strong>Why is there only one pet when I open several DSH tabs?</strong></summary>

The plugin keeps a single instance with a `localStorage` heartbeat: only the tab holding it renders the pet, other tabs stand by (their settings card still works). After the leading tab closes or reloads, another tab takes over within seconds. When `localStorage` is unavailable (for example some privacy modes) no coordination happens: every tab shows the pet and there is no takeover.

</details>

<details>
<summary><strong>Why is the pet static in Safari?</strong></summary>

Safari (and every browser on iOS) runs on WebKit, which ignores the VP9 alpha channel and shows the video on a black box. When the plugin detects such an environment it uses a still frame extracted from each animation: the black box is gone, but only static poses remain. Use a Chromium-based browser or the desktop app for frame-by-frame animation. Not yet verified on real hardware: only UA detection, static-frame asset completeness, and the `image/webp` route have been tested.

</details>

## Community projects

The Windows desktop code is now part of this repository under [`desktop/`](desktop/README.md) and is primarily maintained by community member [@78percent](https://github.com/78percent); Windows builds and releases remain in the [desktop repository](https://github.com/78percent/dsh-whale-pet-desktop). It is not an official DeepSeek project and is not the official desktop app of this project. The main repository makes no warranty regarding release artifacts, compatibility, security, or ongoing maintenance. Please evaluate it at your own risk and report issues in the [project repository](https://github.com/78percent/dsh-whale-pet-desktop/issues).

- [dsh-whale-pet-desktop](https://github.com/78percent/dsh-whale-pet-desktop) — Windows x64 desktop build (Electron, community preview) based on this project, and unrelated to the DSH Desktop app described in the installation instructions. It can stay on the desktop without DSH and connects to Codex, Claude Code, and DeepSeek Harness (the DSH source requires an extra bridge plugin and a local DSH page connection).

## Asset sources and licensing

- Original source code is licensed under the [MIT License](https://github.com/luweiyabo/dsh-whale-pet/blob/main/LICENSE).
- Most animations under [`assets/thumb/`](https://github.com/luweiyabo/dsh-whale-pet/tree/main/assets/thumb) come from [PC2005-cloud/dsh-pet](https://github.com/PC2005-cloud/dsh-pet) and are not covered by this project's MIT code license.
- See [ASSET-LICENSE.md](https://github.com/luweiyabo/dsh-whale-pet/blob/main/ASSET-LICENSE.md) for a quick summary of the asset terms (including the commercial-use prohibition and redistribution requirements); the full terms and attribution are in the [third-party asset notice](https://github.com/luweiyabo/dsh-whale-pet/blob/main/THIRD_PARTY_ASSETS_EN.md).
- The upstream project currently allows these assets in open-source projects but prohibits commercial use. Review the [third-party asset notice](https://github.com/luweiyabo/dsh-whale-pet/blob/main/THIRD_PARTY_ASSETS_EN.md) and the latest upstream terms before use, redistribution, or modification.
- Because the npm package combines MIT-licensed code with separately licensed media, its package license is `SEE LICENSE IN LICENSE` rather than plain `MIT`. The root [LICENSE](https://github.com/luweiyabo/dsh-whale-pet/blob/main/LICENSE) (standard MIT) covers only original code; the media terms are in the [third-party asset notice](https://github.com/luweiyabo/dsh-whale-pet/blob/main/THIRD_PARTY_ASSETS_EN.md) shipped with the package. The complete package must not be treated as purely MIT-licensed.

This is an independent community plugin and is not affiliated with DeepSeek.
