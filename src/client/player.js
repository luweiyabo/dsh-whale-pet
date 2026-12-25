/**
 * 播放器层：双缓冲 <video>（正常环境）与静态帧 <img>（Safari/iOS 降级）两套实现。
 *
 * 为什么单独成模块：
 * - 这是插件里最容易出竞态的一段（快速切动画、隐藏恢复、上一次加载未完成）；
 * - 只依赖注入进来的 React hooks、动画 URL 与常量，不碰组件内部状态，便于直接单测；
 * - index.js 只负责“哪个动画在播 / 什么时候播”，播放细节留在本文件。
 *
 * 依赖由 createPlayer 注入，避免模块级单例与宿主环境耦合。
 */

/**
 * 暂停两路视频层（后台标签页 / 拖出屏幕时调用）。
 * 必须给**两路都打标记**，包括当时已经暂停的缓冲层：隐藏期间新动画会落到
 * 另一层，player 的就绪回调靠这个标记保持暂停，回前台后 resumeVideoLayers
 * 才知道该续播哪一层。
 */
export function pauseVideoLayers(elements) {
    for (var i = 0; i < elements.length; i += 1) {
        var el = elements[i];
        if (!el) continue;
        el.dataset.wpPaused = '1';
        if (!el.paused) el.pause();
    }
}

/**
 * 恢复两路视频层：清掉暂停标记，只续播仍在前景、且没有播完的那一路。
 * 已播完（ended）的一次性动画不重播，交给行为链的下一个动画。
 */
export function resumeVideoLayers(elements) {
    for (var i = 0; i < elements.length; i += 1) {
        var el = elements[i];
        if (!el) continue;
        var wasPaused = el.dataset.wpPaused === '1';
        delete el.dataset.wpPaused;
        if (wasPaused && !el.ended && el.classList.contains('is-front')) el.play().catch(() => {});
    }
}

