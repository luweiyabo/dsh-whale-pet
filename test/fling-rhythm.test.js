import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

globalThis.window = {
    innerWidth: 1200,
    innerHeight: 900,
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
};

const {
    FLING,
    FLING_FORM_START_SEC,
    FLING_START_SEC,
    FLING_STANDUP_SEC,
    FLING_FORM_RATE,
    FLING_SPIN_RATE_MIN,
    FLING_SPIN_RATE_MAX,
    FLING_SPIN_SPEED_REF,
    estimateVelocity,
    flingSpinRate,
} = await import('../src/client/motion.js');
const { createPlayer } = await import('../src/client/player.js');
const { useMotionRuntime } = await import('../src/client/motion-runtime.js');

test('变成球阶段时间轴：蹲下变球 → 旋转 → 起立恢复', () => {
    assert.equal(FLING, 'turn_into_ball');
    assert.ok(FLING_FORM_START_SEC > 0 && FLING_FORM_START_SEC < FLING_START_SEC);
    assert.equal(FLING_START_SEC, 2);
    assert.ok(FLING_STANDUP_SEC > FLING_START_SEC);
    assert.equal(FLING_STANDUP_SEC, 5.5);
    assert.ok(FLING_FORM_RATE > 1, '变球段应加速，滑行初期即可成球');
    assert.ok(FLING_SPIN_RATE_MIN > 0 && FLING_SPIN_RATE_MIN < 1);
    assert.ok(FLING_SPIN_RATE_MAX > 1);
});

test('旋转倍速随物理速度衰减并被钳制在安全范围', () => {
    assert.equal(flingSpinRate(0), FLING_SPIN_RATE_MIN);
    assert.equal(flingSpinRate(-5), FLING_SPIN_RATE_MIN);
    assert.equal(flingSpinRate(NaN), FLING_SPIN_RATE_MIN);
    assert.ok(Math.abs(flingSpinRate(FLING_SPIN_SPEED_REF) - 1) < 1e-9);
    assert.equal(flingSpinRate(1e9), FLING_SPIN_RATE_MAX);
    const speeds = [0.05, 0.2, 0.4, 0.8, 1.2, 3];
    for (let i = 1; i < speeds.length; i += 1) {
        assert.ok(flingSpinRate(speeds[i]) >= flingSpinRate(speeds[i - 1]), '速度越快旋转不能更慢');
    }
});

function fakeReact() {
    return {
        useRef: (v) => ({ current: v }),
        useEffect: () => {},
        useCallback: (fn) => fn,
        useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
    };
}

