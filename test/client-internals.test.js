import test from 'node:test';
import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

let plugin;
globalThis.window = {
    __ModuleLoader__: {
        load(definition) {
            plugin = definition.factory((id) => {
                if (id === 'react') {
                    return {
                        createElement() {},
                        useState() {},
                        useEffect() {},
                        useRef() {},
                        useCallback() {},
                    };
                }
                throw new Error('unavailable test dependency: ' + id);
            });
        },
    },
};
await import('../lib/client.js');
delete globalThis.window;

const {
    ANIMS,
    INTENT,
    animUrl,
    animFacingTransform,
    createArbiter,
    createConfigStore,
    characterCollisionBounds,
    FLING,
    FLING_START_SEC,
    GROUND_FRICTION_TAU,
    INERTIA_STOP_SPEED,
    INERTIA_TAU,
    BOUNCE_RESTITUTION,
    GREET_ANIM,
    formatMeterText,
    isSafeRegexPattern,
    intentActionIsOnce,
    mergeConfig,
    normalizeRule,
    setCustomAnims,
    startActivitySensor,
    TARGET_MOVE_ANIM,
} = plugin.__internals;

test('包含文字的动画始终不镜像', () => {
    for (const id of ['deep_thought', 'quick_nap', 'writing_the_fu_character', 'yeah_what_should_we_eat']) {
        assert.equal(animFacingTransform(id, 'right'), '', id);
        assert.equal(animFacingTransform(id, 'left'), '', id);
    }
    assert.equal(animFacingTransform('coding', 'right'), 'scaleX(-1)');
    assert.equal(animFacingTransform('coding', 'left'), '');
});

test('余额配置默认值可被配置文件覆盖，设置页只保留提醒开关', () => {
    const base = mergeConfig();
    assert.equal(base.balance.alert, true);
    assert.equal(base.balance.allowApiKey, true);
    assert.equal(base.balance.refreshMs, 60000);
    assert.equal(base.balance.turnRefresh, true);
    assert.deepEqual(base.balance.thresholds, { CNY: 5, USD: 1 });
    assert.deepEqual(base.balance.quotaAlert, { weeklyPct: 5, monthlyPct: 5, yearlyPct: 5 });

    // 设置页不再提供输入框，但配置文件里的值必须继续生效。
    const merged = mergeConfig({
        balance: {
            alert: false,
            allowApiKey: false,
            refreshMs: 300000,
            turnRefresh: false,
            timeoutMs: 15000,
            thresholds: { CNY: 8, USD: 2, EUR: 9 },
            quotaAlert: { weeklyPct: 7, monthlyPct: 3, yearlyPct: 9 },
        },
    });
    assert.equal(merged.balance.alert, false);
    assert.equal(merged.balance.allowApiKey, false);
    assert.equal(merged.balance.refreshMs, 300000);
    assert.equal(merged.balance.turnRefresh, false);
    assert.equal(merged.balance.timeoutMs, 15000);
    assert.deepEqual(merged.balance.thresholds, { CNY: 8, USD: 2 });
    assert.deepEqual(merged.balance.quotaAlert, { weeklyPct: 7, monthlyPct: 3, yearlyPct: 9 });

    const bad = mergeConfig({
        balance: {
            alert: 'yes',
            allowApiKey: 1,
            refreshMs: 12345,
            timeoutMs: 1,
            thresholds: 'nope',
            quotaAlert: { weeklyPct: -1, monthlyPct: 101, yearlyPct: -2 },
        },
    });
    assert.equal(bad.balance.alert, true);
    assert.equal(bad.balance.allowApiKey, true);
    assert.equal(bad.balance.refreshMs, 60000);
    assert.equal(bad.balance.turnRefresh, true);
    assert.equal(bad.balance.timeoutMs, 12000);
    assert.deepEqual(bad.balance.thresholds, { CNY: 5, USD: 1 });
    assert.deepEqual(bad.balance.quotaAlert, { weeklyPct: 5, monthlyPct: 5, yearlyPct: 5 });
});

test('日历感知常开：旧配置里的关闭值在合并时归一为开启', () => {
    // 0.3 起配置页不再提供这三个开关，行为始终开启；旧配置的 false 必须被忽略。
    const legacy = mergeConfig({ calendar: { enabled: false, festival: false, seasonal: false } });
    assert.deepEqual(legacy.calendar, { enabled: true, festival: true, seasonal: true });
    const defaults = mergeConfig();
    assert.deepEqual(defaults.calendar, { enabled: true, festival: true, seasonal: true });
});

test('客户端意图默认值与宿主默认值一致', () => {
    assert.deepEqual(mergeConfig().intents, {
        working: ['eating_tokens'],
        coding: ['coding'],
        reading: ['taking_notes'],
        researching: ['taking_notes'],
        thinking: ['deep_thought'],
        waitingUser: ['looking_around'],
        listening: ['attentive_listening'],
        error: ['jump_scare'],
    });
});

