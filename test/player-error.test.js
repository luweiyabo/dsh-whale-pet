import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayer } from '../src/client/player.js';

const fakeReact = {
    useState: (value) => [value, () => {}],
    useEffect: () => {},
    useRef: (value) => ({ current: value }),
    useCallback: (fn) => fn,
};

const { useVideoLayer } = createPlayer({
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

function fakeVideo() {
    const listeners = {};
    return {
        dataset: {},
        classList: {
            set: new Set(),
            add(c) {
                this.set.add(c);
            },
            remove(c) {
                this.set.delete(c);
            },
            contains(c) {
                return this.set.has(c);
            },
        },
        style: {},
        src: '',
        loop: false,
        playbackRate: 1,
        muted: false,
        autoplay: false,
        playsInline: false,
        readyState: 0,
        duration: 10,
        currentTime: 0,
        paused: true,
        load() {},
        play() {
            return Promise.resolve();
        },
        pause() {},
        addEventListener(type, fn) {
            (listeners[type] ||= []).push(fn);
        },
        removeEventListener(type, fn) {
            listeners[type] = (listeners[type] || []).filter((item) => item !== fn);
        },
        fire(type) {
            for (const fn of (listeners[type] || []).slice()) fn();
        },
    };
}

test('移动动画加载失败：把失败动画 id 传给 ended 回调，并清理就绪监听', () => {
    const a = fakeVideo();
    const b = fakeVideo();
    const ended = [];
    const play = useVideoLayer({ current: a }, { current: b }, { current: (anim) => ended.push(anim) });
    let ready = 0;
    play('move_anim', true, () => {
        ready += 1;
    });
    // front=0 时目标层是 B
    b.fire('error');
    assert.deepEqual(ended, ['move_anim'], 'error 必须把失败的动画 id 交给调用方以便回滚移动计划');
    assert.equal(ready, 0);
    // error 后 ready 监听已移除：迟到的 loadeddata 不能再触发 onReady/startDrive
    b.fire('loadeddata');
    assert.equal(ready, 0, '失败动画不能再次触发 onReady');
});

test('加载成功仍正常触发 onReady 并清空失败标记', () => {
    const a = fakeVideo();
    const b = fakeVideo();
    const failedAnims = new Map([['idle_anim', Date.now()]]);
    const player = createPlayer({
        react: fakeReact,
        animUrl: (id) => '/whale-pet/' + id + '.webm',
        IDLE: 'breathing',
        FLING: 'turn_into_ball',
        FLING_START_SEC: 2,
        FLING_FORM_START_SEC: 0.8,
        FLING_STANDUP_SEC: 5.5,
        FLING_FORM_RATE: 2,
        failedAnims,
        MOVE_FALLBACK_DURATION: 10,
        STATIC_ONCE_SEC: 3.2,
    });
    const play = player.useVideoLayer({ current: a }, { current: b }, { current: () => {} });
    let ready = 0;
    play('idle_anim', true, () => {
        ready += 1;
    });
    b.fire('loadeddata');
    assert.equal(ready, 1);
    assert.equal(failedAnims.has('idle_anim'), false);
});
