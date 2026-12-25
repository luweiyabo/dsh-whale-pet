/**
 * 浏览器环境：页面可见性、多标签主从、Safari 静态帧判定、边缘召回与首帧海报。
 *
 * 纯函数直接导出；需要 React 的两个 hook 由 createEnv(react) 返回，避免把
 * React 打进模块。所有 document/localStorage 访问都收敛在这里。
 */
export const POSTER_URL = '/whale-pet/poster/idle.png';

export function isWebKitWithoutAlpha(ua) {
    var s = typeof ua === 'string' ? ua : '';
    if (!s) return false;
    if (!/AppleWebKit/i.test(s)) return false;
    // iOS 上的 CriOS / FxiOS / EdgiOS / OPiOS 都是 WebKit 套壳，不能排除。
    if (/Chrome|Chromium|Edg\/|OPR\/|Firefox|Android/i.test(s)) return false;
    return true;
}

export function detectStaticFallback() {
    if (typeof navigator === 'undefined') return false;
    return isWebKitWithoutAlpha(navigator.userAgent);
}

export const EDGE_ZONE = 16;

export const edgeZoneHit = (x, y, edge) => {
    // 指针被拖出窗口后 clientX/Y 可能远大于视口；只有落在视口内的边缘带才算召回区，
    // 否则“拖出屏幕松手”会被误判为仍在边缘而留下可见条。
    if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return false;
    if (edge === 'left') return x <= EDGE_ZONE;
    if (edge === 'right') return x >= window.innerWidth - EDGE_ZONE;
    if (edge === 'top') return y <= EDGE_ZONE;
    return y >= window.innerHeight - EDGE_ZONE;
};

export const prefersReducedMotion = () =>
    !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

export function pageVisible() {
    return typeof document === 'undefined' || document.visibilityState !== 'hidden';
}

export function pageFocused() {
    try {
        return typeof document === 'undefined' || document.hasFocus();
    } catch (e) {
        return true;
    }
}

// ---- 标签页主从：同一浏览器只保留一只宠物 ----
// 用 localStorage 心跳而不是 BroadcastChannel：后者在部分 Electron /
// 沙箱环境不可用，而 storage 事件在所有同源标签间都可靠。
export const LEADER_KEY = 'dsh-whale-pet.leader';
export const LEADER_TTL_MS = 6000; // 心跳超过这个时长没更新 → 视为原主已消失
export const LEADER_BEAT_MS = 2000;

export function leaderRecordFresh(record, now, ttlMs) {
    if (!record || typeof record !== 'object' || typeof record.id !== 'string' || !record.id) return false;
    var ts = Number(record.ts);
    if (!Number.isFinite(ts)) return false;
    var ttl = Number.isFinite(ttlMs) ? ttlMs : LEADER_TTL_MS;
    return now - ts <= ttl;
}

/**
 * 主标签租约决策：
 * - 租约不存在/已过期 → 申请（claim）
 * - 当前就是自己 → 续约（claim）
 * - 另一个可见标签持有租约 → 让位（yield）
 * - 可见标签发现租约来自已隐藏标签 → 接管（claim，避免隐藏标签长期占据且无人显示宠物）
 * - 隐藏标签不抢占其他标签的租约（继续让位），只有自己原本就是主标签时才续约。
 * 隐藏主标签保留租约是为了后台事件订阅/系统通知不中断。
 */
export function leaderDecision(record, id, visible, now) {
    if (!leaderRecordFresh(record, now)) return 'claim';
    if (record.id === id) return 'claim';
    if (visible === true && record.visible === false) return 'claim';
    return 'yield';
}

// localStorage 不可用（隐私模式/被禁用）时置位：单实例协调失效，
// 退化为「每个标签各自显示宠物」，而不是把所有标签都判成非主标签。
var leaderStorageBroken = false;

function readLeaderRecord() {
    try {
        var raw = window.localStorage.getItem(LEADER_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch (e) {
        leaderStorageBroken = true;
        return null;
    }
}

function writeLeaderRecord(id, ts, visible) {
    try {
        window.localStorage.setItem(
            LEADER_KEY,
            JSON.stringify({ id: id, ts: ts, visible: visible !== false })
        );
    } catch (e) {
        leaderStorageBroken = true;
    }
}

export function createEnv(react) {
    var { useState, useEffect, useRef } = react;

    // 可见性 hook：隐藏时暂停视频与余额轮询，恢复时继续
    function useDocumentVisible() {
        var [visible, setVisible] = useState(pageVisible());
        useEffect(() => {
            if (typeof document === 'undefined') return;
            var onChange = () => setVisible(pageVisible());
            document.addEventListener('visibilitychange', onChange);
            return () => document.removeEventListener('visibilitychange', onChange);
        }, []);
        return visible;
    }

    /**
     * 主从选举：返回是否是「主标签」。
     * 首帧延迟一小段随机时间再抢主，避免两个标签同时打开时同时自封；
     * 抢到后每 2s 续心跳，非主标签发现心跳新鲜就让位。
     */
    function useLeaderTab() {
        var idRef = useRef('wp-' + Math.random().toString(36).slice(2, 10));
        var [leader, setLeader] = useState(
            () => pageVisible() && !leaderRecordFresh(readLeaderRecord(), Date.now())
        );
        useEffect(() => {
            var id = idRef.current;
            var disposed = false;
            var release = () => {
                try {
                    var current = readLeaderRecord();
                    if (current && current.id === id) window.localStorage.removeItem(LEADER_KEY);
                } catch (e) {
                    /* 忽略 */
                }
            };
            var claim = () => {
                if (disposed) return;
                if (leaderStorageBroken) {
                    setLeader(true);
                    return;
                }
                var visible = pageVisible();
                var now = Date.now();
                var current = readLeaderRecord();
                if (leaderDecision(current, id, visible, now) === 'yield') {
                    setLeader(false);
                    return;
                }
                // 续约/申请都记录当前可见性：隐藏主标签保留租约（后台通知不中断），
                // 可见标签看到隐藏租约即可用 leaderDecision 接管显示。
                writeLeaderRecord(id, now, visible);
                if (leaderStorageBroken) {
                    setLeader(true);
                    return;
                }
                var check = readLeaderRecord();
                setLeader(!!check && check.id === id);
            };
            var startTimer = setTimeout(claim, 120 + Math.floor(Math.random() * 280));
            var beat = setInterval(claim, LEADER_BEAT_MS);
            var onStorage = (e) => {
                if (e.key === LEADER_KEY && !disposed) claim();
            };
            var onVisibility = () => claim();
            var onHide = () => release();
            window.addEventListener('storage', onStorage);
            window.addEventListener('pagehide', onHide);
            if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
            return () => {
                disposed = true;
                clearTimeout(startTimer);
                clearInterval(beat);
                window.removeEventListener('storage', onStorage);
                window.removeEventListener('pagehide', onHide);
                if (typeof document !== 'undefined')
                    document.removeEventListener('visibilitychange', onVisibility);
                release();
            };
        }, []);
        return leader;
    }

    return { useDocumentVisible, useLeaderTab };
}
