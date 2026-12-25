import { createAnimationCatalog } from './animations.js';
import ALL_LOCALES from './locales/index.js';
import { createActivitySystem } from './activity.js';
import {
    createRemoteSessionGetter,
    createSettingsGetter,
    getAssociatedService,
    resolveHostApi,
} from './host-api.js';
import {
    addUsage,
    emptyUsage,
    festivalsOn,
    formatDuration,
    formatTokens,
    sanitizeTurnStats,
    seasonOfMonth,
    situationalPool,
    summarizeTurn,
} from './schedule.js';
import {
    BALANCE_ALERT_STORAGE_KEY,
    DEFAULT_BALANCE,
    QUOTA_ALERT_REMAINING_PCT,
    addDecimal,
    decimalCompare,
    evaluateBalanceAlerts,
    evaluateQuotaAlerts,
    formatBalanceAlert,
    formatMoney,
    formatQuotaAlert,
    mergeWalletBalances,
    normalizeDecimal,
    readAlertStore,
    setSourceState,
    sourceKey,
    sourceStateOf,
    thresholdOf,
    writeAlertStore,
} from './balance-alert.js';
import {
    DEFAULT_NOTIFY,
    NOTIFY_KINDS,
    channelDecision,
    classifyTurnEnd,
    createNotifierSound,
    createSystemNotifier,
    formatNotifyText,
    sendSystemNotification,
    notificationEnvironment,
    notifyDecision,
    shortHash,
    systemTagFor,
    titleMark,
} from './notify.js';
import { PLUGIN_CSS } from './styles.js';
import {
    POSTER_URL,
    detectStaticFallback,
    isWebKitWithoutAlpha,
    pageVisible,
    pageFocused,
    prefersReducedMotion,
    leaderRecordFresh,
} from './env.js';
import {
    IDLE,
    TARGET_MOVE_ANIM,
    GREET_ANIM,
    FLING,
    FLING_START_SEC,
    FLING_FORM_START_SEC,
    FLING_STANDUP_SEC,
    FLING_FORM_RATE,
    FLING_SPIN_RATE_MIN,
    FLING_SPIN_RATE_MAX,
    FLING_SPIN_SPEED_REF,
    WALK_ANIM,
    RUN_ANIM,
    DOUBLE_ANIM,
    DOUBLE_CLICK_MS,
    MOVE_FALLBACK_DURATION,
    FOLLOW_CHANCE,
    INERTIA_MIN_SPEED,
    INERTIA_TAU,
    INERTIA_STOP_SPEED,
    BOUNCE_RESTITUTION,
    GROUND_FRICTION_TAU,
    animFacingTransform,
    clickZoneIndex,
    estimateVelocity,
    characterCollisionBounds,
    flingSpinRate,
} from './motion.js';
import { createPlayer } from './player.js';
import { createI18n } from './i18n.js';
import { createUiKit } from './ui-kit.js';
import { createRulesUi } from './rules-ui.js';
import { createUi } from './ui.js';
import { createWhalePet } from './whale-pet.js';
import { createRuleRuntime } from './rule-runtime.js';
import {
    ACTIVITY_PRESETS,
    createConfig,
    INTENT_CFG_KEY,
    LEGACY_QUIET_BEHAVIOR,
    SETTINGS_NS,
} from './config.js';

/**
 * ============================================================================
 * dsh-whale-pet 浏览器半侧（browser half）—— 桌宠的"前端"部分
 * ============================================================================
 *
 * 【这个文件是什么】
 *   本文件是宠物在浏览器里运行的代码：
 *   1. 以 DSH 规定的"客户端 bundle 形态"注册自己（window.__ModuleLoader__.load）
 *   2. 把宠物组件挂到 DSH 界面的 `shell.overlay` 槽位（右下角浮动层）
 *   3. 负责宠物的全部视觉与交互：双缓冲动画播放、随机行为链、点击/拖拽、屏幕漫游
 *
 * 修改本目录源码后运行 npm run build，生成已提交的 lib/client.js。
 *
 * 【浏览器插件格式（重要背景）】
 *   DSH 的浏览器插件必须是一个特殊格式的 JS 文件：
 *   - 用 window.__ModuleLoader__.load({ id, factory }) 注册
 *   - factory 接收一个同步 require，用它拿 React 和 DSH 提供的模块
 *   - 不能自己打包 React（React 由 DSH 外壳提供，直接 require）
 *   - CSS 以字符串形式内联注入 <style> 标签
 *
 * 【动画文件从哪来】
 *   动画视频通过 /whale-pet/<动画名>.webm 加载——这个路由由宿主半侧
 *   （lib/index.js）提供，把 assets/thumb/ 下的 WebM 文件发给浏览器。
 *
 * ============================================================================
 */
