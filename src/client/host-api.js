// 运行时特性探测，兼容四个宿主世代：
//   - 0.1.0 旧版：connection.api 直接透传
//   - 0.1.2     ：connection.rpc.call → settings/describe|update + sessions/remote/uiSession
//   - 0.2.0     ：无 connection，设置走 typert Remote 子服务 remote.settings（惰性等待）
//   - 0.4.0-alpha.1：Cordis 关联服务键名由 `.` 改为 `:`（remote:settings、remote:session、
//                    remote:account、uiSession:sessionStatus）；属性访问保持点号。
//                    旧点号在 0.4.x 仍静默兼容，但官方计划移除。
// 会话活动订阅在任一具备 sessions.list + remote.session 的世代都接线。
// 设置命名空间的最小面：describe + update 都在，才当作可用的设置服务。
function isSettingsService(value) {
    return !!value && typeof value.describe === 'function' && typeof value.update === 'function';
}

function settingsOf(getSettings) {
    try {
        const s = getSettings();
        return isSettingsService(s) ? s : null;
    } catch {
        return null;
    }
}

// Cordis 关联子服务的服务名读取（remote:settings / remote.session 等）。
// 0.4.0-alpha.1 起新键名是 `parent:child`；只认点号的 0.3.x 及更早宿主没有冒号键，
// 0.4.x 则两种都接受。这里统一「冒号优先、点号兜底」，让同一份客户端 bundle
// 在旧宿主与 0.4+ 上都读到同一个命名空间，且不依赖即将被移除的点号兼容层。
export function getAssociatedService(ctx, parent, child) {
    if (!ctx || typeof ctx.get !== 'function') return undefined;
    for (const name of [parent + ':' + child, parent + '.' + child]) {
        try {
            const service = ctx.get(name);
            if (service) return service;
        } catch {
            /* 旧宿主没有该键名，或 inject 守卫拒绝：继续试下一个 */
        }
    }
    return undefined;
}

// remote.settings 的取法。0.2.2 起 remote 的子命名空间是 traced service：
// 属性访问（ctx.remote.settings / ctx.get('remote').settings）会被转成
// `ctx['remote.settings']` 并走 ctx 的 inject 守卫，客户端半侧没在 inject 里声明
// remote.settings 时会抛 `cannot get property "remote.settings" without inject`。
// 因此必须先试不需要注入的服务名读取（0.4+ 用 remote:settings），属性访问只作为
// 旧宿主（0.2.0 及更早）的兜底，且属性访问抛错不能挡住服务名读取。
export function createSettingsGetter(ctx, remote) {
    return () => {
        const direct = getAssociatedService(ctx, 'remote', 'settings');
        if (isSettingsService(direct)) return direct;
        try {
            const fallback = remote ? remote.settings : undefined;
            if (isSettingsService(fallback)) return fallback;
        } catch {
            /* inject 守卫拒绝：交给 waitForSettings 的超时兜底 */
        }
        return undefined;
    };
}

// remote.session 的取法（与 remote.settings 同规则）：先服务名（0.4+ 用
// remote:session，0.3.x 用 remote.session）、再属性访问兜底。
// mount 时就固定一份快照会踩到和设置一样的时序问题——命名空间服务晚于挂载就绪时，
// 事件流订阅会整个页面生命周期缺失；因此这里返回惰性取值函数。
export function createRemoteSessionGetter(ctx, remote) {
    return () => {
        const direct = getAssociatedService(ctx, 'remote', 'session');
        if (direct) return direct;
        try {
            return remote ? remote.session : undefined;
        } catch {
            /* inject 守卫拒绝 */
        }
        return undefined;
    };
}

