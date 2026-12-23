import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm, readdir } from 'node:fs/promises';
import { EventEmitter } from 'node:events';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStorage } from '../storage.mjs';
import { createReceiver } from '../server.mjs';
import { createActivityStore } from '../state.mjs';
import { createHookManager } from '../integrations/hooks.mjs';
import { attachPetWindowRecovery } from '../window-recovery.mjs';
import { installCommandFor } from '../install-command.mjs';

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

test('storage: persists posX/posY, rejects invalid values, and sanitizes dotted reserved names', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'whalepet-storage-pos-'));
  const srcDir = await mkdtemp(path.join(os.tmpdir(), 'whalepet-storage-names-'));
  try {
    let storage = await createStorage(dir);
    await storage.save({ pet: { posX: 0.25, posY: 0.75 } });
    // 非法坐标被忽略，保留上一次合法值
    await storage.save({ pet: { posX: 2, posY: -0.5 } });
    const reloaded = await createStorage(dir);
    assert.equal(reloaded.getConfig().pet.posX, 0.25);
    assert.equal(reloaded.getConfig().pet.posY, 0.75);
    // "回家"重置值 -1 必须允许保存
    await reloaded.save({ pet: { posX: -1, posY: -1 } });
    assert.equal(reloaded.getConfig().pet.posX, -1);
    assert.equal(reloaded.getConfig().pet.posY, -1);

    const dotted = path.join(srcDir, 'con.txt.webm');
    await writeFile(dotted, Buffer.from('data'));
    const added = await reloaded.importFiles([dotted]);
    assert.match(added[0], /^action-/, 'con.txt.webm 也是 Windows 保留设备名，应改名');
  } finally {
    await rm(dir, { recursive: true, force: true });
    await rm(srcDir, { recursive: true, force: true });
  }
});

test('state: subagent events sharing the child turn key stay working past UNKNOWN_AFTER', () => {
  const now = Date.now();
  const store = createActivityStore();
  try {
    const sessionId = 'parent::agent:a1';
    store.ingest({ source: 'claude', sessionId, turnId: 'a1', kind: 'prompt', intent: 'WORKING', at: now - 180_000 });
    for (let i = 0; i < 6; i++) {
      store.ingest({ source: 'claude', sessionId, turnId: 'a1', kind: 'tool_start', toolId: 't' + i, intent: 'CODING', at: now - 150_000 + i * 30_000 });
    }
    const snap = store.snapshot();
    assert.equal(snap.intent, 'CODING');
    assert.equal(snap.sessions[0].status, 'working');
    assert.deepEqual(snap.sessions[0].activeTurns, ['a1']);
  } finally {
    store.close();
  }
});

test('integrations: send-event.ps1 uses one child turn key for all subagent events', async () => {
  const script = await readFile(
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../integrations/send-event.ps1'),
    'utf8'
  );
  assert.match(script, /\$turnId = \$agentId/, '子代理事件必须统一用 agentId 作为 turnId');
  assert.doesNotMatch(script, /\$baseEvent\.Remove\('turnId'\)/, '不能只移除 SubagentStart 的 turnId 而让后续事件带父 turnId');
});

test('state: throttled 60s bridge heartbeat does not mark DSH sessions disconnected', () => {
  const now = Date.now();
  const store = createActivityStore();
  try {
    store.ingest({ source: 'dsh', sessionId: '__dsh_bridge__', kind: 'heartbeat', at: now - 50_000 });
    store.ingest({ source: 'dsh', sessionId: 's1', kind: 'snapshot', intent: 'CODING', at: now - 10_000 });
    let snap = store.snapshot();
    assert.equal(snap.sessions[0].status, 'working', '45s 超时会让 60s 节流心跳误判断线');
    assert.notEqual(snap.sources.dsh.status, 'disconnected');
    // 下一次心跳在 60s 后到达：不应触发 wasDisconnected → unknown
    store.ingest({ source: 'dsh', sessionId: '__dsh_bridge__', kind: 'heartbeat', at: now });
    store.ingest({ source: 'dsh', sessionId: 's1', kind: 'snapshot', intent: 'CODING', at: now });
    snap = store.snapshot();
    assert.equal(snap.sessions[0].status, 'working');
    assert.equal(snap.intent, 'CODING');
  } finally {
    store.close();
  }
  const stale = createActivityStore();
  try {
    stale.ingest({ source: 'dsh', sessionId: '__dsh_bridge__', kind: 'heartbeat', at: now - 91_000 });
    stale.ingest({ source: 'dsh', sessionId: 's1', kind: 'snapshot', intent: 'CODING', at: now - 91_000 });
    assert.equal(stale.snapshot().sources.dsh.status, 'disconnected');
  } finally {
    stale.close();
  }
});

test('state: repeated ERROR snapshots refresh the error display window', () => {
  const now = Date.now();
  const store = createActivityStore();
  try {
    store.ingest({ source: 'claude', sessionId: 's1', turnId: 't1', kind: 'prompt', intent: 'WORKING', at: now - 12_000 });
    store.ingest({ source: 'claude', sessionId: 's1', turnId: 't1', kind: 'error', intent: 'ERROR', at: now - 10_000 });
    store.ingest({ source: 'claude', sessionId: 's1', turnId: 't1', kind: 'snapshot', intent: 'ERROR', at: now - 7_000 });
    store.ingest({ source: 'claude', sessionId: 's1', turnId: 't1', kind: 'snapshot', intent: 'ERROR', at: now - 3_000 });
    const snap = store.snapshot();
    assert.equal(snap.intent, 'ERROR');
    assert.equal(snap.sessions[0].status, 'error');
  } finally {
    store.close();
  }
});

