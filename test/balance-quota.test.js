import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
    QUOTA_PROVIDERS,
    classifyQuotaProvider,
    fetchQuota,
    findCodexRateLimits,
    normalizeCodexRateLimits,
    parseQuotaPayload,
    pickQuotaEntry,
    quotaKeyRefs,
    readCodexQuota,
} from '../lib/balance-quota.js';

test('额度来源分类：Codex 本地、OpenCode、GLM 国内/国际、MiniMax、小米 Token Plan', () => {
    // baseURL 为空时才允许按 route id 精确映射。
    assert.equal(classifyQuotaProvider({ route: 'openai-codex' }), 'codex');
    assert.equal(classifyQuotaProvider({ route: 'opencode-go' }), 'opencode-go');
    assert.equal(classifyQuotaProvider({ route: 'opencode' }), 'opencode-go');
    assert.equal(classifyQuotaProvider({ route: 'zai' }), 'glm-intl');
    assert.equal(classifyQuotaProvider({ route: 'zai-coding-cn' }), 'glm-cn');
    assert.equal(classifyQuotaProvider({ route: 'zhipu' }), 'glm-cn');
    assert.equal(classifyQuotaProvider({ route: 'minimax' }), 'minimax');
    assert.equal(classifyQuotaProvider({ route: 'minimax-cn' }), 'minimax-cn');
    assert.equal(classifyQuotaProvider({ route: 'xiaomi-token-plan-cn' }), 'xiaomi-token-plan-cn');
    assert.equal(classifyQuotaProvider({ route: 'xiaomi-token-plan-ams' }), 'xiaomi-token-plan-ams');
    assert.equal(classifyQuotaProvider({ route: 'xiaomi-token-plan-sgp' }), 'xiaomi-token-plan-sgp');
    // 官方 defaultBaseURL / 官方主机：按 host 识别。
    assert.equal(
        classifyQuotaProvider({ route: 'zai-coding-cn', baseURL: 'https://open.bigmodel.cn/api/coding' }),
        'glm-cn'
    );
    assert.equal(classifyQuotaProvider({ route: 'zai', baseURL: 'https://api.z.ai/api/coding' }), 'glm-intl');
    assert.equal(
        classifyQuotaProvider({ route: 'openai-codex', baseURL: 'https://chatgpt.com/backend-api' }),
        'codex'
    );
    assert.equal(
        classifyQuotaProvider({ route: 'custom', baseURL: 'https://opencode.ai/zen/go/v1' }),
        'opencode-go'
    );
    assert.equal(
        classifyQuotaProvider({ route: 'minimax', baseURL: 'https://api.minimax.io/anthropic' }),
        'minimax'
    );
    assert.equal(
        classifyQuotaProvider({ route: 'minimax-cn', baseURL: 'https://api.minimaxi.com/anthropic' }),
        'minimax-cn'
    );
    assert.equal(
        classifyQuotaProvider({ route: 'custom', baseURL: 'https://api.minimax.cn/backend' }),
        'minimax-cn'
    );
    assert.equal(
        classifyQuotaProvider({ route: 'custom', baseURL: 'https://token-plan-cn.xiaomimimo.com/v1' }),
        'xiaomi-token-plan-cn'
    );
    assert.equal(
        classifyQuotaProvider({ route: 'custom', baseURL: 'https://token-plan-ams.xiaomimimo.com/v1' }),
        'xiaomi-token-plan-ams'
    );
    assert.equal(
        classifyQuotaProvider({ route: 'custom', baseURL: 'https://token-plan-sgp.xiaomimimo.com/v1' }),
        'xiaomi-token-plan-sgp'
    );
    assert.equal(
        classifyQuotaProvider({ route: 'xiaomi', baseURL: 'https://api.xiaomimimo.com/v1' }),
        null,
        '普通小米 API 路由不是 Token Plan'
    );
    assert.equal(classifyQuotaProvider({ route: 'deepseek-account' }), null);
    assert.equal(classifyQuotaProvider({ route: 'unknown', baseURL: 'https://example.com' }), null);
});