// remote.settings 是远端连接建立后才就绪的子服务，快速重载/刷新时可能晚于 apply。
// 因此收到的是惰性取值函数，真正读写时才轮询等它就绪。
function waitForSettings(getSettings, timeoutMs = 15000) {
    const s = settingsOf(getSettings);
    if (s) return Promise.resolve(s);
    return new Promise((resolve) => {
        const started = Date.now();
        const poll = () => {
            const svc = settingsOf(getSettings);
            if (svc) return resolve(svc);
            if (Date.now() - started >= timeoutMs) {
                // 不静默失败：设置服务始终没就绪时，面板只能显示"无法读取设置"，
                // 控制台留下一条可定位的日志（取法/宿主版本问题都从这里看）。
                console.warn(
                    `[whale-pet] host settings service was not ready after ${timeoutMs}ms; the settings page cannot load`
                );
                return resolve(null);
            }
            setTimeout(poll, 250);
        };
        poll();
    });
}

// 0.2.x 的 typert Remote「直接调用」同样把返回值包成 `{ ok, value }` 信封
// （宿主调用失败时 `ok=false` + `error`），而 0.1.x 的旧适配层直接返回裸值。
// 这里统一拆信封，调用方只看到裸结果（如 account.getBalance 的 ready / failed / null）。
function unwrapRemoteResult(result) {
    if (result === null || typeof result !== 'object' || Array.isArray(result)) return result;
    if (!Object.prototype.hasOwnProperty.call(result, 'ok')) return result;
    if (result.ok !== true) {
        const error = new Error((result.error && result.error.message) || 'Host remote call failed');
        error.code = (result.error && (result.error.code || result.error.name)) || 'REMOTE_FAILED';
        throw error;
    }
    return result.value;
}

// 0.2.0 typert Remote 子服务适配：direct 方法返回 { ok, value, error } 信封，
// describe() → { ok:true, value:{ writable, hasDocument, namespaces } }。
// 内部契约保持旧形状 { result:{ ok, value:{ namespaces } } }，供 createConfigStore 复用。
function remoteSettingsAdapter(getSettings, timeoutMs) {
    var waitMs = Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0 ? Number(timeoutMs) : 15000;
    return {
        describe: (_args = {}, _signal) =>
            waitForSettings(getSettings, waitMs).then((svc) => {
                if (!svc) return { result: { ok: false, value: null } };
                return svc.describe().then((r) => ({
                    result: {
                        ok: !!(r && r.ok),
                        value: r && r.ok && r.value ? { namespaces: r.value.namespaces } : null,
                    },
                }));
            }),
        update: (args, _signal) =>
            waitForSettings(getSettings, waitMs).then((svc) => {
                if (!svc) {
                    const error = new Error('Host settings not ready');
                    error.code = 'SETTINGS_NOT_READY';
                    throw error;
                }
                // host 侧签名 update(ns, patch, expectedRevision) 是严格元数校验，必须显式补足 3 个实参。
                return svc.update(args.ns, args.patch, args.expectedRevision).then((r) => {
                    if (!r || r.ok !== true) {
                        // 保留宿主错误码：面板据此区分 settings/conflict（并发写）与普通失败，
                        // 前者重读后重试，后者才报"保存失败"。
                        const error = new Error(
                            (r && r.error && r.error.message) || 'Host settings update failed'
                        );
                        error.code =
                            (r && r.error && (r.error.code || r.error.name)) || 'SETTINGS_UPDATE_FAILED';
                        throw error;
                    }
                    return r.value;
                });
            }),
    };
}

