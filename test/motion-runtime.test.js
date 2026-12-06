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

function makeRuntime({ moves, pickResult }) {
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
    const calls = { playNext: [] };
    const deps = {
        react: fakeReact(),
        ...refs,
        BOUNCE_MIN_SPEED: 100,
        BOUNCE_RESTITUTION: 0.5,
        BOUNCE_SQUASH_MIN: 0.35,
        BOUNCE_TANGENTIAL: 0.8,
        CLICK_MOVE_MIN_PX: 40,
        FLING: 'turn_into_ball',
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
        fxBounce: () => {},
        fxCoast: () => {},
        fxSettle: () => {},
        halfH: 60,
        halfW: 100,
        pickFrom: () => pickResult,
        playNext: (anim, once) => calls.playNext.push({ anim, once }),
        randomInt: () => 150,
        setCustomPos: () => {},
        setFacing: () => {},
        setHide: () => {},
        setPeek: () => {},
        setSelected: () => {},
        setSliding: () => {},
        size: 462,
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
});
