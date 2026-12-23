/**
 * 行为链：每个动画（含待机）播完后，按概率选下一个待机/转向/动作/移动。
 *
 * 纯调度函数（不调用 React hook），配置、播放、移动与随机池由 deps 注入；
 * 状态驱动的播放 effect 仍在 WhalePet 里，命中意图/点击/拖拽时可直接打断。
 */
export function createBehaviorChain(deps) {
    var {
        ACTS,
        BUBBLES,
        DEFAULT_CONFIG,
        FOLLOW_CHANCE,
        IDLE,
        MOVES,
        TURN,
        animEntry,
        cfgRef,
        localeNowRef,
        pickFrom,
        playNext,
        playing,
        playingRef,
        prefersReducedMotion,
        showBubble,
        situationalPool,
        tryFollowPointer,
        tryPlanMove,
    } = deps;

    // ---- 情境化动作池：节日/季节动画只在应景时间出现在随机池 ----
    // calendar.enabled=false 时原样返回（保持旧行为）；过滤后为空则回退原池
    var situationalActs = (pool) => {
        var c = cfgRef.current;
        return situationalPool(pool, {
            calendar: c && c.calendar,
            categoryOf: (id) => {
                var entry = animEntry(id);
                return entry ? entry.category : undefined;
            },
        });
    };

    // ---- 行为链：每次动画播完 → 按概率选下一个 ----
    // 链式模型（无常驻待机定时器）：每个动画（含待机）都是一次性播放，
    // 播完按概率选下一个；概率与动作池读设置配置，缺省用代码默认。
    // 点击/拖拽打断的动画播完后先回待机（缓冲），待机播完再进随机链。
    var pickNext = () => {
        var b = (cfgRef.current && cfgRef.current.behavior) || DEFAULT_CONFIG.behavior;
        var acts = (cfgRef.current && cfgRef.current.pools && cfgRef.current.pools.acts) || ACTS;
        var moves = (cfgRef.current && cfgRef.current.pools && cfgRef.current.pools.moves) || MOVES;
        // 长期事件订阅闭包会持有首次渲染的 pickNext；通过 ref 读取当前动画，
        // 避免用过期 anim 做排除（可能连续抽中同一动作）
        var playingNow = (playingRef && playingRef.current) || playing;
        var roll = Math.random();
        if (roll < b.idleProb) {
            // 低频闲聊气泡（25%；统计开关开启时不显示）
            var cIdle = cfgRef.current;
            if (!(cIdle && cIdle.meter)) {
                var langIdle = localeNowRef.current;
                var idleTexts = BUBBLES[langIdle] && BUBBLES[langIdle].idle;
                if (idleTexts && idleTexts.length && Math.random() < 0.25) {
                    showBubble(idleTexts[Math.floor(Math.random() * idleTexts.length)]);
                }
            }
            playNext(IDLE, true);
        } else if (roll < b.idleProb + b.turnProb) {
            playNext(TURN, true);
        } else if (roll < b.idleProb + b.turnProb + b.actProb) {
            // 动作池为空/全悬空/仅剩当前动画时回落待机（避免播空 URL 卡死）
            playNext(pickFrom(situationalActs(acts), playingNow.anim) || IDLE, true);
        } else {
            // 移动概率：先试"走向光标附近"（FOLLOW_CHANCE 比例），再朝 facing
            // 漫游；空间不够/配置移动池为空则回退随机动作。
            // prefers-reduced-motion 用户关闭自主漫游（显式点击移动/拖拽不受影响）
            if (moves.length && !prefersReducedMotion()) {
                if (Math.random() < FOLLOW_CHANCE && tryFollowPointer()) return;
                if (tryPlanMove()) return;
            }
            playNext(pickFrom(situationalActs(acts), playingNow.anim) || IDLE, true);
        }
    };

    return { situationalActs, pickNext };
}
