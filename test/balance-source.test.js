import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { apply } from '../lib/index.js';
import {
    balanceErrorCode,
    balanceErrorMessage,
    classifyBalanceSource,
    planKindOf,
    proxyEnvPresence,
} from '../lib/balance-source.js';

function entry(provider, displayName, defaultBaseURL, settingsNs = 'llm-pi-ai') {
    return {
        provider,
        displayName,
        settingsNs,
        settingsPath: ['providers', provider],
        defaultBaseURL,
    };
}

const PROVIDERS = [
    entry('deepseek-account', 'DeepSeek Account', 'https://api.deepseek.com', 'llm-deepseek-account'),
    entry('deepseek-official', 'DeepSeek', 'https://api.deepseek.com', 'llm-deepseek'),
    entry('kimi-coding', 'Kimi Coding', 'https://api.kimi.com/coding/v1'),
    entry('minimax', 'MiniMax', 'https://api.minimax.io/anthropic'),
    entry('minimax-cn', 'MiniMax CN', 'https://api.minimaxi.com/anthropic'),
    entry('xiaomi-token-plan-cn', 'Xiaomi Token Plan CN', 'https://token-plan-cn.xiaomimimo.com/v1'),
    entry('zai', 'GLM Coding', 'https://api.z.ai/api/coding/paas/v4'),
    entry('qwen-token-plan', 'Qwen Token Plan', 'https://token-plan.example/v1'),
    entry('openai-codex', 'ChatGPT Codex', 'https://chatgpt.com/backend-api'),
    entry('moonshotai-cn', 'Kimi', 'https://api.moonshot.cn/v1', 'llm-moonshot'),
    entry('custom-gateway', 'Relay', 'https://relay.example/v1'),
];

function createHost({ balance = {}, credentials = null, providers = PROVIDERS, settingsByNs = {} } = {}) {
    const routes = new Map();
    const ctx = {
        settings: {
            register() {},
            get(ns) {
                if (ns === 'whale-pet') return { balance };
                if (Object.prototype.hasOwnProperty.call(settingsByNs, ns)) return settingsByNs[ns];
                return undefined;
            },
        },
        get(name) {
            if (name === 'llm') return { listConfigurableProviders: () => providers };
            if (name === 'credentials') return credentials;
            return undefined;
        },
        effect(register) {
            return register();
        },
        webServer: {
            register(route) {
                routes.set(route.path, route.handler);
                return () => {};
            },
        },
    };
    apply(ctx, {});
    return routes;
}

async function invokeJson(handler, url) {
    const req = Readable.from([]);
    req.method = 'GET';
    req.url = url;
    req.headers = {
        host: 'localhost:8123',
        origin: 'http://localhost:8123',
        'sec-fetch-site': 'same-origin',
    };
    req.socket = { remoteAddress: '127.0.0.1' };
    let status;
    let body = '';
    const res = {
        writeHead(nextStatus) {
            status = nextStatus;
        },
        end(chunk = '') {
            body += String(chunk);
        },
    };
    await handler(req, res);
    return { status, body: JSON.parse(body) };
}

test('来源分类：account 先于钱包、coding plan 先于 wallet', () => {
    assert.deepEqual(
        classifyBalanceSource({
            route: 'deepseek-account',
            baseURL: 'https://api.deepseek.com',
        }),
        { source: 'account', provider: 'deepseek', reason: 'account' }
    );
    assert.equal(
        classifyBalanceSource({
            route: 'kimi-coding',
            baseURL: 'https://api.kimi.com/coding/v1',
        }).source,
        'plan'
    );
    assert.equal(classifyBalanceSource({ route: 'zai' }).source, 'plan');
    assert.equal(classifyBalanceSource({ route: 'qwen-token-plan' }).source, 'plan');
    assert.equal(classifyBalanceSource({ route: 'openai-codex' }).source, 'plan');
    assert.equal(classifyBalanceSource({ route: 'github-copilot' }).source, 'plan');
    assert.equal(
        classifyBalanceSource({ route: 'minimax', baseURL: 'https://api.minimax.io/anthropic' }).source,
        'plan'
    );
    assert.equal(
        classifyBalanceSource({ route: 'minimax-cn', baseURL: 'https://api.minimaxi.com/anthropic' }).source,
        'plan'
    );
    assert.equal(
        classifyBalanceSource({
            route: 'xiaomi-token-plan-cn',
            baseURL: 'https://token-plan-cn.xiaomimimo.com/v1',
        }).source,
        'plan'
    );
    assert.equal(classifyBalanceSource({ route: 'qwen-token-plan-individual-cn' }).source, 'plan');
    assert.equal(
        classifyBalanceSource({ route: 'minimax', baseURL: 'https://relay.example/v1' }).source,
        'plan',
        '套餐路由仍显示套餐计费；额度查询另行拒绝非官方 baseURL'
    );
    assert.equal(
        classifyBalanceSource({ route: 'xiaomi', baseURL: 'https://api.xiaomimimo.com/v1' }).source,
        'unsupported'
    );
    assert.equal(
        classifyBalanceSource({ route: 'relay', baseURL: 'https://relay.example/coding/v1' }).source,
        'plan'
    );
});