function fakeVideo(name) {
    const listeners = new Map();
    const classes = new Set();
    return {
        name,
        dataset: {},
        style: {},
        src: '',
        readyState: 0,
        duration: 10.04,
        currentTime: 0,
        loop: false,
        playbackRate: 1,
        muted: false,
        autoplay: false,
        playsInline: false,
        onloadedmetadata: null,
        ontimeupdate: null,
        onended: undefined,
        paused: true,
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
        fire(type) {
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

function makePlayerLayer() {
    const videoA = fakeVideo('A');
    const videoB = fakeVideo('B');
    const endedRef = { current: () => {} };
    const flingControlRef = { current: null };
    const flingSettledRef = { current: false };
    const { useVideoLayer } = createPlayer({
        react: fakeReact(),
        animUrl: (id) => '/whale-pet/' + id + '.webm',
        IDLE: 'breathing',
        FLING,
        FLING_START_SEC,
        FLING_FORM_START_SEC,
        FLING_STANDUP_SEC,
        FLING_FORM_RATE,
        failedAnims: new Map(),
        MOVE_FALLBACK_DURATION: 10,
        STATIC_ONCE_SEC: 3.2,
    });
    const play = useVideoLayer(
        { current: videoA },
        { current: videoB },
        endedRef,
        flingControlRef,
        flingSettledRef
    );
    return { play, videoA, videoB, flingControlRef, flingSettledRef };
}

test('变球视频从蹲下变球段起播，2 倍速成型后交回 1x 旋转', () => {
    const { play, videoB, flingControlRef } = makePlayerLayer();
    play(FLING, true);
    assert.equal(videoB.dataset.anim, FLING);
    assert.equal(videoB.loop, false);
    assert.equal(flingControlRef.current, null, '加载就绪前不暴露控制器');
    assert.equal(typeof videoB.onloadedmetadata, 'function');
    videoB.onloadedmetadata();
    assert.equal(videoB.currentTime, FLING_FORM_START_SEC, 'seek 到蹲下变球段起点');
    assert.equal(videoB.playbackRate, FLING_FORM_RATE, '变球阶段加速');
    videoB.fire('seeked'); // FLING 就绪事件
    assert.equal(videoB.playCalls, 1, '就绪后开始播放');
    assert.ok(flingControlRef.current, '就绪后登记阶段控制器');

    // 成型进入旋转段：运行时尚未接管时，timeupdate 把倍速交回 1x
    videoB.currentTime = FLING_START_SEC;
    videoB.ontimeupdate();
    assert.equal(videoB.playbackRate, 1);

    // 运行时按物理速度调整旋转倍速
    flingControlRef.current.setRate(0.65);
    assert.equal(videoB.playbackRate, 0.65);
    videoB.ontimeupdate();
    assert.equal(videoB.playbackRate, 0.65, 'timeupdate 不能覆盖运行时的旋转倍速');
});

test('球停稳时 standUp 跳到起立恢复段并恢复 1x，切换动画会清空控制器', () => {
    const { play, videoA, videoB, flingControlRef } = makePlayerLayer();
    play(FLING, true);
    videoB.onloadedmetadata();
    videoB.fire('seeked');
    const ctrl = flingControlRef.current;
    ctrl.setRate(0.5);
    videoB.currentTime = 3.4;
    ctrl.standUp();
    assert.equal(videoB.currentTime, FLING_STANDUP_SEC, '落定后直接进入起立恢复段');
    assert.equal(videoB.playbackRate, 1);
    assert.equal(videoB.ontimeupdate, null, '恢复段不再由变球阶段回调改倍速');

    // 已经进入恢复段时再次 standUp 不应回跳
    videoB.currentTime = 6.6;
    ctrl.standUp();
    assert.equal(videoB.currentTime, 6.6);

    // 切换到其他动画：控制器失效，避免惯性操作旧视频层
    play('coding', false);
    videoA.fire('loadeddata');
    assert.equal(flingControlRef.current, null);
});

test('物理落定早于变球视频加载：就绪后直接定位到起立恢复段', () => {
    const { play, videoB, flingControlRef, flingSettledRef } = makePlayerLayer();
    flingSettledRef.current = true;
    play(FLING, true);
    videoB.onloadedmetadata();
    assert.equal(videoB.currentTime, FLING_STANDUP_SEC, '不再从蹲下变球段起播');
    assert.equal(videoB.playbackRate, 1, '直接以 1x 起立恢复');
    videoB.fire('seeked');
    assert.ok(flingControlRef.current);
    assert.equal(videoB.currentTime, FLING_STANDUP_SEC);
    assert.equal(videoB.playbackRate, 1);
    assert.equal(videoB.ontimeupdate, null, '恢复段不再由变球阶段回调改倍速');
});

test('落定发生在 metadata 定位之后、seeked 就绪之前：就绪回调仍会跳到起立段', () => {
    const { play, videoB, flingSettledRef } = makePlayerLayer();
    play(FLING, true);
    videoB.onloadedmetadata();
    assert.equal(videoB.currentTime, FLING_FORM_START_SEC);
    assert.equal(videoB.playbackRate, FLING_FORM_RATE);
    flingSettledRef.current = true;
    videoB.fire('seeked');
    assert.equal(videoB.currentTime, FLING_STANDUP_SEC);
    assert.equal(videoB.playbackRate, 1);
    assert.equal(videoB.ontimeupdate, null);
});

test('甩动后停住超过 120ms 再松手不触发惯性甩出', () => {
    const samples = [
        { t: 1000, x: 0 },
        { t: 1050, x: 200 },
    ];
    assert.ok(estimateVelocity(samples, 1050), '窗口内应算出速度');
    assert.equal(estimateVelocity(samples, 2000), null, '松手时刻距最后采样超过 120ms 应视为静止');
    const here = fileURLToPath(new URL('.', import.meta.url));
    const src = readFileSync(`${here}/../src/client/interactions.js`, 'utf8');
    assert.match(
        src,
        /estimateVelocity\(dragSamplesRef\.current,\s*performance\.now\(\)\)/,
        'pointerup 必须传入松手时刻，否则停顿时间会被忽略'
    );
});

function makeRuntime(overrides) {
    const refs = {
        moveRef: { current: null },
        pendingMoveRef: { current: null },
        moveTokenRef: { current: 0 },
        animRef: { current: FLING },
        cfgRef: { current: null },
        hideRef: { current: { active: false, edge: null } },
        intentRef: { current: 'IDLE' },
        facingRef: { current: 'right' },
        customPosRef: { current: { rx: 0.5, ry: 0.5 } },
        livePosRef: { current: null },
        rootRef: { current: { style: {} } },
        pointerRef: { current: { x: -1, y: -1 } },
        inertiaRef: { current: { active: false, token: 0, raf: null, cx: 0, cy: 0 } },
        greetAfterMoveRef: { current: false },
        fxRef: { current: null },
        flingControlRef: { current: null },
        flingSettledRef: { current: false },
    };
    const calls = {
        playNext: [],
        positions: [],
        sliding: [],
        settle: 0,
        coast: 0,
        bounce: [],
        rates: [],
        standUps: 0,
    };
    const deps = {
        react: fakeReact(),
        ...refs,
        BOUNCE_MIN_SPEED: 0.12,
        BOUNCE_RESTITUTION: 0.78,
        BOUNCE_SQUASH_MIN: 0.35,
        BOUNCE_TANGENTIAL: 0.97,
        CLICK_MOVE_MIN_PX: 40,
        FLING,
        FLING_START_SEC,
        FLING_STANDUP_SEC,
        FOLLOW_MIN_PX: 120,
        FOLLOW_STOP_PX: 40,
        GROUND_FRICTION_TAU: 1800,
        IDLE: 'breathing',
        INERTIA_STOP_SPEED: 0.015,
        INERTIA_TAU: 700,
        INTENT: { IDLE: 'IDLE', WORKING: 'WORKING' },
        MOVES: [],
        MOVE_FALLBACK_DURATION: 10,
        MOVE_LEAD_SEC: 2,
        MOVE_MARGIN: 20,
        MOVE_MAX_PX: 300,
        MOVE_MIN_PX: 100,
        MOVE_TAIL_SEC: 2,
        RUN_ANIM: 'target_point_run',
        RUN_DISTANCE_PX: 400,
        TURN: 'looking_around',
        WALK_ANIM: 'floating_steps',
        charCenterOffsetY: 0,
        characterCollisionBounds: () => ({ minX: -10000, maxX: 10000, minY: -10000, maxY: 10000 }),
        corner: 'bottom-right',
        flingSpinRate,
        fxBounce: (axis) => calls.bounce.push(axis),
        fxCoast: () => {
            calls.coast += 1;
        },
        fxSettle: () => {
            calls.settle += 1;
        },
        halfH: 60,
        halfW: 100,
        pickFrom: () => null,
        playNext: (anim, once) => calls.playNext.push({ anim, once }),
        randomInt: () => 150,
        setCustomPos: (pos) => calls.positions.push(pos),
        setFacing: () => {},
        setHide: () => {},
        setPeek: () => {},
        setSelected: () => {},
        setSliding: (v) => calls.sliding.push(v),
        size: 462,
        ...(overrides || {}),
    };
    const rt = useMotionRuntime(deps);
    return { rt, refs, calls };
}

function installRaf() {
    const frames = [];
    let clock = 1000;
    const prevRaf = globalThis.requestAnimationFrame;
    const prevCancel = globalThis.cancelAnimationFrame;
    const prevPerf = globalThis.performance;
    globalThis.requestAnimationFrame = (fn) => {
        frames.push(fn);
        return frames.length;
    };
    globalThis.cancelAnimationFrame = () => {};
    globalThis.performance = { now: () => clock };
    const nextFrame = () => {
        clock += 16;
        const fn = frames.shift();
        assert.ok(fn, '滑行 rAF 不应中断');
        fn();
    };
    const restore = () => {
        if (prevRaf === undefined) delete globalThis.requestAnimationFrame;
        else globalThis.requestAnimationFrame = prevRaf;
        if (prevCancel === undefined) delete globalThis.cancelAnimationFrame;
        else globalThis.cancelAnimationFrame = prevCancel;
        globalThis.performance = prevPerf;
    };
    return { frames, nextFrame, restore };
}

test('旋转倍速随球速衰减，物理停稳时切到起立恢复段且不回待机', () => {
    const { rt, refs, calls } = makeRuntime();
    const ctrl = {
        t: 1.2, // 还在蹲下变球段
        standUps: 0,
        time() {
            return this.t;
        },
        setRate(rate) {
            calls.rates.push(rate);
        },
        standUp() {
            this.standUps += 1;
            this.t = FLING_STANDUP_SEC;
        },
    };
    refs.flingControlRef.current = ctrl;
    const raf = installRaf();
    try {
        rt.startInertia(1.2, 0, 600, 450);
        raf.nextFrame();
        raf.nextFrame();
        assert.equal(calls.rates.length, 0, '变球成型前不能覆盖 2x 成型倍速');
        assert.equal(ctrl.standUps, 0);

        // 进入旋转段：倍速随物理速度记录并逐渐变慢
        ctrl.t = FLING_START_SEC + 0.1;
        raf.nextFrame();
        raf.nextFrame();
        raf.nextFrame();
        assert.ok(calls.rates.length >= 3, '旋转段每帧应按速度更新倍速');
        assert.ok(calls.rates[calls.rates.length - 1] < calls.rates[0], '球速衰减时旋转也应逐渐变慢');

        // 跑完剩余帧：速度衰减到停稳阈值 → 落定并起立
        let guard = 0;
        while (raf.frames.length && guard < 3000) {
            raf.nextFrame();
            guard += 1;
        }
        assert.ok(guard < 3000);
        assert.equal(ctrl.standUps, 1, '落定时应切到起立恢复段');
        assert.equal(calls.settle, 1);
        assert.deepEqual(calls.sliding, [false]);
        assert.equal(refs.inertiaRef.current.active, false);
        assert.equal(calls.positions.length, 1);
        assert.equal(calls.playNext.length, 0, '变球视频未播完时保持，由 ended 回待机');
    } finally {
        raf.restore();
    }
});

test('旋转段播完但球还在动：按旋转结束落定并进入起立段', () => {
    const { rt, refs, calls } = makeRuntime({
        characterCollisionBounds: () => ({ minX: -10000, maxX: 10000, minY: -10000, maxY: 10000 }),
    });
    const ctrl = {
        t: FLING_STANDUP_SEC + 0.01,
        standUps: 0,
        time() {
            return this.t;
        },
        setRate() {},
        standUp() {
            this.standUps += 1;
        },
    };
    refs.flingControlRef.current = ctrl;
    const raf = installRaf();
    try {
        rt.startInertia(5, 0, 500, 400);
        raf.nextFrame();
        assert.equal(ctrl.standUps, 1, '旋转结束即落定并起立，不能起立后继续滑行');
        assert.equal(calls.settle, 1);
        assert.equal(refs.inertiaRef.current.active, false);
        assert.equal(raf.frames.length, 0, '落定后不应再排队滑行帧');
        assert.equal(calls.positions.length, 1);
        assert.equal(calls.playNext.length, 0);
    } finally {
        raf.restore();
    }
});

test('无阶段控制器（静态帧降级）保持原落定逻辑', () => {
    const { rt, refs, calls } = makeRuntime({ animRef: { current: 'coding' } });
    const raf = installRaf();
    try {
        rt.startInertia(0.001, 0, 500, 400);
        raf.nextFrame();
        assert.equal(calls.settle, 1);
        assert.equal(calls.playNext.length, 1);
        assert.deepEqual(calls.playNext[0], { anim: 'breathing', once: false });
        assert.equal(refs.inertiaRef.current.active, false);
    } finally {
        raf.restore();
    }
});

test('控制器尚未就绪就落定：记录落定状态，视频晚到后可直接起立', () => {
    const { rt, refs, calls } = makeRuntime();
    refs.flingSettledRef.current = true; // 脏状态：新一次甩出必须重置
    const raf = installRaf();
    try {
        rt.startInertia(0.001, 0, 500, 400);
        assert.equal(refs.flingSettledRef.current, false, '新甩出开始应清除上次落定状态');
        raf.nextFrame();
        assert.equal(calls.settle, 1);
        assert.equal(refs.flingSettledRef.current, true, 'controller 缺失时也要记录落定');
        assert.equal(calls.playNext.length, 0, '等待变球视频就绪后再处理');
    } finally {
        raf.restore();
    }
});

test('装配：变球控制器同时传入播放器与惯性运行时', () => {
    const here = fileURLToPath(new URL('.', import.meta.url));
    const src = readFileSync(`${here}/../src/client/whale-pet.js`, 'utf8');
    assert.match(
        src,
        /useVideoLayer\(\s*videoARef,\s*videoBRef,\s*endedRef,\s*flingControlRef,\s*flingSettledRef\s*\)/
    );
    const motionAt = src.indexOf('var motionRuntime = useMotionRuntime({');
    assert.ok(motionAt >= 0);
    const deps = src.slice(motionAt, src.indexOf('});', motionAt));
    for (const name of ['flingControlRef', 'flingSpinRate', 'FLING_START_SEC', 'FLING_STANDUP_SEC']) {
        assert.ok(new RegExp('\\b' + name + '\\b').test(deps), `motionRuntime deps 缺少 ${name}`);
    }
});