window.__ModuleLoader__.load({
    // 插件唯一 ID，必须与 package.json 的 name 一致
    id: '@luweiyabo/dsh-whale-pet',

    // factory：浏览器加载本 bundle 时执行，返回插件导出
    factory: (require) => {
        var module = { exports: {} };
        var exports = module.exports;

        // ---- 从 DSH 外壳拿 React（不能自己打包） ----
        var react = require('react');
        var { useState, useEffect, useRef, useSyncExternalStore } = react;
        var emptySubscribe = () => () => {};
        var emptySnapshot = () => undefined;
        // h = React.createElement：语义为 (type, props, ...children)——
        // 代码中大量 h(el, props, text) 与 props 内 key 的写法依赖 createElement
        // 语义；jsx-runtime 的 jsx(type, config, maybeKey) 会把第三参当 key
        // 导致文本丢失，故不用 jsx 别名。
        var h = react.createElement;
        // ============================================================================
        // 内联 CSS —— 注入一次（官方插件标准做法）
        // ============================================================================
        var css = PLUGIN_CSS;
        var cssTag = 'dsh-whale-pet/style.css';
        if (
            typeof document !== 'undefined' &&
            document.querySelector('style[data-plugin-css="' + cssTag + '"]') === null
        ) {
            var tag = document.createElement('style');
            tag.dataset.plugin = 'dsh-whale-pet';
            tag.dataset.pluginCss = cssTag;
            tag.textContent = css;
            document.head.appendChild(tag);
        }

        var {
            CANVAS_W,
            CANVAS_H,
            FEET_Y,
            HIT_BOX,
            ANIMS,
            ANIM_BY_ID,
            ANIM_BY_NAME,
            BUILTIN_ASSET_REVISIONS,
            setCustomAnims,
            animEntry,
            animUrl,
            staticFrameUrl,
            animName,
            localizedAnimName,
            localizedAnimDescription,
            normalizeAnimId,
        } = createAnimationCatalog();

        // 解析 session.models 响应 → { route, model }（纯函数，便于单测）；
        // 无有效选择 → null
        var parseSessionModelSelection = (value) => {
            var cur = value && value.current;
            if (
                !cur ||
                typeof cur.provider !== 'string' ||
                !cur.provider ||
                typeof cur.model !== 'string' ||
                !cur.model
            )
                return null;
            return { route: cur.provider, model: cur.model };
        };

        // 随机动作池：等概率抽取
        var ACTS = ANIMS.filter(
            (a) => ['idle', 'turn', 'moves', 'clicks', 'drag'].indexOf(a.category) === -1
        ).map((a) => a.id);
        // 点击回应动画池（3 选 1）
        var CLICKS = ANIMS.filter((a) => a.category === 'clicks' && a.id !== GREET_ANIM).map((a) => a.id);
        // 移动动画池：动画只提供“走路姿态”，实际位移由 rAF 驱动
        var MOVES = ANIMS.filter((a) => a.category === 'moves' && a.id !== TARGET_MOVE_ANIM).map((a) => a.id);

        // 自主行为链默认概率（由设置配置覆盖，见 DEFAULT_CONFIG.behavior）

        // ---- 工具函数 ----
        // 最近加载失败的动画（useVideoLayer 的 error 兜底写入）：pickFrom 在冷却期
        // 内剔除，防止两个以上"清单仍在但文件已删"的自定义 id 交替失败无限循环
        // （error→ended→换一个→error）；冷却过期允许重试，文件恢复/加载成功后自愈。
        var ANIM_FAIL_COOLDOWN_MS = 30000;
        var failedAnims = new Map(); // id -> 最近失败时间戳
        // 从池中等概率抽一个**有效**动画：剔除悬空 id（自定义动作文件被直接删除/
        // 手写 settings.yaml 的脏配置）与冷却期内的失败 id，并排除 exclude
        // （避免连续重复）。排除后无有效项 → null，由调用方回落待机等兜底——
        // 避免播空 URL 卡死行为链。
        var pickFrom = (pool, exclude) => {
            var now = Date.now();
            var entries = (pool || []).filter((id) => {
                if (!id || !animEntry(id) || id === exclude) return false;
                if (failedAnims.has(id)) {
                    if (now - failedAnims.get(id) >= ANIM_FAIL_COOLDOWN_MS)
                        failedAnims.delete(id); // 冷却过期即清理，Map 不无限增长
                    else return false;
                }
                return true;
            });
            if (!entries.length) return null;
            return entries[Math.floor(Math.random() * entries.length)];
        };

        var {
            INTENT,
            INTENT_PRIORITY,
            TOOL_INTENTS,
            INTENT_ACTIONS,
            emptyIntentState,
            highestIntent,
            applyFrame,
            RULE_PREFIX,
            isRuleIntent,
            intentActionIsOnce,
            COND_OPS,
            isSafeRegexPattern,
            getPath,
            safeRegexTest,
            condMatch,
            ruleFrameOf,
            matchRules,
            normalizeRule,
            normalizeRules,
            intentPriorityOf,
            createArbiter,
            startActivitySensor,
        } = createActivitySystem({ normalizeAnimId });
        // 配置默认值与合并逻辑在 config.js（纯函数，可直接单测）。
        var { DEFAULT_CONFIG, mergeConfig, diffConfigPatch } = createConfig({
            INTENT_ACTIONS,
            ACTS,
            MOVES,
            CLICKS,
            normalizeAnimId,
            normalizeRules,
        });

        // 静态模式下“一次性动作”回落到行为链的时长（秒）
        var STATIC_ONCE_SEC = 3.2;
        var { useVideoLayer, useStaticLayer } = createPlayer({
            react,
            animUrl,
            IDLE,
            FLING,
            FLING_START_SEC,
            FLING_FORM_START_SEC,
            FLING_STANDUP_SEC,
            FLING_FORM_RATE,
            failedAnims,
            MOVE_FALLBACK_DURATION,
            STATIC_ONCE_SEC,
        });

        // ============================================================================
        // 浏览器环境辅助：可见性 / 标签页主从 / 首帧海报 / 上传探测
        // ============================================================================
        // ---- 余额查询的失败退避与"上次值"文案（纯函数，便于单测）----
        var BALANCE_FRESH_MS = 30000; // 正常轮询间隔
        var BALANCE_RETRY_LADDER_MS = [5000, 15000, 60000, 300000]; // 连续失败的退避阶梯
        /** 第 n 次失败后等待多久再试（超出阶梯上限按最后一档） */
        function balanceRetryDelay(failures) {
            var n = Math.max(1, Math.floor(Number(failures) || 1));
            var idx = Math.min(n, BALANCE_RETRY_LADDER_MS.length) - 1;
            return BALANCE_RETRY_LADDER_MS[idx];
        }
        /**
         * 现在是否该发余额请求。
         * - 从没查过（at=0）→ 立刻查
         * - 上次成功过 → 按正常间隔
         * - 连续失败 → 按退避阶梯，避免把上游和宿主都打满
         */
        function balanceDue(mb, now, intervalMs) {
            if (!mb || !Number.isFinite(mb.at) || mb.at <= 0) return true;
            var since = now - mb.at;
            if (since < 0) return false;
            if (mb.failures > 0) return since >= balanceRetryDelay(mb.failures);
            var fresh = Number.isFinite(intervalMs) && intervalMs > 0 ? intervalMs : BALANCE_FRESH_MS;
            return since >= fresh;
        }
        /** 余额金额文案：US$ 12.34 · CNY 88.00 */
        function meterAmountText(balances) {
            if (!Array.isArray(balances) || !balances.length) return '';
            // 展示固定两位小数；内部比较仍保留全精度
            return balances
                .map((item) => item.currency + ' ' + (formatMoney(item.total) || item.total))
                .join(' · ');
        }
        /** 时间戳 → 本地 HH:MM（不用 locale API，避免不同宿主输出不一致） */
        function formatClock(ts) {
            var n = Number(ts);
            if (!Number.isFinite(n) || n <= 0) return '';
            var d = new Date(n);
            var hh = String(d.getHours()).padStart(2, '0');
            var mm = String(d.getMinutes()).padStart(2, '0');
            return hh + ':' + mm;
        }
        /** 额度窗口名：宿主只给稳定 key，展示名按当前界面语言翻译（5h 为通用写法）。 */
        function quotaWindowLabel(window, labels) {
            var key = String((window && window.key) || '').toLowerCase();
            if (key === 'weekly') return (labels && labels.quotaWeek) || 'Weekly';
            if (key === 'monthly') return (labels && labels.quotaMonth) || 'Monthly';
            if (key === 'yearly') return (labels && labels.quotaYear) || 'Yearly';
            return (window && window.label) || '5h';
        }
        /** 额度窗口摘要：5h 62% · 周 31%；没有可用窗口返回空串。 */
        function quotaSummary(quota, labels) {
            if (!quota) return '';
            // 采样过期（如 Codex 日志早于窗口长度）：明确显示"已过期"，不伪造百分比。
            if (quota.status === 'expired') return (labels && labels.quotaExpired) || '';
            if (quota.status !== 'ready' || !Array.isArray(quota.windows)) return '';
            return quota.windows
                .filter(
                    (w) =>
                        w &&
                        w.usedPct !== null &&
                        w.usedPct !== undefined &&
                        Number.isFinite(Number(w.usedPct))
                )
                .slice(0, 2)
                .map((w) => quotaWindowLabel(w, labels) + ' ' + Math.round(Number(w.usedPct)) + '%')
                .join(' · ');
        }

        /** 重置时间 → 2h15m / 3d；仅用于气泡详情，不参与业务判断。 */
        function formatQuotaReset(ts) {
            var ms = Number(ts) - Date.now();
            if (!Number.isFinite(ms) || ms <= 0) return '';
            var minutes = Math.ceil(ms / 60000);
            if (minutes < 60) return minutes + 'm';
            var hours = Math.floor(minutes / 60);
            var rest = minutes % 60;
            if (hours < 24) return hours + 'h' + (rest ? ' ' + rest + 'm' : '');
            return Math.ceil(hours / 24) + 'd';
        }

        /**
         * 余额气泡文案。
         * 关键：查询失败但手里还有上一次的成功值时，继续展示那个值并标注时间，
         * 而不是把气泡清成"查询失败"——失败不该让人看不到余额。
         * labels: { balance, waiting, unsupported, failed, stale }
         */
        function formatMeterText(mb, labels) {
            var head = labels.balance + (mb.providerLabel ? mb.providerLabel + ' · ' : '');
            if (mb.status === 'unsupported') return head + labels.unsupported;
            if (mb.status === 'resolving')
                return head + (labels.resolving || labels.loading || labels.waiting);
            if (mb.status === 'waiting') return head + labels.waiting;
            if (mb.status === 'loading') return head + (labels.loading || labels.waiting);
            if (mb.status === 'consent-required') return head + (labels.consent || labels.failed);
            if (mb.status === 'signed-out') return head + (labels.signedOut || labels.failed);
            if (mb.status === 'account-unavailable')
                return head + (labels.accountUnavailable || labels.failed);
            if (mb.status === 'plan') {
                var summary = quotaSummary(mb.quota, labels);
                if (!summary && mb.quota && mb.quota.status === 'consent-required')
                    return head + (labels.consent || labels.plan || labels.unsupported);
                if (!summary && mb.quota && mb.quota.status === 'error') {
                    var quotaErr =
                        labels.errors && mb.quota.errorCode ? labels.errors[mb.quota.errorCode] : '';
                    if (!quotaErr && mb.quota.errorCode === 'quota' && labels.errors)
                        quotaErr = labels.errors.upstream;
                    return head + (quotaErr || labels.failed || labels.plan || labels.unsupported);
                }
                return head + (summary || labels.plan || labels.unsupported);
            }
            var reason = labels.errors && mb.errorCode ? labels.errors[mb.errorCode] : '';
            var amount = meterAmountText(mb.balances);
            if (!amount) return head + (reason || labels.failed);
            var text = head + amount;
            if (mb.status === 'error') {
                var clock = formatClock(mb.updatedAt);
                var suffix = clock ? labels.stale.replace('{time}', clock) : reason || labels.failed;
                if (clock && reason) suffix += ' (' + reason + ')';
                text += ' ' + suffix;
            }
            return text;
        }
        // 余额数字滚动：仅展示层插值，最终帧落到服务商返回的精确字符串。
        // 余额气泡在临时通知出现时会被卸载；用模块级缓存保留上一次显示的金额，
        // 重新挂载后从旧值滚到新值，否则用户只能看到数字直接跳变。
        var balanceAmountCache = new Map();
        function AnimatedAmount({ value, currency, cacheKey }) {
            var target = formatMoney(value) || String(value == null ? '' : value);
            var cacheId = cacheKey || currency || '';
            var cached = balanceAmountCache.get(cacheId);
            var initial = cached === undefined ? target : cached;
            var [shown, setShown] = useState(initial);
            var prevRef = useRef(initial);
            useEffect(() => {
                var from = prevRef.current;
                prevRef.current = target;
                if (target) balanceAmountCache.set(cacheId, target);
                if (from === target || prefersReducedMotion()) {
                    setShown(target);
                    return;
                }
                var fromN = Number(from);
                var toN = Number(target);
                if (
                    !Number.isFinite(fromN) ||
                    !Number.isFinite(toN) ||
                    Math.abs(fromN) > 1e12 ||
                    Math.abs(toN) > 1e12
                ) {
                    setShown(target);
                    return;
                }
                var fraction = target.indexOf('.') === -1 ? '' : target.slice(target.indexOf('.') + 1);
                var decimals = Math.max(2, fraction.length);
                var start = 0;
                var raf = 0;
                var tick = function (ts) {
                    if (!start) start = ts;
                    var progress = Math.min(1, (ts - start) / 650);
                    var eased = 1 - Math.pow(1 - progress, 3);
                    if (progress >= 1) {
                        setShown(target);
                        return;
                    }
                    setShown((fromN + (toN - fromN) * eased).toFixed(decimals));
                    raf = requestAnimationFrame(tick);
                };
                raf = requestAnimationFrame(tick);
                return function () {
                    if (raf) cancelAnimationFrame(raf);
                };
            }, [target, cacheId]);
            return h('span', { className: 'wp-balanceAmount' }, currency + ' ' + shown);
        }

        // ---- 上传前的视频元数据探测（客户端尽力而为，宿主仍做文件名/配额校验）----
        /**
         * 读取本地视频的宽高与时长。失败/超时（4s）返回 null，不阻断上传。
         * @param {File} file
         */
        function probeVideoFile(file) {
            return new Promise((resolve) => {
                if (typeof document === 'undefined' || !file || typeof URL === 'undefined') {
                    resolve(null);
                    return;
                }
                var url;
                var el;
                var settled = false;
                var finish = (result) => {
                    if (settled) return;
                    settled = true;
                    clearTimeout(timer);
                    try {
                        if (el) {
                            el.removeAttribute('src');
                            el.load();
                        }
                    } catch (e) {
                        /* 忽略 */
                    }
                    try {
                        if (url) URL.revokeObjectURL(url);
                    } catch (e) {
                        /* 忽略 */
                    }
                    resolve(result);
                };
                var timer = setTimeout(() => finish(null), 4000);
                try {
                    url = URL.createObjectURL(file);
                    el = document.createElement('video');
                    el.preload = 'metadata';
                    el.muted = true;
                    el.playsInline = true;
                    el.onloadedmetadata = () =>
                        finish({
                            width: el.videoWidth,
                            height: el.videoHeight,
                            duration: Number.isFinite(el.duration) ? el.duration : 0,
                        });
                    el.onerror = () => finish(null);
                    el.src = url;
                } catch (e) {
                    finish(null);
                }
            });
        }
        /**
         * 建议性校验：返回翻译键数组（空数组 = 没有可提醒的问题）。
         * 不阻断上传，只把「可能不对」的地方说清楚。
         * @param {{width:number,height:number,duration:number}|null} meta
         * @param {File} file
         */
        function customVideoWarnings(meta, file) {
            var out = [];
            var name = (file && file.name) || '';
            if (/\.mp4$/i.test(name)) out.push('uploadWarnNoAlpha');
            if (!meta) {
                out.push('uploadWarnUnreadable');
                return out;
            }
            var ratio = meta.width && meta.height ? meta.width / meta.height : 0;
            if (ratio && Math.abs(ratio - 16 / 9) > 0.02) out.push('uploadWarnAspect');
            if (meta.duration > 15) out.push('uploadWarnLong');
            return out;
        }

        // ============================================================================
        // 配置系统—— 默认值 + 用户配置合并 + 配置存储
        // ============================================================================
        // 配置来源：宿主 settings 命名空间 'whale-pet'（settings.yaml），
        // 经 api.settings.describe() 读取。mergeConfig 把用户值叠加到代码默认值上
        // （只认已知键，防御手写 settings.yaml 的脏数据）。
        // 账户余额 Remote 的 client version：Platform 只作为 x-client-version 记录，
        // 不参与余额语义。版本号由构建脚本从 package.json 注入（单一来源）；
        // 直接以源码运行（node --test）时没有 define，回落到占位值。
        var PLUGIN_CLIENT_VERSION = typeof __PLUGIN_VERSION__ === 'undefined' ? '0.0.0' : __PLUGIN_VERSION__;
        // 配置存储：加载（describe）+ 订阅（宠物/设置卡片热更新）
        function createConfigStore(api) {
            var value = null; // 合并后的完整配置；null = 未加载（调用方走代码默认）
            var listeners = new Set();
            var loading = null;
            var retried = false; // 命名空间未就绪时的延时重试（宿主 ctx.inject 可能晚于客户端加载）
            function publish(next) {
                value = mergeConfig(next);
                listeners.forEach((fn) => fn(value));
                return value;
            }
            function load() {
                if (!api || !api.settings || loading) return loading;
                var attempt = () => {
                    loading = api.settings
                        .describe({})
                        .then((res) => {
                            var payload = res && res.result && res.result.ok ? res.result.value : null;
                            var list = (payload && payload.namespaces) || [];
                            var ns = list.find((n) => n.ns === 'whale-pet');
                            if (!ns) {
                                // 命名空间缺失（宿主注册/连接可能晚于本次调用）：不要发布默认配置，
                                // 否则依赖“真实配置到达”的一次性状态（如位置恢复）会被默认值提前锁死。
                                if (!retried) {
                                    retried = true;
                                    setTimeout(() => {
                                        load();
                                    }, 2000);
                                }
                                return value;
                            }
                            publish(ns.value);
                            return value;
                        })
                        .catch(() => {
                            if (!retried) {
                                retried = true;
                                setTimeout(() => {
                                    load();
                                }, 2000);
                            }
                            return value;
                        })
                        .finally(() => {
                            loading = null;
                        });
                };
                attempt();
                return loading;
            }
            return {
                get() {
                    return value;
                },
                load,
                // 设置表单先在客户端发布完整草稿，让显示类选项无需等待防抖保存。
                set(next) {
                    return publish(next);
                },
                subscribe(fn) {
                    listeners.add(fn);
                    return () => listeners.delete(fn);
                },
            };
        }

        // 设置表单在场标记：桌宠舞台是 fixed 覆盖层（z-index 高于页面内容），
        // 命中层 pointer-events:auto 会抢走其下方控件的点击——配置页右侧列的
        // 开关正好落在桌宠人物范围内，表现为「选择框勾不上」。SettingsForm
        // 挂载/卸载时增减计数并广播，WhalePet 订阅后收起舞台，离开配置页恢复。
        var settingsPanelCount = 0;
        var settingsPanelListeners = new Set();
        function notifySettingsPanel() {
            settingsPanelListeners.forEach((fn) => fn());
        }
        function subscribeSettingsPanel(listener) {
            settingsPanelListeners.add(listener);
            return () => settingsPanelListeners.delete(listener);
        }
        function settingsPanelOpen() {
            return settingsPanelCount > 0;
        }
        function enterSettingsPanel() {
            settingsPanelCount += 1;
            notifySettingsPanel();
        }
        function leaveSettingsPanel() {
            settingsPanelCount = Math.max(0, settingsPanelCount - 1);
            notifySettingsPanel();
        }
        function useSettingsPanelOpen() {
            return useSyncExternalStore(subscribeSettingsPanel, settingsPanelOpen, settingsPanelOpen);
        }

        // 自定义动作存储（资源层）：fetch /whale-pet/api/actions →
        // 更新注册表（setCustomAnims）+ 通知订阅者（宠物/设置卡片共享一个实例）。
        // 失败静默（目录可能还没有文件/服务未就绪），卡片刷新或重新打开时重试。
        function createCustomStore() {
            var value = { actions: [], display: null };
            var listeners = new Set();
            var loading = null;
            function load() {
                if (loading) return loading;
                loading = fetch('/whale-pet/api/actions')
                    .then((r) => r.json())
                    .then((d) => {
                        if (d && d.ok && Array.isArray(d.actions)) {
                            value = { actions: d.actions, display: d.display || null };
                            setCustomAnims(d.actions);
                            listeners.forEach((fn) => fn(value));
                        }
                    })
                    .catch(() => {
                        /* 静默：保持上次清单 */
                    })
                    .finally(() => {
                        loading = null;
                    });
                return loading;
            }
            return {
                get() {
                    return value;
                },
                upload(file) {
                    if (!file || typeof file.name !== 'string')
                        return Promise.reject(new Error('invalid-file'));
                    var actionStem = file.name.replace(/\.[^.]+$/, '');
                    if (!actionStem || actionStem.length > 64)
                        return Promise.reject(new Error('invalid-file-name'));
                    if (ANIM_BY_ID[actionStem]) return Promise.reject(new Error('file-exists'));
                    return fetch('/whale-pet/api/actions/upload?name=' + encodeURIComponent(file.name), {
                        method: 'POST',
                        headers: { 'content-type': file.type || 'application/octet-stream' },
                        body: file,
                    })
                        .then((r) =>
                            r.json().catch(() => ({
                                ok: false,
                                error: r.status === 404 ? 'upload-api-unavailable' : 'upload-failed',
                            }))
                        )
                        .then((d) => {
                            if (!d || !d.ok) throw new Error((d && d.error) || 'upload-failed');
                            return load().then(() => d.action);
                        });
                },
                remove(id) {
                    var action = value.actions.find((item) => item.id === id);
                    if (!action || !action.file) return Promise.reject(new Error('file-not-found'));
                    return fetch('/whale-pet/api/actions/delete?name=' + encodeURIComponent(action.file), {
                        method: 'DELETE',
                    })
                        .then((r) =>
                            r.json().catch(() => ({
                                ok: false,
                                error: r.status === 404 ? 'delete-api-unavailable' : 'delete-failed',
                            }))
                        )
                        .then((d) => {
                            if (!d || !d.ok) throw new Error((d && d.error) || 'delete-failed');
                            return load().then(() => d.action);
                        });
                },
                load: load,
                subscribe(fn) {
                    listeners.add(fn);
                    return () => listeners.delete(fn);
                },
            };
        }

        // 国际化（词典、语言检测、locale 桥接）与设置界面分开装配。
        var i18n = createI18n({ react, ANIMS, ALL_LOCALES, SETTINGS_NS });
        var {
            LOCALES,
            BUBBLES,
            SUPPORTED_LOCALES,
            normalizeLocaleTag,
            detectLocale,
            translateOrFallback,
            useTranslate,
            createLocaleBridge,
        } = i18n;

        // 设置界面与词典在 ui.js；这里只做装配（依赖显式注入，避免循环引用）。
        var uiKit = createUiKit({
            h,
            react,
            require,
            animEntry,
            animUrl,
            localizedAnimName,
            localizedAnimDescription,
        });
        var rulesUi = createRulesUi({
            h,
            react,
            kit: uiKit,
            normalizeRule,
            isSafeRegexPattern,
            localizedAnimName,
        });
        var ui = createUi({
            react,
            h,
            ANIMS,
            i18n,
            kit: uiKit,
            rulesUi,
            mergeConfig,
            diffConfigPatch,
            SETTINGS_NS,
            normalizeRule,
            localizedAnimName,
            localizedAnimDescription,
            probeVideoFile,
            customVideoWarnings,
            enterSettingsPanel,
            leaveSettingsPanel,
            require,
            animEntry,
            animUrl,
            isSafeRegexPattern,
            prefersReducedMotion,
            createSystemNotifier,
            notificationEnvironment,
            MOVES,
            CLICKS,
            ACTIVITY_PRESETS,
            DEFAULT_NOTIFY,
            DEFAULT_BALANCE,
        });
        var {
            ALL_ANIMS,
            EVENT_TYPES,
            RULE_TEMPLATES,
            relTime,
            condSummary,
            SettingsSummary,
            SettingsForm,
            SettingsCard,
            ActionPicker,
            RulesSection,
            RuleEditor,
        } = ui;

        var WhalePet = createWhalePet({
            ACTS,
            AnimatedAmount,
            BALANCE_ALERT_STORAGE_KEY,
            BUBBLES,
            CANVAS_H,
            CANVAS_W,
            CLICKS,
            DEFAULT_CONFIG,
            DEFAULT_NOTIFY,
            FEET_Y,
            FLING,
            HIT_BOX,
            IDLE,
            INTENT,
            INTENT_ACTIONS,
            INTENT_CFG_KEY,
            MOVES,
            MOVE_FALLBACK_DURATION,
            NOTIFY_KINDS,
            PLUGIN_CLIENT_VERSION,
            QUOTA_ALERT_REMAINING_PCT,
            RULE_PREFIX,
            addUsage,
            animEntry,
            balanceDue,
            channelDecision,
            classifyTurnEnd,
            createArbiter,
            createNotifierSound,
            createSystemNotifier,
            detectLocale,
            emptySnapshot,
            emptySubscribe,
            emptyUsage,
            evaluateBalanceAlerts,
            evaluateQuotaAlerts,
            formatBalanceAlert,
            formatClock,
            formatMeterText,
            formatNotifyText,
            formatQuotaAlert,
            formatQuotaReset,
            sendSystemNotification,
            intentActionIsOnce,
            mergeWalletBalances,
            notifyDecision,
            parseSessionModelSelection,
            pickFrom,
            readAlertStore,
            sanitizeTurnStats,
            setSourceState,
            shortHash,
            situationalPool,
            sourceKey,
            sourceStateOf,
            startActivitySensor,
            staticFrameUrl,
            summarizeTurn,
            systemTagFor,
            titleMark,
            useSettingsPanelOpen,
            useStaticLayer,
            useTranslate,
            useVideoLayer,
            writeAlertStore,
            react,
            h,
        });

        // ============================================================================
        // 插件主体（Cordis 插件三件套：name / inject / apply）
        // ============================================================================
        var name = 'whale-pet'; // 插件行 id（与 cordis.patch.yml 一致）
        var inject = ['slots']; // 需要注入的服务：slots（槽位注册表）

        // apply：插件被激活时调用
        function apply(ctx, config) {
            const connection = ctx.get('connection');
            // 协议世代判定：0.2.0 的 connection 暴露 generation/state 存储；0.1.x 没有。
            const modern = !!(connection?.generation || connection?.state) || !connection;
            if (connection?.api) return mount(ctx, config); // 0.1.0 旧版：api 直取
            const servicesReady = () => {
                try {
                    // uiSession 在 0.2.2 仍提供客户侧服务；但启动顺序不保证，挂载时可能尚未就绪，
                    // 因此只等 sessions/remote（其余服务用惰性 getter/软获取），1.5s 兜底再挂载。
                    return !!(ctx.get('sessions') && ctx.get('remote'));
                } catch (e) {
                    return false;
                }
            };
            if (modern) {
                // 0.2.0：remote.session 等子服务需在「已注入 remote」的上下文里访问
                // （官方客户端一律用 ctx.remote.session）。用 ctx.inject 等待 remote/
                // sessions 就绪后挂载；1.5s 兜底用原 ctx 挂载，保证桌宠出现。
                if (servicesReady()) return mount(ctx, config);
                let mounted = false;
                const doMount = (readyCtx) => {
                    if (mounted) return;
                    mounted = true;
                    mount(readyCtx || ctx, config);
                };
                try {
                    if (typeof ctx.inject === 'function') {
                        // 0.4.0-alpha.1 起关联子服务键名由 `remote.session` 改为
                        // `remote:session`（0.3.x 只认点号）。这里不在 inject 依赖里
                        // 写死任一键名：只注入非关联的 remote / sessions，再按
                        // 「冒号优先、点号兜底」轮询关联子服务就绪后挂载。
                        ctx.inject(['remote', 'sessions'], (readyCtx) => {
                            const waitForNamespaces = () => {
                                if (mounted) return;
                                if (
                                    getAssociatedService(readyCtx, 'remote', 'session') &&
                                    getAssociatedService(readyCtx, 'remote', 'settings')
                                )
                                    return doMount(readyCtx);
                                setTimeout(waitForNamespaces, 100);
                            };
                            waitForNamespaces();
                        });
                    }
                } catch (e) {
                    console.error('[whale-pet] ctx.inject(remote, sessions) failed:', e);
                }
                setTimeout(() => doMount(ctx), 1500);
                return;
            }
            // 0.1.2：沿用官方 inject 等待会话/远端服务（服务名不含点号）。
            return ctx.inject(['sessions', 'remote'], (ready) => mount(ready, config));
        }

        function mount(ctx, config) {
            // connection 服务（可选）：0.1.0 旧版 api、0.1.2 RPC；0.2.0 无 connection。
            // 0.2.0 设置改走 typert Remote 子服务 remote.settings（惰性软获取，见 host-api.js）。
            var connection = ctx.get('connection');
            var modern = !!(connection?.generation || connection?.state) || !connection;
            // 0.2.0：remote 的子命名空间（remote.session / remote.settings）只能在
            // 「已注入 remote」的上下文里经 ctx.remote 访问；属性访问会有 inject 守卫。
            var remoteSvc = null;
            try {
                remoteSvc = ctx.remote;
            } catch (e) {
                remoteSvc = undefined;
            }
            if (!remoteSvc) {
                try {
                    remoteSvc = ctx.get('remote');
                } catch (e) {
                    remoteSvc = undefined;
                }
            }
            // 0.2.2：remote.session / uiSession 都可能晚于挂载就绪，一次性快照会让事件流
            // 订阅与当前会话在整页生命周期内缺失。改为惰性取值函数（见 host-api.js）。
            var readRemoteSession = createRemoteSessionGetter(ctx, remoteSvc);
            var readUiSession = () => {
                try {
                    return ctx.get('uiSession');
                } catch (e) {
                    return undefined;
                }
            };
            // 0.3.0：sessionStatus 从 uiSession 上的普通属性变成独立的 Cordis 子服务
            // （0.3.x 服务名 'uiSession.sessionStatus'，0.4.0-alpha.1 起为
            // 'uiSession:sessionStatus'，由 client-ui-session-status 提供）。
            // 属性访问要过 inject 守卫，而客户端半侧只注入 slots，直接读会抛
            // `cannot get property "uiSession.sessionStatus" without inject`，
            // 并让 shell.overlay 条目整条崩溃（桌宠消失）。这里按服务名惰性读取
            // （冒号优先、点号兜底），旧宿主（0.2.x 及更早）没有该服务名时回落到
            // uiSession 属性。
            var readSessionStatus = () => {
                var sub = getAssociatedService(ctx, 'uiSession', 'sessionStatus');
                if (sub) return sub;
                var ui = readUiSession();
                if (!ui) return undefined;
                try {
                    return ui.sessionStatus;
                } catch (e) {
                    // 0.3.0 未注入/尚未就绪：按「未知」处理，不能让它冒泡
                    return undefined;
                }
            };
            // remote.account 只做软获取：未安装账户插件/非 owner 时不能阻塞挂载。
            // 0.4.0-alpha.1 起关联子服务键名为 remote:account，旧宿主为 remote.account。
            var remoteAccount = getAssociatedService(ctx, 'remote', 'account');
            if (!remoteAccount && remoteSvc) {
                try {
                    remoteAccount = remoteSvc.account;
                } catch (e) {
                    remoteAccount = undefined;
                }
            }
            var modelDirectories = null;
            try {
                modelDirectories = ctx.get('modelDirectories');
            } catch (e) {
                modelDirectories = null;
            }
            var api = null;
            try {
                api = resolveHostApi(connection, {
                    modern,
                    modelDirectories,
                    sessions: ctx.get('sessions'),
                    remote: remoteSvc,
                    remoteSession: readRemoteSession(),
                    remoteAccount,
                    uiSession: readUiSession(),
                    getRemoteSession: readRemoteSession,
                    getUiSession: readUiSession,
                    getSessionStatus: readSessionStatus,
                    // 0.2.2 起 remote 的子命名空间是 traced service：属性访问要过 inject
                    // 守卫（客户端半侧只注入 slots），必须用不需要注入的服务名读取，
                    // 否则设置面板会等满超时后报「无法读取设置」。
                    getSettings: createSettingsGetter(ctx, remoteSvc),
                });
            } catch (e) {
                console.error('[whale-pet] resolveHostApi failed:', e);
            }
            // locale 服务（惰性桥接）：mount 时语言服务可能尚未就绪，注册与取值都要等
            // 它出现；桥会补注册词典并通知组件重新渲染（见 createLocaleBridge）。
            var locale = createLocaleBridge(ctx);
            try {
                locale.attach();
            } catch (e) {
                console.error('[whale-pet] locale attach failed:', e);
            }
            if (typeof ctx.effect === 'function') {
                try {
                    ctx.effect(() => () => locale.destroy(), 'whale-pet: locale bridge lifecycle');
                } catch (e) {
                    console.error('[whale-pet] locale effect failed:', e);
                }
            }
            // 宿主导航服务按需解析：桌面端启动顺序与网页端不同，挂载时
            // layout/pluginNavigation 可能还没就绪；只在点击「打开设置」时现取。
            var hostServices = {};
            var resolveHostService = (name) => {
                try {
                    var service = ctx.get(name);
                    if (service) hostServices[name] = service;
                } catch (e) {
                    /* 服务不可用时回落到已解析的实例 */
                }
                return hostServices[name] || null;
            };
            if (typeof ctx.inject === 'function') {
                try {
                    ctx.inject(['pluginNavigation'], (ready) => {
                        try {
                            hostServices.pluginNavigation = ready.get('pluginNavigation') || null;
                        } catch (e) {
                            /* 旧壳没有该服务 */
                        }
                    });
                } catch (e) {
                    /* 旧壳没有该服务 */
                }
            }
            if (!locale.getService() && typeof ctx.inject === 'function') {
                try {
                    ctx.inject(['locale'], (ready) => {
                        try {
                            locale.attach(
                                ready && typeof ready.get === 'function' ? ready.get('locale') : undefined
                            );
                        } catch (e) {
                            console.error('[whale-pet] locale inject attach failed:', e);
                        }
                    });
                } catch (e) {
                    console.error('[whale-pet] ctx.inject(locale) failed:', e);
                }
            }
            // layout：官方面板导航服务（0.2.x）。用它把"打开设置"退到插件主面板，
            // 避免在桌面端完全依赖 DOM 文本匹配。
            var layout = null;
            try {
                layout = ctx.get('layout');
            } catch (e) {
                layout = null;
            }
            // uiWorkspace：点击完成提示卡片回到对应会话（0.2.x 才有；0.1.x 退化为只读提示）
            var uiWorkspace = null;
            try {
                uiWorkspace = ctx.get('uiWorkspace');
            } catch (e) {
                uiWorkspace = null;
            }
            // 配置存储：加载设置命名空间 + 订阅热更新（宠物与设置卡片共享）
            var store = null;
            try {
                store = api && api.settings ? createConfigStore(api) : null;
                if (store) store.load();
            } catch (e) {
                console.error('[whale-pet] store init failed:', e);
                store = null;
            }
            // 自定义动作存储（资源层）：宠物与设置卡片共享一个实例
            var customStore = createCustomStore();
            try {
                customStore.load();
            } catch (e) {
                console.error('[whale-pet] customStore.load failed:', e);
            }
            // 规则共享运行时：传感器命中回调（上次触发时间戳）+ 试触发
            // 实现（宠物注册），设置卡片消费；两者解耦
            var ruleRuntime = createRuleRuntime();
            // 官方"叠加式"注册模式：slots.inject 等槽位被声明后，再注册我们的条目。
            // generator + yield 形式不会替换其他条目，而是叠加进列表槽。
            ctx.slots.inject('shell.overlay', function* () {
                yield ctx.slots.register(
                    {
                        name: 'shell.overlay',
                        id: 'whale-pet', // 列表槽的条目 id（唯一）
                        order: 1000, // 排序（大 = 靠后渲染）
                    },
                    (ownerProps) =>
                        h(WhalePet, {
                            config,
                            api,
                            store,
                            locale,
                            customStore,
                            ruleRuntime,
                            layout,
                            getHostService: resolveHostService,
                            uiWorkspace,
                            openSession: (sessionId) => {
                                // 点击时再解析服务：避免挂载期 ctx 未注入导致拿到 undefined；
                                // 返回状态供调试日志区分「无服务 / 抛错 / 成功」。
                                try {
                                    var ws = ctx.get('uiWorkspace');
                                    if (!ws) return 'no-service';
                                    if (typeof ws.openSession !== 'function') return 'no-method';
                                    ws.openSession(sessionId);
                                    return 'ok';
                                } catch (e) {
                                    return 'error:' + ((e && e.message) || e);
                                }
                            },
                            ...ownerProps,
                        })
                );
            });
            // 槽位 2a：0.1.x 官方"设置 → 插件"卡片（key = 设置命名空间）。
            // 0.2.x 已无该槽位：注册在 0.2.2 上不会触发（保留仅为兼容 0.1.x 宿主）。
            ctx.slots.inject('settings.plugin.item', function* () {
                yield ctx.slots.register(
                    {
                        name: 'settings.plugin.item',
                        key: SETTINGS_NS,
                        // keyed 槽按 priority 排序；order 仅用于 list 槽。
                        priority: 1000,
                    },
                    (ownerProps) =>
                        h(SettingsCard, { api, store, locale, customStore, ruleRuntime, ...ownerProps })
                );
            });
            // 槽位 2b：0.2.0 插件页"行配置"槽（key = <包名>#<行 id>）。summary 视图
            // 渲染一行简介，page 视图渲染完整表单（bare，去掉折叠外壳）。0.1.x 无此槽 → 不触发。
            ctx.slots.inject('plugins.row.config', function* () {
                yield ctx.slots.register(
                    {
                        name: 'plugins.row.config',
                        key: '@luweiyabo/dsh-whale-pet#whale-pet',
                    },
                    (ownerProps) =>
                        ownerProps && ownerProps.view === 'summary'
                            ? h(SettingsSummary, { locale })
                            : h(SettingsCard, {
                                  ...ownerProps,
                                  api,
                                  store,
                                  locale,
                                  customStore,
                                  ruleRuntime,
                                  bare: true,
                              })
                );
            });
        }

        // 导出插件三件套（Cordis Loader 需要）
        exports.apply = apply;
        exports.inject = inject;
        exports.name = name;
        // 意图系统/配置纯函数导出（供单元测试使用；浏览器运行时无副作用）
        exports.__internals = {
            INTENT,
            INTENT_PRIORITY,
            TOOL_INTENTS,
            INTENT_ACTIONS,
            emptyIntentState,
            highestIntent,
            applyFrame,
            createArbiter,
            startActivitySensor,
            DEFAULT_CONFIG,
            ACTIVITY_PRESETS,
            LEGACY_QUIET_BEHAVIOR,
            mergeConfig,
            diffConfigPatch,
            createConfigStore,
            INTENT_CFG_KEY,
            SETTINGS_NS,
            ALL_ANIMS,
            ANIMS,
            ANIM_BY_ID,
            ANIM_BY_NAME,
            animUrl,
            staticFrameUrl,
            staticFrameFallbackUrl: POSTER_URL,
            isWebKitWithoutAlpha,
            detectStaticFallback,
            STATIC_ONCE_SEC,
            balanceDue,
            balanceRetryDelay,
            formatMeterText,
            meterAmountText,
            formatClock,
            // 余额提示纯函数
            BALANCE_ALERT_STORAGE_KEY,
            DEFAULT_BALANCE,
            normalizeDecimal,
            decimalCompare,
            addDecimal,
            thresholdOf,
            sourceKey,
            evaluateBalanceAlerts,
            mergeWalletBalances,
            readAlertStore,
            writeAlertStore,
            setSourceState,
            sourceStateOf,
            formatBalanceAlert,
            animName,
            normalizeAnimId,
            animFacingTransform,
            LOCALES,
            SUPPORTED_LOCALES,
            detectLocale,
            normalizeLocaleTag,
            createLocaleBridge,
            translateOrFallback,
            settingsPanelOpen,
            subscribeSettingsPanel,
            enterSettingsPanel,
            leaveSettingsPanel,
            SettingsForm,
            SettingsCard,
            ActionPicker,
            WhalePet,
            // 交互增强
            clickZoneIndex,
            estimateVelocity,
            pickFrom,
            ANIM_FAIL_COOLDOWN_MS,
            failedAnims,
            DOUBLE_CLICK_MS,
            DOUBLE_ANIM,
            FOLLOW_CHANCE,
            INERTIA_MIN_SPEED,
            INERTIA_TAU,
            INERTIA_STOP_SPEED,
            BOUNCE_RESTITUTION,
            GROUND_FRICTION_TAU,
            FLING,
            FLING_START_SEC,
            FLING_FORM_START_SEC,
            FLING_STANDUP_SEC,
            FLING_FORM_RATE,
            FLING_SPIN_RATE_MIN,
            FLING_SPIN_RATE_MAX,
            FLING_SPIN_SPEED_REF,
            flingSpinRate,
            characterCollisionBounds,
            TARGET_MOVE_ANIM,
            GREET_ANIM,
            WALK_ANIM,
            RUN_ANIM,
            BUILTIN_ASSET_REVISIONS,
            // 日历与回合统计
            situationalPool,
            festivalsOn,
            seasonOfMonth,
            addUsage,
            emptyUsage,
            summarizeTurn,
            formatDuration,
            formatTokens,
            // 环境辅助（可见性 / 主从 / 上传探测）
            pageVisible,
            pageFocused,
            leaderRecordFresh,
            POSTER_URL,
            // 回合完成提示
            DEFAULT_NOTIFY,
            NOTIFY_KINDS,
            classifyTurnEnd,
            notifyDecision,
            formatNotifyText,
            titleMark,
            systemTagFor,
            notificationEnvironment,
            createSystemNotifier,
            createNotifierSound,
            probeVideoFile,
            customVideoWarnings,
            // 资源层
            setCustomAnims,
            animEntry,
            createCustomStore,
            // 余额：会话模型选择解析（session.models 响应 → {route,model}）
            parseSessionModelSelection,
            // 触发规则
            RULE_PREFIX,
            COND_OPS,
            EVENT_TYPES,
            RULE_TEMPLATES,
            getPath,
            condMatch,
            safeRegexTest,
            ruleFrameOf,
            matchRules,
            normalizeRule,
            normalizeRules,
            intentPriorityOf,
            isSafeRegexPattern,
            isRuleIntent,
            intentActionIsOnce,
            createRuleRuntime,
            RulesSection,
            RuleEditor,
            relTime,
            condSummary,
        };
        return module.exports;
    },
});