test('钱包只认已验证 origin；未知自定义 baseURL 不猜', () => {
    assert.deepEqual(
        classifyBalanceSource({
            route: 'deepseek-official',
            baseURL: 'https://api.deepseek.com',
        }).source,
        'wallet'
    );
    assert.equal(classifyBalanceSource({ route: 'deepseek-official', baseURL: '' }).source, 'wallet');
    assert.equal(
        classifyBalanceSource({ route: 'moonshotai-cn', baseURL: 'https://api.moonshot.cn/v1' }).source,
        'wallet'
    );
    assert.equal(
        classifyBalanceSource({ route: 'moonshotai', baseURL: 'https://api.moonshot.ai/v1' }).source,
        'unsupported'
    );
    assert.equal(
        classifyBalanceSource({
            route: 'deepseek-official',
            baseURL: 'https://api.moonshot.cn/v1',
        }).source,
        'unsupported',
        '已知钱包路由不能把 key 发去另一个服务商'
    );
    assert.equal(
        classifyBalanceSource({ route: 'relay', baseURL: 'https://relay.example/v1' }).source,
        'unsupported'
    );
    assert.equal(classifyBalanceSource({ route: 'kimi' }).source, 'unsupported');
});

test('planKind 与错误码/代理变量只返回稳定摘要', () => {
    assert.equal(planKindOf('qwen-token-plan', ''), 'token-plan');
    assert.equal(planKindOf('openai-codex', ''), 'subscription');
    assert.equal(planKindOf('kimi-coding', ''), 'coding-plan');
    assert.equal(balanceErrorCode({ name: 'TimeoutError' }), 'timeout');
    assert.equal(balanceErrorCode({ cause: { code: 'ECONNREFUSED' } }), 'network');
    assert.equal(balanceErrorCode({ cause: { code: 'CERT_HAS_EXPIRED' } }), 'tls');
    assert.equal(balanceErrorCode(new Error('x')), 'protocol');
    assert.ok(balanceErrorMessage('timeout').includes('超时'));
    const env = {
        HTTPS_PROXY: 'http://user:secret@proxy:8080',
        http_proxy: '',
    };
    assert.deepEqual(proxyEnvPresence(env), {
        http: false,
        https: true,
        all: false,
        noProxy: false,
    });
    assert.equal(JSON.stringify(proxyEnvPresence(env)).includes('secret'), false);
});

test('meta 分类不解析凭据：account / plan / wallet 未授权', async () => {
    const calls = [];
    const credentials = {
        resolve(ref) {
            calls.push(ref);
            return Promise.resolve(undefined);
        },
    };
    const routes = createHost({
        balance: { allowApiKey: false },
        credentials,
    });
    const handler = routes.get('/whale-pet/api/balance');

    const account = await invokeJson(
        handler,
        '/whale-pet/api/balance?mode=meta&route=deepseek-account&model=deepseek-flash'
    );
    assert.equal(account.status, 200);
    assert.equal(account.body.source, 'account');
    assert.equal(account.body.requiresConsent, false);

    const plan = await invokeJson(
        handler,
        '/whale-pet/api/balance?mode=meta&route=kimi-coding&model=kimi-k2'
    );
    assert.equal(plan.body.source, 'plan');
    assert.equal(plan.body.planKind, 'coding-plan');

    const minimax = await invokeJson(
        handler,
        '/whale-pet/api/balance?mode=meta&route=minimax&model=minimax-m2'
    );
    assert.equal(minimax.body.source, 'plan');
    assert.equal(minimax.body.planKind, 'coding-plan');

    const xiaomi = await invokeJson(
        handler,
        '/whale-pet/api/balance?mode=meta&route=xiaomi-token-plan-cn&model=mimo-v2'
    );
    assert.equal(xiaomi.body.source, 'plan');
    assert.equal(xiaomi.body.planKind, 'token-plan');

    const wallet = await invokeJson(
        handler,
        '/whale-pet/api/balance?mode=meta&route=deepseek-official&model=deepseek-chat'
    );
    assert.equal(wallet.body.source, 'wallet');
    assert.equal(wallet.body.requiresConsent, true);

    const data = await invokeJson(
        handler,
        '/whale-pet/api/balance?route=deepseek-official&model=deepseek-chat'
    );
    assert.equal(data.status, 200);
    assert.equal(data.body.status, 'consent-required');
    assert.deepEqual(calls, [], 'meta 和未授权数据请求都不能碰 credentials.resolve');
});

