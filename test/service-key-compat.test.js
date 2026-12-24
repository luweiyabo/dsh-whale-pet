import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import {
    createRemoteSessionGetter,
    createSettingsGetter,
    getAssociatedService,
} from '../src/client/host-api.js';

// DSH 0.4.0-alpha.1 起 Cordis 关联子服务键名从 `remote.settings` 改为
// `remote:settings`（`uiSession.sessionStatus` → `uiSession:sessionStatus`），
// 旧点号在 0.4.x 仅由过渡兼容层静默接受。这里锁定插件「冒号优先、点号兜底」
// 的读取策略，确保 0.3.x 与 0.4+ 都能读到同一个命名空间。

function settingsNamespace() {
    return {
        async describe() {
            return {
                ok: true,
                value: { namespaces: [{ ns: 'whale-pet', value: { visible: true }, revision: 0 }] },
            };
        },
        async update() {
            return { ok: true, value: {} };
        },
    };
}

function observable(value) {
    const listeners = new Set();
    return {
        getSnapshot: () => value,
        subscribe(fn) {
            listeners.add(fn);
            return () => listeners.delete(fn);
        },
    };
}

function createSlots() {
    const registered = [];
    return {
        registered,
        register(options) {
            registered.push(options || {});
            return () => {};
        },
        inject(_name, generator) {
            for (const _dispose of generator()) {
                /* 注册已在 generator 内完成。 */
            }
        },
    };
}

const bundle = await readFile(new URL('../lib/client.js', import.meta.url), 'utf8');

function loadClient() {
    let definition;
    const react = {
        createElement: (type, props, ...children) => ({ type, props, children }),
        useEffect() {},
        useRef: (current) => ({ current }),
        useState: (initial) => [initial, () => {}],
        useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
    };
    const logs = [];
    runInNewContext(bundle, {
        window: { __ModuleLoader__: { load: (value) => (definition = value) } },
        fetch: async () => ({ json: async () => ({ ok: true, actions: [] }) }),
        setTimeout: () => 0,
        clearTimeout: () => {},
        setInterval: () => 0,
        clearInterval: () => {},
        console: {
            error: (...args) => logs.push(args.join(' ')),
            warn: (...args) => logs.push(args.join(' ')),
            log() {},
        },
    });
    return {
        plugin: definition.factory((id) => {
            if (id === 'react') return react;
            throw new Error('optional dependency unavailable');
        }),
        logs,
    };
}

function hostCtx({ slots, associated }) {
    const calls = [];
    const services = {
        sessions: { list: observable({ ids: [], byId: {} }) },
        remote: {},
        ...associated,
    };
    const ctx = {
        slots,
        get(name) {
            calls.push(name);
            if (name === 'connection') return { generation: 1 };
            return services[name];
        },
    };
    return { ctx, calls, services };
}

test('getAssociatedService：冒号键优先，缺失时回落到旧点号键', () => {
    const colon = { tag: 'colon' };
    const dot = { tag: 'dot' };
    const both = {
        get(name) {
            if (name === 'remote:settings') return colon;
            if (name === 'remote.settings') return dot;
            return undefined;
        },
    };
    assert.equal(getAssociatedService(both, 'remote', 'settings'), colon, '0.4 宿主应优先读冒号键');

    const legacy = {
        get(name) {
            return name === 'remote.session' ? dot : undefined;
        },
    };
    assert.equal(getAssociatedService(legacy, 'remote', 'session'), dot, '0.3.x 宿主应回落到点号键');

    const throwing = {
        get() {
            throw new Error('cannot get property without inject');
        },
    };
    assert.equal(getAssociatedService(throwing, 'remote', 'session'), undefined);
    assert.equal(getAssociatedService(undefined, 'remote', 'session'), undefined);
});

