/**
 * 余额运行时：来源判定、钱包/额度拉取、阈值提醒与模型采纳。
 *
 * 从 WhalePet 里整段抽出（不改变逻辑），作为自定义 hook 在组件顶层调用。
 * 依赖（api、配置、状态 setter、refs、气泡函数）全部经 deps 注入；本模块
 * 不碰渲染树，便于用假数据驱动与单独审查。
 */
export function useBalanceRuntime(deps) {
    var {
        DEFAULT_CONFIG,
        PLUGIN_CLIENT_VERSION,
        QUOTA_ALERT_REMAINING_PCT,
        api,
        balanceAlertRef,
        balanceDue,
        balanceStorageRef,
        bumpNotifyTitle,
        cfgRef,
        channelDecision,
        currentModelRef,
        currentSessionRef,
        detectLocale,
        evaluateBalanceAlerts,
        evaluateQuotaAlerts,
        formatBalanceAlert,
        formatMeterText,
        formatQuotaAlert,
        isLeader,
        localeNowRef,
        mergeWalletBalances,
        meterBalanceRef,
        notifierRef,
        notifySoundRef,
        pageFocused,
        pageVisible,
        parseSessionModelSelection,
        setBalanceBubble,
        setBubble,
        setSourceState,
        shortHash,
        showBubble,
        sourceKey,
        sourceStateOf,
        tPet,
        tPetRef,
        turnBalanceTimerRef,
        writeAlertStore,
        react,
    } = deps;
    var { useCallback } = react;

    // ---- 余额提示：来源判定、拉取、阈值提醒 ----
    var balanceEnabled = useCallback(() => {
        var c = cfgRef.current;
        return !!(c && (c.meter || (c.balance && c.balance.alert)));
    }, []);
    var showMeterBubble = useCallback(() => {
        var c = cfgRef.current;
        if (!c || c.meter === false) {
            setBalanceBubble(null);
            return;
        }
        var mb = meterBalanceRef.current;
        // 通过 ref 读取最新翻译函数：本回调依赖为空（保持引用稳定），直接捕获
        // tPet 会让切换语言后余额气泡文案停留在首次渲染的语言。
        var tr = tPetRef.current || tPet;
        var text = formatMeterText(mb, {
            balance: tr('meterBalance'),
            resolving: tr('meterResolving'),
            waiting: tr('meterWaiting'),
            unsupported: tr('meterUnsupported'),
            failed: tr('meterFailed'),
            stale: tr('meterStale'),
            consent: tr('meterConsent'),
            signedOut: tr('meterSignedOut'),
            accountUnavailable: tr('meterAccountUnavailable'),
            plan: tr('meterPlan'),
            loading: tr('meterLoading'),
            quotaWeek: tr('quotaWindowWeek'),
            quotaMonth: tr('quotaWindowMonth'),
            quotaYear: tr('quotaWindowYear'),
            errors: {
                network: tr('meterErrorNetwork'),
                timeout: tr('meterErrorTimeout'),
                tls: tr('meterErrorTls'),
                auth: tr('meterErrorAuth'),
                account: tr('meterErrorAccount'),
                protocol: tr('meterErrorProtocol'),
                upstream: tr('meterErrorUpstream'),
                'missing-key': tr('meterErrorMissingKey'),
            },
        });
        // 常驻余额气泡独立于临时通知层：通知消失后余额自动回来。
        setBalanceBubble({
            text: text,
            seq: Date.now(),
            mb: {
                ...mb,
                balances: Array.isArray(mb.balances) ? mb.balances.map((item) => ({ ...item })) : null,
            },
        });
    }, []);
    var persistBalanceAlert = useCallback(
        (key, nextState) => {
            var next = setSourceState(balanceAlertRef.current, key, nextState);
            balanceAlertRef.current = next;
            if (isLeader) writeAlertStore(balanceStorageRef.current, next);
        },
        [isLeader]
    );
    // 余额/额度提醒共用通道决策；文案与 tag 由调用方给出。
    // 低余额/额度不足都是"要立刻知道"的事件，通道优先级与回合提示不同：
    //   1. 系统通知可用就直接发（不管页面是否聚焦 —— 只出气泡不够明显），
    //      聚焦时同时保留页内气泡；
    //   2. 系统通知不可用：失焦 → 提示音 + 标题圆点，聚焦 → 只出气泡。
    var dispatchAlertText = useCallback(
        (text, opts) => {
            if (!text || !text.title) return;
            var o = opts || {};
            var cfgNow = cfgRef.current || DEFAULT_CONFIG;
            var notifier = notifierRef.current;
            // 同一来源重复提醒时替换而不是叠加（tag 稳定且 <=16 字符）
            var tag = o.tag || 'wp-alert';
            var focusedNow = pageVisible() && pageFocused();
            // 告警气泡使用有限 TTL（非 sticky）：开启余额气泡后 sticky 告警会永久
            // 盖住余额气泡且没有关闭入口；同时遵守「显示气泡」总开关。
            var showAlertBubble = () => {
                var c = cfgRef.current || DEFAULT_CONFIG;
                if (c.bubbles === false) return;
                setBubble({
                    text: text.title + ' · ' + text.body,
                    seq: Date.now(),
                    sticky: false,
                });
            };
            var playChime = () => {
                notifySoundRef.current.prime();
                notifySoundRef.current.play();
            };
            var openAlert = () => {
                try {
                    window.focus();
                } catch (e) {
                    /* 忽略 */
                }
                if (cfgRef.current && cfgRef.current.meter) showMeterBubble();
                else showBubble(text.title + ' · ' + text.body);
            };
            var decision = channelDecision({
                visible: pageVisible(),
                focused: pageFocused(),
                sessionScoped: false,
                // 低余额不等用户切走：能发系统通知就发
                preferSystem: true,
                secure: notifier.secureContext(),
                supported: notifier.supported(),
                permission: notifier.permission(),
            });
            // 页内气泡关闭时降级为系统通知/提示音，不能直接 setBubble 绕过开关
            if (decision.channel === 'bubble' && cfgNow.bubbles === false) {
                var systemReady =
                    notifier.secureContext() && notifier.supported() && notifier.permission() === 'granted';
                decision = systemReady
                    ? { channel: 'system', title: false }
                    : { channel: 'sound', title: true };
            }
            if (decision.channel === 'system') {
                var sent = notifier.send({
                    title: text.title,
                    body: text.body,
                    icon: '/whale-pet/poster/icon.png',
                    tag: tag,
                    requireInteraction: false,
                    onClick: openAlert,
                    // 展示阶段失败（系统层未弹出）：与构造失败同一条降级路径。
                    onFail: () => {
                        if (focusedNow) showAlertBubble();
                        playChime();
                        bumpNotifyTitle();
                    },
                });
                if (sent) {
                    // 页面聚焦时再补一条页内气泡：双重可见，切回来也还有记录
                    if (focusedNow) showAlertBubble();
                    return;
                }
                // 被限流/构造失败：聚焦补页内气泡（只响一声）；失焦提示音 + 标题圆点
                if (focusedNow) {
                    showAlertBubble();
                    playChime();
                    return;
                }
                playChime();
                bumpNotifyTitle();
                return;
            }
            if (decision.channel === 'bubble') {
                showAlertBubble();
                return;
            }
            // sound
            playChime();
            if (decision.title) bumpNotifyTitle();
        },
        [showMeterBubble, bumpNotifyTitle]
    );
    var dispatchBalanceAlert = useCallback(
        (mb, alerts) => {
            if (!alerts || !alerts.length) return;
            dispatchAlertText(formatBalanceAlert(alerts, mb.providerLabel, tPetRef.current), {
                tag: 'wp-bal-' + shortHash(sourceKey(mb.source, mb.provider)),
            });
        },
        [dispatchAlertText]
    );
    var dispatchQuotaAlert = useCallback(
        (provider, providerLabel, alerts) => {
            if (!alerts || !alerts.length) return;
            dispatchAlertText(formatQuotaAlert(alerts, providerLabel, tPetRef.current), {
                tag: 'wp-quo-' + shortHash('quota:' + String(provider || 'unknown')),
            });
        },
        [dispatchAlertText]
    );
    var applyBalanceReady = useCallback(
        (mb, balances, now) => {
            mb.status = 'ready';
            mb.failures = 0;
            mb.balances = balances;
            mb.updatedAt = now;
            mb.errorCode = null;
            showMeterBubble();
            var cfgNow = cfgRef.current || DEFAULT_CONFIG;
            if (!(cfgNow.balance && cfgNow.balance.alert)) return;
            var key = sourceKey(mb.source, mb.provider);
            var result = evaluateBalanceAlerts({
                state: sourceStateOf(balanceAlertRef.current, key),
                balances: balances,
                thresholds: cfgNow.balance.thresholds,
                now: now,
            });
            if (result.changed) persistBalanceAlert(key, result.state);
            if (result.alerts.length) dispatchBalanceAlert(mb, result.alerts);
        },
        [showMeterBubble, persistBalanceAlert, dispatchBalanceAlert]
    );
    var balanceErrorCodeOf = (error) => {
        var e = error || {};
        if (e.name === 'TimeoutError' || e.name === 'AbortError') return 'timeout';
        var code = String(e.code || (e.cause && e.cause.code) || '').toUpperCase();
        if (/CERT|TLS|SSL/.test(code)) return 'tls';
        if (/ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|UND_ERR/.test(code)) return 'network';
        return 'protocol';
    };
    // 套餐额度独立拉取：Codex 读本地日志；OpenCode/GLM/MiniMax/小米走官方 quota 接口。
    var refreshQuota = useCallback(
        (mb, queryBase, seq, force) => {
            fetch(
                '/whale-pet/api/balance?mode=quota' + queryBase.replace('?', '&') + (force ? '&force=1' : '')
            )
                .then((r) => r.json())
                .then((d) => {
                    if (meterBalanceRef.current !== mb || mb.seq !== seq) return;
                    if (d && d.status === 'ready' && Array.isArray(d.windows) && d.windows.length) {
                        var at = d.at || Date.now();
                        mb.quota = { status: 'ready', windows: d.windows, at: at };
                        var cfgNow = cfgRef.current || DEFAULT_CONFIG;
                        if (cfgNow.balance && cfgNow.balance.alert) {
                            var provider = d.provider || mb.provider || 'unknown';
                            var quotaKey = 'quota:' + provider;
                            var quotaAlertCfg = (cfgNow.balance && cfgNow.balance.quotaAlert) || {};
                            var result = evaluateQuotaAlerts({
                                state: sourceStateOf(balanceAlertRef.current, quotaKey),
                                windows: d.windows,
                                thresholds: {
                                    weekly: quotaAlertCfg.weeklyPct,
                                    monthly: quotaAlertCfg.monthlyPct,
                                    yearly: quotaAlertCfg.yearlyPct,
                                },
                                thresholdPct: QUOTA_ALERT_REMAINING_PCT,
                                now: at,
                            });
                            if (result.changed) persistBalanceAlert(quotaKey, result.state);
                            if (result.alerts.length)
                                dispatchQuotaAlert(
                                    provider,
                                    d.providerLabel || mb.providerLabel,
                                    result.alerts
                                );
                        }
                    } else if (
                        d &&
                        d.status === 'ready' &&
                        d.expired === true &&
                        Array.isArray(d.windows) &&
                        d.windows.length === 0
                    ) {
                        // 采样时间早于窗口长度（Codex 本地日志可能很旧）：明确标记过期，
                        // 不把旧用量当当前额度，也不触发额度告警。
                        mb.quota = { status: 'expired', at: d.at || Date.now() };
                    } else {
                        mb.quota = {
                            status: (d && d.status) || 'unavailable',
                            error: d && d.error,
                            errorCode: d && (d.errorCode || d.error || null),
                        };
                    }
                    showMeterBubble();
                })
                .catch((error) => {
                    if (meterBalanceRef.current !== mb || mb.seq !== seq) return;
                    mb.quota = { status: 'error', error: String((error && error.message) || error) };
                    showMeterBubble();
                });
        },
        [showMeterBubble, persistBalanceAlert, dispatchQuotaAlert]
    );

    // 余额节流拉取：先 meta 分类，再按来源走 account/wallet；plan/未授权不查。
    var refreshBalance = useCallback(
        (opts) => {
            var options = opts || {};
            var c = cfgRef.current || DEFAULT_CONFIG;
            if (!balanceEnabled()) return;
            if (!options.force && c.balance && c.balance.refreshMs === 0) return;
            if (!pageVisible() && !(c.balance && c.balance.alert)) return;
            var mb = meterBalanceRef.current;
            var target = currentModelRef.current;
            if (!target.route) return;
            var now = Date.now();
            var interval = pageVisible()
                ? c.balance.refreshMs || 60000
                : Math.max(c.balance.refreshMs || 60000, 300000);
            if (!options.force && !balanceDue(mb, now, interval)) return;
            mb.at = now;
            var seq = (mb.seq || 0) + 1;
            mb.seq = seq;
            var queryBase =
                '?route=' +
                encodeURIComponent(target.route) +
                '&model=' +
                encodeURIComponent(target.model || '');
            var accountLabel = () => tPetRef.current('balanceAccountLabel');
            var runData = () => {
                var url = '/whale-pet/api/balance' + queryBase + (options.force ? '&force=1' : '');
                fetch(url)
                    .then((r) => r.json())
                    .then((d) => {
                        if (meterBalanceRef.current !== mb || mb.seq !== seq) return;
                        if (d && d.ok && Array.isArray(d.balances) && d.balances.length) {
                            mb.source = 'wallet';
                            mb.provider = d.provider || mb.provider;
                            mb.providerLabel = d.providerLabel || mb.providerLabel;
                            mb.planKind = null;
                            mb.requiresConsent = false;
                            applyBalanceReady(mb, d.balances, now);
                            return;
                        }
                        if (d && d.status === 'consent-required') {
                            mb.status = 'consent-required';
                            mb.requiresConsent = true;
                            mb.failures = 0;
                            showMeterBubble();
                            return;
                        }
                        if (d && d.status === 'plan') {
                            mb.status = 'plan';
                            mb.planKind = d.planKind || null;
                            mb.providerLabel = d.providerLabel || mb.providerLabel;
                            mb.balances = null;
                            mb.quota = null;
                            mb.failures = 0;
                            showMeterBubble();
                            refreshQuota(mb, queryBase, seq, options.force);
                            return;
                        }
                        if (d && d.unsupported) {
                            mb.status = 'unsupported';
                            mb.balances = null;
                            mb.failures = 0;
                            showMeterBubble();
                            return;
                        }
                        mb.status = 'error';
                        mb.errorCode = (d && d.errorCode) || 'protocol';
                        mb.failures = (mb.failures || 0) + 1;
                        mb.at = now;
                        showMeterBubble();
                    })
                    .catch((error) => {
                        if (meterBalanceRef.current !== mb || mb.seq !== seq) return;
                        mb.status = 'error';
                        mb.errorCode = balanceErrorCodeOf(error);
                        mb.failures = (mb.failures || 0) + 1;
                        mb.at = now;
                        showMeterBubble();
                    });
            };
            var runAccount = () => {
                if (!api || !api.account || typeof api.account.getBalance !== 'function') {
                    mb.status = 'account-unavailable';
                    mb.balances = null;
                    mb.failures = 0;
                    showMeterBubble();
                    return;
                }
                // 先取 offset 再乘 -60：避免 esbuild 给 `-new Date()` 注入
                // @__PURE__ 注释，导致生成的 bundle 与 Prettier CLI 结果不一致。
                var offsetMinutes = new Date().getTimezoneOffset();
                var metadata = {
                    version: PLUGIN_CLIENT_VERSION,
                    locale: localeNowRef.current || detectLocale(),
                    timezoneOffsetSeconds: -offsetMinutes * 60,
                };
                Promise.resolve(api.account.getBalance(metadata))
                    .then((result) => {
                        if (meterBalanceRef.current !== mb || mb.seq !== seq) return;
                        if (result === null) {
                            mb.status = 'signed-out';
                            mb.balances = null;
                            mb.failures = 0;
                            showMeterBubble();
                            return;
                        }
                        if (!result || result.status !== 'ready') {
                            mb.status = 'error';
                            mb.errorCode = 'account';
                            mb.failures = (mb.failures || 0) + 1;
                            mb.at = now;
                            showMeterBubble();
                            return;
                        }
                        var balances = mergeWalletBalances(result.value, result.bonusWallets);
                        if (!balances.length) {
                            mb.status = 'error';
                            mb.errorCode = 'protocol';
                            mb.failures = (mb.failures || 0) + 1;
                            mb.at = now;
                            showMeterBubble();
                            return;
                        }
                        mb.source = 'account';
                        mb.provider = 'deepseek';
                        mb.providerLabel = accountLabel();
                        applyBalanceReady(mb, balances, now);
                    })
                    .catch((error) => {
                        if (meterBalanceRef.current !== mb || mb.seq !== seq) return;
                        mb.status = 'error';
                        mb.errorCode = balanceErrorCodeOf(error);
                        mb.failures = (mb.failures || 0) + 1;
                        mb.at = now;
                        showMeterBubble();
                    });
            };
            var metaKey = target.route + '\u0000' + (target.model || '');
            var sameMeta =
                !options.force &&
                mb.metaKey === metaKey &&
                mb.metaConsent === !!(c.balance && c.balance.allowApiKey) &&
                now - (mb.metaAt || 0) < 300000;
            var dispatchMeta = (d) => {
                if (meterBalanceRef.current !== mb || mb.seq !== seq) return;
                if (!d || !d.ok) {
                    mb.status = 'error';
                    mb.errorCode = 'protocol';
                    mb.failures = (mb.failures || 0) + 1;
                    mb.at = now;
                    showMeterBubble();
                    return;
                }
                mb.metaKey = metaKey;
                mb.metaAt = now;
                mb.metaConsent = !!(c.balance && c.balance.allowApiKey);
                mb.source = d.source;
                mb.provider = d.provider || null;
                mb.providerLabel = d.source === 'account' ? accountLabel() : d.providerLabel || target.route;
                mb.planKind = d.planKind || null;
                mb.requiresConsent = !!d.requiresConsent;
                mb.proxyEnv = d.proxyEnv || null;
                if (d.source === 'account') {
                    runAccount();
                    return;
                }
                if (d.source === 'plan') {
                    mb.status = 'plan';
                    mb.balances = null;
                    mb.quota = null;
                    mb.failures = 0;
                    showMeterBubble();
                    refreshQuota(mb, queryBase, seq, options.force);
                    return;
                }
                if (d.source === 'unsupported') {
                    mb.status = 'unsupported';
                    mb.balances = null;
                    mb.quota = null;
                    mb.failures = 0;
                    showMeterBubble();
                    return;
                }
                if (d.source === 'wallet') {
                    if (d.requiresConsent) {
                        mb.status = 'consent-required';
                        mb.failures = 0;
                        showMeterBubble();
                        return;
                    }
                    runData();
                }
            };
            if (sameMeta) {
                if (mb.source === 'account') runAccount();
                else if (mb.source === 'wallet') {
                    if (mb.requiresConsent) {
                        mb.status = 'consent-required';
                        showMeterBubble();
                    } else runData();
                } else if (mb.source === 'plan') {
                    mb.status = 'plan';
                    showMeterBubble();
                    refreshQuota(mb, queryBase, seq, options.force);
                } else if (mb.source === 'unsupported') {
                    mb.status = 'unsupported';
                    showMeterBubble();
                } else {
                    mb.status = 'loading';
                    showMeterBubble();
                }
                return;
            }
            fetch('/whale-pet/api/balance?mode=meta' + queryBase.replace('?', '&'))
                .then((r) => r.json())
                .then(dispatchMeta)
                .catch((error) => {
                    if (meterBalanceRef.current !== mb || mb.seq !== seq) return;
                    mb.status = 'error';
                    mb.errorCode = balanceErrorCodeOf(error);
                    mb.failures = (mb.failures || 0) + 1;
                    mb.at = now;
                    showMeterBubble();
                });
        },
        [
            balanceEnabled,
            showMeterBubble,
            applyBalanceReady,
            refreshQuota,
            persistBalanceAlert,
            dispatchBalanceAlert,
        ]
    );

    // 回合结束后的余额刷新：等服务商记账一小段时间，合并连续回合。
    var scheduleTurnBalanceRefresh = useCallback(
        (sessionId) => {
            if (!sessionId || sessionId !== currentSessionRef.current) return;
            var c = cfgRef.current;
            if (!c || !(c.meter || (c.balance && c.balance.alert))) return;
            if (c.balance && c.balance.turnRefresh === false) return;
            if (turnBalanceTimerRef.current) clearTimeout(turnBalanceTimerRef.current);
            turnBalanceTimerRef.current = setTimeout(() => {
                turnBalanceTimerRef.current = null;
                refreshBalance({ force: true });
            }, 1000);
        },
        [refreshBalance]
    );

    // ---- 余额模型采纳（启动预取与真实调用上下文共用） ----
    // 采纳某个 provider/model 作为计费模型；模型变化时重置余额缓存并
    // 立即拉取。返回 true 表示（已）是最新选择。
    var adoptModel = useCallback(
        (route, model) => {
            if (!route || !model) return false;
            var prev = currentModelRef.current;
            if (prev.route === route && prev.model === model) return true;
            currentModelRef.current = { route: route, model: model };
            meterBalanceRef.current = {
                at: 0,
                status: 'loading',
                source: null,
                provider: null,
                providerLabel: route,
                planKind: null,
                balances: null,
                quota: null,
                failures: 0,
                updatedAt: 0,
                errorCode: null,
                requiresConsent: false,
                proxyEnv: null,
                metaKey: '',
                metaAt: 0,
                metaConsent: null,
            };
            if (balanceEnabled()) {
                showMeterBubble();
                refreshBalance({ force: true });
            }
            return true;
        },
        [balanceEnabled, showMeterBubble, refreshBalance]
    );

    // ---- 余额模型预取（resolveSessionModel）----
    // 启动/会话切换时直接查当前会话的模型选择（api.sessions.models，读的
    // 是会话选择/默认模型，无需先发生一次模型调用）；成功经 adoptModel
    // 立即拉余额并刷新常驻气泡；失败且尚无模型时回退"等待模型调用"
    // （request/context 事件兜底）。
    // 最后兜底：客户端 projection/目录失效时，Host 仍能从当前会话的
    // requestHeader/requestContext 或默认模型服务读到 provider/model。
    var resolveModelFromHost = useCallback((sessionId) => {
        var query = sessionId ? '?sessionId=' + encodeURIComponent(sessionId) : '';
        return fetch('/whale-pet/api/model' + query)
            .then((r) => r.json())
            .then((d) => {
                if (!d || !d.ok || !d.current || !d.current.provider || !d.current.model) return null;
                // 宿主按「seq 最大会话」猜的模型（fallback:true）只在拿不到真实会话 id 时
                // 采纳；有会话时等它的真实投影，避免气泡短暂显示别的会话的 provider。
                if (d.fallback === true && sessionId) return null;
                return d.current;
            })
            .catch(() => null);
    }, []);

    var resolveSessionModel = useCallback(() => {
        var fallbackWaiting = () => {
            if (!currentModelRef.current.route && balanceEnabled()) {
                meterBalanceRef.current = {
                    at: 0,
                    status: 'waiting',
                    source: null,
                    provider: null,
                    providerLabel: null,
                    planKind: null,
                    balances: null,
                    quota: null,
                    failures: 0,
                    updatedAt: 0,
                    errorCode: null,
                    requiresConsent: false,
                    proxyEnv: null,
                    metaKey: '',
                    metaAt: 0,
                    metaConsent: null,
                };
                showMeterBubble();
            }
        };
        var sessionId = currentSessionRef.current;
        // 没有当前会话 id 时仍请求 Host 的最近 live session；Desktop 的
        // sessions.list 可能不暴露 current，但 Host 能看到 live session。
        // 有会话但还没识别出模型：显示"正在识别"，不要显示"等待模型调用"。
        if (balanceEnabled() && !currentModelRef.current.route) {
            meterBalanceRef.current.status = 'resolving';
            showMeterBubble();
        }
        var modelAtRequest = currentModelRef.current;
        var adoptFromHost = () =>
            resolveModelFromHost(sessionId).then((hostSelection) => {
                if (sessionId && currentSessionRef.current !== sessionId) return false;
                if (currentModelRef.current !== modelAtRequest) return true;
                if (!hostSelection) {
                    fallbackWaiting();
                    return false;
                }
                return adoptModel(hostSelection.provider, hostSelection.model);
            });
        if (!sessionId || !api || !api.sessions || typeof api.sessions.models !== 'function')
            return adoptFromHost();
        return api.sessions
            .models({ sessionId })
            .then((res) => {
                if (currentSessionRef.current !== sessionId) return false;
                if (currentModelRef.current !== modelAtRequest) return true;
                var selection = parseSessionModelSelection(
                    res && res.result && res.result.ok ? res.result.value : null
                );
                if (!selection) return adoptFromHost();
                return adoptModel(selection.route, selection.model);
            })
            .catch(() => adoptFromHost());
    }, [api, adoptModel, showMeterBubble, balanceEnabled, resolveModelFromHost]);

    return {
        balanceEnabled,
        showMeterBubble,
        persistBalanceAlert,
        dispatchAlertText,
        dispatchBalanceAlert,
        dispatchQuotaAlert,
        applyBalanceReady,
        balanceErrorCodeOf,
        refreshQuota,
        refreshBalance,
        scheduleTurnBalanceRefresh,
        adoptModel,
        resolveModelFromHost,
        resolveSessionModel,
    };
}
