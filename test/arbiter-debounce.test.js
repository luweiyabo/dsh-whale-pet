import test from 'node:test';
import assert from 'node:assert/strict';
import { createActivitySystem } from '../src/client/activity.js';

// 回归（意图仲裁器 debounce 饥饿）：
// update() 在 raw !== current 时每次都 clearTimeout 再重排 debounce。
// assistant/chunk 是流式输出帧（每秒数十次），每帧都会 touch(THINKING) 并
// 生成新的活跃集合 → 每帧都进 update()。此时若更高优先级意图已激活
// （如工具失败触发的 ERROR），raw 恒为 ERROR、current 仍是 THINKING，
// 于是每秒几十次"clear + 重排 500ms"，applyNow 永远轮不到执行：
// 错误/等待确认动作在流结束前根本不播。
//
// 断言：持续的同类高频帧不应无限推迟已就绪的高优先级意图。

const sys = createActivitySystem({ normalizeAnimId: (id) => id });
const { createArbiter, INTENT } = sys;

test('高频同类帧不应让高优先级意图无限推迟', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const seen = [];
    const arbiter = createArbiter({ debounceMs: 500, lingerMs: 1500, ruleMeta: {} });
    arbiter.subscribe((next) => seen.push(next));

    // 1) 先进入 THINKING（低优先级），等 debounce 生效
    arbiter.update({ [INTENT.THINKING]: true });
    t.mock.timers.tick(600);
    assert.deepEqual(seen, [INTENT.THINKING], 'THINKING 应当已生效');

    // 2) 出现更高优先级 ERROR，同时 assistant/chunk 继续以每秒数十帧涌入：
    //    每次 update 都带 THINKING（chunk 帧）+ ERROR（已触发）
    const high = { [INTENT.THINKING]: true, [INTENT.ERROR]: true };
    for (let i = 0; i < 40; i += 1) {
        arbiter.update(high); // 模拟 40 帧 chunk（~0.8s 的真实流式输出）
        t.mock.timers.tick(20);
    }

    // 3) 关键断言：debounceMs=500 早已过去，ERROR 必须已经生效
    assert.ok(
        seen.includes(INTENT.ERROR),
        `高优先级 ERROR 在持续高频帧下仍应生效，实际只看到: ${JSON.stringify(seen)}`
    );
});

test('意图确实变化时仍会重排（不能把正常的 debounce 修坏）', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const seen = [];
    const arbiter = createArbiter({ debounceMs: 500, lingerMs: 1500, ruleMeta: {} });
    arbiter.subscribe((next) => seen.push(next));

    arbiter.update({ [INTENT.THINKING]: true });
    t.mock.timers.tick(600);
    assert.deepEqual(seen, [INTENT.THINKING]);

    // 换成另一个更高优先级意图，目标变化必须触发新的调度
    arbiter.update({ [INTENT.ERROR]: true });
    t.mock.timers.tick(600);
    assert.ok(seen.includes(INTENT.ERROR), '目标意图变化必须生效');
});