test('install-command: PowerShell single quotes avoid interpolation and escape embedded quotes', () => {
  const dest = "C:\\Users\\a'b\\$x`y\\whale-pet-dsh-bridge";
  assert.equal(
    installCommandFor(dest),
    "dsh plugin --profile web add 'C:\\Users\\a''b\\$x`y\\whale-pet-dsh-bridge'"
  );
});

test('window-recovery: responsive restores visibility/poll/sync and crash reloads window', () => {
  const win = new EventEmitter();
  const wc = new EventEmitter();
  win.webContents = wc;
  const calls = [];
  let shown = true;
  let quitting = false;
  const cleanup = attachPetWindowRecovery(win, {
    stopPointerPoll: () => calls.push('stopPoll'),
    resetInteraction: (options) => calls.push('reset:' + options.keepVisible),
    applyVisibility: (visible) => calls.push('visible:' + visible),
    requestSync: () => calls.push('sync'),
    shouldShow: () => shown,
    isQuitting: () => quitting,
    reload: () => calls.push('reload'),
  });
  try {
    win.emit('unresponsive');
    assert.deepEqual(calls, ['stopPoll', 'reset:false']);
    calls.length = 0;
    win.emit('responsive');
    assert.deepEqual(calls, ['visible:true', 'sync']);
    calls.length = 0;
    wc.emit('render-process-gone', {}, { reason: 'crashed' });
    assert.deepEqual(calls, ['stopPoll', 'reset:false', 'reload']);
    calls.length = 0;
    wc.emit('did-finish-load');
    assert.deepEqual(calls, ['visible:true', 'sync']);

    // 隐藏状态恢复时保持隐藏，不把宠物弹出来
    calls.length = 0;
    shown = false;
    win.emit('responsive');
    assert.deepEqual(calls, ['visible:false']);
    // 退出中崩溃不重载
    calls.length = 0;
    quitting = true;
    wc.emit('render-process-gone', {}, { reason: 'clean-exit' });
    assert.deepEqual(calls, ['stopPoll', 'reset:false']);
  } finally {
    cleanup();
  }
});

test('dsh-bridge: 60s throttled heartbeat keeps page lease and does not emit session_end', async (t) => {
  const received = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    received.push(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    res.writeHead(204);
    res.end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const root = await mkdtemp(path.join(os.tmpdir(), 'whalepet-bridge-'));
  const connFile = path.join(root, 'connection.json');
  await writeFile(
    connFile,
    JSON.stringify({ endpoint: `http://127.0.0.1:${port}/events`, token: 'test-token-1234567890' })
  );
  const previousConn = process.env.WHALE_PET_CONNECTION_FILE;
  process.env.WHALE_PET_CONNECTION_FILE = connFile;
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000_000 });
  const cleanups = [];
  try {
    const mod = await import('../dsh-bridge/lib/index.js');
    let handler;
    const ctx = {
      effect(fn) {
        const cleanup = fn();
        if (typeof cleanup === 'function') cleanups.push(cleanup);
      },
      webServer: {
        register(route) {
          handler = route.handler;
          return () => {};
        },
      },
    };
    mod.apply(ctx);
    const call = async (sequence, events = []) => {
      const body = JSON.stringify({ pageId: 'page-a', sequence, type: 'update', events });
      const req = {
        method: 'POST',
        socket: { remoteAddress: '127.0.0.1' },
        headers: {
          'content-type': 'application/json',
          'x-whale-pet-bridge': '1',
          host: `127.0.0.1:${port}`,
        },
        async *[Symbol.asyncIterator]() {
          yield Buffer.from(body);
        },
      };
      let status;
      const res = {
        writeHead(code) {
          status = code;
        },
        end() {},
      };
      await handler(req, res);
      return status;
    };
    const waitFor = async (predicate) => {
      for (let i = 0; i < 100; i++) {
        if (predicate()) return;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      throw new Error('timeout waiting for bridge event');
    };
    assert.equal(await call(1), 200);
    await waitFor(() => received.length >= 1);
    assert.equal(received[0].kind, 'heartbeat');
    received.length = 0;

    // 隐藏页面被节流：60s 后才发下一次心跳（旧 30s 租约会过期并误发 session_end）
    t.mock.timers.tick(60_000);
    assert.equal(await call(2), 200);
    await waitFor(() => received.length >= 1);
    assert.ok(received.some((event) => event.kind === 'heartbeat'));
    assert.equal(received.some((event) => event.kind === 'session_end'), false);
  } finally {
    for (const cleanup of cleanups) {
      try {
        cleanup();
      } catch {
        /* ignore */
      }
    }
    if (previousConn === undefined) delete process.env.WHALE_PET_CONNECTION_FILE;
    else process.env.WHALE_PET_CONNECTION_FILE = previousConn;
    await new Promise((resolve) => server.close(resolve));
    await rm(root, { recursive: true, force: true });
  }
});

test('state: stale duplicate active turn does not poison a session with fresh activity', () => {
  const now = Date.now();
  const store = createActivityStore();
  try {
    const sessionId = 'parent::agent:a1';
    // 旧版脚本产生的两个回合：__unscoped__ 停在 130s 前，父 turnId 回合仍有新工具活动
    store.ingest({ source: 'claude', sessionId, kind: 'prompt', intent: 'WORKING', at: now - 130_000 });
    store.ingest({ source: 'claude', sessionId, turnId: 'turn-parent', kind: 'tool_start', toolId: 't1', intent: 'CODING', at: now - 5_000 });
    const snap = store.snapshot();
    assert.equal(snap.sessions[0].status, 'working');
    assert.equal(snap.intent, 'CODING');
  } finally {
    store.close();
  }
});