test('0.4.0：设置与会话命名空间从冒号键读取，命中后不再访问点号键', async () => {
    const settings = settingsNamespace();
    const session = { follow() {} };
    const queried = [];
    const ctx = {
        get(name) {
            queried.push(name);
            if (name === 'remote:settings') return settings;
            if (name === 'remote:session') return session;
            return undefined;
        },
    };
    const guardedRemote = new Proxy(
        {},
        {
            get() {
                throw new Error('cannot get property "settings" without inject');
            },
        }
    );
    assert.equal(createSettingsGetter(ctx, guardedRemote)(), settings);
    assert.equal(createRemoteSessionGetter(ctx, guardedRemote)(), session);
    assert.ok(queried.includes('remote:settings'));
    assert.ok(queried.includes('remote:session'));
    assert.equal(queried.includes('remote.settings'), false);
    assert.equal(queried.includes('remote.session'), false);
});

for (const [label, associated] of [
    [
        '0.4 宿主（冒号键）',
        {
            'remote:session': { follow() {} },
            'remote:settings': settingsNamespace(),
            'remote:account': {
                async getBalance() {
                    return { ok: true, value: null };
                },
            },
            'uiSession:sessionStatus': observable(new Map()),
            uiSession: { current: observable({ key: undefined }) },
        },
    ],
    [
        '0.3 宿主（点号键）',
        {
            'remote.session': { follow() {} },
            'remote.settings': settingsNamespace(),
            'remote.account': {
                async getBalance() {
                    return { ok: true, value: null };
                },
            },
            'uiSession.sessionStatus': observable(new Map()),
            uiSession: { current: observable({ key: undefined }) },
        },
    ],
]) {
    test(`客户端插件在${label}上挂载并注册桌宠与设置槽位`, () => {
        const slots = createSlots();
        const { ctx, calls } = hostCtx({ slots, associated });
        const client = loadClient();
        client.plugin.apply(ctx, {});
        assert.ok(
            slots.registered.some(
                (options) => options.name === 'shell.overlay' && options.id === 'whale-pet'
            ),
            'shell.overlay 应注册 whale-pet 条目'
        );
        assert.ok(
            calls.some((name) =>
                label.startsWith('0.4') ? name === 'remote:settings' : name === 'remote.settings'
            ),
            '应实际读取对应世代的设置服务名'
        );
        assert.ok(
            calls.some((name) =>
                label.startsWith('0.4') ? name === 'remote:account' : name === 'remote.account'
            ),
            '应实际读取对应世代的账户服务名'
        );
        assert.deepEqual(client.logs, [], '挂载过程不应打印错误');
    });
}

test('客户端插件等待远程命名空间就绪时只注入非关联键名，再按冒号键轮询挂载', () => {
    const slots = createSlots();
    let injectNames;
    let readyCallback;
    const services = {
        sessions: { list: observable({ ids: [], byId: {} }) },
        remote: {},
        'remote:session': { follow() {} },
        'remote:settings': settingsNamespace(),
        'remote:account': {
            async getBalance() {
                return { ok: true, value: null };
            },
        },
        'uiSession:sessionStatus': observable(new Map()),
        uiSession: { current: observable({ key: undefined }) },
    };
    const base = {
        slots,
        inject(names, callback) {
            injectNames = names;
            readyCallback = callback;
        },
        get(name) {
            return name === 'connection' ? { generation: 1 } : undefined;
        },
    };
    const client = loadClient();
    client.plugin.apply(base, {});
    assert.deepEqual(
        Array.from(injectNames),
        ['remote', 'sessions'],
        'inject 依赖里不能写死即将被移除的点号关联键名'
    );
    assert.equal(typeof readyCallback, 'function');

    const readyCtx = {
        slots,
        get(name) {
            return name === 'connection' ? { generation: 1 } : services[name];
        },
    };
    readyCallback(readyCtx);
    assert.ok(
        slots.registered.some((options) => options.name === 'shell.overlay' && options.id === 'whale-pet'),
        '关联命名空间就绪后应立即挂载'
    );
});
