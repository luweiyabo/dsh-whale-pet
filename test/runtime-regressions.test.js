import test from 'node:test';
import assert from 'node:assert/strict';
import { createBehaviorChain } from '../src/client/behavior-chain.js';
import { useBalanceRuntime } from '../src/client/balance-runtime.js';
import { channelDecision } from '../src/client/notify.js';
import { createEnv, LEADER_KEY } from '../src/client/env.js';

const plainReact = { useCallback: (fn) => fn };

function createBalanceHarness({ cfg, tPet = (key) => key, tPetRef } = {}) {
    const state = { bubble: null, balanceBubble: null, chimes: 0 };
    const ref = tPetRef || { current: tPet };
    const deps = {
        DEFAULT_CONFIG: { meter: false, bubbles: true },
        PLUGIN_CLIENT_VERSION: 'test',
        QUOTA_ALERT_REMAINING_PCT: 5,
        api: null,
        balanceAlertRef: { current: {} },
        balanceDue: () => true,
        balanceStorageRef: { current: null },
        bumpNotifyTitle() {},
        cfgRef: { current: cfg || { meter: true, bubbles: true, balance: { alert: true } } },
        channelDecision,
        currentModelRef: { current: {} },
        currentSessionRef: { current: null },
        detectLocale: () => 'zh',
        evaluateBalanceAlerts: () => ({ changed: false, alerts: [], state: {} }),
        evaluateQuotaAlerts: () => ({ changed: false, alerts: [], state: {} }),
        formatBalanceAlert: () => ({ title: '余额低', body: '余额不足' }),
        formatMeterText: (mb, t) => t.balance,
        formatQuotaAlert: () => ({ title: '额度低', body: '额度不足' }),
        isLeader: true,
        localeNowRef: { current: 'zh' },
        mergeWalletBalances: () => [],
        meterBalanceRef: { current: {} },
        notifierRef: {
            current: {
                secureContext: () => false,
                supported: () => false,
                permission: () => 'default',
                send: () => false,
            },
        },
        notifySoundRef: {
            current: {
                prime() {},
                play() {
                    state.chimes += 1;
                },
            },
        },
        pageFocused: () => true,
        pageVisible: () => true,
        parseSessionModelSelection: () => null,
        setBalanceBubble: (value) => {
            state.balanceBubble = value;
        },
        setBubble: (value) => {
            state.bubble = value;
        },
        setSourceState: (s) => s,
        shortHash: () => 'h',
        showBubble() {},
        sourceKey: () => 'k',
        sourceStateOf: () => null,
        tPet,
        tPetRef: ref,
        turnBalanceTimerRef: { current: null },
        writeAlertStore() {},
        react: plainReact,
    };
    return {
        state,
        render(react = plainReact) {
            deps.react = react;
            return useBalanceRuntime(deps);
        },
    };
}

test('告警气泡使用有限 TTL（非 sticky），开启余额气泡后不会永久盖住它', () => {
    const h = createBalanceHarness({ cfg: { meter: true, bubbles: true, balance: { alert: true } } });
    const rt = h.render();
    rt.dispatchAlertText({ title: '余额低', body: '余额不足' }, { tag: 'wp-alert' });
    assert.ok(h.state.bubble, '应显示页内告警气泡');
    assert.equal(
        h.state.bubble.sticky,
        false,
        '告警气泡不能 sticky（sticky 会跳过自动消失并一直盖住余额气泡）'
    );
    assert.equal(h.state.bubble.text, '余额低 · 余额不足');
});

test('关闭「显示气泡」后告警不写页内气泡，降级为提示音', () => {
    const h = createBalanceHarness({ cfg: { meter: true, bubbles: false, balance: { alert: true } } });
    const rt = h.render();
    rt.dispatchAlertText({ title: '余额低', body: '余额不足' }, { tag: 'wp-alert' });
    assert.equal(h.state.bubble, null, 'bubbles=false 时不能显示页内气泡');
    assert.equal(h.state.chimes, 1, '无系统通知时降级为提示音');
});

test('余额气泡文案跟随语言切换（不持有首渲染的 tPet）', () => {
    const cache = new Map();
    function renderCached(factory) {
        let index = 0;
        const react = {
            useCallback(fn, deps) {
                const i = index++;
                const prev = cache.get(i);
                const same =
                    prev &&
                    prev.deps &&
                    deps &&
                    prev.deps.length === deps.length &&
                    prev.deps.every((v, j) => Object.is(v, deps[j]));
                if (same) return prev.fn;
                cache.set(i, { fn, deps });
                return fn;
            },
        };
        return factory(react);
    }
    const tPetRef = { current: (key) => 'EN:' + key };
    const h = createBalanceHarness({ tPetRef, tPet: (key) => 'EN:' + key });
    let rt = renderCached((react) => h.render(react));
    rt.showMeterBubble();
    assert.equal(h.state.balanceBubble.text, 'EN:meterBalance');
    // 模拟切换语言后重渲染：tPet 变了，但 showMeterBubble 依赖为空仍复用旧回调
    tPetRef.current = (key) => 'ZH:' + key;
    rt = renderCached((react) => h.render(react));
    rt.showMeterBubble();
    assert.equal(h.state.balanceBubble.text, 'ZH:meterBalance');
});