test('自定义中转站 baseURL 不按路由把 key 发去官方端点', () => {
    const relay = 'https://relay.example/v1';
    for (const route of [
        'zai',
        'zai-coding-cn',
        'zhipu',
        'opencode-go',
        'opencode',
        'openai-codex',
        'minimax',
        'minimax-cn',
        'xiaomi-token-plan-cn',
        'xiaomi-token-plan-ams',
        'xiaomi-token-plan-sgp',
    ]) {
        assert.equal(classifyQuotaProvider({ route, baseURL: relay }), null, route);
    }
    assert.equal(classifyQuotaProvider({ route: 'zai', baseURL: 'not a url' }), null, '非法 URL 不可用');
    assert.equal(
        classifyQuotaProvider({
            route: 'zai-coding-cn',
            baseURL: 'https://open.bigmodel.cn.evil.example/v1',
        }),
        null,
        '后缀伪装的主机不可用'
    );
    assert.equal(
        classifyQuotaProvider({
            route: 'xiaomi-token-plan-cn',
            baseURL: 'https://token-plan-cn.xiaomimimo.com.evil.example/v1',
        }),
        null,
        'Token Plan 主机后缀伪装不可用'
    );
    assert.equal(
        classifyQuotaProvider({ route: 'minimax', baseURL: 'https://api.minimax.io.evil.example/anthropic' }),
        null
    );
});

test('额度凭据引用：profile 最优先，fallback 使用 DSH 真实 env 名', () => {
    // DSH 0.2.2-rc.5 PROVIDER_DATA：zai → ZAI_API_KEY，zai-coding-cn →
    // ZAI_CODING_CN_API_KEY，opencode/opencode-go → OPENCODE_API_KEY。
    assert.deepEqual(quotaKeyRefs('glm-intl', {}), ['ZAI_API_KEY']);
    assert.deepEqual(quotaKeyRefs('glm-cn', {}), ['ZAI_CODING_CN_API_KEY']);
    assert.deepEqual(quotaKeyRefs('opencode-go', {}), ['OPENCODE_API_KEY']);
    assert.deepEqual(quotaKeyRefs('minimax', {}), ['MINIMAX_API_KEY']);
    assert.deepEqual(quotaKeyRefs('minimax-cn', {}), ['MINIMAX_CN_API_KEY']);
    assert.deepEqual(quotaKeyRefs('xiaomi-token-plan-cn', {}), ['XIAOMI_TOKEN_PLAN_CN_API_KEY']);
    assert.deepEqual(quotaKeyRefs('xiaomi-token-plan-ams', {}), ['XIAOMI_TOKEN_PLAN_AMS_API_KEY']);
    assert.deepEqual(quotaKeyRefs('xiaomi-token-plan-sgp', {}), ['XIAOMI_TOKEN_PLAN_SGP_API_KEY']);
    // 注册表 nativeAuth.env 与固定 fallback 去重，profile.apiKeyEnv 仍排第一。
    assert.deepEqual(
        quotaKeyRefs('glm-cn', {
            apiKeyEnv: 'MY_ZAI_KEY',
            nativeEnv: ['ZAI_CODING_CN_API_KEY', 'MY_ZAI_KEY'],
        }),
        ['MY_ZAI_KEY', 'ZAI_CODING_CN_API_KEY']
    );
    assert.deepEqual(
        quotaKeyRefs('glm-intl', { apiKeyEnv: ' ', nativeEnv: ['BAD-NAME', 42, 'ZAI_API_KEY'] }),
        ['ZAI_API_KEY'],
        '非法/空引用被忽略'
    );
    assert.deepEqual(quotaKeyRefs('unknown-provider', { apiKeyEnv: 'X_API_KEY' }), ['X_API_KEY']);
});

test('OpenCode Go 解析 rolling / weekly / monthly 三个窗口', () => {
    const body = {
        usage: {
            rolling: { percent: 62.4, resetsAt: '2026-11-22T12:00:00Z' },
            weekly: { percent: 31, resetsAt: 1764000000 },
            monthly: { percent: 18 },
        },
    };
    const windows = parseQuotaPayload('opencode-go', body);
    assert.deepEqual(
        windows.map((item) => [item.key, item.label, item.usedPct]),
        [
            ['rolling', '5h', 62.4],
            ['weekly', '周', 31],
            ['monthly', '月', 18],
        ]
    );
    assert.equal(windows[0].resetAt, Date.parse('2026-11-22T12:00:00Z'));
    assert.equal(windows[1].resetAt, 1764000000000);
});

