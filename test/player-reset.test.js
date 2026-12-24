import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayer } from '../src/client/player.js';

// 静态帧层（Safari/iOS）与视频层必须暴露同一接口：隐藏路径里调用方直接调 play.reset()。
// 回归：0.2.1 的静态层没有 reset，打开配置页 / 开第二个标签会抛 TypeError。
const fakeReact = {
    useState: (value) => [value, () => {}],
    useEffect: () => {},
    useRef: (value) => ({ current: value }),
    useCallback: (fn) => fn,
};

const { useStaticLayer } = createPlayer({
    react: fakeReact,
    animUrl: (id) => '/whale-pet/' + id + '.webm',
    IDLE: 'breathing',
    FLING: 'turn_into_ball',
    FLING_START_SEC: 2,
    FLING_FORM_START_SEC: 0.8,
    FLING_STANDUP_SEC: 5.5,
    FLING_FORM_RATE: 2,
    failedAnims: new Map(),
    MOVE_FALLBACK_DURATION: 10,
    STATIC_ONCE_SEC: 3.2,
});

test('静态帧层暴露 reset，且能取消待触发的 ended 定时器', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let ended = 0;
    const layer = useStaticLayer(
        {
            current: () => {
                ended += 1;
            },
        },
        () => false
    );
    assert.equal(typeof layer.play.reset, 'function');
    layer.play('idle', true);
    layer.play.reset();
    t.mock.timers.tick(10_000);
    assert.equal(ended, 0, 'reset 后不能再补发 ended');
});

test('reset 在没有待触发动画时也安全（隐藏路径每次都会调）', () => {
    const layer = useStaticLayer({ current: () => {} }, () => false);
    assert.doesNotThrow(() => layer.play.reset());
});
