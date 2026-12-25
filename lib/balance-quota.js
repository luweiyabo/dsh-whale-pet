/**
 * 套餐额度查询：Codex 本地日志、OpenCode Go、GLM Coding（国内 / z.ai 国际）、
 * MiniMax（国际 / 国内）、小米 MiMo Token Plan（CN / AMS / SGP）。
 *
 * 设计边界：
 * - 只认固定官方端点，不接受自定义 URL；
 * - Codex 只读本地 rollout 日志，不联网、不读 OAuth token；
 * - 余额（钱）与额度（窗口用量）分开，不把额度百分比当余额；
 * - 没有接口 / 日志里没有 rate_limits 时返回 unavailable，不伪造数字。
 */

import { open, readdir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const QUOTA_CACHE_MS = 60_000;
export const QUOTA_ERROR_CACHE_MS = 15_000;

export const QUOTA_PROVIDERS = Object.freeze({
    // Codex 的窗口来自本地日志里的 rate_limits（无固定窗口元数据），所以不维护
    // 静态 windows 清单；parseQuotaPayload 也只处理 kind === 'http' 的厂商。
    codex: Object.freeze({
        id: 'codex',
        label: 'Codex',
        kind: 'local',
    }),
    'opencode-go': Object.freeze({
        id: 'opencode-go',
        label: 'OpenCode Go',
        kind: 'http',
        url: 'https://opencode.ai/zen/go/v1/usage',
        auth: 'bearer',
        refs: ['OPENCODE_API_KEY'],
        windows: [
            {
                key: 'rolling',
                label: '5h',
                percent: 'usage.rolling.percent',
                resetAt: 'usage.rolling.resetsAt',
            },
            { key: 'weekly', label: '周', percent: 'usage.weekly.percent', resetAt: 'usage.weekly.resetsAt' },
            {
                key: 'monthly',
                label: '月',
                percent: 'usage.monthly.percent',
                resetAt: 'usage.monthly.resetsAt',
            },
        ],
    }),
    minimax: Object.freeze({
        id: 'minimax',
        label: 'MiniMax',
        kind: 'http',
        url: 'https://api.minimax.io/backend/account/token_plan/remains_percent',
        auth: 'bearer',
        refs: ['MINIMAX_API_KEY'],
        // 官方 remains_percent 接口返回 used percent 字符串；解析同时兼容旧接口的
        // remaining percent / count 字段，窗口由 parseMinimaxQuota 生成。
        windows: [
            { key: 'rolling', label: '5h' },
            { key: 'weekly', label: '周' },
        ],
        parse: parseMinimaxQuota,
    }),
    'minimax-cn': Object.freeze({
        id: 'minimax-cn',
        label: 'MiniMax CN',
        kind: 'http',
        url: 'https://api.minimax.cn/backend/account/token_plan/remains_percent',
        auth: 'bearer',
        refs: ['MINIMAX_CN_API_KEY'],
        windows: [
            { key: 'rolling', label: '5h' },
            { key: 'weekly', label: '周' },
        ],
        parse: parseMinimaxQuota,
    }),
    'xiaomi-token-plan-cn': Object.freeze({
        id: 'xiaomi-token-plan-cn',
        label: '小米 MiMo Token Plan（CN）',
        kind: 'http',
        url: 'https://token-plan-cn.xiaomimimo.com/v1/platform/token_plan',
        auth: 'bearer',
        refs: ['XIAOMI_TOKEN_PLAN_CN_API_KEY'],
        windows: [
            { key: 'monthly', label: '月' },
            { key: 'yearly', label: '年' },
        ],
        parse: parseXiaomiQuota,
    }),
    'xiaomi-token-plan-ams': Object.freeze({
        id: 'xiaomi-token-plan-ams',
        label: '小米 MiMo Token Plan（AMS）',
        kind: 'http',
        url: 'https://token-plan-ams.xiaomimimo.com/v1/platform/token_plan',
        auth: 'bearer',
        refs: ['XIAOMI_TOKEN_PLAN_AMS_API_KEY'],
        windows: [
            { key: 'monthly', label: '月' },
            { key: 'yearly', label: '年' },
        ],
        parse: parseXiaomiQuota,
    }),
    'xiaomi-token-plan-sgp': Object.freeze({
        id: 'xiaomi-token-plan-sgp',
        label: '小米 MiMo Token Plan（SGP）',
        kind: 'http',
        url: 'https://token-plan-sgp.xiaomimimo.com/v1/platform/token_plan',
        auth: 'bearer',
        refs: ['XIAOMI_TOKEN_PLAN_SGP_API_KEY'],
        windows: [
            { key: 'monthly', label: '月' },
            { key: 'yearly', label: '年' },
        ],
        parse: parseXiaomiQuota,
    }),
    'glm-cn': Object.freeze({
        id: 'glm-cn',
        label: 'GLM Coding（国内）',
        kind: 'http',
        url: 'https://open.bigmodel.cn/api/monitor/usage/quota/limit',
        auth: 'raw',
        refs: ['ZAI_CODING_CN_API_KEY'],
        windows: [
            {
                key: 'rolling',
                label: '5h',
                pick: { list: 'data.limits', types: ['TOKENS_LIMIT', 'CREDIT_LIMIT'], unit: 3 },
                percent: 'percentage',
                resetAt: 'nextResetTime',
            },
            {
                key: 'weekly',
                label: '周',
                pick: { list: 'data.limits', types: ['TOKENS_LIMIT', 'CREDIT_LIMIT'], unit: 6 },
                percent: 'percentage',
                resetAt: 'nextResetTime',
            },
        ],
    }),
    'glm-intl': Object.freeze({
        id: 'glm-intl',
        label: 'GLM Coding（z.ai）',
        kind: 'http',
        url: 'https://api.z.ai/api/monitor/usage/quota/limit',
        auth: 'raw',
        refs: ['ZAI_API_KEY'],
        windows: [
            {
                key: 'rolling',
                label: '5h',
                pick: { list: 'data.limits', types: ['TOKENS_LIMIT', 'CREDIT_LIMIT'], unit: 3 },
                percent: 'percentage',
                resetAt: 'nextResetTime',
            },
            {
                key: 'weekly',
                label: '周',
                pick: { list: 'data.limits', types: ['TOKENS_LIMIT', 'CREDIT_LIMIT'], unit: 6 },
                percent: 'percentage',
                resetAt: 'nextResetTime',
            },
        ],
    }),
});

function lower(value) {
    return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function hostOf(baseURL) {
    try {
        return new URL(baseURL).host.toLowerCase();
    } catch {
        return '';
    }
}

/**
 * 从当前模型路由识别额度来源。
 * @param {{route?: string, provider?: string, baseURL?: string}} input
 * @returns {string|null} QUOTA_PROVIDERS 的 key
 */
function quotaProviderByRoute(route) {
    if (route === 'openai-codex') return 'codex';
    if (route === 'opencode-go' || route === 'opencode') return 'opencode-go';
    if (route === 'zai') return 'glm-intl';
    if (route === 'zai-coding-cn' || route === 'zhipu') return 'glm-cn';
    if (route === 'minimax') return 'minimax';
    if (route === 'minimax-cn') return 'minimax-cn';
    if (route === 'xiaomi-token-plan-cn') return 'xiaomi-token-plan-cn';
    if (route === 'xiaomi-token-plan-ams') return 'xiaomi-token-plan-ams';
    if (route === 'xiaomi-token-plan-sgp') return 'xiaomi-token-plan-sgp';
    return null;
}

function quotaProviderByHost(baseURL) {
    const host = hostOf(baseURL);
    if (host === 'chatgpt.com') return 'codex';
    if (host === 'opencode.ai') return 'opencode-go';
    if (host === 'z.ai' || host.endsWith('.z.ai')) return 'glm-intl';
    if (host === 'open.bigmodel.cn' || host.endsWith('.bigmodel.cn')) return 'glm-cn';
    if (host === 'api.minimax.io') return 'minimax';
    if (host === 'api.minimax.cn' || host === 'api.minimaxi.com') return 'minimax-cn';
    if (host === 'token-plan-cn.xiaomimimo.com') return 'xiaomi-token-plan-cn';
    if (host === 'token-plan-ams.xiaomimimo.com') return 'xiaomi-token-plan-ams';
    if (host === 'token-plan-sgp.xiaomimimo.com') return 'xiaomi-token-plan-sgp';
    return null;
}

export function classifyQuotaProvider(input) {
    const i = input || {};
    const route = lower(i.route || i.provider);
    const baseURL = typeof i.baseURL === 'string' ? i.baseURL.trim() : '';
    const byRoute = quotaProviderByRoute(route);
    if (baseURL) {
        // 用户配置了 baseURL 时只按官方主机分类：否则 route='zai' 等会把
        // 自定义中转站的 key 发去官方端点。不是官方主机（含非法 URL）一律不可用。
        const byHost = quotaProviderByHost(baseURL);
        if (!byHost) return null;
        // 与钱包分支同款防护：已知路由映射到 A，但 baseURL 指向 B 的官方主机时，
        // 拒绝发送请求，避免把 A 路由的 API key 泄露给 B 的官方端点。
        if (byRoute && byRoute !== byHost) return null;
        return byHost;
    }
    // 没有 baseURL 时才允许按 route id 精确映射（不猜字符串子串）。
    return byRoute;
}

const ENV_REF_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * 额度查询的凭据引用顺序：profile.apiKeyEnv → 厂商固定 fallback → DSH
 * 注册表 nativeAuth.env（真实安装的环境变量名）。去重、过滤非法名字；
 * 这里只拼引用名，不接触 baseURL，避免把 key 发去非官方主机。
 * @param {string} providerId
 * @param {{apiKeyEnv?: string, nativeEnv?: string[]}} options
 * @returns {string[]}
 */
export function quotaKeyRefs(providerId, options = {}) {
    const def = QUOTA_PROVIDERS[providerId] || {};
    const out = [];
    const add = (ref) => {
        if (typeof ref !== 'string') return;
        const value = ref.trim();
        if (!value || out.indexOf(value) !== -1 || !ENV_REF_RE.test(value)) return;
        out.push(value);
    };
    add(options.apiKeyEnv);
    for (const ref of Array.isArray(def.refs) ? def.refs : []) add(ref);
    for (const ref of Array.isArray(options.nativeEnv) ? options.nativeEnv : []) add(ref);
    return out;
}

/** 只取对象路径的最小子集；不存在返回 undefined。支持 a.b[0].c。 */
export function getPath(value, path) {
    if (typeof path !== 'string' || !path) return undefined;
    return path
        .replace(/\[(\d+)\]/g, '.$1')
        .split('.')
        .filter(Boolean)
        .reduce((cur, key) => (cur == null ? undefined : cur[key]), value);
}

function numberOrNull(value) {
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
}

function normalizeReset(value) {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'number' && Number.isFinite(value)) return value < 1e12 ? value * 1000 : value;
    if (typeof value === 'string') {
        if (/^\d+$/.test(value)) {
            const n = Number(value);
            return n < 1e12 ? n * 1000 : n;
        }
        const t = Date.parse(value);
        return Number.isFinite(t) ? t : null;
    }
    return null;
}

function objectOrNull(value) {
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

/** 额度百分比字段：接受 8、"8"、"8%" 这几种官方响应写法，其他返回 null。 */
function percentOrNull(value) {
    let n = null;
    if (typeof value === 'number') {
        n = Number.isFinite(value) ? value : null;
    } else if (typeof value === 'string') {
        const text = value.trim();
        if (/^-?\d+(?:\.\d+)?\s*%$/.test(text)) n = Number(text.replace(/%\s*$/, ''));
        else n = numberOrNull(text);
        if (!Number.isFinite(n)) n = null;
    }
    return n === null ? null : Math.max(0, Math.min(100, n));
}

/**
 * 小米 Token Plan 的 period.end_at 是 UTC 但不带时区后缀
 * （YYYY-MM-DD HH:mm:ss），直接 Date.parse 会被当成宿主本地时间。
 */
function utcDateTimeMs(value) {
    if (typeof value === 'string') {
        const text = value.trim();
        const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)$/.exec(text);
        if (m) {
            const time = m[2].length === 5 ? m[2] + ':00' : m[2];
            const t = Date.parse(m[1] + 'T' + time + 'Z');
            return Number.isFinite(t) ? t : null;
        }
    }
    return normalizeReset(value);
}

/** 取 MiniMax 业务状态：优先 base_resp，兼容旧接口顶层/data 内的 status_code。 */
function minimaxBaseResp(root) {
    const data = objectOrNull(root.data) || root;
    const base = objectOrNull(data.base_resp) || objectOrNull(root.base_resp);
    if (base && base.status_code !== undefined) return base;
    if (data !== root && data.status_code !== undefined) return data;
    if (root.status_code !== undefined) return root;
    return base;
}

// MiniMax M Plan / Coding Plan：官方 remains_percent（used percent 字符串），兼容旧
// remains（remaining percent / count）字段。status: 1 正常、2 已用尽、3 无此限制。
function parseMinimaxWindow(entry, def) {
    const status = numberOrNull(entry[def.statusKey]);
    if (status === 3) return null;
    let usedPct = null;
    for (const key of def.usedKeys) {
        usedPct = percentOrNull(entry[key]);
        if (usedPct !== null) break;
    }
    if (usedPct === null) {
        for (const key of def.remainingKeys) {
            const remaining = percentOrNull(entry[key]);
            if (remaining !== null) {
                usedPct = Math.max(0, Math.min(100, 100 - remaining));
                break;
            }
        }
    }
    if (usedPct === null) {
        const total = numberOrNull(entry[def.countKeys[0]]);
        const count = numberOrNull(entry[def.countKeys[1]]);
        if (total !== null && total > 0 && count !== null) {
            // 旧接口的 usage_count 在只剩次数语义时是剩余次数；按剩余换算已用百分比。
            usedPct = Math.max(0, Math.min(100, ((total - Math.max(0, count)) / total) * 100));
        }
    }
    if (usedPct === null && status === 2) usedPct = 100;
    let resetAt = null;
    for (const key of def.resetKeys) {
        resetAt = normalizeReset(entry[key]);
        if (resetAt !== null) break;
    }
    if (usedPct === null && resetAt === null) return null;
    return { key: def.key, label: def.label, usedPct, resetAt };
}

export function parseMinimaxQuota(body) {
    const root = objectOrNull(body);
    if (!root) return null;
    const data = objectOrNull(root.data) || root;
    const base = minimaxBaseResp(root);
    if (base && base.status_code !== undefined && Number(base.status_code) !== 0) return null;
    const list = Array.isArray(data.model_remains)
        ? data.model_remains
        : Array.isArray(root.model_remains)
          ? root.model_remains
          : [];
    const entry =
        list.find((item) => objectOrNull(item) && item.model_name === 'general') ||
        list.find((item) => objectOrNull(item));
    if (!entry) return null;
    const windows = [];
    const add = (def) => {
        const parsed = parseMinimaxWindow(entry, def);
        if (parsed) windows.push(parsed);
    };
    add({
        key: 'rolling',
        label: '5h',
        usedKeys: ['current_interval_used_percent'],
        remainingKeys: ['current_interval_remaining_percent'],
        countKeys: ['current_interval_total_count', 'current_interval_usage_count'],
        statusKey: 'current_interval_status',
        resetKeys: ['end_time', 'reset_time'],
    });
    add({
        key: 'weekly',
        label: '周',
        usedKeys: ['current_weekly_used_percent'],
        remainingKeys: ['current_weekly_remaining_percent'],
        countKeys: ['current_weekly_total_count', 'current_weekly_usage_count'],
        statusKey: 'current_weekly_status',
        resetKeys: ['weekly_end_time'],
    });
    return windows.length ? windows : null;
}

function xiaomiCycleOf(period) {
    const start = period ? utcDateTimeMs(period.start_at) : null;
    const end = period ? utcDateTimeMs(period.end_at) : null;
    // 官方个人版套餐只分月度与年度；周期明显长于一个月的按年窗口展示。
    if (start !== null && end !== null && end - start >= 180 * 24 * 60 * 60 * 1000) {
        return { key: 'yearly', label: '年' };
    }
    return { key: 'monthly', label: '月' };
}

/** 小米 MiMo Token Plan：周期积分总额 / 已用 / 剩余，换算成已用百分比；按周期长度区分月 / 年窗口。 */
export function parseXiaomiQuota(body) {
    const root = objectOrNull(body);
    if (!root) return null;
    const data = objectOrNull(root.data) || root;
    const quota = objectOrNull(data.quota) || objectOrNull(root.quota);
    if (!quota) return null;
    const total = numberOrNull(quota.total_credits);
    const used = numberOrNull(quota.used_credits);
    const remaining = numberOrNull(quota.remaining_credits);
    if (total === null || total <= 0) return null;
    if (remaining !== null && (remaining < 0 || remaining > total)) return null;
    if (used !== null && (used < 0 || used > total)) return null;
    let remainingPct = null;
    if (remaining !== null) remainingPct = (remaining / total) * 100;
    else if (used !== null) remainingPct = 100 - (used / total) * 100;
    if (remainingPct === null) return null;
    const usedPct = Math.max(0, Math.min(100, 100 - remainingPct));
    const period = objectOrNull(data.period) || objectOrNull(root.period);
    const resetAt = period ? utcDateTimeMs(period.end_at) : null;
    const cycle = xiaomiCycleOf(period);
    return [{ key: cycle.key, label: cycle.label, usedPct, resetAt }];
}

/** 额度接口返回 HTTP 200 但业务体报错时的稳定分类；正常/无数据返回 null。 */
export function quotaBodyError(providerId, body) {
    if (providerId !== 'minimax' && providerId !== 'minimax-cn') return null;
    const root = objectOrNull(body);
    if (!root) return null;
    const base = minimaxBaseResp(root);
    if (!base || base.status_code === undefined) return null;
    const code = Number(base.status_code);
    if (code === 0 || !Number.isFinite(code)) return null;
    // 1016 无效 API key；1003 key 不允许 / GroupId 不匹配；1004 鉴权失败；
    // 1008 余额不足；其余业务错误统一按上游错误处理。
    if ([1003, 1004, 1016].includes(code)) return 'auth';
    if (code === 1008) return 'quota';
    return 'upstream';
}

/**
 * 把智谱 GLM Coding 的扁平常量数组按 type/unit 选中一条。
 * @param {unknown} data
 * @param {{list?: string, types?: string[], unit?: number}} pick
 */
export function pickQuotaEntry(data, pick) {
    try {
        if (!pick || !pick.list) return null;
        const list = getPath(data, pick.list);
        if (!Array.isArray(list)) return null;
        const types = (pick.types || []).map(String);
        const unit = pick.unit === undefined ? null : Number(pick.unit);
        for (const item of list) {
            if (!item || typeof item !== 'object') continue;
            if (types.length && types.indexOf(String(item.type)) < 0) continue;
            if (unit !== null && Number(item.unit) !== unit) continue;
            return item;
        }
        return null;
    } catch {
        return null;
    }
}

function windowOf(def, root) {
    const usedRaw = def.percent ? numberOrNull(getPath(root, def.percent)) : null;
    const usedPct = usedRaw === null ? null : Math.max(0, Math.min(100, usedRaw));
    const resetRaw = def.resetAt ? getPath(root, def.resetAt) : null;
    const resetAt = normalizeReset(resetRaw);
    if (usedPct === null && resetAt === null) return null;
    return { key: def.key, label: def.label, usedPct, resetAt };
}

/**
 * 解析额度接口 JSON。返回统一窗口数组；无窗口返回 null。
 * @param {'opencode-go'|'glm-cn'|'glm-intl'|'minimax'|'minimax-cn'|'xiaomi-token-plan-cn'|'xiaomi-token-plan-ams'|'xiaomi-token-plan-sgp'} providerId
 * @param {unknown} body
 */
export function parseQuotaPayload(providerId, body) {
    const def = QUOTA_PROVIDERS[providerId];
    if (!def || def.kind !== 'http' || !body || typeof body !== 'object') return null;
    if (typeof def.parse === 'function') return def.parse(body);
    const windows = [];
    for (const w of def.windows) {
        const root = w.pick ? pickQuotaEntry(body, w.pick) : body;
        if (!root) continue;
        const parsed = windowOf(w, root);
        if (parsed) windows.push(parsed);
    }
    return windows.length ? windows : null;
}

function pickNumber(value, keys) {
    for (const key of keys) {
        const n = numberOrNull(value && value[key]);
        if (n !== null) return n;
    }
    return null;
}

/** 默认窗口长度（分钟）：rate_limits 没写 window_minutes 时按窗口标签兜底。 */
const DEFAULT_WINDOW_MINUTES = Object.freeze({ '5h': 5 * 60, 周: 7 * 24 * 60 });

/**
 * Codex rate_limits 窗口 → 统一窗口；字段名跨版本做容错。
 *
 * `nowMs` 是这份 rate_limits 的采样时刻（日志里 rate-limit 事件自身的时间戳，
 * 缺失时用日志文件 mtime）。如果「现在 - 采样时刻」超过窗口自身长度，说明
 * 这条记录属于早已翻篇的窗口，usedPct 不能当当前值展示，返回带 expired 标记
 * 的占位窗口，由 normalizeCodexRateLimits 统一丢弃。
 *
 * @returns {object|null} 无任何可用字段 → null；过期 → { expired: true, ... }
 */
export function normalizeCodexWindow(raw, label, nowMs = Date.now()) {
    if (!raw || typeof raw !== 'object') return null;
    let usedPct = pickNumber(raw, [
        'used_percent',
        'usedPercent',
        'percent',
        'used_pct',
        'usage_percent',
        'usagePercent',
    ]);
    const remainPct = pickNumber(raw, [
        'remaining_percent',
        'remainingPercent',
        'left_percent',
        'remaining_pct',
    ]);
    if (usedPct === null && remainPct !== null) usedPct = Math.max(0, 100 - remainPct);
    if (usedPct !== null) usedPct = Math.max(0, Math.min(100, usedPct));
    let resetAt = null;
    const seconds = pickNumber(raw, [
        'resets_in_seconds',
        'resetsInSeconds',
        'reset_after_seconds',
        'reset_in_seconds',
        'seconds_until_reset',
    ]);
    // nowMs 是这份 rate_limits 的采样时刻：相对秒数要先按采样时刻换算成绝对
    // 时间，再判断是否早就过期。
    const sampledMs = Number.isFinite(nowMs) ? nowMs : Date.now();
    if (seconds !== null && seconds >= 0) resetAt = sampledMs + seconds * 1000;
    else
        resetAt = normalizeReset(
            raw.resets_at ||
                raw.reset_at ||
                raw.reset_time ||
                raw.next_reset ||
                raw.resetAt ||
                raw.nextResetTime
        );
    const minutes = pickNumber(raw, ['window_minutes', 'windowMinutes', 'window', 'period_minutes']);
    const key = label === '周' ? 'weekly' : 'rolling';
    const windowMinutes = minutes !== null && minutes > 0 ? minutes : DEFAULT_WINDOW_MINUTES[label];
    // resetAt 已经过去说明该窗口已经翻篇：旧的 usedPct 不能继续用于展示或告警。
    if (resetAt !== null && resetAt <= Date.now()) {
        return { key, label, usedPct: null, resetAt: null, windowMinutes, expired: true };
    }
    if (usedPct === null && resetAt === null) return null;
    // 采样时刻到现在的间隔超过窗口长度 → 该窗口已翻篇，丢弃 usedPct。
    if (windowMinutes && Date.now() - sampledMs > windowMinutes * 60_000) {
        return { key, label, usedPct: null, resetAt: null, windowMinutes, expired: true };
    }
    return {
        key,
        label,
        usedPct,
        resetAt,
        windowMinutes: minutes,
    };
}

/** Codex token_count 的 rate_limits → 统一窗口；优先 primary=5h、secondary=周。 */
export function normalizeCodexRateLimits(rateLimits, options = {}) {
    if (!rateLimits || typeof rateLimits !== 'object') return null;
    const nowMs = Number.isFinite(options && options.nowMs) ? options.nowMs : Date.now();
    const parsed = [
        normalizeCodexWindow(rateLimits.primary, '5h', nowMs),
        normalizeCodexWindow(rateLimits.secondary, '周', nowMs),
    ].filter(Boolean);
    // primary/secondary 都没有 rate_limits 数据：这份日志没有额度信息。
    if (!parsed.length) return null;
    const windows = parsed.filter((item) => !item.expired);
    return {
        windows,
        expiredWindows: parsed.length - windows.length,
        planType: rateLimits.plan_type ? String(rateLimits.plan_type) : '',
        reached: rateLimits.rate_limit_reached_type ? String(rateLimits.rate_limit_reached_type) : '',
    };
}

async function listJsonlFiles(root, depth = 0) {
    if (depth > 5) return [];
    let entries;
    try {
        entries = await readdir(root, { withFileTypes: true });
    } catch {
        return [];
    }
    const out = [];
    for (const entry of entries) {
        const full = join(root, entry.name);
        if (entry.isDirectory()) out.push(...(await listJsonlFiles(full, depth + 1)));
        else if (entry.isFile() && /\.jsonl$/i.test(entry.name)) out.push(full);
    }
    return out;
}

async function readTail(path, maxBytes) {
    let handle;
    try {
        const info = await stat(path);
        const size = Math.min(info.size, maxBytes);
        if (!size) return '';
        handle = await open(path, 'r');
        const buffer = Buffer.alloc(size);
        await handle.read(buffer, 0, size, Math.max(0, info.size - size));
        return buffer.toString('utf8');
    } catch {
        return '';
    } finally {
        if (handle) await handle.close().catch(() => {});
    }
}

/**
 * 从一段 JSONL 文本里找最后一个非空 rate_limits 及其采样时刻。
 * 采样时刻优先用事件自身的 timestamp（Codex 事件行带顶层 ISO 时间），
 * 缺失/非法时回退到 fallbackMs（通常传日志文件 mtime）。
 * @param {string} text
 * @param {number} [fallbackMs]
 * @returns {{rateLimits: object, sampledMs: number} | null}
 */
export function findCodexRateLimitSample(text, fallbackMs) {
    const lines = String(text || '').split('\n');
    for (let i = lines.length - 1; i >= 0; i -= 1) {
        const line = lines[i].trim();
        if (!line) continue;
        let item;
        try {
            item = JSON.parse(line);
        } catch {
            continue;
        }
        const payload = item && item.payload ? item.payload : item;
        const rl = (payload && payload.rate_limits) || (item && item.rate_limits) || null;
        if (!rl || typeof rl !== 'object') continue;
        let sampledMs = Number.isFinite(fallbackMs) ? fallbackMs : Date.now();
        const rawTime = item && (item.timestamp || item.time || item.created_at);
        if (typeof rawTime === 'string' || typeof rawTime === 'number') {
            const parsed =
                typeof rawTime === 'number'
                    ? rawTime < 1e12
                        ? rawTime * 1000
                        : rawTime
                    : Date.parse(rawTime);
            if (Number.isFinite(parsed) && parsed > 0) sampledMs = parsed;
        }
        return { rateLimits: rl, sampledMs };
    }
    return null;
}

/** 从一段 JSONL 文本里找最后一个非空 rate_limits。 */
export function findCodexRateLimits(text) {
    const sample = findCodexRateLimitSample(text);
    return sample ? sample.rateLimits : null;
}

/**
 * 读 Codex 本地日志里的最新 rate_limits。
 * 每个窗口用「采样时刻 + 窗口长度」判断是否过期（见 normalizeCodexWindow）；
 * 全部过期时返回 windows: [] + expired: true + at（采样时刻），不把过期
 * 百分比当当前值。
 * @returns {Promise<{ok:boolean, status:string, provider:string, windows?:Array, at?:number, expired?:boolean, errorCode?:string}>}
 */
export async function readCodexQuota() {
    // CODEX_HOME 与 DSH_HOME 同口径：纯空白回落到 ~/.codex；~ / ~/x 展开到家目录。
    const rawHome = (process.env.CODEX_HOME || '').trim();
    let home = join(homedir(), '.codex');
    if (rawHome === '~') home = homedir();
    else if (rawHome.startsWith('~/') || rawHome.startsWith('~\\')) home = join(homedir(), rawHome.slice(2));
    else if (rawHome) home = rawHome;
    const root = join(home, 'sessions');
    const archived = join(home, 'archived_sessions');
    const files = [...(await listJsonlFiles(root)), ...(await listJsonlFiles(archived))];
    if (!files.length) {
        return { ok: false, status: 'unavailable', provider: 'codex', errorCode: 'no-logs' };
    }
    const withStats = [];
    for (const file of files) {
        try {
            const info = await stat(file);
            withStats.push({ file, mtime: info.mtimeMs });
        } catch {
            /* 文件已删除 */
        }
    }
    withStats.sort((a, b) => b.mtime - a.mtime);
    // 文件 mtime 只用于缩小扫描范围；同一文件在 rate_limits 之后继续追加事件会让
    // mtime 变新。必须比较各文件里样本事件自身的采样时间，取最新的一条。
    let best = null;
    for (const item of withStats.slice(0, 20)) {
        const text = await readTail(item.file, 512 * 1024);
        const sample = findCodexRateLimitSample(text, item.mtime);
        if (!sample) continue;
        const normalized = normalizeCodexRateLimits(sample.rateLimits, { nowMs: sample.sampledMs });
        if (!normalized) continue;
        if (!best || sample.sampledMs > best.sample.sampledMs) {
            best = { sample, normalized };
        }
    }
    if (!best) {
        return {
            ok: false,
            status: 'unavailable',
            provider: 'codex',
            errorCode: 'no-rate-limits',
        };
    }
    const at = Math.round(best.sample.sampledMs);
    if (best.normalized.windows.length) {
        return {
            ok: true,
            status: 'ready',
            provider: 'codex',
            windows: best.normalized.windows,
            planType: best.normalized.planType,
            reached: best.normalized.reached,
            at,
        };
    }
    // rate_limits 存在但所有窗口都已翻篇（采样早于窗口长度或 resetAt 已过）：
    // 返回空窗口 + 采样时刻，让客户端显示「无数据/已过期」，不伪造当前值。
    return {
        ok: true,
        status: 'ready',
        provider: 'codex',
        windows: [],
        expired: true,
        planType: best.normalized.planType,
        reached: best.normalized.reached,
        at,
    };
}

export async function fetchQuota(providerId, key, options = {}) {
    const def = QUOTA_PROVIDERS[providerId];
    if (!def || def.kind !== 'http') return null;
    if (!key) return null;
    const timeoutMs = Math.max(3000, Math.min(60000, Number(options.timeoutMs) || 12000));
    const response = await fetch(def.url, {
        headers: { Authorization: (def.auth === 'bearer' ? 'Bearer ' : '') + key },
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
    });
    // 先记状态码，再防御性解析：HTML 错误页/损坏 JSON 不能让 401、402
    // 之类的上游状态退化成「协议错误」。
    const status = response.status;
    let body = null;
    try {
        body = await response.json();
    } catch {
        body = null;
    }
    const failed = (code) => {
        const err = new Error('quota request failed');
        err.code = code;
        return err;
    };
    if (status === 401 || status === 403) throw failed('auth');
    if (status === 402) throw failed('quota');
    if (!response.ok) throw failed('upstream');
    const windows = parseQuotaPayload(providerId, body);
    if (!windows) {
        const bodyError = quotaBodyError(providerId, body);
        if (bodyError) throw failed(bodyError);
        throw failed('protocol');
    }
    return { windows, at: Date.now() };
}