test('GLM 国内/国际按 type+unit 选 5h 与周窗口，不依赖数组顺序', () => {
    const body = {
        data: {
            limits: [
                { type: 'TIME_LIMIT', unit: 3, percentage: 99 },
                { type: 'TOKENS_LIMIT', unit: 6, percentage: 27, nextResetTime: 1764000000000 },
                { type: 'TOKENS_LIMIT', unit: 3, percentage: 64, nextResetTime: '2026-11-22T18:00:00Z' },
            ],
        },
    };
    for (const provider of ['glm-cn', 'glm-intl']) {
        const windows = parseQuotaPayload(provider, body);
        assert.deepEqual(
            windows.map((item) => [item.key, item.usedPct]),
            [
                ['rolling', 64],
                ['weekly', 27],
            ],
            provider
        );
    }
    assert.equal(
        pickQuotaEntry(body, { list: 'data.limits', types: ['TOKENS_LIMIT'], unit: 6 }).percentage,
        27
    );
});

test('MiniMax remains_percent：5h/周 used percent 字符串与重置时间', () => {
    const body = {
        model_remains: [
            {
                model_name: 'general',
                current_interval_used_percent: '8%',
                current_interval_total_percent: '100%',
                current_interval_status: 1,
                end_time: 1796731215319,
                current_weekly_used_percent: '19%',
                current_weekly_total_percent: '100%',
                current_weekly_status: 1,
                weekly_end_time: 1797274352477,
            },
        ],
        base_resp: { status_code: 0, status_msg: 'success' },
    };
    for (const id of ['minimax', 'minimax-cn']) {
        const windows = parseQuotaPayload(id, body);
        assert.deepEqual(
            windows.map((item) => [item.key, item.label, item.usedPct]),
            [
                ['rolling', '5h', 8],
                ['weekly', '周', 19],
            ],
            id
        );
        assert.equal(windows[0].resetAt, 1796731215319);
        assert.equal(windows[1].resetAt, 1797274352477);
    }
});

test('MiniMax 旧字段与状态：remaining/count 回退、无限制窗口跳过、鉴权业务码', () => {
    const legacy = parseQuotaPayload('minimax', {
        model_remains: [
            {
                model_name: 'general',
                current_interval_total_count: 1000,
                current_interval_usage_count: 250,
                current_interval_remaining_percent: 75,
                current_weekly_total_count: 1000,
                current_weekly_usage_count: 400,
                current_weekly_remaining_percent: 60,
                end_time: 1793959200000,
                weekly_end_time: 1794182400000,
            },
        ],
    });
    assert.deepEqual(
        legacy.map((item) => [item.key, item.usedPct]),
        [
            ['rolling', 25],
            ['weekly', 40],
        ],
        'remaining percent 优先于次数'
    );
    const countOnly = parseQuotaPayload('minimax', {
        model_remains: [
            {
                current_interval_total_count: 1000,
                current_interval_usage_count: 250,
                current_weekly_total_count: 1000,
                current_weekly_usage_count: 400,
            },
        ],
    });
    assert.deepEqual(
        countOnly.map((item) => [item.key, item.usedPct]),
        [
            ['rolling', 75],
            ['weekly', 60],
        ],
        '仅有次数时 usage_count 按剩余次数换算'
    );
    const scale = parseQuotaPayload('minimax', {
        model_remains: [
            {
                model_name: 'general',
                current_interval_status: 3,
                current_interval_used_percent: '0%',
                current_weekly_status: 1,
                current_weekly_used_percent: '30%',
                weekly_end_time: 1794182400000,
            },
        ],
    });
    assert.deepEqual(
        scale.map((item) => item.key),
        ['weekly'],
        'status=3 的无限制窗口不显示'
    );
    const exhausted = parseQuotaPayload('minimax', {
        model_remains: [{ model_name: 'general', current_interval_status: 2, end_time: 1793959200000 }],
    });
    assert.equal(exhausted[0].usedPct, 100, 'status=2 且没有百分比时按已用尽处理');
    assert.equal(parseQuotaPayload('minimax', { base_resp: { status_code: 1016 } }), null);
    assert.equal(parseQuotaPayload('minimax', { model_remains: [] }), null);
    assert.equal(parseQuotaPayload('minimax', { model_remains: [{ model_name: 'video' }] }), null);
    assert.equal(parseQuotaPayload('minimax-cn', null), null);
});

