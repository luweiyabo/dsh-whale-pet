# Desktop Client Overlay Patches

`desktop/patches/client.patch` holds the minimal desktop-only hooks applied at build time to a temporary copy of upstream `src/client/`. Upstream files under `src/client/` are never modified on disk.

## Upstream Baseline

- Upstream repository: `https://github.com/luweiyabo/dsh-whale-pet`
- Baseline commit: `c568e18611bf07a64cbad852cebbf03e000d2180` (v0.4.0 + 代码审查修复 + DSH 0.4.0-alpha.1 兼容修复)
- Patched files (in temporary build directory only):
  - `src/client/behavior-chain.js`
  - `src/client/interactions.js`
  - `src/client/whale-pet.js`

## Syncing with Upstream Updates

1. Run `npm run build` in `desktop/`. If upstream changed lines touched by `client.patch`, the build fails immediately.
2. Refresh `desktop/patches/client.patch` against the new upstream `src/client/` files and update the baseline commit above.
3. Run `npm run check && npm test && npm run build` in `desktop/` to confirm the overlay builds and passes tests.
