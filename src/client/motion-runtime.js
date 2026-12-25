/**
 * 位移运行时：当前位置换算、目标移动规划、动画时钟驱动的位移、松手惯性滑行。
 *
 * 从 WhalePet 整段抽出；rAF 与 refs 由组件注入，逻辑不变。位移跟随视频
 * currentTime，视频时钟停走时按当前进度收尾（见 startDrive）。
 */
export function useMotionRuntime(deps) {
    var {
        BOUNCE_MIN_SPEED,
        BOUNCE_RESTITUTION,
        BOUNCE_SQUASH_MIN,
        BOUNCE_TANGENTIAL,
        CLICK_MOVE_MIN_PX,
        FLING,
        FLING_START_SEC,
        FLING_STANDUP_SEC,
        FOLLOW_MIN_PX,
        FOLLOW_STOP_PX,
        GROUND_FRICTION_TAU,
        IDLE,
        INERTIA_STOP_SPEED,
        INERTIA_TAU,
        INTENT,
        MOVES,
        MOVE_FALLBACK_DURATION,
        MOVE_LEAD_SEC,
        MOVE_MARGIN,
        MOVE_MAX_PX,
        MOVE_MIN_PX,
        MOVE_TAIL_SEC,
        RUN_ANIM,
        RUN_DISTANCE_PX,
        TURN,
        WALK_ANIM,
        animRef,
        cfgRef,
        charCenterOffsetY,
        characterCollisionBounds,
        corner,
        customPosRef,
        facingRef,
        flingControlRef,
        flingSettledRef,
        flingSpinRate,
        fxBounce,
        fxCoast,
        fxRef,
        fxSettle,
        greetAfterMoveRef,
        halfH,
        halfW,
        hideRef,
        inertiaRef,
        intentRef,
        livePosRef,
        moveRef,
        moveTokenRef,
        pendingMoveRef,
        pickFrom,
        playNext,
        pointerRef,
        randomInt,
        rootRef,
        setCustomPos,
        setFacing,
        setHide,
        setPeek,
        setSelected,
        setSliding,
        size,
        react,
    } = deps;
    var { useRef, useEffect } = react;
    // 动画驱动移动时的最新位置（相对窗口比例）。用于：
    //   - currentCenterX/Y 在位移途中读取真实位置而不是旧 customPos；
    //   - stopDrive 被打断时把当前位置提交为 customPos，避免下次移动从旧位置起跳。
    var movePosRef = useRef(null);

    // ============================================================================
    // 移动系统 —— 动画提供姿态，代码驱动位置
    // ============================================================================
    // 当前位置（视口坐标）：
    // customPos 存"相对窗口比例"（rx = centerX/innerWidth），渲染/驱动时乘当前
    // 窗口尺寸 → resize 后宠物保持相对位置。
    var currentCenterX = () => {
        if (moveRef.current !== null && movePosRef.current) {
            return movePosRef.current.rx * window.innerWidth;
        }
        var cp = customPosRef.current;
        if (cp) return cp.rx * window.innerWidth;
        var rootEl = rootRef.current;
        if (rootEl) return rootEl.getBoundingClientRect().left + halfW;
        return window.innerWidth - 24 - halfW;
    };
    var currentCenterY = () => {
        if (moveRef.current !== null && movePosRef.current) {
            return movePosRef.current.ry * window.innerHeight;
        }
        var cp = customPosRef.current;
        if (cp) return cp.ry * window.innerHeight;
        var rootEl = rootRef.current;
        if (rootEl) return rootEl.getBoundingClientRect().top + halfH;
        return window.innerHeight - 20 - halfH;
    };

    /**
     * 尝试计划一次移动（朝当前 facing 方向）。
     * 只做两件事：检查空间是否够 + 记录计划；真正的位置驱动等移动动画
     * 就绪后由 play 的 onReady 触发。
     * @returns {boolean} true=移动已计划；false=空间不够（调用方回退随机动作）
     */
    var tryPlanMove = () => {
        if (moveRef.current !== null || pendingMoveRef.current) return true; // 已在移动/已计划
        if (hideRef.current.active) return false; // 完全隐藏中：不漫游（动画链继续，但位置不动）
        if (intentRef.current !== INTENT.IDLE) return false; // 事件意图激活中：不漫游（移动仅属自主链）
        var moves = (cfgRef.current && cfgRef.current.pools && cfgRef.current.pools.moves) || MOVES;
        if (!moves.length) return false; // 配置移动池为空：不漫游
        // 方向按"实际朝向"计算：若刚播完东张西望（animRef 仍为 TURN），
        // facing 即将翻转，方向取反——否则人物"脸朝新方向、却往旧方向走"
        var dir = (facingRef.current === 'right') !== (animRef.current === TURN) ? 1 : -1;
        var W = window.innerWidth;
        var cx = currentCenterX();
        var cy = currentCenterY();
        var distance = randomInt(MOVE_MIN_PX, MOVE_MAX_PX);
        var target = cx + dir * distance;
        // 播放前检查一次距离：目标点必须在屏幕安全边距内
        var leftBound = MOVE_MARGIN + halfW;
        var rightBound = W - MOVE_MARGIN - halfW;
        if (target < leftBound || target > rightBound) return false;
        // 记录计划（存比例而非绝对坐标，resize 后仍正确）；自主漫游为水平移动（targetY=startY）
        pendingMoveRef.current = {
            startX: cx / W,
            startY: cy / window.innerHeight,
            targetX: target / W,
            targetY: cy / window.innerHeight,
            dir,
        };
        // 移动动画一次性播放，播完 ended → handleEnded → 进动画链。
        // 注意：挑不出动画时必须回滚上面已写入的 pendingMoveRef，否则计划悬挂，
        // 后续 tryPlanMove 会在 `pendingMoveRef.current` 判定处直接 return true，
        // 而 behavior-chain 拿到 true 就什么都不播 —— 宠物永久停在最后一帧。
        var moveAnim = pickFrom(moves);
        if (!moveAnim) {
            pendingMoveRef.current = null; // 移动池全悬空：撤销计划，调用方回落随机动作
            return false;
        }
        // 计划与目标动画绑定：只有这个动画就绪才启动位移；加载失败或被其他
        // 动画抢占时必须回滚，不能让待机/转向动画驱动位移。
        pendingMoveRef.current.anim = moveAnim;
        playNext(moveAnim, true);
        return true;
    };

    /**
     * 启动"位置驱动"循环。只在移动动画真正加载完成并开始播放后调用
     * （在 play 的 onReady 里），保证人物姿态先出现在屏幕上、位置才开始动。
     *
     * 关键设计：位置跟随动画的播放时钟（video.currentTime）——
     *   开头 MOVE_LEAD_SEC(2s) 准备动作：位置不动
     *   中间窗口：位置按进度从起点走向终点
     *   结尾 MOVE_TAIL_SEC(2s) 收尾动作：位置已到终点
     * 这样踏步节奏和位移完全同步，不会"滑步"。
     */
    var startDrive = (el) => {
        var pm = pendingMoveRef.current;
        if (!pm || moveRef.current !== null) return; // 没有计划或已在移动
        pendingMoveRef.current = null;
        // 动画时长驱动节奏，取不到时兜底
        var duration = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : MOVE_FALLBACK_DURATION;
        // 真正移动的窗口 = 总时长 - 前后 2s（至少 0.1s 防除零）
        var travelWindow = Math.max(0.1, duration - MOVE_LEAD_SEC - MOVE_TAIL_SEC);
        var token = ++moveTokenRef.current;
        // 当前播放进度 → 相对窗口的位置比例（纯计算，收尾时复用）。
        var ratiosAt = (t) => {
            if (t <= MOVE_LEAD_SEC) return { rx: pm.startX, ry: pm.startY };
            if (t >= duration - MOVE_TAIL_SEC) return { rx: pm.targetX, ry: pm.targetY };
            var progress = (t - MOVE_LEAD_SEC) / travelWindow;
            return {
                rx: pm.startX + (pm.targetX - pm.startX) * progress,
                ry: pm.startY + (pm.targetY - pm.startY) * progress,
            };
        };
        var writePos = (pos) => {
            movePosRef.current = pos;
            var rootEl = rootRef.current;
            if (!rootEl) return;
            // 每帧用"当前窗口尺寸 × 比例"算实际坐标——resize 后自动跟随
            rootEl.style.left = pos.rx * window.innerWidth - halfW + 'px';
            rootEl.style.top = pos.ry * window.innerHeight - halfH + 'px';
            rootEl.style.right = 'auto';
            rootEl.style.bottom = 'auto';
        };
        var finishAt = (pos) => {
            moveRef.current = null;
            movePosRef.current = null;
            setCustomPos({ rx: pos.rx, ry: pos.ry });
        };
        // 视频时钟停走（意图抢占后旧 video 被 pause、或缓冲卡死）时，旧实现会
        // 永远读同一个 currentTime：rAF 空转、moveRef 永不清空，宠物卡在半路
        // 且再也不自主移动。约 0.35s 无进展就按当前进度收尾。
        var lastT = -1;
        var stalledFrames = 0;
        var step = () => {
            if (moveTokenRef.current !== token) return;
            var t = el.currentTime || 0; // 动画当前播放进度（秒）
            var pos = ratiosAt(t);
            writePos(pos);
            if (t >= duration - MOVE_TAIL_SEC) {
                // 到位：提交终点位置（相对窗口比例），让动画自然播完最后 2s 收尾
                // （一次性动画，ended 事件会带我们回行为链）
                finishAt({ rx: pm.targetX, ry: pm.targetY });
                return;
            }
            if (t === lastT) {
                stalledFrames += 1;
                // 缓冲卡死时 currentTime 不变但 paused 仍为 false，必须同样收尾
                if (stalledFrames >= 20) {
                    finishAt(pos);
                    return;
                }
            } else {
                stalledFrames = 0;
                lastT = t;
            }
            moveRef.current = requestAnimationFrame(step); // 继续下一帧
        };
        moveRef.current = requestAnimationFrame(step);
    };

    // 仅当指定动画就绪时才启动位移；计划对应的动画被抢占/换掉则回滚计划
    var startDriveFor = (el, anim) => {
        var pm = pendingMoveRef.current;
        if (!pm) return;
        if (pm.anim !== anim) {
            pendingMoveRef.current = null;
            return;
        }
        startDrive(el);
    };

    // 移动动画加载失败（ended 回调收到失败动画 id）时清掉对应计划
    var cancelPendingMoveFor = (anim) => {
        var pm = pendingMoveRef.current;
        if (pm && pm.anim === anim) pendingMoveRef.current = null;
    };

    // 停止移动（点击/拖拽打断时调用）：取消计划 + 使 rAF 失效 + 取消帧；
    // 若已开始位移，把当前视觉位置提交为 customPos，避免后续渲染/下一次移动回到旧位置。
    var stopDrive = () => {
        pendingMoveRef.current = null;
        moveTokenRef.current++;
        if (moveRef.current !== null) {
            cancelAnimationFrame(moveRef.current);
            moveRef.current = null;
            var pos = movePosRef.current;
            movePosRef.current = null;
            if (pos) setCustomPos({ rx: pos.rx, ry: pos.ry });
        } else {
            movePosRef.current = null;
        }
    };

    // ============================================================================
    // 拖拽惯性—— 快速甩动松手 → 动量滑行（指数阻尼 + 边界反弹）
    // ============================================================================
    // 位置由 rAF 直接写 inline style（sliding 状态让 rootStyle 不设 left/top，
    // 避免重渲染覆盖）；触到视口边界即反弹：法向速度反转并衰减（能量损耗），
    // 切向速度略损，贴地滑行另有额外摩擦；速度衰减到阈值停下，落定当前位置
    // （渲染时 clamp 保留可抓回可见条）。滑行中再按下即可抓住。
    var stopInertia = () => {
        var cur = inertiaRef.current;
        cur.token++;
        var had = cur.active;
        cur.active = false;
        if (cur.raf !== null) {
            cancelAnimationFrame(cur.raf);
            cur.raf = null;
        }
        return had ? { cx: cur.cx, cy: cur.cy } : null; // 返回最后位置供调用方落定
    };
    // 切换默认角落时，清除拖拽/漫游产生的内联坐标。否则 left/top 的
    // 优先级会高于 data-corner，表现为选项已保存但宠物仍停在原处。
    var lastCornerRef = useRef(corner);
    useEffect(() => {
        if (lastCornerRef.current === corner) return;
        lastCornerRef.current = corner;
        stopDrive();
        stopInertia();
        setSliding(false);
        setSelected(false);
        setHide({ active: false, edge: null });
        setPeek(false);
        setCustomPos(null);
        livePosRef.current = null;
        var rootEl = rootRef.current;
        if (rootEl) {
            rootEl.style.left = '';
            rootEl.style.top = '';
            rootEl.style.right = '';
            rootEl.style.bottom = '';
        }
    }, [corner]);
    var startInertia = (vx, vy, centerX, centerY) => {
        var cur = inertiaRef.current;
        if (flingSettledRef) flingSettledRef.current = false; // 新一次甩出开始
        cur.active = true;
        cur.cx = centerX;
        cur.cy = centerY;
        var token = ++cur.token;
        var prev = performance.now();
        // 滑行结束：清滑行形变、播落定回弹、记录当前位置（反弹后恒在屏内）
        var settle = () => {
            cur.raf = null;
            cur.active = false;
            setSliding(false);
            var el = fxRef.current;
            if (el) el.style.transform = '';
            fxSettle(); // 滑行落定回弹
            // 完整记录落定状态：即使变球视频尚未就绪（controller 为空），
            // 视频就绪后也能直接进入起立恢复段，而不是落定后重播完整变球。
            if (flingSettledRef) flingSettledRef.current = true;
            // 球停稳即切到起立/恢复段，让“旋转结束后起立”与物理停下同步。
            var ctrl = flingControlRef && flingControlRef.current;
            if (ctrl && typeof ctrl.standUp === 'function') ctrl.standUp();
            setCustomPos({ rx: cur.cx / window.innerWidth, ry: cur.cy / window.innerHeight });
            // 变球视频尚未播完时保持当前动画；由 ended 回调在自然结尾切回待机。
            if (animRef.current !== FLING) playNext(IDLE, false);
        };
        // 碰撞反弹：法向速度反转并衰减（能量损耗），切向速度略损；
        // 撞击足够快才播挤压动画（Q 弹反馈），慢速贴边直接吸收不抖
        var bounceX = () => {
            var v = Math.abs(vx);
            vx = v > BOUNCE_MIN_SPEED ? -vx * BOUNCE_RESTITUTION : 0;
            vy *= BOUNCE_TANGENTIAL;
            if (v > BOUNCE_SQUASH_MIN) fxBounce('x');
        };
        var bounceY = () => {
            var v = Math.abs(vy);
            vy = v > BOUNCE_MIN_SPEED ? -vy * BOUNCE_RESTITUTION : 0;
            vx *= BOUNCE_TANGENTIAL;
            if (v > BOUNCE_SQUASH_MIN) fxBounce('y');
        };
        var step = () => {
            if (cur.token !== token) return; // 已被新的惯性/抓取取代
            var now = performance.now();
            var dt = Math.min(Math.max(now - prev, 4), 40); // 钳制帧间隔（切后台不瞬移）
            prev = now;
            cur.cx += vx * dt;
            cur.cy += vy * dt;
            var decay = Math.exp(-dt / INERTIA_TAU); // 空气阻尼
            vx *= decay;
            vy *= decay;
            // 视口边界反弹：人物矩形保持在屏内；视频画布的透明留白不参与碰撞
            var W = window.innerWidth;
            var H = window.innerHeight;
            var bounds = characterCollisionBounds(W, H, size);
            var hitL = cur.cx < bounds.minX,
                hitR = cur.cx > bounds.maxX;
            if (bounds.minX <= bounds.maxX && hitL !== hitR) {
                cur.cx = hitL ? bounds.minX : bounds.maxX;
                bounceX();
            } else if (bounds.minX > bounds.maxX) {
                // 视口窄于人物（罕见）：让人物框居中，避免两侧连续反弹
                cur.cx = (bounds.minX + bounds.maxX) / 2;
            }
            var hitT = cur.cy < bounds.minY,
                hitB = cur.cy > bounds.maxY;
            if (bounds.minY <= bounds.maxY && hitT !== hitB) {
                cur.cy = hitT ? bounds.minY : bounds.maxY;
                bounceY();
            } else if (bounds.minY > bounds.maxY) {
                cur.cy = (bounds.minY + bounds.maxY) / 2;
            }
            // 人物脚底贴地时的额外摩擦（视频画布底边不算接地）
            if (cur.cy >= bounds.maxY - 0.5 && vx !== 0) vx *= Math.exp(-dt / GROUND_FRICTION_TAU);
            var left = cur.cx - halfW,
                top = cur.cy - halfH;
            var rootEl = rootRef.current;
            if (rootEl) {
                rootEl.style.left = left + 'px';
                rootEl.style.top = top + 'px';
                rootEl.style.right = 'auto';
                rootEl.style.bottom = 'auto';
                livePosRef.current = { left: left, top: top };
            }
            fxCoast(vx, vy); // 滑行沿速度方向轻微拉伸（fx 关闭时为空操作）
            // 变球阶段与节奏同步：成型后旋转倍速随物理速度衰减；若旋转段先播完，
            // 就按“旋转结束”落定并进入起立段（避免站着或旋转过头还继续滑）。
            var ctrl = flingControlRef && flingControlRef.current;
            if (ctrl) {
                var t = typeof ctrl.time === 'function' ? ctrl.time() : 0;
                if (t >= FLING_START_SEC) {
                    if (t >= FLING_STANDUP_SEC) {
                        settle();
                        return;
                    }
                    if (typeof ctrl.setRate === 'function') {
                        ctrl.setRate(flingSpinRate(Math.hypot(vx, vy)));
                    }
                }
            }
            if (Math.hypot(vx, vy) > INERTIA_STOP_SPEED) {
                cur.raf = requestAnimationFrame(step);
            } else {
                settle();
            }
        };
        cur.raf = requestAnimationFrame(step);
    };

    // ---- 目标移动：选中宠物后点击屏幕，宠物走路/跑步到目标点 ----
    // planWalkTo：通用目标移动规划（选中态点击 / 光标跟随共用）——
    // 钳制目标到安全边距、按方向设置朝向、按距离选走路/跑步姿态。
    // greet=true 时到达后打招呼（选中态点击）；目标太近返回 false。
    // moveTo 存 ref（每次渲染更新），window click 监听读最新闭包，
    // 避免闭包捕获过期渲染变量（size/halfW 等）。
    var planWalkTo = (targetX, targetY, greet) => {
        var W = window.innerWidth,
            H = window.innerHeight;
        var cx = currentCenterX(),
            cy = currentCenterY();
        // 目标点钳制到安全边距内（保留宠物一半宽度/高度在屏内）
        var tx = Math.min(Math.max(targetX, MOVE_MARGIN + halfW), W - MOVE_MARGIN - halfW);
        // Y 补偿：舞台中心定位会让人物中心停在点击点下方 charCenterOffsetY 处，
        // 故把目标舞台中心上移该偏移，使点击点对齐"人物中心"而非视频边框中心。
        var ty = Math.min(
            Math.max(targetY - charCenterOffsetY, MOVE_MARGIN + halfH),
            H - MOVE_MARGIN - halfH
        );
        var dx = tx - cx,
            dy = ty - cy;
        if (Math.hypot(dx, dy) < CLICK_MOVE_MIN_PX) return false; // 目标太近，忽略
        stopDrive(); // 打断当前移动/计划，重新规划
        setFacing(dx >= 0 ? 'right' : 'left'); // 朝目标方向
        var dist = Math.hypot(dx, dy);
        var moveAnim = dist > RUN_DISTANCE_PX ? RUN_ANIM : WALK_ANIM;
        pendingMoveRef.current = {
            startX: cx / W,
            startY: cy / H,
            targetX: tx / W,
            targetY: ty / H,
            dir: dx >= 0 ? 1 : -1,
            anim: moveAnim,
        };
        greetAfterMoveRef.current = greet; // 到达后是否打招呼
        playNext(moveAnim, true);
        return true;
    };
    var moveToRef = useRef(null);
    moveToRef.current = (clientX, clientY) => {
        if (hideRef.current.active) return; // 完全隐藏中不移动
        planWalkTo(clientX, clientY, true);
    };

    // ---- 光标跟随（鼠标跟随）：空闲时偶尔走向指针附近 ----
    // 目标点至少停在离光标 FOLLOW_STOP_PX 处（"距离阈值内停下"）；
    // 光标已在 FOLLOW_MIN_PX 内/指针未知/事件意图激活/隐藏中 → 不跟。
    var tryFollowPointer = () => {
        if (moveRef.current !== null || pendingMoveRef.current) return true; // 已在移动/已计划
        if (hideRef.current.active) return false;
        if (intentRef.current !== INTENT.IDLE) return false; // 移动仅属自主链
        var p = pointerRef.current;
        if (p.x < 0 && p.y < 0) return false; // 尚无指针位置
        var cx = currentCenterX(),
            cy = currentCenterY();
        var dx = p.x - cx,
            dy = p.y - cy;
        var dist = Math.hypot(dx, dy);
        if (dist < FOLLOW_MIN_PX) return false; // 光标已在附近：不跟
        var travel = Math.min(dist - FOLLOW_STOP_PX, MOVE_MAX_PX);
        if (travel < CLICK_MOVE_MIN_PX) return false;
        return planWalkTo(cx + (dx / dist) * travel, cy + (dy / dist) * travel, false);
    };

    return {
        currentCenterX,
        currentCenterY,
        tryPlanMove,
        startDrive,
        startDriveFor,
        cancelPendingMoveFor,
        stopDrive,
        startInertia,
        stopInertia,
        planWalkTo,
        tryFollowPointer,
        moveToRef,
    };
}