test('小米 MiMo Token Plan：月/年周期识别、积分换算已用百分比与 UTC end_at', () => {
    const body = {
        object: 'token_plan',
        plan_code: 'pro',
        period: { start_at: '2026-09-21 23:59:59', end_at: '2027-09-21 23:59:59' },
        quota: { total_credits: 10000000, used_credits: 1500000, remaining_credits: 8500000 },
        auto_renew: false,
    };
    const windows = parseQuotaPayload('xiaomi-token-plan-cn', body);
    assert.equal(windows.length, 1);
    assert.equal(windows[0].key, 'yearly');
    assert.equal(windows[0].label, '年');
    assert.equal(windows[0].usedPct, 15);
    assert.equal(windows[0].resetAt, Date.parse('2027-09-21T23:59:59Z'));
    const monthly = parseQuotaPayload('xiaomi-token-plan-cn', {
        period: { start_at: '2026-09-21 00:00:00', end_at: '2026-10-21 00:00:00' },
        quota: { total_credits: 1000, used_credits: 250 },
    });
    assert.equal(monthly[0].key, 'monthly');
    assert.equal(monthly[0].label, '月');
    const wrapped = parseQuotaPayload('xiaomi-token-plan-ams', {
        data: {
            quota: { total_credits: 100, remaining_credits: 20 },
            period: { end_at: '2027-01-17 23:59:59' },
        },
    });
    assert.equal(wrapped[0].usedPct, 80);
    assert.equal(wrapped[0].resetAt, Date.parse('2027-01-17T23:59:59Z'));
    assert.equal(wrapped[0].key, 'monthly', '缺少 start_at 时按月度兜底');
    const mixed = parseQuotaPayload('xiaomi-token-plan-sgp', {
        data: { period: { start_at: '2027-01-01 00:00:00', end_at: '2028-01-01 00:00:00' } },
        quota: { total_credits: 100, remaining_credits: 25 },
    });
    assert.equal(mixed[0].key, 'yearly', 'quota 在顶层时仍读取 data.period');
    assert.equal(mixed[0].usedPct, 75);
    const usedOnly = parseQuotaPayload('xiaomi-token-plan-sgp', {
        quota: { total_credits: 100, used_credits: 30 },
    });
    assert.equal(usedOnly[0].usedPct, 30);
    assert.equal(usedOnly[0].resetAt, null);
    assert.equal(parseQuotaPayload('xiaomi-token-plan-sgp', { quota: { total_credits: 0 } }), null);
    assert.equal(
        parseQuotaPayload('xiaomi-token-plan-sgp', {
            quota: { total_credits: 100, remaining_credits: 150 },
        }),
        null
    );
    assert.equal(parseQuotaPayload('xiaomi-token-plan-sgp', { quota: { total_credits: 100 } }), null);
    assert.equal(parseQuotaPayload('xiaomi-token-plan-sgp', {}), null);
});

test('MiniMax 业务错误码映射与小米端点固定：只向官方主机发 Bearer', async () => {
    const original = globalThis.fetch;
    const calls = [];
    const respond = (body) => async (url, init) => {
        calls.push([url, init.headers.Authorization]);
        return { status: 200, ok: true, json: async () => body };
    };
    try {
        globalThis.fetch = respond({ base_resp: { status_code: 1016, status_msg: 'invalid api key' } });
        await assert.rejects(fetchQuota('minimax', 'sk-test'), (e) => e.code === 'auth');
        assert.deepEqual(calls.pop(), [
            'https://api.minimax.io/backend/account/token_plan/remains_percent',
            'Bearer sk-test',
        ]);
        globalThis.fetch = respond({ base_resp: { status_code: 1003 } });
        await assert.rejects(fetchQuota('minimax-cn', 'sk-cn'), (e) => e.code === 'auth');
        assert.deepEqual(calls.pop(), [
            'https://api.minimax.cn/backend/account/token_plan/remains_percent',
            'Bearer sk-cn',
        ]);
        globalThis.fetch = respond({ base_resp: { status_code: 1008 } });
        await assert.rejects(fetchQuota('minimax', 'sk-test'), (e) => e.code === 'quota');
        calls.pop();
        globalThis.fetch = respond({ status_code: 1016, status_msg: 'invalid api key' });
        await assert.rejects(fetchQuota('minimax', 'sk-test'), (e) => e.code === 'auth');
        calls.pop();
        globalThis.fetch = respond({ data: { status_code: 1004, status_msg: 'authorized error' } });
        await assert.rejects(fetchQuota('minimax-cn', 'sk-cn'), (e) => e.code === 'auth');
        calls.pop();
        globalThis.fetch = respond({ base_resp: { status_code: 9999 } });
        await assert.rejects(fetchQuota('minimax', 'sk-test'), (e) => e.code === 'upstream');
        globalThis.fetch = respond({
            quota: { total_credits: 10, used_credits: 5, remaining_credits: 5 },
            period: { end_at: '2027-01-17 23:59:59' },
        });
        const result = await fetchQuota('xiaomi-token-plan-ams', 'tp-test');
        assert.equal(result.windows[0].usedPct, 50);
        assert.deepEqual(calls.pop(), [
            'https://token-plan-ams.xiaomimimo.com/v1/platform/token_plan',
            'Bearer tp-test',
        ]);
        for (const [id, url] of [
            ['xiaomi-token-plan-cn', 'https://token-plan-cn.xiaomimimo.com/v1/platform/token_plan'],
            ['xiaomi-token-plan-sgp', 'https://token-plan-sgp.xiaomimimo.com/v1/platform/token_plan'],
        ]) {
            globalThis.fetch = respond({
                quota: { total_credits: 10, used_credits: 5, remaining_credits: 5 },
            });
            await fetchQuota(id, 'tp-test');
            assert.deepEqual(calls.pop(), [url, 'Bearer tp-test']);
        }
    } finally {
        globalThis.fetch = original;
    }
});

