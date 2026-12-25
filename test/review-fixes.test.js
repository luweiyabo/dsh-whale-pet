import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

globalThis.window = {
    innerWidth: 1200,
    innerHeight: 900,
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
};

const { createActivitySystem } = await import('../src/client/activity.js');
const { sanitizeTurnStats, addUsage } = await import('../src/client/schedule.js');
const { createAnimationCatalog } = await import('../src/client/animations.js');
const { createPlayer } = await import('../src/client/player.js');
const { useMotionRuntime } = await import('../src/client/motion-runtime.js');
const { createRulesUi, condsAreSimple } = await import('../src/client/rules-ui.js');
const { createUiKit } = await import('../src/client/ui-kit.js');

const activity = createActivitySystem({ normalizeAnimId: (v) => v });

test('正则安全校验拒绝多无界量词与零宽断言串联的灾难性回溯模式', () => {
    assert.equal(activity.isSafeRegexPattern('.*a'.repeat(4) + 'b'), false);
    assert.equal(activity.isSafeRegexPattern('a?\\B'.repeat(20) + 'c'), false);
    assert.equal(activity.isSafeRegexPattern('a?^a?'), false);
    assert.equal(activity.isSafeRegexPattern('^error.*timeout$'), true);
    assert.equal(activity.isSafeRegexPattern('\\d+\\.\\d+'), true);
    assert.equal(activity.isSafeRegexPattern('^(ab)+$'), true);
    assert.equal(activity.isSafeRegexPattern('^(foo|bar)$'), true);
    const dangerous = 'a?\\B'.repeat(20) + 'c';
    assert.equal(
        activity.normalizeRule({
            id: 'r_danger',
            when: [{ field: 'data.error.message', op: 'regex', value: dangerous }],
            actions: ['jump_scare'],
        }),
        null,
        '非法正则规则必须被整条拒绝'
    );
});

test('normalizeRules 不把 constructor/toString 等原型属性名当已存在 id', () => {
    for (const id of ['constructor', 'toString', 'hasOwnProperty', '__proto__']) {
        const rule = {
            id,
            when: [{ field: 'type', op: 'eq', value: 'turn/end' }],
            actions: ['happy_hop'],
        };
        const list = activity.normalizeRules([rule]);
        assert.equal(list.length, 1, id + ' 应被保留');
        assert.equal(list[0].id, id);
    }
});

test('原型属性名作为规则 id 时匹配与冷却记账仍正常', () => {
    const rule = activity.normalizeRule({
        id: '__proto__',
        when: [{ field: 'type', op: 'eq', value: 'turn/end' }],
        cooldownMs: 5000,
        actions: ['happy_hop'],
    });
    const frame = { type: 'session/event', event: { type: 'turn/end', data: {} } };
    const first = activity.matchRules([rule], frame, null, 10000);
    assert.equal(first.fired.length, 1);
    const second = activity.matchRules([rule], frame, first.state, 10500);
    assert.equal(second.fired.length, 0, '冷却期内不应重复触发');
    const third = activity.matchRules([rule], frame, first.state, 16000);
    assert.equal(third.fired.length, 1, '冷却结束后可再次触发');
});

test('sanitizeTurnStats 归一化损坏的 usage，addUsage 不再产生 NaN/字符串拼接', () => {
    const restored = sanitizeTurnStats({
        v: 1,
        turn: 3,
        startedAt: 1000,
        steps: 2,
        usage: { foo: 'bar' },
    });
    assert.deepEqual(restored.usage, {
        input: 0,
        output: 0,
        cacheRead: 0,
        reasoning: 0,
        total: 0,
        calls: 0,
    });
    const merged = addUsage(restored.usage, { input: 10, output: 5 });
    assert.deepEqual(merged, {
        input: 10,
        output: 5,
        cacheRead: 0,
        reasoning: 0,
        total: 15,
        calls: 1,
    });
    const stringy = addUsage(
        { input: '9', output: 1, cacheRead: '2', reasoning: '3', total: 12, calls: 1 },
        { input: 10, output: 5 }
    );
    assert.equal(stringy.input, 19);
    assert.equal(stringy.output, 6);
    assert.equal(stringy.cacheRead, 2);
    assert.equal(stringy.reasoning, 3);
    assert.equal(stringy.calls, 2);
});

