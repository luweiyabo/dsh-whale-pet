import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayer } from '../src/client/player.js';

// 回归（后台暂停被后续动画绕过）：
// whale-pet 里那个 effect 只在 [docVisible, isLeader, hide.active] 翻转时暂停一次。
// 之后任何动画就绪都会走 player.js 的就绪回调，旧实现无条件 el.play()，
// 于是"切后台/拖出屏幕后再来一条通知或意图动作"会把暂停悄悄解除，
// 后台继续解码（正是该 effect 要避免的 CPU/GPU 占用），wpPaused 标记也留在旧层上。
//
// 断言：document.hidden 或元素带 wpPaused 标记时，就绪回调必须保持暂停。

function fakeReact() {
    let state;
    return {
        useRef: (v) => ({ current: v }),
        useState: (v) => {
            if (state === undefined) state = v;
            return [
                state,
                (n) => {
                    state = typeof n === 'function' ? n(state) : n;
                },
            ];
        },
        useCallback: (fn) => fn,
        useEffect: () => {},
    };
}

/** 最小 fake video：记录 play/pause 调用 */
function fakeVideo(name) {
    const listeners = new Map();
    const classes = new Set();
    return {
        name,
        dataset: {},
        style: {},
        readyState: 2,
        duration: 10,
        currentTime: 0,
        loop: false,
        muted: true,
        autoplay: false,
        playsInline: false,
        onloadedmetadata: null,
        ontimeupdate: null,
        onended: undefined,
        paused: false,
        playCalls: 0,
        pauseCalls: 0,
        classList: {
            add: (c) => classes.add(c),
            remove: (c) => classes.delete(c),
            contains: (c) => classes.has(c),
        },
        addEventListener(type, fn) {
            if (!listeners.has(type)) listeners.set(type, new Set());
            listeners.get(type).add(fn);
        },
        removeEventListener(type, fn) {
            listeners.get(type)?.delete(fn);
        },
        emit(type) {
            for (const fn of [...(listeners.get(type) ?? [])]) fn();
        },
        load() {},
        play() {
            this.playCalls += 1;
            this.paused = false;
            return Promise.resolve();
        },
        pause() {
            this.pauseCalls += 1;
            this.paused = true;
        },
    };
}

function makeLayer() {
    const videoA = fakeVideo('A');
    const videoB = fakeVideo('B');
    const react = fakeReact();
    const endedRef = { current: () => {} };
    const { useVideoLayer } = createPlayer({
        react,
        animUrl: (id) => '/x/' + id + '.webm',
        IDLE: 'breathing',
        FLING: 'turn_into_ball',
        FLING_START_SEC: 2,
        failedAnims: new Map(),
        MOVE_FALLBACK_DURATION: 10,
        STATIC_ONCE_SEC: 3.2,
    });
    const refA = { current: videoA };
    const refB = { current: videoB };
    const play = useVideoLayer(refA, refB, endedRef);
    return { play, videoA, videoB, refA, refB };
}

test('document.hidden 时新动画就绪不续播', (t) => {
    const prevDoc = globalThis.document;
    globalThis.document = { hidden: true };
    try {
        const { play, videoA, videoB } = makeLayer();
        play('coding', false);
        // 两个视频都可能成为目标层，触发 ready
        videoA.emit('loadeddata');
        videoB.emit('loadeddata');
        const totalPlay = videoA.playCalls + videoB.playCalls;
        assert.equal(totalPlay, 0, '后台标签页下不应调用 play()');
    } finally {
        if (prevDoc === undefined) delete globalThis.document;
        else globalThis.document = prevDoc;
    }
});

test('元素带 wpPaused 标记时（拖出屏幕）不续播', () => {
    const { play, videoA, videoB } = makeLayer();
    videoA.dataset.wpPaused = '1';
    videoB.dataset.wpPaused = '1';
    play('coding', false);
    videoA.emit('loadeddata');
    videoB.emit('loadeddata');
    assert.equal(videoA.playCalls + videoB.playCalls, 0, '隐藏状态不应续播');
});

test('前台正常时就绪仍要播放（修复不能误伤）', () => {
    const prevDoc = globalThis.document;
    globalThis.document = { hidden: false };
    try {
        const { play, videoA, videoB } = makeLayer();
        play('coding', false);
        videoA.emit('loadeddata');
        videoB.emit('loadeddata');
        assert.equal(videoA.playCalls + videoB.playCalls, 1, '前台应当播放且只播一次');
    } finally {
        if (prevDoc === undefined) delete globalThis.document;
        else globalThis.document = prevDoc;
    }
});