test('Codex rate_limits 字段容错：used/remaining/reset 秒与绝对时间', () => {
    const nowMs = Date.now();
    const futureSeconds = Math.floor((nowMs + 86_400_000) / 1000);
    const windows = normalizeCodexRateLimits(
        {
            primary: { used_percent: 42, resets_in_seconds: 3600 },
            secondary: { remaining_percent: 70, resets_at: futureSeconds },
            plan_type: 'plus',
        },
        { nowMs }
    );
    assert.equal(windows.planType, 'plus');
    assert.equal(windows.windows[0].usedPct, 42);
    assert.equal(windows.windows[0].resetAt, nowMs + 3_600_000, '相对秒数按采样时刻换算');
    assert.equal(windows.windows[1].usedPct, 30);
    assert.equal(windows.windows[1].resetAt, futureSeconds * 1000);
});

test('Codex 旧日志的 resetAt 已过期时整窗判过期，不再保留旧 usedPct', () => {
    const now = Date.now();
    const stale = normalizeCodexRateLimits(
        {
            primary: { used_percent: 42, resets_in_seconds: 60 },
            secondary: { used_percent: 10, resets_at: Math.floor((now - 3_600_000) / 1000) },
        },
        { nowMs: now - 2 * 3_600_000 }
    );
    assert.deepEqual(stale.windows, [], 'resetAt 已过的窗口不能继续当成当前值');
    assert.equal(stale.expiredWindows, 2);
    // 采样时刻很新时仍保留 reset。
    const fresh = normalizeCodexRateLimits({ primary: { used_percent: 5, resets_in_seconds: 600 } });
    assert.ok(fresh.windows[0].resetAt > Date.now());
});

test('从 Codex JSONL 末尾取最新非空 rate_limits', () => {
    const text = [
        JSON.stringify({ type: 'event', payload: { rate_limits: null } }),
        JSON.stringify({
            type: 'event',
            payload: { rate_limits: { primary: { used_percent: 10, resets_in_seconds: 60 } } },
        }),
        JSON.stringify({ type: 'event', payload: {} }),
    ].join('\n');
    const rl = findCodexRateLimits(text);
    assert.equal(rl.primary.used_percent, 10);
    assert.equal(findCodexRateLimits('not json\n{}'), null);
});

test('Codex 本地日志目录：读取最新 rate_limits，不联网', async () => {
    const root = await mkdtemp(join(tmpdir(), 'wp-codex-'));
    const dir = join(root, 'sessions', '2026', '11', '22');
    await mkdir(dir, { recursive: true });
    await writeFile(
        join(dir, 'rollout-test.jsonl'),
        [
            JSON.stringify({ type: 'event' }),
            JSON.stringify({
                type: 'event',
                payload: {
                    rate_limits: {
                        primary: { used_percent: 55, resets_in_seconds: 120 },
                        secondary: { used_percent: 20 },
                    },
                },
            }),
        ].join('\n')
    );
    const previous = process.env.CODEX_HOME;
    process.env.CODEX_HOME = root;
    try {
        const result = await readCodexQuota();
        assert.equal(result.ok, true);
        assert.equal(result.windows[0].usedPct, 55);
        assert.equal(result.windows[1].usedPct, 20);
    } finally {
        if (previous === undefined) delete process.env.CODEX_HOME;
        else process.env.CODEX_HOME = previous;
        await rm(root, { recursive: true, force: true });
    }
});