test('自定义动作注册表忽略与内置动画重名及超过 64 字符的 id', () => {
    const cat = createAnimationCatalog();
    const longId = 'a'.repeat(65);
    cat.setCustomAnims([
        { id: 'breathing', ext: 'webm', url: '/whale-pet/custom/breathing.webm', category: 'custom' },
        { id: longId, ext: 'webm', url: '/whale-pet/custom/x.webm', category: 'custom' },
        { id: 'my_action', ext: 'webm', url: '/whale-pet/custom/my_action.webm', category: 'custom' },
    ]);
    assert.equal(cat.animEntry('breathing').name, 'Idle Breathing');
    assert.equal(cat.animUrl('breathing'), '/whale-pet/idle/breathing.webm');
    assert.equal(cat.animEntry(longId), null);
    assert.equal(cat.animEntry('my_action').category, 'custom');
});

function fakeReact() {
    return {
        useRef: (v) => ({ current: v }),
        useEffect: () => {},
        useCallback: (fn) => fn,
        useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
    };
}
function fakeVideo() {
    const listeners = new Map();
    const classes = new Set();
    return {
        dataset: {},
        style: {},
        src: '',
        readyState: 0,
        duration: 10,
        currentTime: 0,
        loop: false,
        playbackRate: 1,
        paused: true,
        ended: false,
        onloadedmetadata: null,
        ontimeupdate: null,
        onended: undefined,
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
            this.paused = false;
            return Promise.resolve();
        },
        pause() {
            this.paused = true;
        },
    };
}

