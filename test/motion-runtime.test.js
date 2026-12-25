import test from 'node:test';
import assert from 'node:assert/strict';

// 回归（0.2.1 已发布的真实缺陷）：
// tryPlanMove() 在挑不出移动动画（pickFrom 返回 null：移动池里的 id 全部悬空、
// 或全部处于失败冷却）时 return false，但此前已经写入了 pendingMoveRef。
// 计划留在那里没人清理，之后每次 tryPlanMove() 都在 pendingMoveRef.current
// 判定处直接 return true，而 behavior-chain 拿到 true 就什么都不播 ——
// 宠物永久停在最后一帧，直到用户手动点击/拖拽（stopDrive 才清）。
//
// 断言：计划失败后必须不留悬挂状态；再次调用还能重新计划；成功路径不受影响。

// 模块直接读 window.innerWidth/innerHeight，先装桩再 import。
globalThis.window = {
    innerWidth: 1200,
    innerHeight: 900,
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
};

const { useMotionRuntime } = await import('../src/client/motion-runtime.js');

function fakeReact() {
    return {
        useRef: (v) => ({ current: v }),
        useEffect: () => {},
        useCallback: (fn) => fn,
        useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
    };
}

function makeRuntime({ moves, pickResult, overrides }) {
    const refs = {
        moveRef: { current: null },
        pendingMoveRef: { current: null },
        moveTokenRef: { current: 0 },
        animRef: { current: null },
        cfgRef: { current: null },
        hideRef: { current: { active: false, edge: null } },
        intentRef: { current: 'IDLE' },
        facingRef: { current: 'right' },
        // 必须放在屏幕中央：贴边时 tryPlanMove 会在写入计划之前就因空间不足 return false
        customPosRef: { current: { rx: 0.5, ry: 0.5 } },
        livePosRef: { current: null },
        rootRef: { current: null },
        pointerRef: { current: { x: -1, y: -1 } },
        inertiaRef: { current: { active: false, token: 0, raf: null, cx: 0, cy: 0 } },
        greetAfterMoveRef: { current: false },
        fxRef: { current: null },
    };
    const calls = { playNext: [], positions: [] };
    const deps = {
        react: fakeReact(),
        ...refs,
        BOUNCE_MIN_SPEED: 100,
        BOUNCE_RESTITUTION: 0.5,
        BOUNCE_SQUASH_MIN: 0.35,
        BOUNCE_TANGENTIAL: 0.8,
        CLICK_MOVE_MIN_PX: 40,
        FLING: 'turn_into_ball',
        FLING_START_SEC: 2,
        FLING_STANDUP_SEC: 5.5,
        FOLLOW_MIN_PX: 120,
        FOLLOW_STOP_PX: 40,
        GROUND_FRICTION_TAU: 0.6,
        IDLE: 'breathing',
        INERTIA_STOP_SPEED: 0.02,
        INERTIA_TAU: 0.25,
        INTENT: { IDLE: 'IDLE', WORKING: 'WORKING' },
        MOVES: moves,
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
        characterCollisionBounds: () => ({ halfW: 100, halfH: 60 }),
        corner: 'bottom-right',
        flingControlRef: { current: null },
        flingSettledRef: { current: false },
        flingSpinRate: (speed) => Math.min(1.5, Math.max(0.4, speed / 0.8)),
        fxBounce: () => {},
        fxCoast: () => {},
        fxSettle: () => {},
        halfH: 60,
        halfW: 100,
        pickFrom: () => pickResult,
        playNext: (anim, once) => calls.playNext.push({ anim, once }),
        randomInt: () => 150,
        setCustomPos: (pos) => calls.positions.push(pos),
        setFacing: () => {},
        setHide: () => {},
        setPeek: () => {},
        setSelected: () => {},
        setSliding: () => {},
        size: 462,
        ...(overrides || {}),
    };
    const rt = useMotionRuntime(deps);
    return { rt, refs, calls };
}

test('移动池全悬空（pickFrom 返回 null）时不留下悬挂计划', () => {
    const { rt, refs, calls } = makeRuntime({ moves: ['ghost_move'], pickResult: null });

    const planned = rt.tryPlanMove();

    assert.equal(planned, false, '挑不出动画时必须返回 false');
    assert.equal(calls.playNext.length, 0, '不该播放任何动画');
    assert.equal(
        refs.pendingMoveRef.current,
        null,
        '失败路径必须回滚 pendingMoveRef，否则后续 tryPlanMove 会永远返回 true'
    );
});