test('Codex 日志文件 mtime 很旧时丢弃已过期的 reset', async () => {
    const root = await mkdtemp(join(tmpdir(), 'wp-codex-stale-'));
    const dir = join(root, 'sessions', '2026', '11', '22');
    await mkdir(dir, { recursive: true });
    const file = join(dir, 'rollout-stale.jsonl');
    await writeFile(
        file,
        JSON.stringify({
            type: 'event',
            payload: { rate_limits: { primary: { used_percent: 42, resets_in_seconds: 60 } } },
        })
    );
    const old = new Date(Date.now() - 2 * 3_600_000);
    await utimes(file, old, old);
    const previous = process.env.CODEX_HOME;
    process.env.CODEX_HOME = root;
    try {
        const result = await readCodexQuota();
        assert.equal(result.ok, true);
        assert.deepEqual(result.windows, [], '旧日志里已过期的 reset 窗口整窗丢弃');
        assert.equal(result.expired, true);
    } finally {
        if (previous === undefined) delete process.env.CODEX_HOME;
        else process.env.CODEX_HOME = previous;
        await rm(root, { recursive: true, force: true });
    }
});

test('Codex 窗口过期判定：采样时刻超过窗口长度即丢弃该窗口 usedPct', () => {
    const now = Date.now();
    const twoHoursOld = normalizeCodexRateLimits(
        {
            primary: { used_percent: 50, window_minutes: 300 },
            secondary: { used_percent: 27, window_minutes: 10080 },
        },
        { nowMs: now - 2 * 3_600_000 }
    );
    assert.deepEqual(
        twoHoursOld.windows.map((item) => [item.key, item.usedPct]),
        [
            ['rolling', 50],
            ['weekly', 27],
        ],
        '2 小时前的日志仍在 5h / 周窗口内，保留 usedPct'
    );
    const sixHoursOld = normalizeCodexRateLimits(
        {
            primary: { used_percent: 50, window_minutes: 300 },
            secondary: { used_percent: 27, window_minutes: 10080 },
        },
        { nowMs: now - 6 * 3_600_000 }
    );
    assert.deepEqual(
        sixHoursOld.windows.map((item) => item.key),
        ['weekly'],
        '5h 窗口已过期，周窗口仍有效'
    );
    assert.equal(sixHoursOld.expiredWindows, 1, '过期窗口数单独统计，不混进 windows');
    const allStale = normalizeCodexRateLimits(
        {
            primary: { used_percent: 50 },
            secondary: { used_percent: 27 },
        },
        { nowMs: now - 8 * 24 * 3_600_000 }
    );
    assert.deepEqual(allStale.windows, [], '全部窗口过期时返回空数组');
    assert.equal(allStale.expiredWindows, 2);
    assert.equal(normalizeCodexRateLimits(null, { nowMs: now }), null);
    assert.equal(
        normalizeCodexRateLimits({}, { nowMs: now }),
        null,
        '没有 primary/secondary 数据视为没有额度信息'
    );
});

test('Codex rate-limit 事件自身时间戳过期时不返回 usedPct（即使文件 mtime 很新）', async () => {
    const root = await mkdtemp(join(tmpdir(), 'wp-codex-event-time-'));
    const dir = join(root, 'sessions', '2026', '11', '22');
    await mkdir(dir, { recursive: true });
    const file = join(dir, 'rollout-event-time.jsonl');
    const stale = new Date(Date.now() - 6 * 3_600_000).toISOString();
    await writeFile(
        file,
        [
            JSON.stringify({ type: 'event' }),
            JSON.stringify({
                timestamp: stale,
                type: 'event_msg',
                payload: { rate_limits: { primary: { used_percent: 50, window_minutes: 300 } } },
            }),
        ].join('\n')
    );
    // 文件 mtime 是新的（之后又追加过别的事件），但 rate_limits 事件本身是 6h 前
    const previous = process.env.CODEX_HOME;
    process.env.CODEX_HOME = root;
    try {
        const result = await readCodexQuota();
        assert.equal(result.ok, true);
        assert.deepEqual(result.windows, [], '超过 5h 窗口长度：不把 50% 当当前值');
        assert.equal(result.expired, true);
        assert.ok(Math.abs(result.at - Date.parse(stale)) < 1000, 'at 保留采样时刻');
    } finally {
        if (previous === undefined) delete process.env.CODEX_HOME;
        else process.env.CODEX_HOME = previous;
        await rm(root, { recursive: true, force: true });
    }
});