test('即使意图持续激活，所有事件意图动作也只播放一次', () => {
    assert.equal(intentActionIsOnce('rule:turn-end', ['happy_hop']), true);
    assert.equal(intentActionIsOnce(INTENT.LISTENING, ['attentive_listening']), true);
    assert.equal(intentActionIsOnce(INTENT.THINKING, ['deep_thought']), true);
});

test('配置草稿在持久化前立即发布', () => {
    const store = createConfigStore(null);
    const seen = [];
    const unsubscribe = store.subscribe((config) => seen.push(config.position));
    store.set({ position: 'top-left' });
    unsubscribe();
    assert.equal(store.get().position, 'top-left');
    assert.deepEqual(seen, ['top-left']);
});

test('95 个内置动画条目都有对应的打包资源', async () => {
    const packageRoot = fileURLToPath(new URL('..', import.meta.url));
    assert.equal(ANIMS.length, 95);
    await Promise.all(
        ANIMS.map((anim) => access(join(packageRoot, 'assets', 'thumb', anim.category, anim.id + '.webm')))
    );
});

test('惯性甩出使用变球动画和人物边界碰撞', () => {
    assert.equal(FLING, 'turn_into_ball');
    assert.equal(animUrl(FLING), '/whale-pet/drag/turn_into_ball.webm?v=20261224-3');
    assert.equal(FLING_START_SEC, 2);
    assert.equal(INERTIA_TAU, 700);
    assert.equal(INERTIA_STOP_SPEED, 0.015);
    assert.equal(BOUNCE_RESTITUTION, 0.78);
    assert.equal(GROUND_FRICTION_TAU, 1800);
    assert.deepEqual(characterCollisionBounds(1000, 800, 640), {
        minX: 120,
        maxX: 880,
        minY: 130,
        maxY: 645,
    });
});

test('迁移持久化动作池、意图和规则中的所有已移除动画 ID', () => {
    const removed = ['searching', 'reading_book', 'confused_head_shake', 'helpless_shrug', 'celebration'];
    const expected = ['deep_thought', 'taking_notes', 'deep_thought', 'gravity_squash', 'happy_hop'];
    const config = mergeConfig({
        intents: { working: removed },
        pools: { acts: removed },
        rules: [
            {
                id: 'removed-actions',
                when: [{ field: 'type', op: 'eq', value: 'turn/end' }],
                actions: removed,
            },
        ],
    });
    assert.deepEqual(config.intents.working, expected);
    assert.deepEqual(config.pools.acts, expected);
    assert.deepEqual(config.rules[0].actions, expected, '规则动作不再按 5 条上限截断');
});

test('自定义动画 URL 使用修改时间刷新缓存', () => {
    setCustomAnims([{ id: 'wave', ext: 'webm', mtime: 123456 }]);
    assert.equal(animUrl('wave'), '/whale-pet/custom/wave.webm?v=123456');
});

test('目标移动使用替换后的奔跑和抵达资源', () => {
    assert.equal(TARGET_MOVE_ANIM, 'target_point_run');
    assert.equal(GREET_ANIM, 'arrival_wave');
    assert.match(animUrl(TARGET_MOVE_ANIM), /^\/whale-pet\/moves\/target_point_run\.webm\?v=/);
    assert.match(animUrl(GREET_ANIM), /^\/whale-pet\/clicks\/arrival_wave\.webm\?v=/);
    assert.match(animUrl('attentive_listening'), /^\/whale-pet\/daily\/attentive_listening\.webm\?v=/);
});

test('拒绝存在歧义的量词正则表达式并保留普通模式', () => {
    assert.equal(isSafeRegexPattern('(a|aa)+$'), false);
    assert.equal(isSafeRegexPattern('(a+)+$'), false);
    assert.equal(isSafeRegexPattern('^(ab)+$'), true);
    assert.equal(isSafeRegexPattern('^(foo|bar)$'), true);
    assert.equal(
        normalizeRule({
            id: 'unsafe',
            when: [{ field: 'data.text', op: 'regex', value: '(a|aa)+$' }],
        }),
        null
    );
});

test('顶层相邻量词同样判为危险（原校验只检查组内，a?a?…b 可冻结页面）', () => {
    const exponential = 'a?'.repeat(25) + 'b';
    assert.equal(isSafeRegexPattern(exponential), false);
    assert.equal(isSafeRegexPattern('a+a+b'), false);
    assert.equal(isSafeRegexPattern('a*a*a*b'), false);
    assert.equal(
        normalizeRule({
            id: 'unsafe-top',
            when: [{ field: 'data.error', op: 'regex', value: exponential }],
        }),
        null
    );
    // 有非量化原子分隔的普通模式仍允许
    assert.equal(isSafeRegexPattern('^error.*timeout$'), true);
    assert.equal(isSafeRegexPattern('\\d+\\.\\d+'), true);
    assert.equal(isSafeRegexPattern('^a{2}$'), true);
    // 无前导原子的量词/空组量化/未闭合字符类判为不安全
    assert.equal(isSafeRegexPattern('*abc'), false);
    assert.equal(isSafeRegexPattern('()+'), false);
    assert.equal(isSafeRegexPattern('[abc'), false);
});