export function resolveHostApi(connection, services = {}) {
    if (connection?.api) return connection.api;

    const {
        sessions,
        remote,
        remoteAccount,
        uiSession,
        getSettings,
        getRemoteSession,
        getUiSession,
        modern,
        modelDirectories,
    } = services;

    let call = null;
    let settings;
    if (modern === true && typeof getSettings === 'function') {
        // 0.2.0：连接已改协议，设置必须走 typert Remote 子服务 remote.settings。
        settings = remoteSettingsAdapter(getSettings, services.settingsTimeoutMs);
    } else if (typeof connection?.rpc?.call === 'function') {
        // 0.1.2：宿主 RPC 转发设置读写。
        call = async (endpoint, payload, signal) => {
            const result = await connection.rpc.call('/api', endpoint, { args: payload }, signal);
            if (!result?.ok) {
                const error = new Error(result?.error?.message || 'Host request failed');
                error.code = result?.error?.code || result?.error?.name || 'HOST_REQUEST_FAILED';
                throw error;
            }
            return { result };
        };
        settings = {
            describe: (_args = {}, signal) => call('settings/describe', {}, signal),
            update: (args, signal) => call('settings/update', args, signal),
        };
    } else if (typeof getSettings === 'function') {
        settings = remoteSettingsAdapter(getSettings, services.settingsTimeoutMs);
    } else {
        return undefined;
    }

    // remote.session / uiSession 都惰性读取：0.2.2 的子命名空间服务与 uiSession 可能
    // 晚于插件挂载就绪，mount 时抓一次快照会让事件流/当前会话在整页生命周期内缺失。
    const remoteSessionOverride = services.remoteSession;
    const readRemoteSession = () => {
        if (remoteSessionOverride !== undefined) return remoteSessionOverride;
        if (typeof getRemoteSession === 'function') {
            try {
                const value = getRemoteSession();
                if (value) return value;
            } catch {
                /* 旧宿主没有该服务名 */
            }
        }
        try {
            return remote ? remote.session : undefined;
        } catch {
            /* inject 守卫拒绝 */
        }
        return undefined;
    };
    const readUiSession = () => {
        if (uiSession !== undefined) return uiSession;
        if (typeof getUiSession === 'function') {
            try {
                return getUiSession();
            } catch {
                return undefined;
            }
        }
        return undefined;
    };

    const api = { settings };
    Object.defineProperty(api, 'uiSession', {
        enumerable: true,
        configurable: true,
        get() {
            const service = readUiSession();
            return service && service.current && typeof service.current.getSnapshot === 'function'
                ? service
                : undefined;
        },
    });
    // 子代理（subagent）会话判定：宿主把子代理实现成独立的子会话，它们会出现在
    // 会话列表里（flattenLineage 按 parentId 缩进）、也会各自发 turn/end，
    // 但「用户在对话的会话」只有父会话 —— 子代理完成不该弹任何提示。
    // 依据两条，任一命中即算子代理：
    //   1. 列表行 origin === 'subagent'（宿主 SessionSummary 的官方标记）；
    //   2. sessions.subagentAddress(id)：按父会话的 subagentCatalog 派生（子代理
    //      刚结束、目录尚未刷新时仍能认出来）。
    // 注意不能用 parentId 判断：普通 fork 也会带 parentId。
    if (sessions) {
        api.isSubagentSession = (sessionId) => {
            if (!sessionId) return false;
            try {
                if (typeof sessions.subagentAddress === 'function') {
                    if (sessions.subagentAddress(sessionId) !== undefined) return true;
                }
            } catch {
                // 旧宿主没有该方法：继续用列表行判定
            }
            try {
                const row = sessions.list?.getSnapshot?.()?.byId?.[sessionId];
                return !!(row && row.origin === 'subagent');
            } catch {
                return false;
            }
        };
    }
    // account 余额走 Remote（账户登录态），不经过 API-key 路由；
    // 软获取失败时不暴露该方法，由宠物侧显示 account-unavailable。
    // 最近版 typert Remote 的直接调用返回 `{ ok, value }` 信封（旧宿主返回裸值）；
    // 这里拆掉信封，避免把 `{ ok, value }` 误判成 `{ status: 'failed' }` 而报"账户查询失败"。
    if (remoteAccount && typeof remoteAccount.getBalance === 'function') {
        api.account = {
            getBalance(metadata) {
                return Promise.resolve(remoteAccount.getBalance(metadata)).then(unwrapRemoteResult);
            },
        };
    }
    if (sessions?.list) {
        api.sessionList = sessions.list;
        api.sessions = {
            async models({ sessionId }, signal) {
                // 官方 model directory 同时合并「会话选择」与「目录默认模型」。
                // 新会话的 modelSelection 投影为空，但用户已经选了模型时，current 只在这里。
                if (modelDirectories && typeof modelDirectories.directoryFor === 'function') {
                    try {
                        const directory = modelDirectories.directoryFor(sessionId);
                        if (directory && typeof directory.load === 'function') await directory.load();
                        const state =
                            directory && directory.store && directory.store.getSnapshot
                                ? directory.store.getSnapshot()
                                : null;
                        const chosen =
                            state && state.current && state.current.provider && state.current.model
                                ? state.current
                                : state && state.pending && state.pending.provider && state.pending.model
                                  ? state.pending
                                  : null;
                        if (chosen) return { result: { ok: true, value: { current: chosen } } };
                    } catch {
                        /* 子代理/旧宿主没有可用目录：继续读投影 */
                    }
                }
                // 会话刚打开时 modelSelection 投影可能还没拉取。先让宿主补投影，
                // 否则 0.2.x 会一直停在"等待模型调用"，哪怕会话早已选好模型。
                if (typeof sessions.refreshProjections === 'function') {
                    try {
                        await sessions.refreshProjections(sessionId);
                    } catch {
                        /* 离线/旧宿主：继续读现有投影 */
                    }
                }
                let projection;
                try {
                    projection = sessions
                        .binding?.(sessionId)
                        ?.session.projections.faceOf('modelSelection')
                        .getSnapshot();
                } catch {
                    projection = undefined;
                }
                const current = projection?.next || projection?.lastUsed;
                if (current) return { result: { ok: true, value: { current } } };
                // 官方 modelCatalog 同时给出目录默认模型：新会话/投影尚未落盘时，
                // 这里就是 UI 当前显示的选择，不需要等一次模型调用。
                const remoteSession = readRemoteSession();
                if (remoteSession && typeof remoteSession.modelCatalog === 'function') {
                    try {
                        const response = await remoteSession.modelCatalog();
                        if (response && response.ok && response.value && response.value.default) {
                            return { result: { ok: true, value: { current: response.value.default } } };
                        }
                    } catch {
                        /* 目录尚未就绪：继续旧宿主 RPC */
                    }
                }
                if (!call) return { result: { ok: true, value: { current: undefined } } };
                const response = await call('session/modelCatalog', {}, signal);
                return { result: { ok: true, value: { current: response.result.value.default } } };
            },
        };
        // session 事件订阅：remote.session 惰性解析（命名空间可能晚于挂载就绪）。
        // 0.1.x 宿主没有 remote.session 时，订阅内部会安全降级为空订阅。
        api.subscribeActivity = (emit, options) =>
            subscribeSessionActivity(
                { ...services, remoteSession: readRemoteSession(), getRemoteSession: readRemoteSession },
                emit,
                options
            );
    }
    return api;
}