test('Codex 日志全部窗口过期时返回 windows: [] 与 at 采样时间', async () => {
    const root = await mkdtemp(join(tmpdir(), 'wp-codex-all-stale-'));
    const dir = join(root, 'sessions', '2026', '11', '22');
    await mkdir(dir, { recursive: true });
    const file = join(dir, 'rollout-all-stale.jsonl');
    await writeFile(
        file,
        JSON.stringify({
            type: 'event',
            payload: {
                rate_limits: {
                    primary: { used_percent: 50 },
                    secondary: { used_percent: 27 },
                },
            },
        })
    );
    // 8 天前的日志：5h 与周默认窗口长度都已超过
    const old = new Date(Date.now() - 8 * 24 * 3_600_000);
    await utimes(file, old, old);
    const previous = process.env.CODEX_HOME;
    process.env.CODEX_HOME = root;
    try {
        const result = await readCodexQuota();
        assert.equal(result.ok, true);
        assert.deepEqual(result.windows, []);
        assert.equal(result.expired, true);
        assert.equal(result.provider, 'codex');
        assert.ok(Math.abs(result.at - old.getTime()) < 5000, 'at 保留日志采样时刻');
    } finally {
        if (previous === undefined) delete process.env.CODEX_HOME;
        else process.env.CODEX_HOME = previous;
        await rm(root, { recursive: true, force: true });
    }
});

test('额度接口先按 HTTP 状态分类错误，非 JSON 正文不抛解析异常', async () => {
    const original = globalThis.fetch;
    const respond =
        (status, body, throwJson = false) =>
        async () => ({
            status,
            ok: status >= 200 && status < 300,
            json: async () => {
                if (throwJson) throw new SyntaxError('Unexpected token <');
                return body;
            },
        });
    try {
        globalThis.fetch = respond(401, null, true);
        await assert.rejects(fetchQuota('glm-cn', 'sk-test'), (e) => e.code === 'auth', 'HTML 401 仍是 auth');
        globalThis.fetch = respond(403, {});
        await assert.rejects(fetchQuota('glm-intl', 'sk-test'), (e) => e.code === 'auth');
        globalThis.fetch = respond(402, {});
        await assert.rejects(fetchQuota('glm-cn', 'sk-test'), (e) => e.code === 'quota');
        globalThis.fetch = respond(500, null, true);
        await assert.rejects(fetchQuota('opencode-go', 'sk-test'), (e) => e.code === 'upstream');
        globalThis.fetch = respond(200, null, true);
        await assert.rejects(fetchQuota('opencode-go', 'sk-test'), (e) => e.code === 'protocol');
        globalThis.fetch = respond(200, { usage: { rolling: { percent: 10 } } });
        const result = await fetchQuota('opencode-go', 'sk-test');
        assert.equal(result.windows[0].usedPct, 10);
    } finally {
        globalThis.fetch = original;
    }
});

