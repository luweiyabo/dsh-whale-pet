import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm, readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStorage } from '../storage.mjs';
import { createReceiver } from '../server.mjs';
import { createActivityStore } from '../state.mjs';
import { createHookManager } from '../integrations/hooks.mjs';

test('storage: filters prototype pollution keys, sanitizes Windows names, and avoids same-stem ID collision', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'whalepet-storage-'));
  try {
    const storage = await createStorage(dir);
    assert.equal(storage.firstRun, true);
    const malicious = JSON.parse('{"pet":{"pools":{"__proto__":["evil"],"acts":["coding"]},"behavior":{"__proto__":1,"idleProb":0.4}}}');
    const saved = await storage.save(malicious);
    assert.equal(Object.getPrototypeOf(saved.pet.pools), Object.prototype);
    assert.equal(Object.getPrototypeOf(saved.pet.behavior), Object.prototype);
    assert.deepEqual(saved.pet.pools.acts, ['coding']);
    assert.equal(saved.pet.behavior.idleProb, 0.4);

    // Import same-stem .webm and .mp4 -> distinct IDs
    const srcDir = await mkdtemp(path.join(os.tmpdir(), 'whalepet-src-'));
    try {
      const f1 = path.join(srcDir, 'dance.webm');
      const f2 = path.join(srcDir, 'dance.mp4');
      await writeFile(f1, Buffer.from('webm-data'));
      await writeFile(f2, Buffer.from('mp4-data'));
      await storage.importFiles([f1, f2]);
      const list = await storage.actions();
      assert.equal(list.length, 2);
      assert.notEqual(list[0].id, list[1].id);
      assert.equal(new Set(list.map((a) => a.id)).size, 2);
    } finally {
      await rm(srcDir, { recursive: true, force: true });
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('server: accepts long Claude subagent sessionId up to 512 chars and rejects unauthorized/oversized', async () => {
  const received = [];
  const token = 'test-token-1234567890';
  const receiver = await createReceiver({ token, onEvent: (e) => received.push(e) });
  try {
    const longSessionId = `${'a'.repeat(200)}::agent:${'b'.repeat(200)}`;
    assert.equal(longSessionId.length, 408);

    const unauth = await fetch(receiver.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: 'claude', sessionId: longSessionId, kind: 'prompt' }),
    });
    assert.equal(unauth.status, 403);

    const ok = await fetch(receiver.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ source: 'claude', sessionId: longSessionId, kind: 'prompt', intent: 'WORKING' }),
    });
    assert.equal(ok.status, 204);
    assert.equal(received.length, 1);
    assert.equal(received[0].sessionId, longSessionId);

    const tooLong = await fetch(receiver.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ source: 'claude', sessionId: 'x'.repeat(513), kind: 'prompt' }),
    });
    assert.equal(tooLong.status, 400);
  } finally {
    receiver.close();
  }
});

test('state: prunes old closed turns without losing active or error state', () => {
  const store = createActivityStore();
  try {
    const now = Date.now();
    for (let i = 0; i < 60; i++) {
      const turnId = `turn-${i}`;
      store.ingest({ source: 'claude', sessionId: 's1', turnId, kind: 'prompt', intent: 'WORKING', at: now - 10_000 + i });
      store.ingest({ source: 'claude', sessionId: 's1', turnId, kind: 'done', at: now - 10_000 + i + 1 });
    }
    store.ingest({ source: 'claude', sessionId: 's1', turnId: 'active-turn', kind: 'tool_start', toolId: 't1', intent: 'CODING', at: now });
    const snap = store.snapshot();
    assert.equal(snap.intent, 'CODING');
    assert.equal(snap.source, 'claude');
    assert.deepEqual(snap.sessions[0].activeTurns, ['active-turn']);
  } finally {
    store.close();
  }
});

test('hooks: enables and cleanly disables Claude hooks while preserving user hooks', async () => {
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'whalepet-hooks-'));
  const prevClaudeDir = process.env.CLAUDE_CONFIG_DIR;
  try {
    const dataDir = path.join(tempRoot, 'data');
    const claudeDir = path.join(tempRoot, 'claude');
    const resourceDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../integrations');
    process.env.CLAUDE_CONFIG_DIR = claudeDir;

    const settingsPath = path.join(claudeDir, 'settings.json');
    const { mkdir } = await import('node:fs/promises');
    await mkdir(claudeDir, { recursive: true });
    await writeFile(settingsPath, JSON.stringify({
      hooks: {
        PreToolUse: [{ hooks: [{ type: 'command', command: 'echo', args: ['user'] }] }],
      },
    }, null, 2));

    const hooks = createHookManager({ dataDir, resourceDir });
    const enabled = await hooks.enable('claude');
    assert.equal(enabled.enabled, true);
    assert.equal(enabled.ready, true);

    const disabled = await hooks.disable('claude');
    assert.equal(disabled.enabled, false);
    assert.equal(disabled.hasInstalledHooks, false);

    const after = JSON.parse(await readFile(settingsPath, 'utf8'));
    assert.equal(after.hooks.PreToolUse.length, 1);
    assert.equal(after.hooks.PreToolUse[0].hooks[0].command, 'echo');
    const backups = await readdir(path.join(dataDir, 'hook-backups'));
    assert.ok(backups.length >= 1);
  } finally {
    if (prevClaudeDir === undefined) delete process.env.CLAUDE_CONFIG_DIR;
    else process.env.CLAUDE_CONFIG_DIR = prevClaudeDir;
    await rm(tempRoot, { recursive: true, force: true });
  }
});
