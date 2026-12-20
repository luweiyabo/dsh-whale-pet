/**
 * 配置层：默认值、用户值合并与稀疏补丁。
 *
 * 纯函数，不依赖 React/DOM；index.js 只负责把设置服务读到的原始值交给 mergeConfig，
 * 以及把表单草稿交给 diffConfigPatch。默认值与宿主 schema 的对应关系见
 * lib/index.js 的 buildSettingsSchema（宿主 schema 是设置写入的唯一校验层）。
 */
import { DEFAULT_NOTIFY } from './notify.js';
import { DEFAULT_BALANCE } from './balance-alert.js';

export const INTENT_CFG_KEY = {
    WORKING: 'working',
    CODING: 'coding',
    READING: 'reading',
    RESEARCHING: 'researching',
    THINKING: 'thinking',
    WAITING_USER: 'waitingUser',
    LISTENING: 'listening',
    ERROR: 'error',
};
export const ACTIVITY_PRESETS = {
    // 安静模式动作只在原地播放：moveProb 为 0 且其余概率之和为 1，
    // 使 pickNext 的移动分支不可达（点击移动/拖拽等用户操作不受影响）
    quiet: { idleProb: 0.55, turnProb: 0.1, actProb: 0.35, moveProb: 0 },
    balanced: { idleProb: 0.3, turnProb: 0.1, actProb: 0.4, moveProb: 0.2 },
    lively: { idleProb: 0.15, turnProb: 0.1, actProb: 0.45, moveProb: 0.3 },
};
// 旧版"安静"预设误带 10% 自主移动概率，迁移时把该份额还给动作池
export const LEGACY_QUIET_BEHAVIOR = { idleProb: 0.55, turnProb: 0.1, actProb: 0.25, moveProb: 0.1 };

export const SETTINGS_NS = 'whale-pet';

/**
 * @param {{
 *   INTENT_ACTIONS: Record<string, string[]>,
 *   ACTS: string[], MOVES: string[], CLICKS: string[],
 *   normalizeAnimId: (id: string) => string,
 *   normalizeRules: (rules: unknown[]) => unknown[],
 * }} deps
 */
