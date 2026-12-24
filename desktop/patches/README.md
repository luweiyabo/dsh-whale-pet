# Desktop Client Overlay Patches

`desktop/patches/client.patch` holds the minimal desktop-only hooks applied at build time to a temporary copy of upstream `src/client/`. Upstream files under `src/client/` are never modified on disk.

## Upstream Baseline

- Upstream repository: `https://github.com/luweiyabo/dsh-whale-pet`
- Baseline commit: `00ba1343241a3496bb5ba6a6b9ce967f43be11c4` (v0.4.1 + 拖动变球惯性反弹修复 + 抛动节奏与动作阶段同步)
- Patched files (in temporary build directory only):
  - `src/client/behavior-chain.js`
  - `src/client/interactions.js`
  - `src/client/whale-pet.js`

## Syncing with Upstream Updates

1. Run `npm run build` in `desktop/`. If upstream changed lines touched by `client.patch`, the build fails immediately.
2. Refresh `desktop/patches/client.patch` against the new upstream `src/client/` files and update the baseline commit above.
3. Run `npm run check && npm test && npm run build` in `desktop/` to confirm the overlay builds and passes tests.
