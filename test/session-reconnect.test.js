import test from 'node:test';
import assert from 'node:assert/strict';
import { subscribeSessionActivity } from '../src/client/host-api.js';

// 回归（remote.session 长期不可用时的无限重连 + 反复 reset）：
// open() 里 follow 不存在时 throw，被 catch 静默吞掉后，只要没 dispose 就
//   send({type:'activity/reset'}) + setTimeout(open, 2000)
// 宿主 remote.session 服务未就绪/被 inject 守卫拒绝时（注释里明确存在这种时序），
// 会每 2 秒清一次该会话的意图 → 引擎在"有意图/回落 IDLE"之间反复抖动，
// 且每次 reset 都触发重渲染与规则重算。
//
// 断言：持续不可用时，activity/reset 不应按每 2 秒无限累积（应退避）；
// 且首次进入时不该在"从未成功过"之前就发 reset。

function makeStores() {
    const listSnapshot = { current: 's1', ids: ['s1'], byId: { s1: { running: true } } };
    return {
        sessions: {
            list: {
                getSnapshot: () => listSnapshot,
                subscribe: () => () => {},
            },
        },
        // remote.session 永远不可用（模拟服务未就绪）
        getRemoteSession: () => undefined,
    };
}

test('remote.session 长期不可用时不应每 2 秒无限重连并 reset', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const frames = [];
    const stores = makeStores();

    const dispose = subscribeSessionActivity(stores, (f) => frames.push(f), {
        scope: 'current',
        reconnectMs: 10,
    });

    // 推进到相当于 60 秒（远超过 30 次 2s 重连）
    for (let i = 0; i < 600; i += 1) t.mock.timers.tick(100);

    const resets = frames.filter((f) => f.type === 'activity/reset');

    // 关键断言：不能是"每 2s 一次"的线性累积
    assert.ok(
        resets.length <= 12,
        `不应无限重连并反复 reset；60 秒内实际发了 ${resets.length} 次 activity/reset`
    );

    dispose();
});

test('dispose 后不再重连（不泄漏定时器）', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const frames = [];
    const stores = makeStores();
    const dispose = subscribeSessionActivity(stores, (f) => frames.push(f), {
        scope: 'current',
        reconnectMs: 10,
    });
    dispose();
    const before = frames.length;
    for (let i = 0; i < 100; i += 1) t.mock.timers.tick(100);
    assert.equal(frames.length, before, 'dispose 后不应再产生帧');
});