export function createConfig({ INTENT_ACTIONS, ACTS, MOVES, CLICKS, normalizeAnimId, normalizeRules }) {
    var DEFAULT_CONFIG = {
        visible: true,
        bubbles: true,
        meter: false,
        fx: true,
        size: 462,
        position: 'bottom-right',
        scope: 'current',
        // 拖拽后的自由位置（视口比例 0-1；-1 = 未设置 → 回落到 position 角落）
        posX: -1,
        posY: -1,
        // 日历感知：节日/季节动画只在应景时间出现在随机动作池。
        // 0.3 起常开（配置页不再提供开关），字段保留用于兼容旧配置。
        calendar: { enabled: true, festival: true, seasonal: true },
        // 回合完成提示：单一总开关（enabled）
        notify: { ...DEFAULT_NOTIFY },
        // 余额提示：来源分层 + 阈值 + API-key 授权
        balance: {
            ...DEFAULT_BALANCE,
            thresholds: { ...DEFAULT_BALANCE.thresholds },
            quotaAlert: { ...DEFAULT_BALANCE.quotaAlert },
        },
        behavior: {
            ...ACTIVITY_PRESETS.balanced,
            debounceMs: 500,
            lingerMs: 1500,
            errorHoldMs: 3000,
        },
        intents: {
            working: INTENT_ACTIONS.WORKING.slice(),
            coding: INTENT_ACTIONS.CODING.slice(),
            reading: INTENT_ACTIONS.READING.slice(),
            researching: INTENT_ACTIONS.RESEARCHING.slice(),
            thinking: INTENT_ACTIONS.THINKING.slice(),
            waitingUser: INTENT_ACTIONS.WAITING_USER.slice(),
            listening: INTENT_ACTIONS.LISTENING.slice(),
            error: INTENT_ACTIONS.ERROR.slice(),
        },
        pools: {
            acts: ACTS.slice(),
            moves: MOVES.slice(),
            clicks: CLICKS.slice(),
        },
        rules: [],
    };
    // 用户值 → 完整配置（深拷贝默认值 + 覆盖已知键；未加载时返回 null）
    function mergeConfig(user) {
        var c = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
        if (!user || typeof user !== 'object') return c;
        if (typeof user.visible === 'boolean') c.visible = user.visible;
        if (typeof user.bubbles === 'boolean') c.bubbles = user.bubbles;
        if (typeof user.meter === 'boolean') c.meter = user.meter;
        if (typeof user.fx === 'boolean') c.fx = user.fx;
        if (typeof user.size === 'number') c.size = user.size;
        if (['bottom-left', 'bottom-right', 'top-left', 'top-right'].indexOf(user.position) !== -1)
            c.position = user.position;
        if (user.scope === 'current' || user.scope === 'any') c.scope = user.scope;
        if (typeof user.posX === 'number' && user.posX >= 0 && user.posX <= 1) c.posX = user.posX;
        if (typeof user.posY === 'number' && user.posY >= 0 && user.posY <= 1) c.posY = user.posY;
        // 日历感知（节日/四季动作）已改为常开：忽略旧配置里的 calendar.* 开关，
        // 统一归一到开启状态；下次保存设置时磁盘上的旧值也会被改写。
        c.calendar = { enabled: true, festival: true, seasonal: true };
        if (user.notify && typeof user.notify === 'object') {
            for (var notiKey in c.notify) {
                if (typeof user.notify[notiKey] === 'boolean') c.notify[notiKey] = user.notify[notiKey];
            }
        }
        // 设置页只暴露「低余额提醒」开关；其余余额参数仍从配置文件读取，
        // 允许手动改 cordis.patch.yml / settings.yaml 后重启生效。
        if (user.balance && typeof user.balance === 'object') {
            if (typeof user.balance.alert === 'boolean') c.balance.alert = user.balance.alert;
            if (typeof user.balance.allowApiKey === 'boolean')
                c.balance.allowApiKey = user.balance.allowApiKey;
            if ([30000, 60000, 300000, 0].indexOf(user.balance.refreshMs) !== -1)
                c.balance.refreshMs = user.balance.refreshMs;
            if (typeof user.balance.turnRefresh === 'boolean')
                c.balance.turnRefresh = user.balance.turnRefresh;
            if (
                typeof user.balance.timeoutMs === 'number' &&
                user.balance.timeoutMs >= 3000 &&
                user.balance.timeoutMs <= 60000
            )
                c.balance.timeoutMs = user.balance.timeoutMs;
            if (user.balance.thresholds && typeof user.balance.thresholds === 'object') {
                for (var thresholdKey of ['CNY', 'USD']) {
                    var threshold = user.balance.thresholds[thresholdKey];
                    if (typeof threshold === 'number' && threshold >= 0 && threshold <= 1e9)
                        c.balance.thresholds[thresholdKey] = threshold;
                }
            }
            if (user.balance.quotaAlert && typeof user.balance.quotaAlert === 'object') {
                for (var quotaKey of ['weeklyPct', 'monthlyPct', 'yearlyPct']) {
                    var quotaPct = user.balance.quotaAlert[quotaKey];
                    if (typeof quotaPct === 'number' && quotaPct >= 0 && quotaPct <= 100)
                        c.balance.quotaAlert[quotaKey] = quotaPct;
                }
            }
        }
        if (user.behavior && typeof user.behavior === 'object') {
            for (var k in c.behavior) {
                if (typeof user.behavior[k] === 'number') c.behavior[k] = user.behavior[k];
            }
            // 迁移：旧版"安静"预设带自主移动概率，与"安静=原地播放"语义矛盾
            if (
                c.behavior.idleProb === LEGACY_QUIET_BEHAVIOR.idleProb &&
                c.behavior.turnProb === LEGACY_QUIET_BEHAVIOR.turnProb &&
                c.behavior.actProb === LEGACY_QUIET_BEHAVIOR.actProb &&
                c.behavior.moveProb === LEGACY_QUIET_BEHAVIOR.moveProb
            ) {
                c.behavior = { ...c.behavior, ...ACTIVITY_PRESETS.quiet };
            }
        }
        for (var g of ['intents', 'pools']) {
            if (user[g] && typeof user[g] === 'object') {
                for (var k2 in c[g]) {
                    if (Array.isArray(user[g][k2])) {
                        // 迁移：旧中文动画名 → 新英文 id（normalizeAnimId 未知值原样保留）
                        c[g][k2] = user[g][k2].map(normalizeAnimId);
                    }
                }
            }
        }
        // 触发规则：normalizeRules 清洗（非法规则整条丢弃，安全形状钳制）
        if (Array.isArray(user.rules)) c.rules = normalizeRules(user.rules);
        return c;
    }

    // 设置稀疏补丁：只取相对上次保存快照真正改变的顶层键（宿主 update 是深合并，
    // 未提交的键保持磁盘现值）。避免把默认值/未改字段钉成用户覆盖层，也避免用旧
    // draft 里的 posX/posY 覆盖期间拖拽产生的位置。base 为 null 表示首次保存。
    var SETTINGS_PATCH_KEYS = [
        'visible',
        'bubbles',
        'meter',
        'fx',
        'size',
        'position',
        'scope',
        'posX',
        'posY',
        'calendar',
        'balance',
        'notify',
        'behavior',
        'intents',
        'pools',
        'rules',
    ];
    function diffConfigPatch(base, next) {
        if (!next) return null;
        var patch = {};
        for (var i = 0; i < SETTINGS_PATCH_KEYS.length; i++) {
            var key = SETTINGS_PATCH_KEYS[i];
            var value = next[key];
            if (value === undefined) continue;
            if (!base || JSON.stringify(base[key]) !== JSON.stringify(value)) patch[key] = value;
        }
        return Object.keys(patch).length ? patch : null;
    }

    return { DEFAULT_CONFIG, mergeConfig, diffConfigPatch };
}
