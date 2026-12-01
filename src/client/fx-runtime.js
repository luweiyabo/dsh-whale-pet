/**
 * 交互视觉反馈：光标倾斜跟随、拖拽挤压拉伸、点击弹跳/落定/滑行形变。
 *
 * 只写 fxRef/breatheRef 的 inline transform（不触发 React 渲染），rAF 自停。
 * 作为自定义 hook 在组件顶层调用；外部状态（配置、refs、sliding）经 deps 注入。
 */
export function useFxRuntime(deps) {
    var {
        COAST_STRETCH_MAX,
        breatheRef,
        cfgRef,
        dragRef,
        fxRef,
        hideRef,
        inertiaRef,
        prefersReducedMotion,
        rootRef,
        react,
    } = deps;
    var { useRef, useEffect } = react;

    // ============================================================================
    // 交互动效：光标倾斜跟随 / 拖拽挤压拉伸 / 点击弹跳
    // ============================================================================
    // 倾斜跟随：window pointermove 只记录目标值，rAF 弹簧插值逼近，
    // 写 fxRef 的 inline transform（不触发 React 重渲染）。指针远离或
    // 值归零后循环自停。拖拽/滑行/隐藏期间暂停，形变让位给拖拽拉伸。
    var FX_TILT_ZONE = 30; // 光标生效范围（px，自舞台左右边缘；超出即停止跟随）
    var FX_TILT_SPAN = 140; // 倾斜归一化跨度（距舞台中心多远达到最大倾角）
    var FX_TILT_MAX_DEG = 3.5; // 最大倾角
    var FX_TILT_MAX_PX = 5; // 光标方向最大位移（px）
    var FX_SPRING = 0.14; // 每帧插值系数（弹簧软硬）
    var fxCfgOn = () => {
        var c = cfgRef.current;
        return !(c && c.fx === false) && !prefersReducedMotion();
    };
    var fxAnimRef = useRef({ cur: 0, tgt: 0, raf: null }); // 归一化倾向值 -1..1
    var fxRectRef = useRef({ rect: null, at: 0 }); // 舞台矩形缓存（节流刷新）
    var fxStopTilt = () => {
        var st = fxAnimRef.current;
        if (st.raf !== null) {
            cancelAnimationFrame(st.raf);
            st.raf = null;
        }
    };
    var fxApplyTilt = () => {
        var el = fxRef.current;
        if (!el) return;
        var v = fxAnimRef.current.cur;
        if (Math.abs(v) < 0.004) {
            el.style.transform = '';
            return;
        }
        el.style.transform =
            'translateX(' +
            (v * FX_TILT_MAX_PX).toFixed(2) +
            'px) rotate(' +
            (v * FX_TILT_MAX_DEG).toFixed(3) +
            'deg)';
    };
    var fxStepTilt = () => {
        var st = fxAnimRef.current;
        st.cur += (st.tgt - st.cur) * FX_SPRING;
        fxApplyTilt();
        if (Math.abs(st.tgt - st.cur) > 0.001 || Math.abs(st.cur) > 0.004) {
            st.raf = requestAnimationFrame(fxStepTilt);
        } else {
            st.cur = st.tgt = 0;
            fxApplyTilt();
            st.raf = null;
        }
    };
    var fxNudgeTilt = () => {
        var st = fxAnimRef.current;
        if (st.raf === null) st.raf = requestAnimationFrame(fxStepTilt);
    };
    // 拖拽拉伸：按速度矢量沿运动方向 stretch、垂直方向压缩；
    // 直接写 transform，松手清空并由 wp-settle 动画回弹。
    var fxDragPtRef = useRef(null); // 上次拖拽采样 {x,y,t}
    var fxDragSRef = useRef(0); // 平滑后的形变量 0..0.18
    var fxDragTransform = (x, y) => {
        var el = fxRef.current;
        if (!el) return;
        var lp = fxDragPtRef.current;
        if (lp) {
            var dt = Math.max(x !== lp.x || y !== lp.y ? performance.now() - lp.t : 16, 4);
            if (dt < 200) {
                var sp = Math.hypot(x - lp.x, y - lp.y) / dt; // px/ms
                var target = Math.min(sp * 0.09, 0.16);
                fxDragSRef.current += (target - fxDragSRef.current) * 0.3;
            }
        }
        fxDragPtRef.current = { x: x, y: y, t: performance.now() };
        var s = fxDragSRef.current;
        if (s < 0.005) return;
        var ang = Math.atan2(y - (lp ? lp.y : y), x - (lp ? lp.x : x));
        el.style.transform =
            'rotate(' +
            ang.toFixed(3) +
            'rad) scale(' +
            (1 + s).toFixed(3) +
            ',' +
            (1 - s * 0.65).toFixed(3) +
            ') rotate(' +
            (-ang).toFixed(3) +
            'rad)';
    };
    var fxDragReset = () => {
        fxDragPtRef.current = null;
        fxDragSRef.current = 0;
        var el = fxRef.current;
        if (el) el.style.transform = '';
    };
    // 点击弹跳：弹跳未结束时再次点击不重启，只加大 --pop-amp（动画连续
    // 无跳变，Q 弹感随连点递增）；已结束则恢复默认幅度重新起播
    var fxPop = () => {
        var el = breatheRef.current;
        if (!el || !fxCfgOn()) return;
        if (el.classList.contains('wp-pop')) {
            el.style.setProperty('--pop-amp', '0.12'); // 升级：幅度加倍
            return;
        }
        el.style.removeProperty('--pop-amp');
        el.classList.add('wp-pop'); // 播完由 onAnimationEnd 摘 class
    };
    var fxSettle = () => {
        var el = breatheRef.current;
        if (!el || !fxCfgOn()) return;
        el.classList.remove('wp-settle');
        void el.offsetWidth;
        el.classList.add('wp-settle');
    };
    // 碰撞挤压：撞地/天花板用纵向压扁（wp-pop），撞墙用横向压扁（wp-squash-x）
    var fxBounce = (axis) => {
        var el = breatheRef.current;
        if (!el || !fxCfgOn()) return;
        el.classList.remove('wp-pop', 'wp-squash-x', 'wp-settle');
        el.style.removeProperty('--pop-amp'); // 清掉点击弹跳升级的幅度残留
        void el.offsetWidth; // 强制 reflow 重置动画
        el.classList.add(axis === 'x' ? 'wp-squash-x' : 'wp-pop');
    };
    // 滑行拉伸：沿速度方向轻微拉长（Q 弹），落定时清空交还 wp-settle
    var fxCoast = (vx, vy) => {
        var el = fxRef.current;
        if (!el || !fxCfgOn()) return;
        var s = Math.min(Math.hypot(vx, vy) * 0.05, COAST_STRETCH_MAX);
        if (s < 0.005) {
            if (el.style.transform) el.style.transform = '';
            return;
        }
        var ang = Math.atan2(vy, vx);
        el.style.transform =
            'rotate(' +
            ang.toFixed(3) +
            'rad) scale(' +
            (1 + s).toFixed(3) +
            ',' +
            (1 - s * 0.65).toFixed(3) +
            ') rotate(' +
            (-ang).toFixed(3) +
            'rad)';
    };
    // 全局指针监听：靠近宠物时轻微倾向光标；配置/reduced-motion 关闭时不注册
    useEffect(() => {
        var onMove = (e) => {
            if (!fxCfgOn()) return;
            if (dragRef.current.active || inertiaRef.current.active || hideRef.current.active) return;
            var rootEl = rootRef.current;
            if (!rootEl) return;
            var now = performance.now();
            var c = fxRectRef.current;
            if (!c.rect || now - c.at > 400) {
                c.rect = rootEl.getBoundingClientRect();
                c.at = now;
            }
            var r = c.rect;
            var st = fxAnimRef.current;
            // 生效区：舞台左右各 FX_TILT_ZONE、上方 30px / 下方 60px；
            // 区外目标归零（循环自然衰减后自停）
            if (
                e.clientY < r.top - 30 ||
                e.clientY > r.bottom + 60 ||
                e.clientX < r.left - FX_TILT_ZONE ||
                e.clientX > r.right + FX_TILT_ZONE
            ) {
                st.tgt = 0;
                fxNudgeTilt();
                return;
            }
            var t = (e.clientX - (r.left + r.width / 2)) / FX_TILT_SPAN;
            st.tgt = Math.max(-1, Math.min(1, t));
            fxNudgeTilt();
        };
        window.addEventListener('pointermove', onMove, { passive: true });
        // 指针离开窗口/失焦：目标归零，弹簧自然回正
        var onLeave = () => {
            fxAnimRef.current.tgt = 0;
            fxNudgeTilt();
        };
        document.documentElement.addEventListener('pointerleave', onLeave);
        window.addEventListener('blur', onLeave);
        return () => {
            window.removeEventListener('pointermove', onMove);
            document.documentElement.removeEventListener('pointerleave', onLeave);
            window.removeEventListener('blur', onLeave);
            fxStopTilt();
        };
    }, []);

    return {
        fxCfgOn,
        fxAnimRef,
        fxStopTilt,
        fxApplyTilt,
        fxStepTilt,
        fxNudgeTilt,
        fxDragTransform,
        fxDragReset,
        fxPop,
        fxSettle,
        fxBounce,
        fxCoast,
    };
}