test('新动画开始加载后旧前景视频的 ended 已被摘除，不能误触发新动画结束', () => {
    const a = fakeVideo();
    const b = fakeVideo();
    const ended = [];
    const { useVideoLayer } = createPlayer({
        react: fakeReact(),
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
    const play = useVideoLayer({ current: a }, { current: b }, { current: () => ended.push('ended') });
    play('happy_hop', true);
    b.fire('loadeddata');
    assert.equal(b.classList.contains('is-front'), true);
    assert.equal(typeof b.onended, 'function');
    play('floating_steps', true); // A 加载中；旧前景 B 仍在显示
    assert.equal(b.onended, undefined, '旧前景的 ended 必须被摘掉，避免被当成新动画结束');
    assert.deepEqual(ended, []);
});

function makeMotionRuntime(overrides = {}) {
    const W = 1200;
    const size = 462;
    const halfW = size / 2;
    const halfH = (size * 9) / 16 / 2;
    const rootEl = {
        style: {},
        getBoundingClientRect() {
            const left = parseFloat(this.style.left) || 0;
            const top = parseFloat(this.style.top) || 0;
            return { left, top, width: size, height: (size * 9) / 16 };
        },
    };
    const refs = {
        moveRef: { current: null },
        pendingMoveRef: { current: null },
        moveTokenRef: { current: 0 },
        animRef: { current: 'floating_steps' },
        cfgRef: { current: { pools: { moves: ['floating_steps'] } } },
        hideRef: { current: { active: false, edge: null } },
        intentRef: { current: 'IDLE' },
        facingRef: { current: 'right' },
        customPosRef: { current: { rx: 0.5, ry: 0.5 } },
        livePosRef: { current: null },
        rootRef: { current: rootEl },
        pointerRef: { current: { x: -1, y: -1 } },
        inertiaRef: { current: { active: false, token: 0, raf: null, cx: 0, cy: 0 } },
        greetAfterMoveRef: { current: false },
        fxRef: { current: null },
        flingControlRef: { current: null },
        flingSettledRef: { current: false },
    };
    const calls = { positions: [] };
    const deps = {
        react: fakeReact(),
        ...refs,
        BOUNCE_MIN_SPEED: 0.12,
        BOUNCE_RESTITUTION: 0.78,
        BOUNCE_SQUASH_MIN: 0.35,
        BOUNCE_TANGENTIAL: 0.97,
        CLICK_MOVE_MIN_PX: 40,
        FLING: 'turn_into_ball',
        FLING_START_SEC: 2,
        FLING_STANDUP_SEC: 5.5,
        FOLLOW_MIN_PX: 120,
        FOLLOW_STOP_PX: 40,
        GROUND_FRICTION_TAU: 1800,
        IDLE: 'breathing',
        INERTIA_STOP_SPEED: 0.015,
        INERTIA_TAU: 700,
        INTENT: { IDLE: 'IDLE' },
        MOVES: ['floating_steps'],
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
        characterCollisionBounds: () => ({ minX: 0, maxX: W, minY: 0, maxY: 900 }),
        corner: 'bottom-right',
        flingSpinRate: () => 1,
        fxBounce: () => {},
        fxCoast: () => {},
        fxSettle: () => {},
        halfH,
        halfW,
        pickFrom: () => 'floating_steps',
        playNext: () => {},
        randomInt: () => 150,
        setCustomPos: (pos) => {
            calls.positions.push(pos);
            refs.customPosRef.current = pos;
        },
        setFacing: () => {},
        setHide: () => {},
        setPeek: () => {},
        setSelected: () => {},
        setSliding: () => {},
        size,
        ...overrides,
    };
    const rt = useMotionRuntime(deps);
    return { rt, refs, calls, rootEl, halfW };
}

test('移动途中 stopDrive 提交当前视觉位置，下一次移动从当前位置继续', () => {
    const { rt, refs, calls, rootEl, halfW } = makeMotionRuntime();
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
    try {
        assert.equal(rt.tryPlanMove(), true);
        const video = { duration: 10, currentTime: 0 };
        rt.startDrive(video);
        for (let i = 0; i < 20; i += 1) {
            clock += 16;
            video.currentTime += 0.16;
            const fn = frames.shift();
            fn();
        }
        const visualCenter = parseFloat(rootEl.style.left) + halfW;
        assert.ok(Math.abs(visualCenter - 630) < 2, '测试前置：动画驱动到中途位置');
        rt.stopDrive();
        assert.equal(calls.positions.length, 1, 'stopDrive 必须提交当前比例位置');
        const pos = calls.positions[0];
        assert.ok(Math.abs(pos.rx * 1200 - visualCenter) < 1);
        assert.ok(Math.abs(rt.currentCenterX() - visualCenter) < 1, 'currentCenterX 应返回提交后的位置');
        rt.planWalkTo(900, 450, true);
        assert.ok(
            Math.abs(refs.pendingMoveRef.current.startX * 1200 - visualCenter) < 1,
            '下一次移动应从当前位置起跳，而不是旧 customPos'
        );
    } finally {
        if (prevRaf === undefined) delete globalThis.requestAnimationFrame;
        else globalThis.requestAnimationFrame = prevRaf;
        if (prevCancel === undefined) delete globalThis.cancelAnimationFrame;
        else globalThis.cancelAnimationFrame = prevCancel;
        globalThis.performance = prevPerf;
    }
});

function flatten(node, out = []) {
    if (Array.isArray(node)) {
        node.forEach((n) => flatten(n, out));
        return out;
    }
    if (node && typeof node === 'object' && 'type' in node) {
        out.push(node);
        const children = node.props && node.props.children;
        flatten(children, out);
    }
    return out;
}
function textOf(node) {
    if (node == null || typeof node === 'boolean') return '';
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (Array.isArray(node)) return node.map(textOf).join('');
    if (typeof node === 'object') return textOf(node.props && node.props.children);
    return '';
}

function createHookRuntime() {
    const state = [];
    const refs = [];
    const effects = [];
    let cursor = 0;
    let dirty = false;
    const react = {
        useState(initial) {
            const i = cursor++;
            if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial;
            return [
                state[i],
                (next) => {
                    const value = typeof next === 'function' ? next(state[i]) : next;
                    if (!Object.is(value, state[i])) {
                        state[i] = value;
                        dirty = true;
                    }
                },
            ];
        },
        useRef(initial) {
            const i = cursor++;
            if (!(i in refs)) refs[i] = { current: initial };
            return refs[i];
        },
        useEffect(fn, deps) {
            const i = cursor++;
            if (!effects[i]) effects[i] = { mounted: false, deps: null, cleanup: null };
            effects[i].pending = { fn, deps };
        },
    };
    function runEffects() {
        for (let i = 0; i < effects.length; i += 1) {
            const slot = effects[i];
            if (!slot || !slot.pending) continue;
            const { fn, deps } = slot.pending;
            slot.pending = null;
            const changed =
                !slot.mounted || !deps || !slot.deps || deps.some((d, j) => !Object.is(d, slot.deps[j]));
            if (!changed) continue;
            if (typeof slot.cleanup === 'function') slot.cleanup();
            slot.cleanup = fn();
            slot.deps = deps;
            slot.mounted = true;
        }
    }
    return {
        react,
        render(Component, props) {
            for (let round = 0; round < 30; round += 1) {
                cursor = 0;
                dirty = false;
                const tree = Component(props);
                runEffects();
                if (!dirty) return tree;
            }
            throw new Error('render loop did not settle');
        },
    };
}

test('规则模板含简单模式无法表达的条件时自动展开高级模式并展示条件', () => {
    assert.equal(condsAreSimple([{ field: 'type', op: 'eq', value: 'tool/call' }]), true);
    assert.equal(
        condsAreSimple([
            { field: 'type', op: 'eq', value: 'tool/result' },
            { field: 'data.error', op: 'exists' },
        ]),
        false
    );
    const rt = createHookRuntime();
    const h = (type, props, ...children) => ({
        type,
        props: {
            ...(props || {}),
            ...(children.length ? { children: children.length === 1 ? children[0] : children } : {}),
        },
    });
    const kit = {
        ActionPicker: () => null,
        IconX: () => null,
        IconPlus: () => null,
        IconPlay: () => null,
        NumInput: () => null,
    };
    const ui = createRulesUi({
        h,
        react: rt.react,
        kit,
        normalizeRule: activity.normalizeRule,
        isSafeRegexPattern: activity.isSafeRegexPattern,
        localizedAnimName: (id) => id,
    });
    const props = {
        rule: {
            id: 'r1',
            enable: true,
            name: '',
            when: [{ field: 'type', op: 'eq', value: 'tool/call' }],
            priority: 3,
            cooldownMs: 30000,
            holdMs: 3000,
            actions: [],
            bubble: '',
        },
        isNew: true,
        options: ['happy_hop'],
        onSave() {},
        onCancel() {},
        onTest() {},
        t: (k) => k,
    };
    let tree = rt.render(ui.RuleEditor, props);
    const tpl = flatten(tree).find((n) => n.type === 'button' && textOf(n) === 'tplToolErr');
    assert.ok(tpl, '应渲染工具失败模板按钮');
    tpl.props.onClick();
    tree = rt.render(ui.RuleEditor, props);
    const nodes = flatten(tree);
    assert.ok(
        nodes.some((n) => n.props && n.props.className === 'wp-rule-advancedPanel'),
        '模板含隐藏条件时高级面板必须默认展开'
    );
    assert.ok(
        nodes.some((n) => n.props && n.props.value === 'data.error'),
        'data.error 条件必须在界面上可见'
    );
});

test('规则冷却/保持秒数使用 NumInput 本地草稿，清空再输入 5 不会变成 15', () => {
    const rt = createHookRuntime();
    const h = (type, props, ...children) => ({
        type,
        props: {
            ...(props || {}),
            ...(children.length ? { children: children.length === 1 ? children[0] : children } : {}),
        },
    });
    const kit = createUiKit({
        h,
        react: rt.react,
        require: () => {
            throw new Error('no primitives');
        },
        animEntry: () => null,
        animUrl: () => '',
        localizedAnimName: (id) => id,
        localizedAnimDescription: () => '',
    });
    const changes = [];
    let tree = rt.render(kit.NumInput, {
        value: 30,
        onChange: (v) => changes.push(v),
        step: '1',
        min: 1,
        max: 3600,
    });
    assert.equal(tree.props.value, '30');
    tree.props.onChange({ target: { value: '' } });
    tree = rt.render(kit.NumInput, {
        value: 30,
        onChange: (v) => changes.push(v),
        step: '1',
        min: 1,
        max: 3600,
    });
    assert.equal(tree.props.value, '');
    tree.props.onChange({ target: { value: '5' } });
    tree = rt.render(kit.NumInput, {
        value: 30,
        onChange: (v) => changes.push(v),
        step: '1',
        min: 1,
        max: 3600,
    });
    assert.equal(tree.props.value, '5');
    tree.props.onBlur();
    assert.deepEqual(changes, [5]);
    // 规则编辑器高级面板使用 NumInput 承接冷却输入（不再是逐键钳制 input）
    const rulesRt = createHookRuntime();
    const rulesUi = createRulesUi({
        h,
        react: rulesRt.react,
        kit: {
            ...kit,
            ActionPicker: () => null,
            IconX: () => null,
            IconPlus: () => null,
            IconPlay: () => null,
        },
        normalizeRule: activity.normalizeRule,
        isSafeRegexPattern: activity.isSafeRegexPattern,
        localizedAnimName: (id) => id,
    });
    const editorTree = rulesRt.render(rulesUi.RuleEditor, {
        rule: {
            id: 'r2',
            enable: true,
            name: 'x',
            when: [
                { field: 'type', op: 'eq', value: 'tool/call' },
                { field: 'time', op: 'gt', value: '22:00' },
            ],
            priority: 3,
            cooldownMs: 30000,
            holdMs: 3000,
            actions: [],
            bubble: '',
        },
        isNew: false,
        options: ['happy_hop'],
        onSave() {},
        onCancel() {},
        onTest() {},
        t: (k) => k,
    });
    const numInputs = flatten(editorTree).filter((n) => n.type === kit.NumInput);
    assert.equal(numInputs.length, 2, '冷却与保持输入应使用 NumInput');
    assert.equal(numInputs[0].props.min, 1);
    assert.equal(numInputs[0].props.max, 3600);
    assert.equal(numInputs[1].props.min, 0);
    assert.equal(numInputs[1].props.max, 60);
});

test('规则编辑器过滤超长动作 id，并禁止保存会静默丢弃动作的规则', () => {
    const rt = createHookRuntime();
    const h = (type, props, ...children) => ({
        type,
        props: {
            ...(props || {}),
            ...(children.length ? { children: children.length === 1 ? children[0] : children } : {}),
        },
    });
    const PickerStub = () => null;
    const kit = {
        ActionPicker: PickerStub,
        IconX: () => null,
        IconPlus: () => null,
        IconPlay: () => null,
        NumInput: () => null,
    };
    const longId = 'a'.repeat(70);
    const ui = createRulesUi({
        h,
        react: rt.react,
        kit,
        normalizeRule: activity.normalizeRule,
        isSafeRegexPattern: activity.isSafeRegexPattern,
        localizedAnimName: (id) => id,
    });
    const tree = rt.render(ui.RuleEditor, {
        rule: {
            id: 'r_long',
            enable: true,
            name: 'x',
            when: [{ field: 'type', op: 'eq', value: 'turn/end' }],
            priority: 3,
            cooldownMs: 30000,
            holdMs: 3000,
            actions: [longId],
            bubble: '',
        },
        isNew: false,
        options: ['happy_hop', longId],
        onSave() {},
        onCancel() {},
        onTest() {},
        t: (k) => k,
    });
    const nodes = flatten(tree);
    const picker = nodes.find((n) => n.type === PickerStub);
    assert.ok(picker);
    assert.deepEqual(picker.props.options, ['happy_hop'], '超长 id 不能出现在动作选择器选项里');
    const save = nodes.find((n) => n.type === 'button' && textOf(n) === 'saveRule');
    assert.ok(save);
    assert.equal(save.props.disabled, true, '含会被 normalizeRule 丢弃的动作时禁用保存');
});

test('源码装配：通知/意图在抛掷滑行中让路，通知不落入未渲染气泡', () => {
    const here = fileURLToPath(new URL('.', import.meta.url));
    const src = readFileSync(`${here}/../src/client/whale-pet.js`, 'utf8');
    assert.match(src, /cfgNow\.visible !== false && !settingsPanelRef\.current/);
    assert.match(
        src,
        /animRef\.current !== FLING\s*&&\s*!\(inertiaRef\.current && inertiaRef\.current\.active\)/
    );
    // onIntent 的两条抢占路径都应检查 FLING/inertia
    const guards =
        src.match(
            /animRef\.current === FLING \|\| \(inertiaRef\.current && inertiaRef\.current\.active\)/g
        ) || [];
    assert.ok(guards.length >= 2, 'onIntent 分支必须检查 FLING/惯性滑行');
    const css = readFileSync(`${here}/../src/client/styles.js`, 'utf8');
    assert.match(css, /\.wp-sf-cardBare\{overflow:visible\}/);
    // 隐藏边缘召回沿边移动时必须触发重渲染（tickPeek），否则露出条不跟随指针
    assert.match(src, /if \(hit\) tickPeek\(\(n\) => n \+ 1\)/);
    const rulesSrc = readFileSync(`${here}/../src/client/rules-ui.js`, 'utf8');
    assert.match(rulesSrc, /setInterval\(\(\) => tickNow\(\(n\) => n \+ 1\), 1000\)/);
    const uiSrc = readFileSync(`${here}/../src/client/ui.js`, 'utf8');
    assert.match(uiSrc, /deleteCustomConfirm'\)\.replace\('\{name\}', \(\) => id\)/);
    assert.match(uiSrc, /uploadCustomWarn'\)\.replace\('\{list\}', \(\) => list\)/);
});