export function createPlayer({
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
}) {
    var { useRef, useCallback, useState, useEffect } = react;

    // ============================================================================
    // useVideoLayer —— 双缓冲视频层 hook（切换动画的核心机制）
    // ============================================================================
    // 思路：两个 <video> 层叠（A/B）。切换动画时：
    //   1. 把目标动画 src 设到"当前非显示"的 video 上
    //   2. 等它 loadeddata 后再把 is-front 换过去（新淡入、旧淡出）
    //   3. frontRef 翻转，下次切换用另一个
    // 这样旧画面一直显示到新画面就绪，切换零空白帧。
    //
    // 竞态防护：快速连切时前一个可能还没加载完。每个切换有一个递增"代数"gen，
    // loadeddata 回调执行时检查自己是否还是最新代——不是就放弃，避免两个视频
    // 都被移除 is-front 而全部透明（宠物消失）。
    //
    // endedRef：一次性动画播完的回调（随渲染更新，play 时取最新引用）。
    function useVideoLayer(videoARef, videoBRef, endedRef, flingControlRef, flingSettledRef) {
        var frontRef = useRef(0); // 当前显示：0=A, 1=B
        var pendingRef = useRef(null); // 加载中的 {anim, once, gen}
        var genRef = useRef(0); // 切换代数

        var play = useCallback(
            (anim, once, onReady) => {
                // 同一动画还在加载中：直接跳过（避免重复加载）
                var pending = pendingRef.current;
                if (pending && pending.anim === anim && pending.once === once) return;
                var gen = ++genRef.current;
                pendingRef.current = { anim, once, gen };

                // 目标 video = 当前非显示的那个（front 是 A 就用 B，反之用 A）
                var target = frontRef.current === 0 ? videoBRef : videoARef;
                var el = target.current;
                if (!el) {
                    // 组件未挂载（visible=false 时 return null）：不能留下 pending 记录，
                    // 否则恢复显示后同 (anim, once) 的重放会被开头的去重守卫吞掉，
                    // 重建的 video 拿不到 src（宠物隐身）
                    pendingRef.current = null;
                    return;
                }

                // 新动画开始加载后，旧前景视频即使在新视频就绪前播完，也不能再把
                // 这次 ended 误记成新动画（animRef 已是新 id）播完；先摘掉旧 ended。
                var oldFrontEl = frontRef.current === 0 ? videoARef.current : videoBRef.current;
                if (oldFrontEl && oldFrontEl !== el) oldFrontEl.onended = undefined;
                // 任何切换都先失效上一段变球的阶段控制，避免惯性运行时操作旧元素。
                if (flingControlRef) flingControlRef.current = null;
                el.dataset.anim = anim;
                el.src = animUrl(anim);
                // 变球动作从蹲下变球段开始，按阶段控制节奏，不裁剪、不循环，
                // 播放到自然结尾。复用双缓冲 video 播放其他动作前必须清掉专用处理器。
                el.loop = !once;
                el.playbackRate = 1;
                el.onloadedmetadata =
                    anim === FLING
                        ? () => {
                              // 等待定位到阶段关键帧后再切入前景，避免短暂闪现人物站姿。
                              // 若物理滑行已落定（资源加载晚于落定），直接定位到起立恢复段。
                              var settled = !!(flingSettledRef && flingSettledRef.current);
                              el.playbackRate = settled ? 1 : FLING_FORM_RATE;
                              var targetSec = settled ? FLING_STANDUP_SEC : FLING_FORM_START_SEC;
                              el.currentTime = Math.min(targetSec, Math.max(0, el.duration - 0.1));
                          }
                        : null;
                el.ontimeupdate =
                    anim === FLING
                        ? () => {
                              // 变球段结束进入旋转段：若运动运行时尚未接管倍速，
                              // 交回 1x 旋转节奏（运行时随后会按速度调整）。
                              if (el.currentTime >= FLING_START_SEC && el.playbackRate === FLING_FORM_RATE) {
                                  el.playbackRate = 1;
                              }
                          }
                        : null;
                el.muted = true;
                el.autoplay = true;
                el.playsInline = true;
                // 必须包一层：直接赋 endedRef.current 会把"这次渲染时"的函数对象固化下来，
                // 长动画播完时链路状态早已变化（pickNext 捕获了旧的 playing 等）。
                el.onended = once
                    ? () => {
                          if (endedRef.current) endedRef.current();
                      }
                    : undefined;
                el.load();

                var readyEvent = anim === FLING ? 'seeked' : 'loadeddata';
                var onReadyHandler = () => {
                    el.removeEventListener(readyEvent, onReadyHandler);
                    // 成功路径必须同时摘掉失败监听：否则每次切换都在两个 <video> 上
                    // 累积一个永不触发的 error 闭包（长会话每 10s 一个）。
                    el.removeEventListener('error', onError);
                    // 过期检查：期间又有更新的切换，本回调作废
                    if (!pendingRef.current || pendingRef.current.gen !== gen) return;
                    // 交换前后台：新视频加 is-front（淡入），旧视频移除（淡出）并暂停（避免隐藏循环空转）
                    var old = frontRef.current === 0 ? videoARef : videoBRef;
                    el.classList.add('is-front');
                    if (old.current && old.current !== el) {
                        old.current.classList.remove('is-front');
                        old.current.pause();
                    }
                    frontRef.current = frontRef.current === 0 ? 1 : 0;
                    pendingRef.current = null;
                    failedAnims.delete(anim); // 加载成功：解除失败冷却（文件恢复后立即可用）
                    if (anim === FLING) {
                        // 从蹲下变球段起播；成型后由运行时的 setRate 接管旋转倍速。
                        // 若加载期间滑行已落定，则直接进入起立恢复段并保持 1x。
                        var settledNow = !!(flingSettledRef && flingSettledRef.current);
                        if (settledNow) {
                            el.ontimeupdate = null;
                            el.playbackRate = 1;
                            if (el.currentTime < FLING_STANDUP_SEC) {
                                el.currentTime = FLING_STANDUP_SEC;
                            }
                        } else {
                            el.playbackRate = FLING_FORM_RATE;
                        }
                        if (flingControlRef) {
                            flingControlRef.current = {
                                el: el,
                                time: () => el.currentTime || 0,
                                setRate: (rate) => {
                                    if (el.playbackRate !== rate) el.playbackRate = rate;
                                },
                                standUp: () => {
                                    // 球停稳：跳过剩余旋转，直接进入起立/恢复段。
                                    el.ontimeupdate = null;
                                    if (el.playbackRate !== 1) el.playbackRate = 1;
                                    if (el.currentTime < FLING_STANDUP_SEC) {
                                        el.currentTime = FLING_STANDUP_SEC;
                                    }
                                },
                            };
                        }
                    }
                    // 后台标签页（document.hidden）时不续播：外层 effect 只在状态翻转时
                    // 暂停一次，而这里每次新动画就绪都是无条件 play()，会绕过那次暂停，
                    // 让后台继续解码（正是该 effect 要避免的 CPU/GPU 占用）。
                    // 拖出屏幕（hide.active）由外层 effect 的 wpPaused 标记兜住：
                    // 元素上已有该标记时保持暂停，等恢复可见时统一续播。
                    var stayPaused =
                        (typeof document !== 'undefined' && document.hidden === true) ||
                        el.dataset.wpPaused === '1';
                    if (stayPaused) {
                        // 留下标记：回前台时 resumeVideoLayers 只认这个标记，
                        // 否则后台就绪的新前景层永远不会被续播（宠物冻在第一帧）。
                        el.dataset.wpPaused = '1';
                        el.pause();
                    } else {
                        el.play().catch(() => {});
                    }
                    // 如果这是"计划中的移动"的动画，现在动画就绪，开始驱动位移
                    if (onReady) onReady(el);
                };
                el.addEventListener(readyEvent, onReadyHandler);
                // 资源加载失败兜底（死 id/404/瞬时断网）：loadeddata 永不触发会卡死
                // 行为链（pending 永久挂起）。失败时清 pending 并把该动画记入失败
                // 冷却（pickFrom 后续剔除，防止多个悬空自定义 id 交替失败无限循环）；
                // 非待机动画经 ended 链推进一次（待机失败则静默，避免断网时
                // IDLE→error→IDLE 无限递归）。下次任何播放调用都能恢复。
                var onError = () => {
                    el.removeEventListener('error', onError);
                    el.removeEventListener(readyEvent, onReadyHandler);
                    if (!pendingRef.current || pendingRef.current.gen !== gen) return;
                    pendingRef.current = null;
                    if (flingControlRef && flingControlRef.current && flingControlRef.current.el === el) {
                        flingControlRef.current = null;
                    }
                    failedAnims.set(anim, Date.now());
                    // 把失败的动画 id 交给调用方：移动计划需按目标动画回滚
                    if (anim !== IDLE && endedRef.current) endedRef.current(anim);
                };
                el.addEventListener('error', onError);
                // 视频已缓存就绪（readyState>=2）时立即触发
                if (anim !== FLING && el.readyState >= 2) onReadyHandler();
            },
            [videoARef, videoBRef]
        );
        // 隐藏（visible=false / 配置页 / 非主标签）会让 <video> 卸载，但 hook 状态仍在：
        // 加载中的 pending 必须清掉，否则恢复显示后的同 (anim, once) 重放会被去重守卫
        // 吞掉，重建的 video 拿不到 src（宠物透明）。
        play.reset = useCallback(() => {
            pendingRef.current = null;
            genRef.current += 1;
            if (flingControlRef) flingControlRef.current = null;
        }, []);
        return play;
    }

    /**
     * 伪造一份"视频元素"给 startDrive 用：它只读 duration 与 currentTime，
     * 其余只碰 style/classList（静态层没有真实媒体）。
     */
    function createStaticElement() {
        var startedAt = Date.now();
        return {
            duration: MOVE_FALLBACK_DURATION,
            style: {},
            classList: {
                add() {},
                remove() {},
                contains() {
                    return false;
                },
            },
            pause() {},
            play() {
                return Promise.resolve();
            },
            get currentTime() {
                return (Date.now() - startedAt) / 1000;
            },
        };
    }
    /**
     * 静态播放层：与 useVideoLayer 同签名（anim, once, onReady）。
     * - 只把"当前动画"写进 state，由 <img src> 切换静态帧
     * - onReady 立刻回调（带伪造元素），让移动驱动照常跑
     * - once 动画靠定时器推进行为链：有未完成的移动计划时等满一个移动时长，
     *   否则用一个短停顿，避免一次性动作把行为链挂死
     */
    function useStaticLayer(endedRef, hasPendingMove) {
        var [anim, setAnim] = useState(null);
        var stateRef = useRef({ timer: null });
        var play = useCallback(
            (next, once, onReady) => {
                var st = stateRef.current;
                if (st.timer) {
                    clearTimeout(st.timer);
                    st.timer = null;
                }
                setAnim(next);
                if (onReady) {
                    var el = createStaticElement();
                    var run = () => onReady(el);
                    if (typeof queueMicrotask === 'function') queueMicrotask(run);
                    else setTimeout(run, 0);
                }
                if (once) {
                    var holdSec =
                        hasPendingMove && hasPendingMove() ? MOVE_FALLBACK_DURATION : STATIC_ONCE_SEC;
                    st.timer = setTimeout(() => {
                        st.timer = null;
                        if (endedRef.current) endedRef.current();
                    }, holdSec * 1000);
                }
            },
            [endedRef, hasPendingMove]
        );
        useEffect(
            () => () => {
                if (stateRef.current.timer) clearTimeout(stateRef.current.timer);
            },
            []
        );
        // 与视频层保持同一接口：隐藏/切页时清掉待触发的 once 计时器与进度。
        // 缺少这个方法时，静态帧模式（Safari/iOS）走隐藏分支会直接抛 TypeError。
        play.reset = useCallback(() => {
            var st = stateRef.current;
            if (st.timer) {
                clearTimeout(st.timer);
                st.timer = null;
            }
        }, []);
        return { play: play, anim: anim };
    }

    return { useVideoLayer, useStaticLayer };
}