test('account/plan 数据端点不进入 key 分支，未知路由明确 unsupported', async () => {
    const calls = [];
    const routes = createHost({
        balance: { allowApiKey: true },
        credentials: {
            resolve(ref) {
                calls.push(ref);
                return Promise.resolve(undefined);
            },
        },
    });
    const handler = routes.get('/whale-pet/api/balance');

    const account = await invokeJson(
        handler,
        '/whale-pet/api/balance?route=deepseek-account&model=deepseek-flash'
    );
    assert.equal(account.body.status, 'use-account-remote');
    assert.equal(account.body.ok, false);

    const plan = await invokeJson(handler, '/whale-pet/api/balance?route=openai-codex&model=gpt-5');
    assert.equal(plan.body.status, 'plan');
    assert.equal(plan.body.ok, false);

    const unknown = await invokeJson(handler, '/whale-pet/api/balance?route=relay&model=x');
    assert.equal(unknown.body.status, 'unsupported');
    assert.equal(unknown.body.unsupported, true);
    assert.deepEqual(calls, []);
});

test('钱包已授权时才会进入 credentials.resolve', async () => {
    const calls = [];
    const routes = createHost({
        balance: { allowApiKey: true },
        credentials: {
            resolve(ref) {
                calls.push(ref);
                return Promise.resolve(undefined);
            },
        },
    });
    const handler = routes.get('/whale-pet/api/balance');
    const result = await invokeJson(
        handler,
        '/whale-pet/api/balance?route=deepseek-official&model=deepseek-chat'
    );
    assert.equal(result.status, 200);
    assert.equal(result.body.source, 'wallet');
    assert.equal(result.body.status, 'error');
    assert.equal(result.body.errorCode, 'missing-key');
    assert.ok(calls.length > 0, '授权后才解析 key');
});

// ---------------------------------------------------------------------------
// 新版套餐额度（MiniMax / 小米）的宿主 quota 路由集成测试
// 覆盖：resolveQuotaConfig → quotaKeyRefs → credentials.resolve → fetchQuota → 响应
// ---------------------------------------------------------------------------

function quotaEntry(provider, displayName, defaultBaseURL, envVar) {
    return { ...entry(provider, displayName, defaultBaseURL), nativeAuth: { env: [envVar] } };
}

const QUOTA_PROVIDER_FIXTURES = [
    quotaEntry('minimax', 'MiniMax', 'https://api.minimax.io/anthropic', 'MINIMAX_API_KEY'),
    quotaEntry('minimax-cn', 'MiniMax CN', 'https://api.minimaxi.com/anthropic', 'MINIMAX_CN_API_KEY'),
    quotaEntry(
        'xiaomi-token-plan-cn',
        'Xiaomi Token Plan CN',
        'https://token-plan-cn.xiaomimimo.com/v1',
        'XIAOMI_TOKEN_PLAN_CN_API_KEY'
    ),
    quotaEntry(
        'xiaomi-token-plan-ams',
        'Xiaomi Token Plan AMS',
        'https://token-plan-ams.xiaomimimo.com/v1',
        'XIAOMI_TOKEN_PLAN_AMS_API_KEY'
    ),
    quotaEntry(
        'xiaomi-token-plan-sgp',
        'Xiaomi Token Plan SGP',
        'https://token-plan-sgp.xiaomimimo.com/v1',
        'XIAOMI_TOKEN_PLAN_SGP_API_KEY'
    ),
];