test('失败一次后仍能重新规划（不会被悬挂计划永久冻结）', () => {
    const { rt, refs, calls } = makeRuntime({ moves: ['ghost_move'], pickResult: null });

    assert.equal(rt.tryPlanMove(), false);
    const second = rt.tryPlanMove();
    assert.equal(second, false, '仍无可用动画，应继续返回 false 而不是 true');
    assert.equal(calls.playNext.length, 0);
    assert.equal(refs.pendingMoveRef.current, null);
});

test('成功规划时保留计划并播放移动动画（修复不能误伤正常路径）', () => {
    const { rt, refs, calls } = makeRuntime({
        moves: ['floating_steps'],
        pickResult: 'floating_steps',
    });

    const planned = rt.tryPlanMove();

    assert.equal(planned, true);
    assert.equal(calls.playNext.length, 1, '应当播放选中的移动动画');
    assert.equal(calls.playNext[0].anim, 'floating_steps');
    assert.equal(calls.playNext[0].once, true);
    assert.ok(refs.pendingMoveRef.current, '成功路径必须保留计划（位置驱动要靠它）');
    assert.equal(refs.pendingMoveRef.current.anim, 'floating_steps', '计划必须绑定目标动画 id');
});

test('移动动画失败后回滚计划，行为链可以重新规划并播放', () => {
    const { rt, refs, calls } = makeRuntime({
        moves: ['floating_steps'],
        pickResult: 'floating_steps',
    });
    assert.equal(rt.tryPlanMove(), true);
    assert.ok(refs.pendingMoveRef.current);
    // 模拟 player 的 error 回调：ended 收到失败动画 id → cancelPendingMoveFor
    rt.cancelPendingMoveFor('floating_steps');
    assert.equal(refs.pendingMoveRef.current, null);
    // 再次规划必须真正播放新动画，而不是因悬挂计划直接 return true
    assert.equal(rt.tryPlanMove(), true);
    assert.equal(calls.playNext.length, 2, '回滚后应重新播放移动动画');
    assert.equal(refs.pendingMoveRef.current.anim, 'floating_steps');
    // 不匹配的动画 id 不应误清计划
    rt.cancelPendingMoveFor('other_anim');
    assert.ok(refs.pendingMoveRef.current);
});

test('仅目标动画就绪才启动位移；其他动画就绪会回滚计划（不滑步）', () => {
    const { rt, refs } = makeRuntime({
        moves: ['floating_steps'],
        pickResult: 'floating_steps',
    });
    const frames = [];
    const prevRaf = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = (fn) => {
        frames.push(fn);
        return frames.length;
    };
    try {
        assert.equal(rt.tryPlanMove(), true);
        // 待机动画先就绪：不能拿待机动画的时长驱动位移
        rt.startDriveFor({ duration: 10, currentTime: 0 }, 'breathing');
        assert.equal(refs.pendingMoveRef.current, null, '动画不匹配必须回滚计划');
        assert.equal(refs.moveRef.current, null, '不应启动位移驱动');
        assert.equal(frames.length, 0);

        assert.equal(rt.tryPlanMove(), true);
        rt.startDriveFor({ duration: 10, currentTime: 0 }, 'floating_steps');
        assert.equal(refs.pendingMoveRef.current, null);
        assert.notEqual(refs.moveRef.current, null, '目标动画就绪应启动位移驱动');
        assert.equal(frames.length, 1);
    } finally {
        if (prevRaf === undefined) delete globalThis.requestAnimationFrame;
        else globalThis.requestAnimationFrame = prevRaf;
    }
});