test('行为链读取最新 playing 排除当前动作（长期事件闭包不持有旧 playing）', () => {
    const originalRandom = Math.random;
    Math.random = () => 0.5;
    try {
        const excluded = [];
        const playingRef = { current: { anim: 'old_anim' } };
        const chain = createBehaviorChain({
            ACTS: ['a', 'b'],
            BUBBLES: {},
            DEFAULT_CONFIG: { behavior: { idleProb: 0, turnProb: 0, actProb: 1, moveProb: 0 } },
            FOLLOW_CHANCE: 0,
            IDLE: 'idle',
            MOVES: [],
            TURN: 'turn',
            animEntry: () => true,
            cfgRef: { current: null },
            localeNowRef: { current: 'zh' },
            pickFrom: (pool, exclude) => {
                excluded.push(exclude);
                return pool[0];
            },
            playNext() {},
            playing: { anim: 'old_anim' },
            playingRef,
            prefersReducedMotion: () => false,
            showBubble() {},
            situationalPool: (pool) => pool,
            tryFollowPointer: () => false,
            tryPlanMove: () => false,
        });
        playingRef.current = { anim: 'new_anim' };
        chain.pickNext();
        assert.deepEqual(excluded, ['new_anim']);
    } finally {
        Math.random = originalRandom;
    }
});

function createHookHarness() {
    const states = [];
    const refs = [];
    let effects = [];
    let stateIndex = 0;
    let refIndex = 0;
    const react = {
        useState(initial) {
            const i = stateIndex++;
            if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
            return [
                states[i],
                (value) => {
                    states[i] = typeof value === 'function' ? value(states[i]) : value;
                },
            ];
        },
        useRef(initial) {
            const i = refIndex++;
            if (!(i in refs)) refs[i] = { current: initial };
            return refs[i];
        },
        useEffect(fn) {
            effects.push(fn);
        },
    };
    return {
        react,
        states,
        runEffects() {
            stateIndex = 0;
            refIndex = 0;
            const cleanups = [];
            const pending = effects;
            effects = [];
            for (const fn of pending) {
                const cleanup = fn();
                if (typeof cleanup === 'function') cleanups.push(cleanup);
            }
            return () => cleanups.forEach((fn) => fn());
        },
    };
}

test('隐藏标签释放主标签租约，不阻止活跃标签接管宠物', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
    const previousWindow = globalThis.window;
    const previousDocument = globalThis.document;
    const store = new Map();
    const listeners = {};
    const target = (type, fn) => {
        (listeners[type] ||= []).push(fn);
    };
    const fakeWindow = {
        localStorage: {
            getItem: (key) => (store.has(key) ? store.get(key) : null),
            setItem: (key, value) => store.set(key, value),
            removeItem: (key) => store.delete(key),
        },
        addEventListener: target,
        removeEventListener: (type, fn) => {
            listeners[type] = (listeners[type] || []).filter((item) => item !== fn);
        },
    };
    const fakeDocument = {
        visibilityState: 'visible',
        addEventListener: target,
        removeEventListener: (type, fn) => {
            listeners[type] = (listeners[type] || []).filter((item) => item !== fn);
        },
    };
    globalThis.window = fakeWindow;
    globalThis.document = fakeDocument;
    try {
        const harness = createHookHarness();
        const { useLeaderTab } = createEnv(harness.react);
        useLeaderTab();
        const cleanup = harness.runEffects();
        t.mock.timers.tick(500);
        assert.equal(harness.states[0], true, '可见标签应成为主标签');
        assert.ok(store.has(LEADER_KEY), '主标签应写入租约');

        // 切到其他标签：当前标签隐藏后必须释放租约并退出主标签
        fakeDocument.visibilityState = 'hidden';
        for (const fn of (listeners.visibilitychange || []).slice()) fn();
        assert.equal(harness.states[0], false, '隐藏后应退出主标签');
        assert.equal(store.has(LEADER_KEY), false, '隐藏后必须释放租约，让活跃标签接管');
        // 隐藏期间的心跳也不能重新占位
        t.mock.timers.tick(2000);
        assert.equal(store.has(LEADER_KEY), false, '隐藏标签不能续约');

        // 切回该标签：立即重新申请主标签
        fakeDocument.visibilityState = 'visible';
        for (const fn of (listeners.visibilitychange || []).slice()) fn();
        assert.equal(harness.states[0], true, '回到前台应重新成为主标签');
        assert.ok(store.has(LEADER_KEY));
        cleanup();
    } finally {
        if (previousWindow === undefined) delete globalThis.window;
        else globalThis.window = previousWindow;
        if (previousDocument === undefined) delete globalThis.document;
        else globalThis.document = previousDocument;
    }
});