const MINIMAX_QUOTA_BODY = {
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

const MINIMAX_QUOTA_WINDOWS = [
    { key: 'rolling', label: '5h', usedPct: 8, resetAt: 1796731215319 },
    { key: 'weekly', label: '周', usedPct: 19, resetAt: 1797274352477 },
];

async function withMockFetch(impl, run) {
    const original = globalThis.fetch;
    globalThis.fetch = impl;
    try {
        await run();
    } finally {
        globalThis.fetch = original;
    }
}

function clearQuotaEnv() {
    const refs = [
        'MINIMAX_API_KEY',
        'MINIMAX_CN_API_KEY',
        'XIAOMI_TOKEN_PLAN_CN_API_KEY',
        'XIAOMI_TOKEN_PLAN_AMS_API_KEY',
        'XIAOMI_TOKEN_PLAN_SGP_API_KEY',
    ];
    const saved = refs.map((ref) => [ref, process.env[ref]]);
    for (const [ref] of saved) delete process.env[ref];
    return () => {
        for (const [ref, value] of saved) {
            if (value === undefined) delete process.env[ref];
            else process.env[ref] = value;
        }
    };
}

test('quota 路由：MiniMax / 小米走凭据服务、固定官方端点并解析成窗口', async () => {
    const calls = [];
    const resolved = [];
    const credentials = {
        async resolve(ref) {
            resolved.push(ref);
            const values = {
                MINIMAX_API_KEY: 'sk-minimax',
                MINIMAX_CN_API_KEY: 'sk-minimax-cn',
                XIAOMI_TOKEN_PLAN_CN_API_KEY: 'tp-cn',
                XIAOMI_TOKEN_PLAN_AMS_API_KEY: 'tp-ams',
                XIAOMI_TOKEN_PLAN_SGP_API_KEY: 'tp-sgp',
            };
            return values[ref] ? { value: values[ref] } : undefined;
        },
    };
    const cases = [
        {
            route: 'minimax',
            model: 'minimax-m2',
            provider: 'minimax',
            providerLabel: 'MiniMax',
            ref: 'MINIMAX_API_KEY',
            key: 'sk-minimax',
            url: 'https://api.minimax.io/backend/account/token_plan/remains_percent',
            body: MINIMAX_QUOTA_BODY,
            windows: MINIMAX_QUOTA_WINDOWS,
        },
        {
            route: 'minimax-cn',
            model: 'minimax-m2',
            provider: 'minimax-cn',
            providerLabel: 'MiniMax CN',
            ref: 'MINIMAX_CN_API_KEY',
            key: 'sk-minimax-cn',
            url: 'https://api.minimax.cn/backend/account/token_plan/remains_percent',
            body: MINIMAX_QUOTA_BODY,
            windows: MINIMAX_QUOTA_WINDOWS,
        },
        {
            route: 'xiaomi-token-plan-cn',
            model: 'mimo-v2',
            provider: 'xiaomi-token-plan-cn',
            providerLabel: 'Xiaomi Token Plan CN',
            ref: 'XIAOMI_TOKEN_PLAN_CN_API_KEY',
            key: 'tp-cn',
            url: 'https://token-plan-cn.xiaomimimo.com/v1/platform/token_plan',
            body: {
                period: { start_at: '2026-09-21 23:59:59', end_at: '2027-09-21 23:59:59' },
                quota: { total_credits: 10000000, used_credits: 1500000, remaining_credits: 8500000 },
            },
            windows: [
                {
                    key: 'yearly',
                    label: '年',
                    usedPct: 15,
                    resetAt: Date.parse('2027-09-21T23:59:59Z'),
                },
            ],
        },
        {
            route: 'xiaomi-token-plan-ams',
            model: 'mimo-v2',
            provider: 'xiaomi-token-plan-ams',
            providerLabel: 'Xiaomi Token Plan AMS',
            ref: 'XIAOMI_TOKEN_PLAN_AMS_API_KEY',
            key: 'tp-ams',
            url: 'https://token-plan-ams.xiaomimimo.com/v1/platform/token_plan',
            body: {
                period: { start_at: '2026-12-01 00:00:00', end_at: '2027-01-01 00:00:00' },
                quota: { total_credits: 100, used_credits: 50, remaining_credits: 50 },
            },
            windows: [
                {
                    key: 'monthly',
                    label: '月',
                    usedPct: 50,
                    resetAt: Date.parse('2027-01-01T00:00:00Z'),
                },
            ],
        },
        {
            route: 'xiaomi-token-plan-sgp',
            model: 'mimo-v2',
            provider: 'xiaomi-token-plan-sgp',
            providerLabel: 'Xiaomi Token Plan SGP',
            ref: 'XIAOMI_TOKEN_PLAN_SGP_API_KEY',
            key: 'tp-sgp',
            url: 'https://token-plan-sgp.xiaomimimo.com/v1/platform/token_plan',
            body: { quota: { total_credits: 100, used_credits: 30 } },
            windows: [{ key: 'monthly', label: '月', usedPct: 30, resetAt: null }],
        },
    ];
    const bodies = new Map(cases.map((item) => [item.url, item.body]));
    await withMockFetch(
        async (url, init) => {
            calls.push({ url, init });
            const body = bodies.get(url);
            if (!body) throw new Error('unexpected quota URL: ' + url);
            return { status: 200, ok: true, json: async () => body };
        },
        async () => {
            const routes = createHost({
                balance: { allowApiKey: true },
                credentials,
                providers: QUOTA_PROVIDER_FIXTURES,
            });
            const handler = routes.get('/whale-pet/api/balance');
            for (const item of cases) {
                const result = await invokeJson(
                    handler,
                    `/whale-pet/api/balance?mode=quota&route=${item.route}&model=${item.model}`
                );
                assert.equal(result.status, 200);
                assert.equal(result.body.ok, true, item.route);
                assert.equal(result.body.source, 'plan');
                assert.equal(result.body.status, 'ready');
                assert.equal(result.body.provider, item.provider);
                assert.equal(result.body.providerLabel, item.providerLabel);
                assert.equal(result.body.route, item.route);
                assert.equal(result.body.model, item.model);
                assert.deepEqual(result.body.windows, item.windows);
                assert.equal(typeof result.body.at, 'number');
                const call = calls.pop();
                assert.deepEqual(
                    [call.url, call.init.headers.Authorization, call.init.redirect],
                    [item.url, 'Bearer ' + item.key, 'error']
                );
                assert.deepEqual(resolved.splice(0), [item.ref]);
            }
            assert.equal(calls.length, 0, '每个提供方各请求一次官方端点');
        }
    );
});

test('quota 路由错误与授权闸门：缺 key / 业务错误码 / 未授权不解析凭据', async () => {
    const restoreEnv = clearQuotaEnv();
    try {
        let fetchCalls = 0;
        const resolved = [];
        await withMockFetch(
            async () => {
                fetchCalls += 1;
                throw new Error('缺 key 不应请求上游');
            },
            async () => {
                const routes = createHost({
                    balance: { allowApiKey: true },
                    credentials: {
                        async resolve(ref) {
                            resolved.push(ref);
                            return undefined;
                        },
                    },
                    providers: QUOTA_PROVIDER_FIXTURES,
                });
                const result = await invokeJson(
                    routes.get('/whale-pet/api/balance'),
                    '/whale-pet/api/balance?mode=quota&route=minimax&model=minimax-m2'
                );
                assert.equal(result.status, 200);
                assert.equal(result.body.ok, false);
                assert.equal(result.body.source, 'plan');
                assert.equal(result.body.status, 'error');
                assert.equal(result.body.provider, 'minimax');
                assert.equal(result.body.providerLabel, 'MiniMax');
                assert.equal(result.body.errorCode, 'missing-key');
                assert.equal(result.body.error, 'MiniMax API key 未配置');
                assert.deepEqual(result.body.windows, []);
                assert.deepEqual(resolved, ['MINIMAX_API_KEY']);
                assert.equal(fetchCalls, 0);
            }
        );

        const quotaCalls = [];
        await withMockFetch(
            async (url, init) => {
                quotaCalls.push([url, init.headers.Authorization]);
                return { status: 200, ok: true, json: async () => ({ base_resp: { status_code: 1008 } }) };
            },
            async () => {
                const routes = createHost({
                    balance: { allowApiKey: true },
                    credentials: {
                        async resolve(ref) {
                            return ref === 'MINIMAX_API_KEY' ? { value: 'sk-minimax' } : undefined;
                        },
                    },
                    providers: QUOTA_PROVIDER_FIXTURES,
                });
                const result = await invokeJson(
                    routes.get('/whale-pet/api/balance'),
                    '/whale-pet/api/balance?mode=quota&route=minimax&model=minimax-m2'
                );
                assert.equal(result.body.ok, false);
                assert.equal(result.body.status, 'error');
                assert.equal(result.body.errorCode, 'quota');
                assert.equal(result.body.error, 'MiniMax 额度不足');
                assert.deepEqual(result.body.windows, []);
                assert.deepEqual(quotaCalls, [
                    [
                        'https://api.minimax.io/backend/account/token_plan/remains_percent',
                        'Bearer sk-minimax',
                    ],
                ]);
            }
        );

        const authCalls = [];
        await withMockFetch(
            async (url, init) => {
                authCalls.push([url, init.headers.Authorization]);
                return {
                    status: 200,
                    ok: true,
                    json: async () => ({ status_code: 1016, status_msg: 'invalid api key' }),
                };
            },
            async () => {
                const routes = createHost({
                    balance: { allowApiKey: true },
                    credentials: {
                        async resolve(ref) {
                            return ref === 'MINIMAX_CN_API_KEY' ? { value: 'sk-cn' } : undefined;
                        },
                    },
                    providers: QUOTA_PROVIDER_FIXTURES,
                });
                const result = await invokeJson(
                    routes.get('/whale-pet/api/balance'),
                    '/whale-pet/api/balance?mode=quota&route=minimax-cn&model=minimax-m2'
                );
                assert.equal(result.body.ok, false);
                assert.equal(result.body.provider, 'minimax-cn');
                assert.equal(result.body.providerLabel, 'MiniMax CN');
                assert.equal(result.body.errorCode, 'auth');
                assert.equal(result.body.error, 'MiniMax CN 凭据被拒绝，请检查 API key 或重新登录');
                assert.deepEqual(authCalls, [
                    ['https://api.minimax.cn/backend/account/token_plan/remains_percent', 'Bearer sk-cn'],
                ]);
            }
        );

        let resolveCalls = 0;
        let gateFetchCalls = 0;
        await withMockFetch(
            async () => {
                gateFetchCalls += 1;
                throw new Error('未授权不应请求上游');
            },
            async () => {
                const routes = createHost({
                    balance: { allowApiKey: false },
                    credentials: {
                        async resolve() {
                            resolveCalls += 1;
                            return { value: 'sk-any' };
                        },
                    },
                    providers: QUOTA_PROVIDER_FIXTURES,
                });
                const result = await invokeJson(
                    routes.get('/whale-pet/api/balance'),
                    '/whale-pet/api/balance?mode=quota&route=minimax&model=minimax-m2'
                );
                assert.equal(result.body.ok, false);
                assert.equal(result.body.status, 'consent-required');
                assert.equal(result.body.provider, 'minimax');
                assert.equal(result.body.providerLabel, 'MiniMax');
                assert.equal(result.body.error, '额度查询未授权（需要在配置文件中允许使用 API key）');
                assert.equal(resolveCalls, 0);
                assert.equal(gateFetchCalls, 0);
            }
        );
    } finally {
        restoreEnv();
    }
});

test('quota 路由：profile.apiKeyEnv 优先，凭据服务缺省时回落真实环境变量并命中缓存', async () => {
    const restoreEnv = clearQuotaEnv();
    try {
        const refCalls = [];
        const fetchCalls = [];
        await withMockFetch(
            async (url, init) => {
                fetchCalls.push([url, init.headers.Authorization]);
                return {
                    status: 200,
                    ok: true,
                    json: async () => ({
                        period: { start_at: '2026-12-01 00:00:00', end_at: '2027-01-01 00:00:00' },
                        quota: { total_credits: 100, used_credits: 25 },
                    }),
                };
            },
            async () => {
                const routes = createHost({
                    balance: { allowApiKey: true },
                    credentials: {
                        async resolve(ref) {
                            refCalls.push(ref);
                            return ref === 'CUSTOM_MIMO_KEY' ? { value: 'tp-profile' } : undefined;
                        },
                    },
                    providers: QUOTA_PROVIDER_FIXTURES,
                    settingsByNs: {
                        'llm-pi-ai': {
                            providers: {
                                'xiaomi-token-plan-cn': { apiKeyEnv: 'CUSTOM_MIMO_KEY' },
                            },
                        },
                    },
                });
                const result = await invokeJson(
                    routes.get('/whale-pet/api/balance'),
                    '/whale-pet/api/balance?mode=quota&route=xiaomi-token-plan-cn&model=mimo-v2'
                );
                assert.equal(result.body.ok, true);
                assert.deepEqual(result.body.windows, [
                    {
                        key: 'monthly',
                        label: '月',
                        usedPct: 25,
                        resetAt: Date.parse('2027-01-01T00:00:00Z'),
                    },
                ]);
                assert.deepEqual(refCalls, ['CUSTOM_MIMO_KEY']);
                assert.deepEqual(fetchCalls, [
                    ['https://token-plan-cn.xiaomimimo.com/v1/platform/token_plan', 'Bearer tp-profile'],
                ]);
            }
        );

        process.env.MINIMAX_API_KEY = 'sk-from-env';
        const envRefs = [];
        const envFetch = [];
        await withMockFetch(
            async (url, init) => {
                envFetch.push([url, init.headers.Authorization]);
                return { status: 200, ok: true, json: async () => MINIMAX_QUOTA_BODY };
            },
            async () => {
                const routes = createHost({
                    balance: { allowApiKey: true },
                    credentials: {
                        async resolve(ref) {
                            envRefs.push(ref);
                            return undefined;
                        },
                    },
                    providers: QUOTA_PROVIDER_FIXTURES,
                });
                const handler = routes.get('/whale-pet/api/balance');
                const first = await invokeJson(
                    handler,
                    '/whale-pet/api/balance?mode=quota&route=minimax&model=minimax-m2'
                );
                assert.equal(first.body.ok, true);
                assert.equal(first.body.provider, 'minimax');
                assert.deepEqual(first.body.windows, MINIMAX_QUOTA_WINDOWS);
                const second = await invokeJson(
                    handler,
                    '/whale-pet/api/balance?mode=quota&route=minimax&model=minimax-m2'
                );
                assert.equal(second.body.ok, true);
                assert.deepEqual(second.body.windows, MINIMAX_QUOTA_WINDOWS);
                assert.equal(envFetch.length, 1, '成功结果在缓存 TTL 内不重复请求上游');
                assert.deepEqual(envRefs, ['MINIMAX_API_KEY']);
                assert.deepEqual(envFetch, [
                    [
                        'https://api.minimax.io/backend/account/token_plan/remains_percent',
                        'Bearer sk-from-env',
                    ],
                ]);
            }
        );
    } finally {
        restoreEnv();
    }
});

test('quota 路由：profile 自定义 baseURL 不向官方端点下发凭据', async () => {
    let fetchCalls = 0;
    let resolveCalls = 0;
    await withMockFetch(
        async () => {
            fetchCalls += 1;
            throw new Error('非官方 baseURL 不应请求上游');
        },
        async () => {
            const routes = createHost({
                balance: { allowApiKey: true },
                credentials: {
                    async resolve() {
                        resolveCalls += 1;
                        return { value: 'should-not-be-used' };
                    },
                },
                providers: QUOTA_PROVIDER_FIXTURES,
                settingsByNs: {
                    'llm-pi-ai': {
                        providers: {
                            minimax: { baseURL: 'https://api.minimax.io.evil.example/anthropic' },
                            'xiaomi-token-plan-cn': { baseURL: 'https://relay.example/v1' },
                        },
                    },
                },
            });
            const handler = routes.get('/whale-pet/api/balance');
            for (const [route, providerLabel, model] of [
                ['minimax', 'MiniMax', 'minimax-m2'],
                ['xiaomi-token-plan-cn', 'Xiaomi Token Plan CN', 'mimo-v2'],
            ]) {
                const result = await invokeJson(
                    handler,
                    `/whale-pet/api/balance?mode=quota&route=${route}&model=${model}`
                );
                assert.equal(result.status, 200);
                assert.equal(result.body.ok, false);
                assert.equal(result.body.source, 'plan');
                assert.equal(result.body.status, 'unavailable');
                assert.equal(result.body.provider, null);
                assert.equal(result.body.providerLabel, providerLabel);
                assert.equal(result.body.route, route);
                assert.equal(result.body.model, model);
                assert.equal(result.body.error, '当前套餐没有可用的额度接口');
            }
            assert.equal(fetchCalls, 0);
            assert.equal(resolveCalls, 0);
        }
    );
});
