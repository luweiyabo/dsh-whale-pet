import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { preparePatchedClient } from '../overlay.mjs';

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('overlay: client.patch applies cleanly to unmodified upstream src/client and injects desktop hooks', async () => {
  const overlay = await preparePatchedClient(desktopRoot);
  try {
    const whalePet = await readFile(path.join(overlay.clientDir, 'whale-pet.js'), 'utf8');
    const interactions = await readFile(path.join(overlay.clientDir, 'interactions.js'), 'utf8');
    const behaviorChain = await readFile(path.join(overlay.clientDir, 'behavior-chain.js'), 'utf8');

    assert.match(whalePet, /api\.desktopCommands/);
    assert.match(whalePet, /command\.type === 'deselect'/);
    assert.match(interactions, /api\.desktopContextMenu/);
    assert.match(behaviorChain, /api\.desktopMode/);
  } finally {
    await overlay.cleanup();
  }
});
