# Desktop Client Overlay Patches

`desktop/patches/client.patch` holds the minimal desktop-only hooks applied at build time to a temporary copy of upstream `src/client/`. Upstream files under `src/client/` are never modified on disk.

## Upstream Baseline

- Upstream repository: `https://github.com/luweiyabo/dsh-whale-pet`
- Baseline commit: `2d6e24a691148b5154f12eb977607dbde9673c87` (v0.3.0)
- Patched files (in temporary build directory only):
  - `src/client/behavior-chain.js`
  - `src/client/interactions.js`
  - `src/client/whale-pet.js`

## Syncing with Upstream Updates

1. Run `npm run build` in `desktop/`. If upstream changed lines touched by `client.patch`, the build fails immediately.
2. Refresh `desktop/patches/client.patch` against the new upstream `src/client/` files and update the baseline commit above.
3. Run `npm run check && npm test && npm run build` in `desktop/` to confirm the overlay builds and passes tests.