test('高优先级规则使用防抖延迟而非驻留延迟', async () => {
    const seen = [];
    const arbiter = createArbiter({
        debounceMs: 5,
        lingerMs: 200,
        ruleMeta: { 'rule:urgent': { priority: 9 } },
    });
    arbiter.subscribe((intent) => seen.push(intent));
    arbiter.update({ 'rule:urgent': Date.now() });
    await new Promise((resolve) => setTimeout(resolve, 30));
    arbiter.dispose();
    assert.deepEqual(seen, ['rule:urgent']);
});

test('规则和错误保持时间为零时立即过期', async () => {
    const states = [];
    const waitForAbort = (signal) =>
        new Promise((resolve) => {
            if (signal.aborted) resolve();
            else signal.addEventListener('abort', resolve, { once: true });
        });
    const api = {
        events: {
            async *host(_input, signal) {
                yield { type: 'host/agent-error' };
                await waitForAbort(signal);
            },
            async *mux(_input, signal) {
                await waitForAbort(signal);
            },
        },
    };
    const stop = startActivitySensor(api, (state) => states.push({ ...state.active }), {
        reconnectMs: 1000,
        errorHoldMs: () => 0,
        rules: () => [
            {
                id: 'instant',
                enable: true,
                when: [{ field: 'type', op: 'eq', value: 'host/agent-error' }],
                cooldownMs: 1000,
                holdMs: 0,
                actions: [],
            },
        ],
    });
    await new Promise((resolve) => setTimeout(resolve, 30));
    stop();
    assert.ok(states.some((state) => state[INTENT.ERROR] && state['rule:instant']));
    assert.equal(states.at(-1)[INTENT.ERROR], undefined);
    assert.equal(states.at(-1)['rule:instant'], undefined);
});

test('通知配置：只有一个总开关，坏值回落默认', () => {
    const defaults = mergeConfig(null).notify;
    assert.deepEqual(defaults, { enabled: true });
    assert.equal(mergeConfig({ notify: { enabled: false } }).notify.enabled, false);
    assert.equal(mergeConfig({ notify: { enabled: 'nope' } }).notify.enabled, true);
    assert.equal(mergeConfig({ notify: null }).notify.enabled, true);
});

test('套餐额度查询失败时保留 errorCode 并显示具体错误而不是“套餐/订阅计费”', () => {
    const labels = {
        balance: '余额 ',
        plan: '套餐/订阅计费，不适用余额查询',
        failed: '查询失败',
        errors: { auth: '凭据被拒绝', upstream: '接口返回错误', 'missing-key': 'API key 未配置' },
    };
    const text = formatMeterText(
        { status: 'plan', providerLabel: 'MiniMax', quota: { status: 'error', errorCode: 'auth' } },
        labels
    );
    assert.equal(text, '余额 MiniMax · 凭据被拒绝');
    assert.match(
        formatMeterText(
            { status: 'plan', providerLabel: 'GLM', quota: { status: 'error', errorCode: 'quota' } },
            labels
        ),
        /接口返回错误/
    );
    assert.equal(
        formatMeterText(
            { status: 'plan', providerLabel: 'Kimi Coding', quota: { status: 'unavailable' } },
            labels
        ),
        '余额 Kimi Coding · 套餐/订阅计费，不适用余额查询'
    );
});

test('配置命名空间缺失时不发布默认配置，重试到真实配置后才发布（保留位置恢复时机）', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let calls = 0;
    const api = {
        settings: {
            describe: async () => {
                calls += 1;
                if (calls === 1) return { result: { ok: true, value: { namespaces: [] } } };
                return {
                    result: {
                        ok: true,
                        value: {
                            namespaces: [{ ns: 'whale-pet', value: { posX: 0.4, posY: 0.6 } }],
                        },
                    },
                };
            },
            update: async () => ({}),
        },
    };
    const store = createConfigStore(api);
    const seen = [];
    store.subscribe((v) => seen.push(v));
    store.load();
    for (let i = 0; i < 8; i += 1) await Promise.resolve();
    assert.equal(calls, 1);
    assert.equal(seen.length, 0, '首次缺失命名空间不能发布默认配置（否则位置恢复会被提前锁死）');
    t.mock.timers.tick(2000);
    for (let i = 0; i < 8; i += 1) await Promise.resolve();
    assert.equal(calls, 2);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].posX, 0.4);
    assert.equal(seen[0].posY, 0.6);
});
