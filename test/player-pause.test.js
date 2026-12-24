import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayer, pauseVideoLayers, resumeVideoLayers } from '../src/client/player.js';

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
        ended: false,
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
        FLING_FORM_START_SEC: 0.8,
        FLING_STANDUP_SEC: 5.5,
        FLING_FORM_RATE: 2,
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
        assert.equal(videoB.dataset.wpPaused, '1', '后台就绪的层必须保留暂停标记');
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

test('隐藏期间就绪的新动画保留暂停标记，回前台能续播', () => {
    const prevDoc = globalThis.document;
    globalThis.document = { hidden: false };
    try {
        const { play, videoA, videoB } = makeLayer();
        play('idle', true);
        videoB.emit('loadeddata'); // B 成为前景并播放
        assert.equal(videoB.playCalls, 1);

        // 切后台：两路都标记（包括当时已暂停的缓冲层 A）
        globalThis.document.hidden = true;
        pauseVideoLayers([videoA, videoB]);
        assert.equal(videoA.dataset.wpPaused, '1');
        assert.equal(videoB.dataset.wpPaused, '1');

        // 后台期间来了新动画：目标是非前景的 A；就绪后保持暂停并保留标记
        play('coding', false);
        videoA.emit('loadeddata');
        assert.equal(videoA.classList.contains('is-front'), true);
        assert.equal(videoA.paused, true);
        assert.equal(videoA.playCalls, 0);
        assert.equal(videoA.dataset.wpPaused, '1', '后台就绪的层必须保留暂停标记');

        // 回前台：只续播前景 A，非前景不重播
        globalThis.document.hidden = false;
        resumeVideoLayers([videoA, videoB]);
        assert.equal(videoA.playCalls, 1, '前台应续播');
        assert.equal(videoA.paused, false);
        assert.equal(videoA.dataset.wpPaused, undefined);
        assert.equal(videoB.dataset.wpPaused, undefined);
    } finally {
        if (prevDoc === undefined) delete globalThis.document;
        else globalThis.document = prevDoc;
    }
});

test('拖出屏幕（hide.active）期间新动画也不在后台解码', () => {
    const prevDoc = globalThis.document;
    globalThis.document = { hidden: false };
    try {
        const { play, videoA, videoB } = makeLayer();
        play('idle', true);
        videoB.emit('loadeddata');
        pauseVideoLayers([videoA, videoB]); // 模拟 hide.active=true

        play('coding', false);
        videoA.emit('loadeddata');
        assert.equal(videoA.paused, true, '带标记的层就绪后必须保持暂停');
        assert.equal(videoA.playCalls, 0);

        resumeVideoLayers([videoA, videoB]);
        assert.equal(videoA.playCalls, 1);
    } finally {
        if (prevDoc === undefined) delete globalThis.document;
        else globalThis.document = prevDoc;
    }
});
