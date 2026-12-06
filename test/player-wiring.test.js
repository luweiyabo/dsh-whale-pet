import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// 装配契约回归：createPlayer 的调用点必须把 player.js 解构出的**全部**依赖传进去。
//
// 背景（0.2.1 已发布的真实缺陷）：src/client/index.js 只传了 4 个参数，而
// player.js 解构 8 个，IDLE / FLING / FLING_START_SEC / MOVE_FALLBACK_DURATION
// 全是 undefined，导致三处保护逻辑同时失效：
//   1. `anim !== IDLE` 恒真 → 视频加载失败时的无限递归保护失效；
//   2. `anim !== FLING` 恒真 → 变球动画永不 seek 到 FLING_START_SEC；
//   3. 静态帧层 holdSec = undefined → setTimeout(fn, NaN) 立即触发 ended。
//
// 为什么此前测试没抓到：test/player-reset.test.js 正确地传了 8 个参数，
// 它测的是模块本身；没有任何测试检查**真实装配点**。本测试补上这一层。

const here = dirname(fileURLToPath(import.meta.url));
const clientDir = join(here, '..', 'src', 'client');

/** 从 player.js 的 createPlayer 解构签名里取出所有依赖名 */
function parameterNamesOf() {
    const src = readFileSync(join(clientDir, 'player.js'), 'utf8');
    const m = /export function createPlayer\(\{([\s\S]*?)\}\)\s*\{/.exec(src);
    assert.ok(m, 'player.js 里找不到 createPlayer 的解构签名');
    return m[1]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
}

/** 取出 index.js 中 createPlayer({...}) 调用点实际传入的键名 */
function injectedKeysOf() {
    const src = readFileSync(join(clientDir, 'index.js'), 'utf8');
    const m = /createPlayer\(\{([\s\S]*?)\}\)/.exec(src);
    assert.ok(m, 'index.js 里找不到 createPlayer 的调用点');
    return m[1]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => s.split(':')[0].trim());
}

test('createPlayer 调用点必须传齐 player.js 解构的全部依赖', () => {
    const required = parameterNamesOf();
    const injected = injectedKeysOf();
    const missing = required.filter((name) => !injected.includes(name));

    assert.deepEqual(
        missing,
        [],
        `createPlayer 调用点漏传依赖: ${missing.join(', ')}（undefined 会让对应的保护逻辑静默失效）`
    );
});

test('解构签名里的每个依赖在调用点都不是 undefined（防别名/拼写漂移）', () => {
    const required = parameterNamesOf();
    const injected = injectedKeysOf();
    // 调用点不应出现 player.js 不认识的键（错传/残留）
    const extra = injected.filter((k) => !required.includes(k));
    assert.deepEqual(extra, [], `createPlayer 调用点传了 player.js 不接受的键: ${extra.join(', ')}`);
});