// control 流由 sessions 服务维护。仅为当前/正在运行的会话开只读 follow，
// 不下载全部历史，不激活 Agent，也不参与审批/问答的回答链。
export function subscribeSessionActivity(
    { sessions, remote, remoteSession, uiSession, getRemoteSession, getUiSession, getSessionStatus },
    emit,
    options = {}
) {
    // 0.2.0：remote.session 经服务名取得（0.3.x 为 remote.session，0.4+ 为 remote:session，
    // 见 getAssociatedService / resolveHostApi）；
    // 取值函数在每次打开/重连时重新解析，避免挂载时快照为空的会话流永久缺失。
    const resolveFollow = () => {
        if (typeof getRemoteSession === 'function') {
            try {
                const value = getRemoteSession();
                if (value) return value;
            } catch {
                /* 旧宿主没有该服务名 */
            }
        }
        try {
            return remoteSession ?? (remote ? remote.session : undefined);
        } catch {
            /* inject 守卫拒绝 */
        }
        return undefined;
    };
    const watches = new Map();
    let disposed = false;
    // uiSession 也是惰性读取：0.2.2 里它晚于挂载就绪时，一次性快照会让审批/问答
    // 与运行状态信号在整页生命周期内缺失。
    const readUiSession = () => {
        if (uiSession !== undefined) return uiSession;
        if (typeof getUiSession === 'function') {
            try {
                return getUiSession();
            } catch {
                return undefined;
            }
        }
        return undefined;
    };
    // 0.1.2：uiSession.pendingInteractions（Map<id,{key,kind}>）。
    // 0.2.0：uiSession.sessionStatus（Map<id,{running,pendingInteraction:{key,kind}}>）。
    // 0.3.0：sessionStatus 是独立子服务（0.3.x 键名 uiSession.sessionStatus，
    // 0.4+ 键名 uiSession:sessionStatus），经 uiSession 属性访问
    // 会命中 Cordis 的 inject 守卫（"cannot get property ... without inject"）。先按
    // 服务名读取（getSessionStatus，冒号优先、点号兜底），再回落到旧宿主的普通属性；
    // 任何一步抛错都按「不可用」处理，不能让异常冒泡到 shell.overlay（会让整只桌宠崩溃）。
    const statusStoreOf = () => {
        if (typeof getSessionStatus === 'function') {
            try {
                const injected = getSessionStatus();
                if (injected) return injected;
            } catch {
                /* 注入尚未就绪 */
            }
        }
        const ui = readUiSession();
        if (!ui) return undefined;
        try {
            return ui.sessionStatus;
        } catch {
            return undefined;
        }
    };
    const pendingStoreOf = () => {
        const ui = readUiSession();
        if (!ui) return undefined;
        try {
            if (ui.pendingInteractions) return ui.pendingInteractions;
        } catch {
            /* 旧宿主没有该属性 */
        }
        return statusStoreOf();
    };
    // running 判定：0.2.0 以 uiSession.sessionStatus（Map<id,{running,...}>）为准；
    // 0.1.2 回落到 sessions.list.byId[id].running。
    const runningOf = (id, listSnapshot) => {
        const statusStore = statusStoreOf();
        if (statusStore && typeof statusStore.getSnapshot === 'function') {
            const snap = statusStore.getSnapshot();
            const entry = snap && typeof snap.get === 'function' ? snap.get(id) : undefined;
            if (entry && typeof entry.running === 'boolean') return entry.running;
        }
        const list = listSnapshot ?? sessions?.list?.getSnapshot?.();
        return !!list?.byId?.[id]?.running;
    };
    const send = (frame) => {
        if (!disposed) emit(frame);
    };
    const interaction = (id, snapshot = true) => {
        const pending = pendingStoreOf();
        if (!pending) return;
        const watch = watches.get(id);
        const raw = pending.getSnapshot().get(id);
        // 0.2.0：sessionStatus 条目是 {running,pendingInteraction,...}，交互在 pendingInteraction；
        // 0.1.2：pendingInteractions 条目本身就是交互 {key,kind}。
        const current = statusStoreOf() ? raw?.pendingInteraction : raw;
        if (!snapshot && watch.pending === current?.key) return;
        const kind = (current?.kind || watch.pendingKind) === 'approval' ? 'approval' : 'question';
        watch.pending = current?.key;
        watch.pendingKind = current?.kind;
        send({ type: kind + (current ? '/requested' : '/resolved'), sessionId: id, snapshot });
    };
    const stopWatch = (id, watch) => {
        watches.delete(id);
        watch.controller?.abort();
        watch.unsubscribe?.();
        clearTimeout(watch.timer);
        clearTimeout(watch.retireTimer);
        send({ type: 'activity/reset', sessionId: id });
    };
    const open = async (id, watch) => {
        const controller = new AbortController();
        watch.controller = controller;
        try {
            const child = sessions.subagentAddress?.(id);
            const address = child ? { kind: 'subagent', ...child } : { kind: 'session', sessionId: id };
            const follow = resolveFollow();
            if (!follow || typeof follow.follow !== 'function') {
                throw new Error('remote.session is not ready');
            }
            for await (const frame of follow.follow(
                { address, assistantStream: true, maxMessages: 1 },
                controller.signal
            )) {
                if (disposed || controller.signal.aborted || watches.get(id) !== watch) break;
                if (frame.type === 'snapshot') {
                    // 流真正建立起快照：标记已成功打开，并清零重连退避计数。
                    watch.opened = true;
                    watch.failures = 0;
                    watch.cursor = frame.cursor;
                    send({ type: 'activity/reset', sessionId: id });
                    // 只恢复当前未结束回合的状态；历史不触发规则、用量查询或错误气泡。
                    const records = frame.records || [];
                    let start = -1;
                    for (let i = 0; i < records.length; i++) {
                        if (records[i].event?.type === 'turn/start') start = i;
                        if (records[i].event?.type === 'turn/end') start = -1;
                    }
                    if (start >= 0 && watch.running)
                        for (const record of records.slice(start)) {
                            if (record.type === 'event')
                                send({
                                    type: 'session/event',
                                    sessionId: id,
                                    event: record.event,
                                    snapshot: true,
                                });
                        }
                    const model = frame.projections?.values?.modelSelection;
                    if (model?.next || model?.lastUsed)
                        send({
                            type: 'session/event',
                            sessionId: id,
                            event: { type: 'model/selection', data: model.next || model.lastUsed },
                            snapshot: true,
                        });
                    send({
                        type: 'host/session-status',
                        sessionId: id,
                        running: watch.running,
                        snapshot: true,
                    });
                    interaction(id);
                } else if (frame.type === 'assistant-stream') {
                    // 0.2.0 的模型流式输出走独立的 assistant-stream 帧（非 session/event）；
                    // 归一化为既有的 assistant/chunk 会话事件，交由事件动作映射处理。
                    send({
                        type: 'session/event',
                        sessionId: id,
                        event: { type: 'assistant/chunk', data: frame.frame || {} },
                    });
                } else if (frame.type === 'event' && frame.event.seq > watch.cursor) {
                    watch.cursor = frame.event.seq;
                    send({ type: 'session/event', sessionId: id, event: frame.event });
                    const alias = {
                        'approval/asked': 'approval/requested',
                        'approval/decided': 'approval/resolved',
                    }[frame.event.type];
                    if (alias) send({ type: alias, sessionId: id });
                    if (frame.event.type === 'turn/end' && frame.event.data?.reason?.kind === 'error')
                        send({ type: 'host/agent-error', sessionId: id });
                }
            }
        } catch {
            // Remote 负责鉴权及宿主代际；本订阅在流结束后重新获取权威快照。
        }
        if (!disposed && !controller.signal.aborted && watches.get(id) === watch) {
            // 只有在"曾经成功打开过流"之后才 reset：remote.session 未就绪时
            // 从未产生过任何意图，reset 纯属噪音（每轮重连都在清空引擎状态）。
            if (watch.opened) send({ type: 'activity/reset', sessionId: id });
            // 流不可用（宿主服务未就绪/被 inject 守卫拒绝）时指数退避，
            // 上限 30s；避免每 2 秒一次无限重连把引擎重置成抖动。
            watch.failures = (watch.failures ?? 0) + 1;
            const base = options.reconnectMs ?? 2000;
            const delay = Math.min(base * 2 ** Math.min(watch.failures - 1, 4), 30000);
            watch.timer = setTimeout(() => open(id, watch), delay);
        }
    };
    const reconcile = () => {
        const list = sessions.list.getSnapshot();
        // 0.1.2：list 快照含 current；0.2.0：list 不再含 current，改由 uiSession.current 提供。
        // current 是 UiSession 的实例字段（不是子服务），但仍防御性包一层：
        // 任一宿主代际的形状差异都不该让事件订阅整体抛错。
        let currentId = list.current;
        if (currentId === undefined) {
            try {
                currentId = readUiSession()?.current?.getSnapshot?.()?.key;
            } catch {
                currentId = undefined;
            }
        }
        const ids = new Set(currentId ? [currentId] : []);
        // watchAllRunning：完成提示要收到的后台会话事件不受 scope 限制。
        // 只 follow「正在运行」的会话，idle 会话不订阅，避免无意义的历史拉取。
        const watchAll = options.watchAllRunning === true;
        if (options.scope !== 'current' || watchAll)
            for (const id of list.ids || []) {
                if (runningOf(id, list)) ids.add(id);
            }
        for (const [id, watch] of watches)
            if (!ids.has(id)) {
                // control 的 idle 可能先于 follow 的 turn/end 到达，留出收尾窗口。
                // watchAllRunning 时即使 scope=current 也不能立刻停掉后台会话——
                // 那正是「切走会话后完成提示」依赖的事件来源。
                if ((!watchAll && options.scope === 'current') || !list.byId[id]) stopWatch(id, watch);
                else if (!watch.retireTimer) watch.retireTimer = setTimeout(() => stopWatch(id, watch), 4000);
            }
        for (const id of ids) {
            let watch = watches.get(id);
            if (!watch) {
                watch = { cursor: -1, running: undefined };
                watches.set(id, watch);
                const session = sessions.binding?.(id)?.session;
                if (session?.subscribe) {
                    let queue;
                    let queueKey;
                    const update = () => {
                        const snapshot = session.getSnapshot();
                        // 0.1.2：snapshot.queue；0.2.0：queue 并入 pendingSubmissions
                        // （placement === 'queued' 表示排队中的用户消息）。
                        if (snapshot.queue !== undefined) {
                            if (snapshot.queue !== queue) {
                                queue = snapshot.queue;
                                send({ type: 'session/queue', sessionId: id, items: queue });
                            }
                            return;
                        }
                        const pendingSubmissions = Array.isArray(snapshot.pendingSubmissions)
                            ? snapshot.pendingSubmissions
                            : [];
                        const queued = pendingSubmissions.filter(
                            (echo) => echo && echo.placement === 'queued'
                        );
                        const key = queued.map((echo) => echo.requestId).join(',');
                        if (key !== queueKey) {
                            queueKey = key;
                            send({ type: 'session/queue', sessionId: id, items: queued });
                        }
                    };
                    watch.unsubscribe = session.subscribe(update);
                    update();
                }
                void open(id, watch);
                interaction(id);
            }
            clearTimeout(watch.retireTimer);
            watch.retireTimer = null;
            const running = runningOf(id, list);
            if (watch.running !== running) {
                watch.running = running;
                send({ type: 'host/session-status', sessionId: id, running });
            }
        }
    };
    const unsubscribe = sessions.list.subscribe(reconcile);
    // 0.2.0：running 变更经 sessionStatus 发布，未必触发 sessions.list；需订阅它重算。
    const statusStore = statusStoreOf();
    const unsubscribeStatus =
        statusStore && typeof statusStore.subscribe === 'function'
            ? statusStore.subscribe(() => reconcile())
            : null;
    const pending = pendingStoreOf();
    const unsubscribePending = pending?.subscribe
        ? pending.subscribe(() => {
              for (const id of watches.keys()) interaction(id, false);
          })
        : null;
    reconcile();
    return () => {
        disposed = true;
        unsubscribe();
        unsubscribeStatus?.();
        unsubscribePending?.();
        for (const [id, watch] of watches) stopWatch(id, watch);
    };
}