test('所有额度厂商都有固定端点；HTTP 厂商有至少一个窗口定义', () => {
    for (const [id, def] of Object.entries(QUOTA_PROVIDERS)) {
        assert.equal(def.id, id);
        assert.ok(def.label);
        if (def.kind === 'http') {
            assert.match(def.url, /^https:\/\//);
            assert.ok(Array.isArray(def.refs) && def.refs.length > 0);
            assert.ok(Array.isArray(def.windows) && def.windows.length > 0);
        } else {
            // 本地厂商（Codex）的窗口来自日志里的 rate_limits，不维护静态窗口元数据
            assert.equal(def.windows, undefined, id + ' 不应保留从未被读取的 windows 元数据');
        }
    }
});

test('Codex CODEX_HOME：~ 前缀展开到家目录，纯空白回落 ~/.codex 而非相对路径', async () => {
    const root = await mkdtemp(join(tmpdir(), 'wp-codex-home-'));
    const fakeHome = join(root, 'home');
    const codexDir = join(fakeHome, 'codex-home');
    const logDir = join(codexDir, 'sessions', '2026', '11', '22');
    await mkdir(logDir, { recursive: true });
    await writeFile(
        join(logDir, 'rollout.jsonl'),
        JSON.stringify({
            type: 'event',
            payload: { rate_limits: { primary: { used_percent: 21, resets_in_seconds: 120 } } },
        })
    );
    const prevHome = process.env.HOME;
    const prevProfile = process.env.USERPROFILE;
    const prevCodex = process.env.CODEX_HOME;
    const prevCwd = process.cwd();
    process.env.HOME = fakeHome;
    process.env.USERPROFILE = fakeHome;
    try {
        process.env.CODEX_HOME = '~/codex-home';
        const tilde = await readCodexQuota();
        assert.equal(tilde.ok, true);
        assert.equal(tilde.windows[0].usedPct, 21, '~ 应展开到家目录');

        // 纯空白应回落到 ~/.codex（这里不存在日志），不能读当前目录下的 ./sessions
        const cwdDir = join(root, 'cwd');
        const wrongDir = join(cwdDir, 'sessions', '2026', '11', '22');
        await mkdir(wrongDir, { recursive: true });
        await writeFile(
            join(wrongDir, 'rollout-wrong.jsonl'),
            JSON.stringify({
                type: 'event',
                payload: { rate_limits: { primary: { used_percent: 99, resets_in_seconds: 120 } } },
            })
        );
        process.chdir(cwdDir);
        process.env.CODEX_HOME = '   ';
        const blank = await readCodexQuota();
        assert.equal(blank.ok, false);
        assert.equal(blank.errorCode, 'no-logs');
    } finally {
        process.chdir(prevCwd);
        if (prevHome === undefined) delete process.env.HOME;
        else process.env.HOME = prevHome;
        if (prevProfile === undefined) delete process.env.USERPROFILE;
        else process.env.USERPROFILE = prevProfile;
        if (prevCodex === undefined) delete process.env.CODEX_HOME;
        else process.env.CODEX_HOME = prevCodex;
        await rm(root, { recursive: true, force: true });
    }
});

test('额度来源分类拒绝路由与 baseURL 指向不同官方服务商（防 A 路由 key 发给 B）', () => {
    assert.equal(
        classifyQuotaProvider({ route: 'zai', baseURL: 'https://api.minimax.io/anthropic' }),
        null,
        'zai 路由配到 MiniMax 官方主机必须拒绝'
    );
    assert.equal(
        classifyQuotaProvider({ route: 'minimax', baseURL: 'https://api.z.ai/api/coding' }),
        null,
        'minimax 路由配到 z.ai 官方主机必须拒绝'
    );
    assert.equal(
        classifyQuotaProvider({ route: 'minimax-cn', baseURL: 'https://api.minimax.io/anthropic' }),
        null
    );
    // 未映射的自定义路由仍可按官方主机识别。
    assert.equal(
        classifyQuotaProvider({ route: 'my-gateway', baseURL: 'https://api.z.ai/api/coding' }),
        'glm-intl'
    );
});

test('Codex 多文件按事件时间戳选最新样本，而不是按文件 mtime', async () => {
    const root = await mkdtemp(join(tmpdir(), 'wp-codex-mtime-'));
    const dir = join(root, 'sessions');
    await mkdir(dir, { recursive: true });
    const now = Date.now();
    const fileA = join(dir, 'a.jsonl');
    const fileB = join(dir, 'b.jsonl');
    // A 文件 mtime 更新，但 rate_limits 事件是 2 小时前的 80%
    await writeFile(
        fileA,
        JSON.stringify({
            timestamp: new Date(now - 2 * 3_600_000).toISOString(),
            payload: {
                rate_limits: {
                    primary: { used_percent: 80, resets_in_seconds: 3600, window_minutes: 300 },
                },
            },
        })
    );
    // B 文件 mtime 稍旧，但 rate_limits 事件是 5 分钟前的 10%
    await writeFile(
        fileB,
        JSON.stringify({
            timestamp: new Date(now - 5 * 60_000).toISOString(),
            payload: {
                rate_limits: {
                    primary: { used_percent: 10, resets_in_seconds: 3600, window_minutes: 300 },
                },
            },
        })
    );
    await utimes(fileA, new Date(now), new Date(now));
    await utimes(fileB, new Date(now - 5 * 60_000), new Date(now - 5 * 60_000));
    const previous = process.env.CODEX_HOME;
    process.env.CODEX_HOME = root;
    try {
        const result = await readCodexQuota();
        assert.equal(result.ok, true);
        assert.equal(result.windows[0].usedPct, 10, '应返回事件时间更新的样本（10%）');
        assert.ok(result.at >= now - 10 * 60_000);
    } finally {
        if (previous === undefined) delete process.env.CODEX_HOME;
        else process.env.CODEX_HOME = previous;
        await rm(root, { recursive: true, force: true });
    }
});
