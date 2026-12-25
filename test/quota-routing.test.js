import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { apply } from '../lib/index.js';

test('quota 路由跨服务商 baseURL 时不解析/发送 API key', async () => {
    const routes = new Map();
    const provider = {
        provider: 'zai',
        displayName: 'GLM Coding',
        settingsNs: 'llm-pi-ai',
        settingsPath: ['providers', 'zai'],
        defaultBaseURL: 'https://api.z.ai/api/coding/paas/v4',
        nativeAuth: { env: ['ZAI_API_KEY'] },
    };
    const ctx = {
        settings: {
            register() {},
            get(ns) {
                if (ns === 'whale-pet') return { balance: { allowApiKey: true } };
                if (ns === 'llm-pi-ai')
                    return {
                        providers: {
                            zai: {
                                baseURL: 'https://api.minimax.io/anthropic',
                                apiKeyEnv: 'ZAI_API_KEY',
                            },
                        },
                    };
                return undefined;
            },
        },
        get(name) {
            if (name === 'llm') return { listConfigurableProviders: () => [provider] };
            if (name === 'credentials') return { resolve: async (ref) => ({ value: 'SECRET[' + ref + ']' }) };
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
    const handler = routes.get('/whale-pet/api/balance');
    const calls = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
        calls.push({ url, auth: init.headers.Authorization });
        return {
            status: 200,
            ok: true,
            json: async () => ({
                model_remains: [{ model_name: 'general', current_interval_used_percent: '8%' }],
                base_resp: { status_code: 0 },
            }),
        };
    };
    try {
        const req = Readable.from([]);
        req.method = 'GET';
        req.url = '/whale-pet/api/balance?mode=quota&route=zai&model=glm-4.6';
        req.headers = {
            host: 'localhost:8123',
            origin: 'http://localhost:8123',
            'sec-fetch-site': 'same-origin',
        };
        req.socket = { remoteAddress: '127.0.0.1' };
        let body = '';
        await handler(req, {
            writeHead() {},
            end(chunk) {
                body += String(chunk || '');
            },
        });
        assert.deepEqual(calls, [], '跨服务商配置必须拒绝，不能把 ZAI_API_KEY 发给 MiniMax');
        const parsed = JSON.parse(body);
        assert.equal(parsed.ok, false);
        assert.equal(parsed.status, 'unavailable');
    } finally {
        globalThis.fetch = originalFetch;
    }
});
