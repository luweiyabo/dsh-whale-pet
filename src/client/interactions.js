/**
 * 指针交互：按下/移动/抬起（点击 vs 拖拽）、点击移动、右键菜单动作。
 *
 * 事件处理与 DOM 状态留在组件；这里只做事件语义与菜单命令，依赖经 deps 注入。
 */
export function useInteractions(deps) {
    var {
        CLICKS,
        DOUBLE_ANIM,
        DOUBLE_CLICK_MS,
        DRAG,
        FLING,
        GREET_ANIM,
        IDLE,
        INERTIA_MIN_SPEED,
        api,
        balanceEnabled,
        cfgRef,
        clickZoneIndex,
        createPluginNavigator,
        currentCenterX,
        currentCenterY,
        currentModelRef,
        dragRef,
        dragSamplesRef,
        edgeZoneHit,
        estimateVelocity,
        fxAnimRef,
        fxCfgOn,
        fxDragReset,
        fxDragTransform,
        fxPop,
        fxSettle,
        fxStopTilt,
        getHostService,
        halfH,
        halfW,
        hideRef,
        inertiaRef,
        justDraggedRef,
        lastClickAtRef,
        layout,
        livePosRef,
        pickFrom,
        playNext,
        refreshBalance,
        rootRef,
        selected,
        setCustomPos,
        setDragging,
        setHide,
        setMenu,
        setPeek,
        setSelected,
        setSliding,
        showBubble,
        showMeterBubble,
        size,
        stageH,
        startInertia,
        stopDrive,
        stopInertia,
        store,
        tPet,
    } = deps;

    // ============================================================================
    // 点击 vs 拖拽的区分
    // ============================================================================
    // 问题：按下+松开可能是一次"点击"，也可能是一次"拖拽"。
    // 方案：pointerdown 只记录起点；pointermove 超过阈值（5px）才判定为拖拽
    // （播放拖拽动画并跟手）；松手时若没拖过，click 事件正常触发点击回应。
    var DRAG_THRESHOLD = 5; // 拖拽判定阈值（px）

    // 命中层覆盖 HIT_BOX 区域：视频 pointer-events:none（完全穿透），
    // 命中层 pointer-events:auto 只覆盖人物区域。事件天然都在人物范围内，
    // 无需再做坐标命中检查；命中层之外点击直达下层 UI。
    // 按下：只记录，不立即切动画
    var handlePointerDown = (e) => {
        // 只处理主键/触摸；右键留给 contextmenu，否则 Linux Chromium 在 pointerup
        // 之前就派发 contextmenu，会被 dragRef.active 误判为「拖拽中」而吞掉菜单。
        if (e.button !== 0) return;
        e.currentTarget.classList.add('dragging'); // 拖拽中抓取光标
        stopDrive(); // 用户交互打断正在进行的移动
        fxStopTilt(); // 暂停倾斜跟随（拖拽期间由挤压拉伸接管 fx 层）
        fxAnimRef.current.tgt = 0;
        // 惯性滑行中抓住：停下并落定当前位置，从这儿继续拖
        if (inertiaRef.current.active) {
            var last = stopInertia();
            setSliding(false);
            if (last) setCustomPos({ rx: last.cx / window.innerWidth, ry: last.cy / window.innerHeight });
        }
        setMenu(null); // 交互即关闭右键菜单
        e.currentTarget.setPointerCapture(e.pointerId);
        // 记录"鼠标点相对舞台中心的偏移"：拖动时保持该偏移，
        // 从人物任意位置抓起都不会瞬移到鼠标下
        var rootEl = rootRef.current;
        var offX = 0,
            offY = 0;
        if (rootEl) {
            var rr = rootEl.getBoundingClientRect();
            offX = e.clientX - (rr.left + rr.width / 2);
            offY = e.clientY - (rr.top + rr.height / 2);
        }
        dragRef.current = { active: true, dragging: false, sx: e.clientX, sy: e.clientY, offX, offY };
        dragSamplesRef.current = []; // 新一轮拖拽采样
    };
    // 移动：超过阈值才进入拖拽模式
    var handlePointerMove = (e) => {
        var d = dragRef.current;
        if (!d.active) return;
        var dx = e.clientX - d.sx;
        var dy = e.clientY - d.sy;
        if (!d.dragging) {
            // 还没超过阈值：仍是"点击候选"，不动
            if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
            // 进入拖拽：播放拖拽动画
            d.dragging = true;
            setDragging(true);
            playNext(DRAG, true);
        }
        // 拖拽挤压拉伸（fx 关闭/reduced-motion 时内部为空操作，直接清形变）
        if (fxCfgOn()) fxDragTransform(e.clientX, e.clientY);
        // 指针采样（惯性速度估算）：保留最近 8 个点
        var samples = dragSamplesRef.current;
        samples.push({ t: performance.now(), x: e.clientX, y: e.clientY });
        if (samples.length > 8) samples.splice(0, samples.length - 8);
        // 跟手：直接改 root 的 style（不触发 React 重渲染 → 60fps 平滑）。
        // 拖动中不做钳制——可自由拖出屏幕；舞台整体出屏即进入"完全隐藏"。
        var rootEl = rootRef.current;
        if (rootEl) {
            var W = window.innerWidth;
            var H = window.innerHeight;
            var nx = e.clientX - d.offX - halfW;
            var ny = e.clientY - d.offY - halfH;
            // 完全出屏判定：舞台整体移出视口（任一边缘）
            var edge = null;
            if (nx + size <= 0) edge = 'left';
            else if (nx >= W) edge = 'right';
            else if (ny + stageH <= 0) edge = 'top';
            else if (ny >= H) edge = 'bottom';
            if (edge) {
                // 进入/保持隐藏（记录隐藏边缘；隐藏中不可见，无需写位置）
                if (!hideRef.current.active || hideRef.current.edge !== edge) {
                    setHide({ active: true, edge });
                }
                setPeek(false);
            } else {
                // 回到屏内（哪怕只露出 1px）：取消隐藏，正常跟手
                if (hideRef.current.active) setHide({ active: false, edge: null });
                rootEl.style.left = nx + 'px';
                rootEl.style.top = ny + 'px';
                rootEl.style.right = 'auto';
                rootEl.style.bottom = 'auto';
                livePosRef.current = { left: nx, top: ny };
            }
        }
    };
    // 松手：真拖拽则停留 + 回待机（循环）；没拖过则等 click 事件。
    // 快速甩动（惯性）：估算松手速度，够快则进入动量滑行。
    var handlePointerUp = (e) => {
        var d = dragRef.current;
        var wasDragging = d.dragging;
        d.active = false;
        d.dragging = false;
        e.currentTarget.classList.remove('dragging'); // 结束抓取光标
        if (wasDragging) {
            // 抑制拖拽结束后的"幽灵点击"（浏览器在拖完也会发 click）
            justDraggedRef.current = true;
            setTimeout(() => {
                justDraggedRef.current = false;
            }, 100);
            setDragging(false);
            // 清除拖拽形变并播放落定回弹
            fxDragReset();
            fxSettle();
            // 停在松手处（以舞台中心为基准而非鼠标点——从角落抓起时
            // 松手也保持偏移，宠物不会跳回鼠标位置）；存相对窗口比例
            var rcx = e.clientX - d.offX;
            var rcy = e.clientY - d.offY;
            // 惯性判定：最近 ~120ms 采样估算速度（reduced-motion 用户关闭惯性）
            var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            // 传入松手时刻：若用户甩动后停住超过 120ms 再松手，旧采样不应触发惯性甩出。
            var v = estimateVelocity(dragSamplesRef.current, performance.now());
            // 隐藏中松手不进惯性：反弹会把屏外的宠物钳回屏幕（保持"拖出即藏"语义）
            if (!hideRef.current.active && v && v.speed > INERTIA_MIN_SPEED && !reduced) {
                setSliding(true);
                // 从蹲下变球段起播：滑行中旋转（倍速随速度衰减），
                // 物理停下时由运行时切到起立恢复段，播完回待机。
                playNext(FLING, true);
                startInertia(v.vx, v.vy, rcx, rcy);
                return;
            }
            setCustomPos({
                rx: rcx / window.innerWidth,
                ry: rcy / window.innerHeight,
            });
            // 若松手时处于完全隐藏（拖出屏幕后松开）：立即按指针位置评估召回露出，
            // 避免指针明明还在边缘、宠物却要等下一次 mousemove 才露出来
            if (hideRef.current.active) {
                setPeek(edgeZoneHit(e.clientX, e.clientY, hideRef.current.edge));
            }
            // 回待机并循环（拖完先安静地呼吸，点击后再进行为链）
            playNext(IDLE, false);
        }
        // 没拖过：交给 handleClick
    };

    // 点击回应（仅真点击触发，拖拽后的 click 被忽略）。
    // 点击可打断任何动画（含事件意图动作/自主链动作），提升响应速度；
    // 回应动画播完回待机缓冲，再进自主链。
    // 双击 → 特殊动作（蓝鲸现世）；单击按命中框上/中/下 1/3 分类回应（头/身/尾）。
    var handleClick = (e) => {
        var d = dragRef.current;
        if (d.active || d.dragging || justDraggedRef.current) return; // 拖拽中/刚拖完：忽略
        e.stopPropagation(); // 阻止冒泡到 window（选中态下的屏幕点击移动）
        stopDrive(); // 点击打断移动
        setMenu(null);
        // 双击窗口内再次点击 → 特殊动作，取消选中
        var now = Date.now();
        if (now - lastClickAtRef.current < DOUBLE_CLICK_MS) {
            lastClickAtRef.current = 0;
            setSelected(false);
            // 双击不另起弹跳：首次单击的 pop 尚在播放，鲸鱼现世自带冲击反馈
            playNext(DOUBLE_ANIM, true);
            return;
        }
        lastClickAtRef.current = now;
        fxPop(); // 单击弹跳反馈
        // 点击位置分类：上/中/下 1/3；同一区域有多个动作时随机回应
        var clicks = (cfgRef.current && cfgRef.current.pools && cfgRef.current.pools.clicks) || CLICKS;
        var anim = IDLE;
        if (clicks.length) {
            var rect = e.currentTarget.getBoundingClientRect();
            var frac = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5;
            var zi = clickZoneIndex(frac);
            var zoneClicks = clicks.filter((_, i) => i % 3 === zi);
            anim = pickFrom(zoneClicks.length ? zoneClicks : clicks) || IDLE; // 全悬空回落待机
        }
        playNext(anim, true);
        // 切换选中态：选中后点击屏幕即可让宠物走过去
        var next = !selected;
        setSelected(next);
        if (next) {
            // 选中：meter 开启时显示余额气泡，否则显示移动提示
            if (cfgRef.current && cfgRef.current.meter) showMeterBubble();
            else showBubble(tPet('selectHint'));
        }
    };

    // ============================================================================
    // 右键菜单—— 回家 / 刷新余额 / 打开设置 / 隐藏（近 2 分钟在本页出过完成/待确认气泡时多一项「回到完成的会话」）
    // ============================================================================
    var closeMenu = () => {
        setMenu(null);
    };
    var handleContextMenu = (e) => {
        if (dragRef.current.active || dragRef.current.dragging) return; // 拖拽中不弹
        e.preventDefault(); // 屏蔽浏览器默认菜单
        e.stopPropagation();
        // 钳制在视口内（菜单约 210×210：回家/刷新余额/设置/隐藏，近 2 分钟有提示时多一项）
        var x = Math.min(e.clientX, window.innerWidth - 210);
        var y = Math.min(e.clientY, window.innerHeight - 210);
        setMenu({ x: Math.max(x, 4), y: Math.max(y, 4) });
    };
    // 回家：回默认角落（清自定义位置），到家打个招呼
    var menuGoHome = () => {
        setMenu(null);
        stopDrive();
        stopInertia();
        setSliding(false);
        setSelected(false);
        // 取消"完全隐藏"（边缘召回态下回家）：否则 rootStyle 仍按隐藏定位，
        // 宠物回不了默认角落、招呼动画在屏外播放
        setHide({ active: false, edge: null });
        setPeek(false);
        setCustomPos(null); // rootStyle 走 data-corner 默认角落
        playNext(GREET_ANIM, true);
    };
    // 隐藏：优先写设置 visible=false（设置卡片可重新开启）；无设置通道时
    // 退化为"完全隐藏 + 屏幕边缘召回"（指针移到最近边缘唤回）
    var menuHide = () => {
        setMenu(null);
        var fallback = () => {
            var cx = currentCenterX(),
                cy = currentCenterY();
            var dl = cx,
                dr = window.innerWidth - cx,
                dt = cy,
                db = window.innerHeight - cy;
            var min = Math.min(dl, dr, dt, db);
            var edge = min === dl ? 'left' : min === dr ? 'right' : min === dt ? 'top' : 'bottom';
            stopDrive();
            stopInertia();
            setSliding(false);
            setHide({ active: true, edge: edge });
        };
        if (api && api.settings) {
            api.settings
                .update({ ns: 'whale-pet', patch: { visible: false } })
                .then(() => {
                    if (store) store.load();
                })
                .catch(fallback);
        } else {
            fallback();
        }
    };
    // 刷新余额：account → Remote；wallet → force；plan/未授权只更新状态。            // 刷新余额：account → Remote；wallet → force；plan/未授权只更新状态。
    var menuRefreshBalance = () => {
        setMenu(null);
        if (!currentModelRef.current.route) {
            showBubble(tPet('meterWaiting'));
            return;
        }
        if (!balanceEnabled()) {
            showBubble(tPet('balanceEnableHint'));
            return;
        }
        showBubble(tPet('balanceRefreshing'));
        refreshBalance({ force: true });
    };

    // 打开插件配置页的宿主导航（DOM 兜底细节在 plugin-nav.js）。
    var serviceOf = (name) => {
        if (typeof getHostService === 'function') {
            var service = getHostService(name);
            if (service) return service;
        }
        return name === 'layout' ? layout || null : null;
    };
    var pluginNavigator = createPluginNavigator({ getService: serviceOf, showBubble, tPet });
    var menuOpenSettings = () => {
        setMenu(null);
        pluginNavigator.openSettings();
    };

    return {
        handlePointerDown,
        handlePointerMove,
        handlePointerUp,
        handleClick,
        handleContextMenu,
        closeMenu,
        menuGoHome,
        menuHide,
        menuRefreshBalance,
        menuOpenSettings,
    };
}