test('松手惯性撞边反弹：法向速度反转衰减、播放挤压反馈，滑行结束落定', () => {
    const fx = { bounce: [], coast: 0, settle: 0 };
    const sliding = [];
    const { rt, refs, calls } = makeRuntime({
        moves: [],
        pickResult: null,
        overrides: {
            // 真实运动参数（与 motion.js 一致），避免测试桩把阈值设成永不反弹
            BOUNCE_MIN_SPEED: 0.12,
            BOUNCE_RESTITUTION: 0.78,
            BOUNCE_SQUASH_MIN: 0.35,
            BOUNCE_TANGENTIAL: 0.97,
            GROUND_FRICTION_TAU: 1800,
            INERTIA_STOP_SPEED: 0.015,
            INERTIA_TAU: 700,
            characterCollisionBounds: () => ({ minX: 100, maxX: 1000, minY: 60, maxY: 800 }),
            fxBounce: (axis) => fx.bounce.push(axis),
            fxCoast: () => {
                fx.coast += 1;
            },
            fxSettle: () => {
                fx.settle += 1;
            },
            setSliding: (v) => sliding.push(v),
        },
    });
    const rootEl = { style: {} };
    refs.rootRef.current = rootEl;
    refs.animRef.current = 'turn_into_ball';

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
        assert.ok(fn, '滑行 rAF 不应中断（回调抛错会导致帧队列断掉）');
        fn();
    };
    try {
        // 从靠近右下角的位置向右下高速甩出：首帧仍在内侧，第二帧同时撞右/下边
        rt.startInertia(2, 2, 950, 760);
        nextFrame();
        nextFrame();
        assert.deepEqual(fx.bounce, ['x', 'y'], '撞右边与下边都应触发对应轴向的挤压反馈');
        assert.equal(rootEl.style.left, 1000 - 100 + 'px', '撞右边后钳制到右边界');
        assert.equal(rootEl.style.top, 800 - 60 + 'px', '撞下边后钳制到下边界');
        assert.ok(fx.coast >= 2, '滑行每帧都应更新沿速度方向的拉伸形变');

        nextFrame();
        assert.ok(parseFloat(rootEl.style.left) < 900, '法向速度反转后应离开右边界');
        assert.ok(parseFloat(rootEl.style.top) < 740, '法向速度反转后应离开下边界');

        let guard = 0;
        while (frames.length && guard < 2000) {
            nextFrame();
            guard += 1;
        }
        assert.ok(guard < 2000, '滑行应随阻尼衰减自然停止');
        assert.equal(fx.settle, 1, '滑行结束应播放落定回弹');
        assert.deepEqual(sliding, [false], '滑行结束清除 sliding');
        assert.equal(refs.inertiaRef.current.active, false);
        assert.equal(refs.inertiaRef.current.raf, null);
        assert.equal(calls.positions.length, 1, '滑行结束提交当前位置');
        const pos = refs.inertiaRef.current;
        assert.ok(pos.cx >= 100 && pos.cx <= 1000, '落定后中心仍在碰撞边界内');
        assert.ok(pos.cy >= 60 && pos.cy <= 800, '落定后中心仍在碰撞边界内');
        assert.equal(calls.playNext.length, 0, '变球视频未播完时不应切回待机');
    } finally {
        if (prevRaf === undefined) delete globalThis.requestAnimationFrame;
        else globalThis.requestAnimationFrame = prevRaf;
        if (prevCancel === undefined) delete globalThis.cancelAnimationFrame;
        else globalThis.cancelAnimationFrame = prevCancel;
        globalThis.performance = prevPerf;
    }
});

test('视频缓冲卡住（currentTime 不变且 paused=false）也会在约 20 帧后收尾', () => {
    const { rt, refs, calls } = makeRuntime({
        moves: ['floating_steps'],
        pickResult: 'floating_steps',
    });
    const frames = [];
    const prevRaf = globalThis.requestAnimationFrame;
    const prevCancel = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = (fn) => {
        frames.push(fn);
        return frames.length;
    };
    globalThis.cancelAnimationFrame = () => {};
    try {
        assert.equal(rt.tryPlanMove(), true);
        const el = { duration: 10, currentTime: 1, paused: false, readyState: 1 };
        rt.startDrive(el);
        assert.notEqual(refs.moveRef.current, null);
        for (let i = 0; i < 25; i += 1) {
            const next = frames.shift();
            if (!next) break;
            next();
        }
        assert.equal(refs.moveRef.current, null, '卡住的移动驱动必须收尾并清空 moveRef');
        assert.ok(calls.positions.length > 0, '应按当前进度提交位置');
    } finally {
        if (prevRaf === undefined) delete globalThis.requestAnimationFrame;
        else globalThis.requestAnimationFrame = prevRaf;
        if (prevCancel === undefined) delete globalThis.cancelAnimationFrame;
        else globalThis.cancelAnimationFrame = prevCancel;
    }
});
