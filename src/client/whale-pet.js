/**
 * WhalePet —— 桌宠本体（浏览器侧运行时）。
 *
 * 职责：
 * 1. 渲染双缓冲 <video>（或静态帧），切换动画交叉淡入；
 * 2. 行为链：待机 → 待机/转向/动作/移动，点击/拖拽可打断；
 * 3. 朝向、拖拽惯性、屏幕漫游、事件意图、余额/完成提示气泡。
 *
 * 全部外部依赖由 createWhalePet(deps) 注入：本文件不 import 播放器/设置/宿主适配，
 * 这样 index.js 可以只做装配，测试也可以按需替换任意一段。
 */
import { createPluginNavigator } from './plugin-nav.js';
import { useBalanceRuntime } from './balance-runtime.js';
import { useFxRuntime } from './fx-runtime.js';
import { useMotionRuntime } from './motion-runtime.js';
import { createPetMenu } from './pet-menu.js';
import { createPetBubbles } from './pet-bubbles.js';
import { createBehaviorChain } from './behavior-chain.js';
import { pauseVideoLayers, resumeVideoLayers } from './player.js';
import { useInteractions } from './interactions.js';
import {
    POSTER_URL,
    detectStaticFallback,
    pageVisible,
    pageFocused,
    prefersReducedMotion,
    edgeZoneHit,
    createEnv,
} from './env.js';
import {
    IDLE,
    TURN,
    TARGET_MOVE_ANIM,
    GREET_ANIM,
    DRAG,
    FLING,
    FLING_START_SEC,
    FLING_STANDUP_SEC,
    WALK_ANIM,
    RUN_ANIM,
    RUN_DISTANCE_PX,
    DOUBLE_ANIM,
    DOUBLE_CLICK_MS,
    MOVE_MIN_PX,
    MOVE_MAX_PX,
    MOVE_MARGIN,
    MOVE_LEAD_SEC,
    MOVE_TAIL_SEC,
    MOVE_FALLBACK_DURATION,
    CLICK_MOVE_MIN_PX,
    FOLLOW_CHANCE,
    FOLLOW_MIN_PX,
    FOLLOW_STOP_PX,
    INERTIA_MIN_SPEED,
    INERTIA_TAU,
    INERTIA_STOP_SPEED,
    BOUNCE_RESTITUTION,
    BOUNCE_TANGENTIAL,
    BOUNCE_MIN_SPEED,
    BOUNCE_SQUASH_MIN,
    GROUND_FRICTION_TAU,
    COAST_STRETCH_MAX,
    animFacingTransform,
    clickZoneIndex,
    estimateVelocity,
    characterCollisionBounds,
    flingSpinRate,
    randomInt,
} from './motion.js';

export function createWhalePet(deps) {
    var {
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
        HIT_BOX,
        INTENT,
        INTENT_ACTIONS,
        INTENT_CFG_KEY,
        MOVES,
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
        intentActionIsOnce,
        mergeWalletBalances,
        notifyDecision,
        parseSessionModelSelection,
        pickFrom,
        readAlertStore,
        sanitizeTurnStats,
        sendSystemNotification,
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
    } = deps;
    var { useState, useEffect, useRef, useCallback, useSyncExternalStore } = react;
    var { useDocumentVisible, useLeaderTab } = createEnv(react);
    var PetMenu = createPetMenu({ h });
    var { NotificationBubble, BalanceBubble } = createPetBubbles({ h });

    // ============================================================================
    // WhalePet 组件 —— 宠物本体
    // ============================================================================
    // 职责：
    // 1. 渲染"双缓冲"的一对 <video>，切换动画交叉淡入，永无空白帧
    // 2. 行为链：待机 →（每次播完按概率）→ 待机/转向/动作/移动；点击/拖拽可打断
    // 3. 朝向（facing）：right 时视频水平镜像
    //
    // config：来自 patch 配置（兜底）。api：connection 服务的 api 对象（事件感知；
    // 缺失时退化为纯自主链桌宠）。store：设置配置存储（null = 走代码默认）。
    // customStore：自定义动作存储（null = 不支持自定义动作）。
    // ============================================================================
    function WhalePet({
        config,
        api,
        store,
        locale,
        customStore,
        ruleRuntime,
        layout,
        getHostService,
        useSessions,
        uiWorkspace,
        openSession,
    }) {
        // ---- 设置配置：订阅配置存储，热生效 ----
        // cfg = 完整合并配置（默认值+用户值）；未加载成功前为 null（走代码默认）
        var [cfg, setCfg] = useState(store ? store.get() : null);
        useEffect(() => {
            if (!store) return;
            var un = store.subscribe((v) => {
                setCfg(v);
            });
            store.load();
            return un;
        }, [store]);
        // 资源层：加载自定义动作清单（animUrl 解析自定义 id 依赖此注册表）
        useEffect(() => {
            if (customStore) customStore.load();
        }, [customStore]);
        // 右键菜单：{ x, y } 视口坐标；null = 关闭。
        // 声明必须在其下方关闭 effect 之前：deps 数组在渲染期此处求值，
        // 若先用后声明（var 提升），deps 恒为 [undefined]，effect 永不重跑
        var [menu, setMenu] = useState(null);
        // 右键菜单：点击别处 / Esc / 缩放 / 失焦时关闭
        useEffect(() => {
            if (!menu) return;
            var onDown = (e) => {
                if (menuRef.current && menuRef.current.contains(e.target)) return;
                setMenu(null);
            };
            var onKey = (e) => {
                if (e.key === 'Escape') setMenu(null);
            };
            window.addEventListener('click', onDown);
            window.addEventListener('keydown', onKey);
            window.addEventListener('resize', closeMenu);
            window.addEventListener('blur', closeMenu);
            return () => {
                window.removeEventListener('click', onDown);
                window.removeEventListener('keydown', onKey);
                window.removeEventListener('resize', closeMenu);
                window.removeEventListener('blur', closeMenu);
            };
        }, [menu]);
        var cfgRef = useRef(cfg);
        cfgRef.current = cfg;
        // api 可能晚于组件挂载才就绪：用 ref 让长期闭包读到最新值
        var apiRef = useRef(api);
        apiRef.current = api;
        // 仲裁/感知参数引用（渲染时同步，effect 内动态读取 → 保存即生效不重建流）
        var arbOptsRef = useRef({ debounceMs: 500, lingerMs: 1500, errorHoldMs: 3000, ruleMeta: {} });
        var bNow = (cfg && cfg.behavior) || DEFAULT_CONFIG.behavior;
        // 任一事件开关打开就要在后台会话上保持 watch（完成提示的数据来源）
        var notifyCfgNow = (cfg && cfg.notify) || DEFAULT_NOTIFY;
        // 回合提示只有一个总开关：开着就要为后台运行会话开 follow
        var notifyActive = notifyCfgNow.enabled !== false;
        arbOptsRef.current.debounceMs = bNow.debounceMs;
        arbOptsRef.current.lingerMs = bNow.lingerMs;
        arbOptsRef.current.errorHoldMs = bNow.errorHoldMs;
        // 规则元数据：{ 'rule:<id>': rule }——渲染期重建，仲裁器/意图回调
        // 经引用动态读取（设置自动保存即热生效；与 arbOptsRef 同一就地更新模式）
        var rulesList = cfg && Array.isArray(cfg.rules) ? cfg.rules : [];
        var ruleMeta = {};
        for (var rmi = 0; rmi < rulesList.length; rmi++)
            ruleMeta[RULE_PREFIX + rulesList[rmi].id] = rulesList[rmi];
        var ruleMetaRef = useRef(ruleMeta);
        ruleMetaRef.current = ruleMeta;
        arbOptsRef.current.ruleMeta = ruleMeta;
        // 全局槽位标准属性会注入 useSessions；直接订阅当前会话，既用于
        // scope=current 过滤，也用于页面初次打开时预取该会话的模型余额。
        // 部分宿主不注入 useSessions；用稳定的空实现兜底，保证 hook 调用顺序恒定
        // （条件调用 hook 会让 React 在宿主版本切换时报 hook 顺序不一致）。
        var useSessionsSafe =
            typeof useSessions === 'function'
                ? useSessions
                : function () {
                      return undefined;
                  };
        var currentSession = useSessionsSafe((sessions) => sessions.current);
        var sessionSnapshot = useSyncExternalStore(
            api?.sessionList ? (listener) => api.sessionList.subscribe(listener) : emptySubscribe,
            api?.sessionList ? () => api.sessionList.getSnapshot() : emptySnapshot
        );
        if (sessionSnapshot) currentSession = sessionSnapshot.current;
        // Desktop 0.2.x 的 sessions.list 不再带 current，当前会话在 uiSession.current。
        // uiSession 服务可能晚于挂载就绪（api.uiSession 是惰性 getter）：轮询到它就绪后
        // 强制重渲染一次，让下面的 useSyncExternalStore 重新订阅，而不是整页缺失。
        var [uiTick, bumpUiTick] = useState(0);
        useEffect(() => {
            if (!api || api.uiSession) return undefined;
            var attempts = 0;
            var timer = setInterval(() => {
                attempts += 1;
                var ready = false;
                try {
                    ready = !!api.uiSession;
                } catch (e) {
                    ready = false;
                }
                if (ready || attempts > 60) {
                    clearInterval(timer);
                    if (ready) bumpUiTick((n) => n + 1);
                }
            }, 300);
            return () => clearInterval(timer);
        }, [api, uiTick]);
        var uiSessionSnapshot = useSyncExternalStore(
            api?.uiSession?.current
                ? (listener) => api.uiSession.current.subscribe(listener)
                : emptySubscribe,
            api?.uiSession?.current ? () => api.uiSession.current.getSnapshot() : emptySnapshot
        );
        if (!currentSession && uiSessionSnapshot) {
            currentSession = uiSessionSnapshot.key || uiSessionSnapshot.sessionId || undefined;
        }
        var currentSessionRef = useRef(null);
        currentSessionRef.current = currentSession;
        // 统计气泡文案翻译（bind 返回稳定引用，useCallback 闭包安全）
        var tPet = useTranslate(locale);
        // 当前 locale（气泡语言；通过 useTranslate 的订阅重渲染保持最新）
        var localeNowRef = useRef(detectLocale());
        localeNowRef.current = detectLocale();
        if (locale && typeof locale.getSnapshot === 'function') {
            var snap = null;
            try {
                snap = locale.getSnapshot();
            } catch (e) {
                snap = null;
            }
            if (snap && snap.active) localeNowRef.current = snap.active;
        }

        // ---- 显示参数（设置配置优先，patch 配置兜底，最后代码默认） ----
        // cfg 未加载完成前回落到 patch 配置；只接受合法类型，避免宿主把回退配置
        // 包装成对象时把 stage 尺寸/角落渲染成 "[object Object]"。
        var fallbackSize = config && typeof config.size === 'number' ? config.size : 462;
        var fallbackCorner = config && typeof config.position === 'string' ? config.position : 'bottom-right';
        var size = cfg && typeof cfg.size === 'number' ? cfg.size : fallbackSize; // 舞台宽度（px），高 = 宽×9/16 ≈ 260
        var corner = cfg && typeof cfg.position === 'string' ? cfg.position : fallbackCorner; // 默认角落
        var halfW = size / 2;
        var halfH = (size * 9) / 16 / 2;
        var stageH = (size * 9) / 16;
        // 人物视觉中心（像素加权重心）相对根容器左上角的 Y 偏移：
        // 落地对齐（脚底 FEET_Y 对齐底边）+ 人物重心在画布中偏下。
        // 注意不能用 HIT_BOX 的 bbox 几何中心（≈192.5）——那是框的几何中点；
        // 人物像素分布不均匀（头部像素少、身体/裙摆像素多），实测重心 y≈206~209。
        var charCenterY = ((CANVAS_H - FEET_Y + 209) / CANVAS_H) * stageH;
        // 人物中心相对"舞台几何中心"(halfH) 的 Y 偏移——点击移动时目标点需补偿，
        // 让点击点对齐"人物中心"而非舞台（视频边框）中心。
        var charCenterOffsetY = charCenterY - halfH;

        // ---- 停靠/召回的"可抓取可见条"（px，随 size 缩放） ----
        // 停靠（部分出屏）与召回（完全隐藏后沿边缘露出）都保留一条可见区域，
        // 且必须与命中框重叠，否则宠物露出来也点不到、无法拖回。
        // 命中框按画布比例定位（x:200~440、y:50~335），随 size 增大外移，
        // 可见条必须同样缩放：固定 200px 在 size≥640 时命中框整体在屏外。
        //   - 横向：x0/CANVAS_W*size + 55px 重叠余量（默认 462 → ≈200px，与旧值一致）
        //   - 纵向：y0/CANVAS_H*stageH + 54px 重叠余量（默认 462 → ≈90px）
        var keepVisibleX = (HIT_BOX.x0 / CANVAS_W) * size + 55;
        var keepVisibleY = (HIT_BOX.y0 / CANVAS_H) * stageH + 54;
        // 把舞台左/上边缘钳制到"至少保留可见条在屏内"的范围：
        //   left ∈ [keepVisibleX - size, innerWidth - keepVisibleX]
        //   top  ∈ [keepVisibleY - stageH, innerHeight - keepVisibleY]
        var clampLeft = (v) => Math.min(Math.max(v, keepVisibleX - size), window.innerWidth - keepVisibleX);
        var clampTop = (v) => Math.min(Math.max(v, keepVisibleY - stageH), window.innerHeight - keepVisibleY);

        // ---- React 状态 ----
        // playing 单一对象：anim=动画名、once=是否一次性、seq=播放序号。
        // seq 每次切换 +1：即使连续选中同一动画，对象变化也能强制重播。
        var [playing, setPlaying] = useState({ anim: IDLE, once: true, seq: 0 });
        // 长期闭包（事件订阅/行为链）读取最新动画，避免持有过期 playing
        var playingRef = useRef(playing);
        playingRef.current = playing;
        // 文字气泡：{ text, seq }；seq 用于同文案重复触发时强制重建动画
        var [bubble, setBubble] = useState(null);
        var [balanceBubble, setBalanceBubble] = useState(null);
        var [balancePanelOpen, setBalancePanelOpen] = useState(false);
        // 仅用于"临时气泡"悬停暂停自动消失。余额气泡自己也有悬停态，但两者
        // 不能共用一个布尔：余额气泡被临时气泡替换时不会触发 mouseleave，
        // 会把 paused 永久留在 true（点"刷新余额"后一直停在刷新文案）。
        var [bubbleHovered, setBubbleHovered] = useState(false);
        // 键盘 focus 也要暂停自动消失（气泡可 tab 聚焦，焦点在气泡上时不应消失）
        var [bubbleFocused, setBubbleFocused] = useState(false);
        // 最近一次完成/待确认提示：右键菜单提供「回到该会话」的可靠入口
        var lastNotifyRef = useRef(null);
        // 待确认通知去重：宿主可能同时投递别名帧与状态帧，同会话 15s 内只提示一次
        var waitingNotifyRef = useRef(new Map());
        var [facing, setFacing] = useState('left'); // 朝向：left | right
        var [dragging, setDragging] = useState(false); // 是否正在拖拽
        // 选中态（左键单击宠物进入"目标移动"模式：再点屏幕让宠物走过去）
        var [selected, setSelected] = useState(false);
        // 自定义位置（拖拽/移动后停留的视口比例坐标）；null = 回默认角落
        var [customPos, setCustomPos] = useState(null);
        // 惯性滑行中：位置由 rAF 直接写 inline style，rootStyle 回填 livePosRef
        var [sliding, setSliding] = useState(false);
        // 首帧海报是否仍在显示：视频真正开始播放（onPlaying）就撤掉，
        // 并用 1.5s 兜底。海报是静态帧，若与动画错位会看起来像"两只宠物"。
        var [posterOn, setPosterOn] = useState(true);
        var hidePoster = useCallback(() => setPosterOn(false), []);
        useEffect(() => {
            var timer = setTimeout(hidePoster, 1500);
            return () => clearTimeout(timer);
        }, [hidePoster]);
        // 标签页主从：非主标签不渲染宠物（避免多只 + 事件订阅翻倍）
        var isLeader = useLeaderTab();
        // 设置/插件配置页在场：跨 React root 的共享 store（配置卡片挂载时置位）。
        // 收起整个桌宠层（舞台 + 通知栈），避免 fixed 覆盖层挡住配置页控件。
        var settingsPanelVisible = useSettingsPanelOpen();
        var settingsPanelRef = useRef(settingsPanelVisible);
        settingsPanelRef.current = settingsPanelVisible;
        // 静态帧降级：只在 Safari / iOS WebKit 上为 true（一次判定，运行期不变）
        var staticMode = useState(detectStaticFallback)[0];
        // 页面可见性：后台标签页暂停视频与余额轮询
        var docVisible = useDocumentVisible();

        // ---- 完全隐藏状态 ----
        // hide：{ active, edge }——宠物被整体拖出屏幕后进入隐藏；edge 记录隐藏边缘
        // peek：隐藏时指针靠近所在边缘 → 露出可见条（召回），便于抓回
        var [hide, setHide] = useState({ active: false, edge: null });
        var [peek, setPeek] = useState(false);
        // peek 为 true 时指针沿边缘移动，setPeek(true) 不会触发重渲染；用递增计数
        // 强制刷新，让召回露出条跟随指针（rootStyle 读取 pointerRef 的坐标）。
        var [, tickPeek] = useState(0);
        var hideRef = useRef(hide);
        hideRef.current = hide;
        var pointerRef = useRef({ x: -1, y: -1 }); // 最近一次指针位置（召回露出时跟随）

        // ---- DOM 引用 ----
        var rootRef = useRef(null); // 根容器（fixed 定位）
        var stageRef = useRef(null); // 内部舞台（落地对齐）
        var fxRef = useRef(null); // 动效层（JS transform：倾斜跟随/拖拽形变）
        var breatheRef = useRef(null); // CSS 动画层（呼吸/弹跳/落定）
        var videoARef = useRef(null); // 视频 A
        var videoBRef = useRef(null); // 视频 B
        // 变球视频阶段控制器（player 在前景变球视频就绪时写入，惯性运行时读取）：
        // 读取播放进度、按物理速度调整旋转倍速、落定时跳到起立恢复段。
        var flingControlRef = useRef(null);
        // 惯性是否已落定：若变球视频加载晚于物理落定，就绪后直接起立恢复，
        // 避免停稳后原地重播从蹲下变球到旋转的完整动作。
        var flingSettledRef = useRef(false);

        // ---- 交互/异步读取用的 ref 镜像 ----
        var animRef = useRef(playing.anim);
        animRef.current = playing.anim;
        var facingRef = useRef(facing);
        facingRef.current = facing;
        // 悬停注视：facing 一变就同步所有视频层镜像。双缓冲交叉淡入的 180ms 内
        // 前后两层都可能可见；只翻前台会让旧朝向残留在淡出层，看起来闪一下。
        useEffect(() => {
            var stage = stageRef.current;
            if (!stage || !stage.querySelectorAll) return;
            var videos = stage.querySelectorAll('.wp-video');
            for (var i = 0; i < videos.length; i += 1) {
                var el = videos[i];
                var anim = (el.dataset && el.dataset.anim) || animRef.current;
                el.style.transform = animFacingTransform(anim, facing);
            }
        }, [facing]);
        var customPosRef = useRef(customPos);
        customPosRef.current = customPos;
        var dragRef = useRef({ active: false, dragging: false, sx: 0, sy: 0, offX: 0, offY: 0 });
        var justDraggedRef = useRef(false); // 刚拖完（抑制拖拽后的"幽灵点击"）
        // ---- 交互增强 ref ----
        var lastClickAtRef = useRef(0); // 上次宠物点击时间（双击判定）
        var dragSamplesRef = useRef([]); // 拖拽指针采样（惯性速度估算）
        var menuRef = useRef(null); // 右键菜单 DOM
        // 拖拽/惯性期间的最新指令式位置（px）。rootStyle 在 dragging/sliding
        // 期间回填此值：若返回 {}，React 会清掉上一次 style prop 里的
        // left/top，宠物闪回 data-corner 默认角落（拖拽起点瞬移）
        var livePosRef = useRef(null);

        // ---- 移动引擎 ref ----
        var moveRef = useRef(null); // 移动中的 rAF id
        var moveTokenRef = useRef(0); // 移动令牌：每次取消 +1 使旧回调失效
        var pendingMoveRef = useRef(null); // 计划中的移动 {startX,startY,targetX,targetY,dir,anim}（比例制）
        var greetAfterMoveRef = useRef(false); // 点击目标移动到达后打招呼标记
        // 惯性滑行：{token, raf, active, cx, cy}——cx/cy 为舞台中心当前位置
        var inertiaRef = useRef({ token: 0, raf: null, active: false, cx: 0, cy: 0 });

        // ---- 意图系统 ref ----
        var intentRef = useRef(INTENT.IDLE); // 仲裁器当前意图（异步回调读取）
        var intentActionsRef = useRef([]); // 当前意图的动作池
        var intentActionRef = useRef(null); // 当前事件意图的一次性动作 { intent, anim, completed }
        // ---- 播放辅助：切到指定动画（seq 自增保证重播） ----
        var playNext = useCallback((anim, once) => {
            setPlaying((p) => ({ anim, once, seq: p.seq + 1 }));
        }, []);
        // 气泡辅助：显示一句文案（seq 变化强制重建动画；关闭时忽略）
        var showBubble = useCallback((text) => {
            var c = cfgRef.current;
            if (!text || (c && c.bubbles === false)) return;
            setBubble({ text: text, seq: Date.now(), sticky: false });
        }, []);
        // 提示气泡：带上会话 id 后变成可点击（点一下切回该会话）；waiting 用 sticky
        var showNotifyBubble = useCallback((text, sessionId, sticky) => {
            var c = cfgRef.current;
            if (!text || (c && c.bubbles === false)) return;
            setBubble({
                text: text,
                seq: Date.now(),
                sticky: !!sticky,
                ttl: sticky ? 0 : 8000,
                sessionId: sessionId || null,
            });
        }, []);
        // 余额气泡只展示服务商官方接口返回的金额，不进行本地费用估算。
        // 金额保持字符串形式，避免浮点转换造成精度损失。
        var currentModelRef = useRef({ route: null, model: null });
        var meterBalanceRef = useRef({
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
        });
        // 余额提醒状态：localStorage 只存 below/at，不存金额；仅 leader 写。
        var balanceStorageRef = useRef(null);
        if (!balanceStorageRef.current) {
            try {
                balanceStorageRef.current = typeof window !== 'undefined' ? window.localStorage : null;
            } catch (e) {
                balanceStorageRef.current = null;
            }
        }
        var balanceAlertRef = useRef(null);
        if (!balanceAlertRef.current) {
            balanceAlertRef.current = readAlertStore(balanceStorageRef.current);
        }
        // leader 接替时从 localStorage 重新读取提醒状态，避免用过期内存状态重复提醒。
        useEffect(() => {
            if (!isLeader) return;
            balanceAlertRef.current = readAlertStore(balanceStorageRef.current);
            var onStorage = (e) => {
                if (e && e.key && e.key !== BALANCE_ALERT_STORAGE_KEY) return;
                balanceAlertRef.current = readAlertStore(balanceStorageRef.current);
            };
            window.addEventListener('storage', onStorage);
            return () => window.removeEventListener('storage', onStorage);
        }, [isLeader]);
        var turnBalanceTimerRef = useRef(null);
        // ---- 每会话回合统计 ----
        // { turn, startedAt, endedAt, steps, usage, last }，按 sessionId 分开记。
        // 多会话（scope=any / 完成提示）并行回合必须各记各的，否则数字互相污染。
        // 未结束回合会写入 localStorage：插件热更新/页面刷新会重建内存统计，
        // 恢复后接着累计（否则完成提示只统计到重载之后的事件，用量会明显偏小）。
        var TURN_STATS_KEY = 'dsh-whale-pet.turnStats.v1';
        var turnStatsStorage = () => {
            try {
                return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
            } catch (e) {
                return null;
            }
        };
        var turnStatsKeyOf = (sessionId) => TURN_STATS_KEY + ':' + String(sessionId || '');
        var saveTurnStats = (sessionId, st) => {
            var storage = turnStatsStorage();
            if (!storage || !sessionId || !st) return;
            try {
                storage.setItem(
                    turnStatsKeyOf(sessionId),
                    JSON.stringify({
                        v: 1,
                        turn: st.turn || 0,
                        startedAt: st.startedAt || 0,
                        endedAt: st.endedAt || 0,
                        steps: st.steps || 0,
                        usage: st.usage || emptyUsage(),
                    })
                );
            } catch (e) {
                /* 隐私模式/配额满：统计仅保留在内存，不影响其他功能 */
            }
        };
        var clearTurnStats = (sessionId) => {
            var storage = turnStatsStorage();
            if (!storage || !sessionId) return;
            try {
                storage.removeItem(turnStatsKeyOf(sessionId));
            } catch (e) {
                /* 隐私模式/配额满：忽略 */
            }
        };
        var restoreTurnStats = (sessionId) => {
            var storage = turnStatsStorage();
            if (!storage || !sessionId) return null;
            try {
                var restored = sanitizeTurnStats(
                    JSON.parse(storage.getItem(turnStatsKeyOf(sessionId)) || 'null')
                );
                return restored ? { ...restored, endedAt: 0, last: null } : null;
            } catch (e) {
                return null;
            }
        };
        var resetTurnStats = (st, turn, at) => {
            st.turn = Math.max(0, Math.round(Number(turn) || 0));
            st.startedAt = Number(at) || Date.now();
            st.endedAt = 0;
            st.steps = 0;
            st.usage = emptyUsage();
            st.last = null;
        };
        // 清理历史遗留的未结束回合记录（旧版本 endedAt>0 的记录、损坏数据、
        // 超过 24h 的崩溃残留），避免 localStorage 键无限增长/误恢复。
        var pruneTurnStats = () => {
            var storage = turnStatsStorage();
            if (!storage || typeof storage.key !== 'function') return;
            try {
                var stale = [];
                for (var i = 0; i < storage.length; i += 1) {
                    var key = storage.key(i);
                    if (!key || key.indexOf(TURN_STATS_KEY + ':') !== 0) continue;
                    var restored = sanitizeTurnStats(JSON.parse(storage.getItem(key) || 'null'));
                    if (!restored || (restored.startedAt && Date.now() - restored.startedAt > 86400000))
                        stale.push(key);
                }
                stale.forEach((key) => storage.removeItem(key));
            } catch (e) {
                /* 隐私模式/损坏数据：忽略 */
            }
        };
        var turnStatsBySession = useRef(new Map());
        var statsOf = (sessionId) => {
            var map = turnStatsBySession.current;
            var key = sessionId || '';
            var st = map.get(key);
            if (!st) {
                st = restoreTurnStats(key);
                if (!st) {
                    st = { turn: 0, startedAt: 0, endedAt: 0, steps: 0, usage: emptyUsage(), last: null };
                }
                map.set(key, st);
                if (map.size > 20) map.delete(map.keys().next().value); // LRU 粗淘汰
            }
            return st;
        };

        useEffect(() => {
            pruneTurnStats();
        }, []);
        // ---- 回合完成提示 ----
        // 通道：系统通知 / 提示音 / 页内气泡；标题 `●` 为兜底（见 notify.js）。
        var notifierRef = useRef(null);
        if (!notifierRef.current) notifierRef.current = createSystemNotifier();
        var notifySoundRef = useRef(null);
        if (!notifySoundRef.current) notifySoundRef.current = createNotifierSound();
        var [, setNotifyPermTick] = useState(0); // 权限可能在别处变更：回前台时强制重渲染
        var tPetRef = useRef(tPet);
        tPetRef.current = tPet;
        var notifyTitleRef = useRef({ base: '', count: 0 });
        // 会话标题：从会话列表快照取（displayTitle 是官方的展示名）
        var sessionTitleOf = (sessionId) => {
            if (!sessionId) return '';
            try {
                var list =
                    api && api.sessionList && api.sessionList.getSnapshot
                        ? api.sessionList.getSnapshot()
                        : null;
                var row = list && list.byId ? list.byId[sessionId] : null;
                if (row) return row.displayTitle || row.title || '';
            } catch (e) {
                /* 列表未就绪：标题留空 */
            }
            return '';
        };
        var openNotifySession = useCallback(
            (sessionId) => {
                if (!sessionId) return;
                if (typeof openSession === 'function') {
                    try {
                        if (openSession(sessionId) === 'ok') return;
                    } catch (e) {
                        /* 回落到 uiWorkspace */
                    }
                }
                try {
                    var ws = uiWorkspace;
                    if (ws && typeof ws.openSession === 'function') ws.openSession(sessionId);
                } catch (e) {
                    /* 无可用导航服务：静默 */
                }
            },
            [uiWorkspace, openSession]
        );
        var bumpNotifyTitle = useCallback(() => {
            if (!isLeader) return;
            var ref = notifyTitleRef.current;
            if (!ref.base) {
                try {
                    ref.base = document.title;
                } catch (e) {
                    return;
                }
            }
            ref.count += 1;
            try {
                document.title = titleMark(ref.count) + ' ' + ref.base;
            } catch (e) {
                /* 无 document（SSR）：忽略 */
            }
        }, [isLeader]);
        var resetNotifyTitle = useCallback(() => {
            var ref = notifyTitleRef.current;
            if (!ref.base) return;
            try {
                if (document.title.indexOf('●') === 0) document.title = ref.base;
            } catch (e) {
                /* 忽略 */
            }
            ref.base = '';
            ref.count = 0;
        }, []);
        // 一条回合事件 → 判定通道并派发。所有输入显式取当前值（ref），
        // 因此可以在感知层 effect 的长期闭包里安全调用。
        var enqueueNotify = useCallback(
            (entry) => {
                if (!entry || NOTIFY_KINDS.indexOf(entry.kind) === -1) return;
                // 双保险：子代理（subagent）会话的任何提示都不弹（感知层已过滤）。
                // 用 ref 读当前 api，避免 useCallback 闭包拿到旧值。
                try {
                    var apiNow = apiRef.current;
                    if (
                        entry.sessionId &&
                        apiNow &&
                        typeof apiNow.isSubagentSession === 'function' &&
                        apiNow.isSubagentSession(entry.sessionId)
                    )
                        return;
                } catch (e) {
                    /* 判定失败按普通会话处理 */
                }
                if (entry.kind === 'waiting' && entry.sessionId) {
                    var lastWait = waitingNotifyRef.current.get(entry.sessionId);
                    if (lastWait !== undefined && Date.now() - lastWait < 15000) return;
                    waitingNotifyRef.current.set(entry.sessionId, Date.now());
                }
                var cfgNow = cfgRef.current || DEFAULT_CONFIG;
                // 只有桌宠舞台实际渲染时页内气泡才可见；visible=false 或设置页在场时
                // 降级为系统通知/提示音，不能让通知静默淹没在未渲染的组件里。
                var bubbleAvailable =
                    pageVisible() && pageFocused() && cfgNow.visible !== false && !settingsPanelRef.current;
                var decision = notifyDecision({
                    kind: entry.kind,
                    notify: cfgNow.notify || DEFAULT_NOTIFY,
                    visible: bubbleAvailable,
                    focused: pageFocused(),
                    sessionId: entry.sessionId,
                    currentSessionId: currentSessionRef.current,
                    secure: notifierRef.current.secureContext(),
                    supported: notifierRef.current.supported(),
                    permission: notifierRef.current.permission(),
                });
                if (decision.channel === 'none') return;
                // 气泡开关关闭时，页内通道降级为「系统通知 → 提示音 + 标题」：
                // notify.js 的通道判定只看页面可见性，不知道 bubbles 配置，
                // 旧实现会在用户关掉气泡后让当前会话的完成提示彻底静默。
                if (decision.channel === 'bubble' && cfgNow.bubbles === false) {
                    var systemReady =
                        notifierRef.current.secureContext() &&
                        notifierRef.current.supported() &&
                        notifierRef.current.permission() === 'granted';
                    decision = systemReady
                        ? { channel: 'system', title: false }
                        : { channel: 'sound', title: true };
                }
                var text = formatNotifyText(entry, tPetRef.current);
                var sessionName = sessionTitleOf(entry.sessionId);
                var chime = () => {
                    notifySoundRef.current.prime();
                    notifySoundRef.current.play();
                };
                // 页面不可见：系统通知是主通道；发不出去（限流/构造失败/未授权/权限竞态）
                // 才降级一次为「提示音 + 标题圆点」，避免同一条提示响两声。
                if (decision.channel === 'system') {
                    sendSystemNotification(
                        notifierRef.current,
                        {
                            title: sessionName ? text.title + ' · ' + sessionName : text.title,
                            body: text.body,
                            icon: '/whale-pet/poster/icon.png',
                            // Windows toast Tag 上限 16 字符；tag 里带会话短哈希，
                            // 不同会话同 seq 时也不会互相替换/限流丢弃（见 systemTagFor）。
                            tag: systemTagFor(entry),
                            requireInteraction: entry.kind === 'waiting',
                            onClick: () => {
                                // Electron 不保证置顶，尽力而为；浏览器会自己聚焦标签
                                try {
                                    window.focus();
                                } catch (e) {
                                    /* 忽略 */
                                }
                                openNotifySession(entry.sessionId);
                            },
                        },
                        // 发送失败（同步返回 false / 异步 onerror）：补提示音 + 标题圆点；
                        // 系统通知本身成功时不再播放 WebAudio 提示音（平台会响）。
                        () => {
                            chime();
                            bumpNotifyTitle();
                        }
                    );
                    return;
                }
                if (decision.channel === 'sound') {
                    chime();
                    if (decision.title) bumpNotifyTitle();
                    return;
                }
                // 页内通道：桌宠上方气泡，与桌宠联动；带会话名，点一下切回该会话
                var label = text.title;
                if (sessionName && entry.sessionId !== currentSessionRef.current)
                    label += ' · ' + sessionName;
                var msg = text.body ? label + ' · ' + text.body : label;
                lastNotifyRef.current = {
                    sessionId: entry.sessionId || null,
                    name: sessionName || '',
                    at: Date.now(),
                };
                if (entry.sessionId) msg += ' · ' + tPetRef.current('notifyBubbleHint');
                // 当前会话的「完成」只出气泡不响；其它情况（失败/待确认/其它会话）补一声
                if (entry.kind !== 'done' || entry.sessionId !== currentSessionRef.current) chime();
                showNotifyBubble(msg, entry.sessionId, entry.kind === 'waiting');
                if (
                    !dragRef.current.active &&
                    !hideRef.current.active &&
                    animRef.current !== FLING &&
                    !(inertiaRef.current && inertiaRef.current.active)
                ) {
                    playNext(
                        entry.kind === 'error'
                            ? 'jump_scare'
                            : entry.kind === 'waiting'
                              ? 'looking_around'
                              : 'cheerful_wave',
                        true
                    );
                }
            },
            [showNotifyBubble, bumpNotifyTitle, openNotifySession, playNext]
        );
        // 用户第一次指针操作时创建/恢复 AudioContext（浏览器自动播放限制）
        useEffect(() => {
            if (typeof window === 'undefined') return;
            var prime = () => {
                if (notifySoundRef.current) notifySoundRef.current.prime();
            };
            window.addEventListener('pointerdown', prime, { once: true, passive: true });
            return () => window.removeEventListener('pointerdown', prime);
        }, []);
        // 回到前台：把排队卡片补显 + 还原标题；权限可能在别处被改动，重读一次
        useEffect(() => {
            if (!isLeader || typeof document === 'undefined') return;
            var sync = () => {
                if (pageVisible() && pageFocused()) {
                    resetNotifyTitle();
                    setNotifyPermTick((n) => n + 1);
                }
            };
            document.addEventListener('visibilitychange', sync);
            window.addEventListener('focus', sync);
            window.addEventListener('blur', sync);
            return () => {
                document.removeEventListener('visibilitychange', sync);
                window.removeEventListener('focus', sync);
                window.removeEventListener('blur', sync);
            };
        }, [isLeader, resetNotifyTitle]);
        // ---- 余额运行时（来源判定/拉取/提醒/模型采纳）在 balance-runtime.js ----
        var balanceRuntime = useBalanceRuntime({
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
        });
        var {
            balanceEnabled,
            showMeterBubble,
            refreshBalance,
            scheduleTurnBalanceRefresh,
            adoptModel,
            resolveSessionModel,
        } = balanceRuntime;

        // ---- 一次性动画播完的回调（endedRef 由 useVideoLayer 在 play 时读取） ----
        var endedRef = useRef(null);
        endedRef.current = (failedAnim) => {
            if (dragRef.current.active) return; // 拖拽中：不打断
            // 加载失败时 player 会带上失败动画 id；正常播完则读当前动画
            var cur = failedAnim || animRef.current;
            if (cur === TURN) {
                // 东张西望播完 → 翻转朝向
                setFacing((f) => (f === 'left' ? 'right' : 'left'));
            }
            // 用户打断触发的动画（点击回应/拖拽）播完 → 先回待机缓冲
            var clicks = (cfgRef.current && cfgRef.current.pools && cfgRef.current.pools.clicks) || CLICKS;
            if (cur === DRAG || cur === FLING || clicks.indexOf(cur) !== -1) {
                playNext(IDLE, true);
                return;
            }
            // 移动动画播完：点击目标移动 → 打招呼并取消选中；自主漫游 → 进行为链
            if (MOVES.indexOf(cur) !== -1 || cur === TARGET_MOVE_ANIM) {
                // 移动动画加载失败：先回滚绑定在该动画上的位移计划，否则后续
                // tryPlanMove 会误以为仍在计划中（停摆）或由别的动画驱动位移
                cancelPendingMoveFor(cur);
                if (greetAfterMoveRef.current) {
                    greetAfterMoveRef.current = false;
                    setSelected(false); // 到达后取消选中
                    playNext(GREET_ANIM, true); // 打招呼
                    return;
                }
                pickNext();
                return;
            }
            // 每次事件意图只完整播放一个动作；行为仍持续时转入自主链，
            // 后续新事件产生新意图后再切换，不重复当前映射动作。
            var intentAction = intentActionRef.current;
            if (intentAction && !intentAction.completed && intentAction.anim === cur) {
                intentAction.completed = true;
                pickNext();
                return;
            }
            // 自主链动画播完 → 按概率选下一个
            pickNext();
        };

        // ---- 双缓冲层（Safari/iOS 上换成静态帧层，签名一致）----
        var videoPlay = useVideoLayer(videoARef, videoBRef, endedRef, flingControlRef, flingSettledRef);
        var staticLayer = useStaticLayer(endedRef, () => !!pendingMoveRef.current);
        var play = staticMode ? staticLayer.play : videoPlay;
        var staticAnim = staticLayer.anim;

        // ---- 状态驱动播放：playing 一变就切换视频 ----
        useEffect(() => {
            play(playing.anim, playing.once, (el) => {
                // 按当前朝向设置新视频镜像（inline transform，不依赖全局 CSS）：
                // 旧视频保持自己的 transform 淡出，两者互不影响；
                // onReady 时 facingRef 已是翻转后的值（setFacing 的渲染先于本回调）
                el.style.transform = animFacingTransform(playing.anim, facingRef.current);
                startDriveFor(el, playing.anim);
                setPosterOn(false); // 首帧视频就绪：海报淡出
            });
        }, [playing]);

        // ---- 后台标签页 / 拖出屏幕完全隐藏：暂停两路视频（Chromium 不保证后台
        // 标签暂停媒体；拖出视口后 DOM 仍在屏外解码，长时间挂机会持续占 CPU/GPU），
        // 恢复时只续播当前前景层。行为链靠 onended 推进，暂停即自然挂起。----
        useEffect(() => {
            var videos = [videoARef.current, videoBRef.current];
            if (!docVisible || hide.active) {
                // 两路都标记（含已暂停的缓冲层）：隐藏期间新动画会落到另一层，
                // 就绪回调靠标记保持暂停；恢复时统一清理并只续播前景。
                pauseVideoLayers(videos);
                return;
            }
            resumeVideoLayers(videos);
            // 回到前台补一次余额（后台期间被 pageVisible 拦下的轮询）；仅主标签
            if (!isLeader) return;
            var c = cfgRef.current;
            if (c && (c.meter || (c.balance && c.balance.alert))) refreshBalance();
        }, [docVisible, isLeader, hide.active]);

        // ---- 桌宠层恢复：visible=false 或设置页在场时组件 return null，
        // 两个 <video> 被卸载；恢复后元素是新建的（src 为空），而 playing 未变、
        // 上面的播放 effect 不会重跑，宠物就会「透明只剩气泡」，点一下才复现。
        // 这里统一处理两种收起方式：重新显示时补加载当前动画。 ----
        var prevHiddenRef = useRef(true);
        useEffect(() => {
            // 非主标签也不渲染桌宠层（视频被卸载）；当选主标签后必须补加载当前动画，
            // 否则接替标签只剩气泡/菜单，宠物透明直到下一次交互。
            var hiddenNow = (cfg && cfg.visible === false) || settingsPanelVisible || !isLeader;
            var was = prevHiddenRef.current;
            prevHiddenRef.current = hiddenNow;
            if (hiddenNow) play.reset();
            if (!hiddenNow && was) {
                play(playing.anim, playing.once, (el) => {
                    el.style.transform = animFacingTransform(playing.anim, facingRef.current);
                    startDriveFor(el, playing.anim);
                });
            }
        }, [cfg && cfg.visible, settingsPanelVisible, isLeader, playing]);

        // ---- 事件感知 + 意图仲裁（感知层 → 决策层 → 播放器） ----
        // 有 api（connection 服务）才接入；缺失时退化为纯自主链桌宠。
        // 仲裁器输出意图时抢占播放对应动作；用户交互/交互动画进行中不抢占。
        // 参数经 arbOptsRef 动态读取（设置自动保存即热生效，不重建事件流）。
        useEffect(() => {
            // 非主标签不订阅事件流：同一浏览器多标签会重复订阅、重复播放
            if (!api || !isLeader || (!api.events && !api.subscribeActivity)) return;
            var arbiter = createArbiter(arbOptsRef.current);
            var onIntent = (intent) => {
                var prev = intentRef.current;
                intentRef.current = intent;
                // 意图动作池：规则意图（rule:<id>）查规则元数据；内置意图
                // 配置显式值优先（空数组 = 回落自主链）；缺失才用代码默认。
                // 规则池按 animEntry 过滤（自定义动作可能已删除 → 悬空 id 剔除）
                var isRule = intent.lastIndexOf(RULE_PREFIX, 0) === 0;
                var ruleDef = isRule ? ruleMetaRef.current[intent] : null;
                var pool = null;
                var cfgNow = cfgRef.current;
                if (isRule) {
                    pool =
                        ruleDef && Array.isArray(ruleDef.actions)
                            ? ruleDef.actions.filter((id) => !!animEntry(id))
                            : [];
                } else {
                    if (cfgNow && cfgNow.intents) pool = cfgNow.intents[INTENT_CFG_KEY[intent]];
                    if (!Array.isArray(pool)) pool = INTENT_ACTIONS[intent] || [];
                    // 悬空 id 剔除（自定义动作文件被直接删除/手写脏配置）：
                    // 与规则池同策略，避免播放空 URL 卡死行为链
                    pool = pool.filter((id) => !!animEntry(id));
                }
                intentActionsRef.current = pool;
                // 气泡：非 IDLE 意图切换时冒泡；余额开关开启时显示余额（替代文案）；
                // 规则意图优先用规则自定义气泡文案
                if (intent !== INTENT.IDLE) {
                    var cNow = cfgRef.current;
                    if (cNow && cNow.meter) {
                        showMeterBubble();
                    } else if (isRule && ruleDef && ruleDef.bubble) {
                        showBubble(ruleDef.bubble);
                    } else {
                        var lang = localeNowRef.current;
                        var poolTexts = BUBBLES[lang] && BUBBLES[lang][INTENT_CFG_KEY[intent]];
                        if (poolTexts && poolTexts.length)
                            showBubble(poolTexts[Math.floor(Math.random() * poolTexts.length)]);
                    }
                }
                if (intent === INTENT.IDLE || !pool.length) {
                    // 意图消退（或该意图池被清空）：仅从非 IDLE 回落时收尾。
                    // 已完成的一次性意图动作已经进入自主链，不应再次切换；
                    // 尚未完成则让当前视频自然播完。
                    // 初始同步与重复通知不打断当前播放；被交互保护拦下的
                    // 场景由点击回应/拖拽收尾的 ended 自然回链
                    if (prev !== INTENT.IDLE) {
                        var finishedAction = intentActionRef.current;
                        if (finishedAction && finishedAction.intent === prev) {
                            // 意图消退时：未播完则等待 onended；已播完则自主链已启动。
                            // 两种情况都不能再次切换或重播。
                            if (finishedAction.completed) intentActionRef.current = null;
                            return;
                        }
                        intentActionRef.current = null;
                        var clicksFade =
                            (cfgRef.current && cfgRef.current.pools && cfgRef.current.pools.clicks) || CLICKS;
                        if (dragRef.current.active || dragRef.current.dragging) return;
                        if (animRef.current === DRAG || clicksFade.indexOf(animRef.current) !== -1) return;
                        if (hideRef.current.active) return;
                        if (animRef.current === FLING || (inertiaRef.current && inertiaRef.current.active))
                            return;
                        pickNext();
                    }
                    return;
                }
                // 用户交互优先：拖拽中/交互动画播放中/隐藏中/抛掷惯性滑行中不抢占
                var clicksNow =
                    (cfgRef.current && cfgRef.current.pools && cfgRef.current.pools.clicks) || CLICKS;
                if (dragRef.current.active || dragRef.current.dragging) return;
                if (animRef.current === DRAG || clicksNow.indexOf(animRef.current) !== -1) return;
                if (hideRef.current.active) return;
                if (animRef.current === FLING || (inertiaRef.current && inertiaRef.current.active)) return;
                var nextAnim = pickFrom(pool);
                if (!nextAnim) {
                    // 防御：池已过滤仍无可播放动作 → 回落自主链（不打断当前播放）
                    intentActionRef.current = null;
                    if (prev !== INTENT.IDLE) pickNext();
                    return;
                }
                intentActionRef.current = { intent: intent, anim: nextAnim, completed: false };
                playNext(nextAnim, intentActionIsOnce(intent)); // 所有事件意图每次只完整播放一个动作
            };
            var unsub = arbiter.subscribe(onIntent);
            // 初始同步一次当前意图（让 intentRef 就位）
            unsub && onIntent(INTENT.IDLE);
            var stop = startActivitySensor(api, (state) => arbiter.update(state.active), {
                scope: cfgRef.current?.scope,
                // 子代理（subagent）会话只喂宠物动作：完成/失败/审批都不提示
                isSubagentSession: (sessionId) => {
                    try {
                        return !!(
                            api &&
                            typeof api.isSubagentSession === 'function' &&
                            api.isSubagentSession(sessionId)
                        );
                    } catch (e) {
                        return false;
                    }
                },
                errorHoldMs: () => arbOptsRef.current.errorHoldMs,
                // 触发规则：读取器模式（cfgRef 动态读，设置自动保存即热生效）
                rules: () => (cfgRef.current && cfgRef.current.rules) || [],
                onRuleFired: ruleRuntime ? (id, at) => ruleRuntime.notify(id, at) : null,
                // 当前真实模型上下文变化时切换计费服务商并刷新（与启动预取共用 adoptModel）
                onModel: (context, sessionId) => {
                    if (currentSessionRef.current && sessionId && sessionId !== currentSessionRef.current)
                        return;
                    var route = context && typeof context.provider === 'string' ? context.provider : '';
                    var model = context && typeof context.model === 'string' ? context.model : '';
                    if (!route) return;
                    adoptModel(route, model);
                },
                // 用量：累积进该会话的回合统计（供"本轮统计"与完成提示），
                // 同时节流刷新官方余额（余额只跟当前会话）。
                onUsage: (usage, sessionId, meta) => {
                    var st = statsOf(sessionId);
                    var usageTurn = meta && Number(meta.turn) > 0 ? Math.round(Number(meta.turn)) : 0;
                    if (usageTurn && st.turn !== usageTurn) resetTurnStats(st, usageTurn, 0);
                    st.usage = addUsage(st.usage, usage);
                    saveTurnStats(sessionId, st);
                    var cUsage = cfgRef.current;
                    if (
                        cUsage &&
                        (cUsage.meter || (cUsage.balance && cUsage.balance.alert)) &&
                        sessionId === currentSessionRef.current
                    ) {
                        refreshBalance();
                    }
                },
                // 回合边界：开始重置该会话统计，结束定格并派发完成/失败提示
                onTurn: (info) => {
                    if (info.phase === 'end') scheduleTurnBalanceRefresh(info.sessionId);
                    var st = statsOf(info.sessionId);
                    if (info.phase === 'start') {
                        resetTurnStats(st, info.turn, info.at);
                        saveTurnStats(info.sessionId, st);
                        return;
                    }
                    st.endedAt = info.at;
                    if (Number(info.turn) > 0) st.turn = Math.round(Number(info.turn));
                    var summary = summarizeTurn(st);
                    st.last = summary;
                    // 回合已结束：删除未结束回合的持久化记录（否则每个会话永久留一个 key）
                    clearTurnStats(info.sessionId);
                    var cls = classifyTurnEnd(info.reason);
                    if (cls) {
                        enqueueNotify({
                            kind: cls.kind,
                            sessionId: info.sessionId,
                            seq: info.seq,
                            summary: summary,
                            limit: cls.limit,
                            message: cls.message,
                        });
                    }
                },
                // 模型步数（回合统计的"步数"；一次 step/start = 一步）
                onStep: (sessionId, meta) => {
                    var st = statsOf(sessionId);
                    var stepTurn = meta && Number(meta.turn) > 0 ? Math.round(Number(meta.turn)) : 0;
                    if (stepTurn && st.turn !== stepTurn) resetTurnStats(st, stepTurn, 0);
                    st.steps = (st.steps || 0) + 1;
                    saveTurnStats(sessionId, st);
                },
                // 审批/问答：等待确认提示；已处理则撤掉对应卡片
                onNotify: (frame) => {
                    if (!frame || frame.snapshot) return;
                    var ev = frame.type === 'session/event' ? frame.event || {} : frame;
                    if (ev.type === 'approval/requested' || ev.type === 'question/requested') {
                        enqueueNotify({ kind: 'waiting', sessionId: frame.sessionId, seq: ev.seq });
                    } else if (ev.type === 'approval/resolved' || ev.type === 'question/resolved') {
                        waitingNotifyRef.current.delete(frame.sessionId);
                        // 待确认气泡常驻：处理完自动撤掉
                        setBubble((b) => (b && b.sticky && b.sessionId === frame.sessionId ? null : b));
                    }
                },
                // 通知感知与「感知范围」解耦：后台会话完成时也要收到事件
                watchAllRunning: notifyActive,
                // 多会话感知范围：scope=current 时只接受当前会话的帧（无当前会话则不过滤）
                filter: (frame) => {
                    var c = cfgRef.current;
                    if (!c || c.scope !== 'current') return true;
                    var cur = currentSessionRef.current;
                    if (!cur) return true;
                    return frame.sessionId === undefined || frame.sessionId === cur;
                },
            });
            return () => {
                stop();
                unsub();
                arbiter.dispose();
            };
        }, [
            api,
            isLeader,
            cfg && cfg.scope,
            cfg?.scope === 'current' ? currentSession : undefined,
            notifyActive,
            scheduleTurnBalanceRefresh,
        ]);

        // ---- 余额轮询：meter 或低余额提醒任一开启即活跃；关闭时清除常驻气泡 ----
        useEffect(() => {
            if (!cfg || !isLeader) return;
            var active = !!(cfg.meter || (cfg.balance && cfg.balance.alert));
            if (!active) {
                // 全部关闭：清除常驻额度气泡（不影响临时文字气泡）
                setBubble((b) => (b && b.sticky ? null : b));
                setBalanceBubble(null);
                return;
            }
            // 开启时展示当前已识别模型的余额。尚无模型时不再干等首次模型调用：
            // 只要存在当前会话且 session.models 可用，就直接解析其模型选择并
            // 拉余额（见下方"余额模型预取"effect），此处仅显示 loading 态；
            // 确实无法解析（无会话/无接口）才显示"等待模型调用"。
            if (!currentModelRef.current.route) {
                var canResolve =
                    !!currentSessionRef.current &&
                    !!(api && api.sessions && typeof api.sessions.models === 'function');
                meterBalanceRef.current = {
                    at: 0,
                    status: canResolve ? 'resolving' : 'waiting',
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
            }
            showMeterBubble();
            // 激活/设置变化时强制一次 meta，保证 allowApiKey 改变后立即生效。
            refreshBalance({ force: true });
            var delay = cfg.balance && cfg.balance.refreshMs;
            if (!delay) return;
            // 后台标签由 refreshBalance 内部按 5min 下限节流；这里只负责起表。
            var balanceTimer = setInterval(() => refreshBalance(), delay);
            return () => clearInterval(balanceTimer);
        }, [
            cfg && cfg.meter,
            cfg && cfg.balance && cfg.balance.alert,
            cfg && cfg.balance && cfg.balance.refreshMs,
            cfg && cfg.balance && cfg.balance.allowApiKey,
            isLeader,
        ]);

        // ---- 余额模型预取：当前会话出现/切换时直接解析其模型选择 ----
        // 打开 Harness 时默认会话即带模型，无需先调用一次模型（request/context）
        // 才能显示余额；解析失败允许下次会话变化时重试。
        useEffect(() => {
            var c = cfgRef.current;
            if (!c || !(c.meter || (c.balance && c.balance.alert)) || !isLeader) return;
            currentModelRef.current = { route: '', model: '' };
            meterBalanceRef.current = {
                at: 0,
                status: 'resolving',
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
            // Desktop 可能拿不到当前会话 id：仍然让 Host 按最近 live session 解析。
            resolveSessionModel();
        }, [currentSession, cfg && cfg.meter, cfg && cfg.balance && cfg.balance.alert, isLeader]);

        // 组件卸载时清掉回合结束后的延迟刷新定时器
        useEffect(
            () => () => {
                if (turnBalanceTimerRef.current) {
                    clearTimeout(turnBalanceTimerRef.current);
                    turnBalanceTimerRef.current = null;
                }
            },
            []
        );

        // 气泡被替换时重置悬停标记：浏览器不会为"已被卸载且指针正好在上面的
        // 旧节点"补发 mouseleave，若不重置，新气泡就永远等不到消失定时器。
        useEffect(() => {
            setBubbleHovered(false);
            setBubbleFocused(false);
        }, [bubble && bubble.seq]);

        // 临时气泡出现时余额气泡会被隐藏；此时余额气泡不会收到 mouseleave，
        // 详情面板要在它被隐藏时收起，避免临时气泡消失后又无故展开。
        useEffect(() => {
            if (bubble) setBalancePanelOpen(false);
        }, [bubble && bubble.seq]);

        // ---- 气泡定时消失（临时气泡 3.6s；常驻额度气泡 sticky 不自动消失） ----
        useEffect(() => {
            if (!bubble || bubble.sticky || bubbleHovered || bubbleFocused) return;
            var id = setTimeout(() => setBubble(null), bubble.ttl || 3600);
            return () => clearTimeout(id);
        }, [bubble, bubbleHovered, bubbleFocused]);

        // ---- 组件卸载：清理移动 rAF 与惯性滑行 ----
        useEffect(
            () => () => {
                stopDrive();
                stopInertia();
            },
            []
        );

        // ---- 试触发：设置卡片的"试触发"按钮 → 立即播一次该规则动作池。
        // 经共享 ruleRuntime 解耦（设置卡片与宠物互不持引用）；显式用户
        // 操作，直接 playNext 不走仲裁器。卸载时注销。 ----
        useEffect(() => {
            if (!ruleRuntime) return;
            ruleRuntime.trigger = (actions, bubble) => {
                var pool = (actions || []).filter((id) => !!animEntry(id));
                if (pool.length) playNext(pool[Math.floor(Math.random() * pool.length)], true);
                if (bubble) showBubble(bubble);
            };
            return () => {
                ruleRuntime.trigger = null;
            };
        }, [ruleRuntime]);

        // ---- 位置持久化：设置里的 posX/posY（比例坐标）→ customPos ----
        // 只恢复一次：用户之后的操作（拖拽/回家/目标移动）优先于磁盘值。
        var posRestoredRef = useRef(false);
        useEffect(() => {
            if (posRestoredRef.current || !cfg) return;
            posRestoredRef.current = true;
            if (
                typeof cfg.posX === 'number' &&
                typeof cfg.posY === 'number' &&
                cfg.posX >= 0 &&
                cfg.posY >= 0
            )
                setCustomPos({ rx: cfg.posX, ry: cfg.posY });
        }, [cfg]);
        // customPos 变化 → 防抖写回设置（700ms；拖拽中频繁变化也只写一次落点）
        var savedPosKeyRef = useRef(null);
        useEffect(() => {
            if (!posRestoredRef.current || !api || !api.settings) return;
            var next = customPos
                ? {
                      x: Math.round(customPos.rx * 10000) / 10000,
                      y: Math.round(customPos.ry * 10000) / 10000,
                  }
                : { x: -1, y: -1 };
            var key = next.x + ',' + next.y;
            if (savedPosKeyRef.current === key) return;
            var timer = setTimeout(() => {
                savedPosKeyRef.current = key;
                Promise.resolve(
                    api.settings.update({ ns: 'whale-pet', patch: { posX: next.x, posY: next.y } })
                )
                    .then(() => {
                        if (store) store.load();
                    })
                    .catch(() => {
                        savedPosKeyRef.current = null; // 失败允许下次重试
                    });
            }, 700);
            return () => clearTimeout(timer);
        }, [customPos, api, store]);

        // ---- 窗口尺寸变化：重算比例位置（宠物保持相对窗口位置） ----
        useEffect(() => {
            var onResize = () => {
                setCustomPos((prev) => (prev ? { ...prev } : prev));
            };
            window.addEventListener('resize', onResize);
            return () => window.removeEventListener('resize', onResize);
        }, []);

        // ---- 屏幕边缘召回：隐藏时指针靠近所在边缘 → 露出可见条并跟随指针 ----
        // pointerRef 更新位置；peek 命中时用 tickPeek 强制重渲染（即使 peek 已是 true），
        // 否则指针沿边缘移动时 setPeek(true) 被 React bail out，露出条会停在原位置。
        useEffect(() => {
            var onMove = (e) => {
                pointerRef.current = { x: e.clientX, y: e.clientY };
                if (!hideRef.current.active) return;
                var hit = edgeZoneHit(e.clientX, e.clientY, hideRef.current.edge);
                setPeek(hit);
                if (hit) tickPeek((n) => n + 1);
            };
            window.addEventListener('mousemove', onMove);
            return () => window.removeEventListener('mousemove', onMove);
        }, []);

        // ---- 选中态下点击屏幕：宠物走路/跑步到点击点 ----
        // 命中层 onClick 已 stopPropagation，不会到这里；点击可交互控件（按钮/链接/
        // 输入框等）也忽略，只有点击空白处才触发移动。
        useEffect(() => {
            if (!selected) return;
            var onClick = (e) => {
                var t = e.target;
                if (
                    t &&
                    t.closest &&
                    t.closest(
                        '.wp-hit, button, a, input, select, textarea, [role="button"], [contenteditable="true"]'
                    )
                )
                    return;
                if (moveToRef.current) moveToRef.current(e.clientX, e.clientY);
            };
            window.addEventListener('click', onClick);
            return () => window.removeEventListener('click', onClick);
        }, [selected]);

        // ---- 交互动效（倾斜/拖拽形变/弹跳）在 fx-runtime.js ----
        // 必须在 motionRuntime 之前创建并解构：useMotionRuntime 在调用当下按值
        // 捕获 fxBounce / fxCoast / fxSettle，若晚于它赋值，惯性滑行会拿到
        // undefined（松手后首帧即抛错，球停在原地/边缘不反弹）。
        var fxRuntime = useFxRuntime({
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
        });
        var {
            fxCfgOn,
            fxAnimRef,
            fxStopTilt,
            fxDragTransform,
            fxDragReset,
            fxPop,
            fxSettle,
            fxBounce,
            fxCoast,
        } = fxRuntime;

        // ---- 位移/惯性在 motion-runtime.js ----
        var motionRuntime = useMotionRuntime({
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
        });
        var {
            currentCenterX,
            currentCenterY,
            tryPlanMove,
            startDriveFor,
            cancelPendingMoveFor,
            stopDrive,
            startInertia,
            stopInertia,
            tryFollowPointer,
            moveToRef,
        } = motionRuntime;

        // ---- 行为链（待机/转向/动作/移动的概率调度）在 behavior-chain.js ----
        // 必须在 motionRuntime 之后创建：上面解构出的 tryFollowPointer / tryPlanMove
        // 首次渲染时若尚未赋值，行为链会在闭包里捕获 undefined，待机动画播完进入
        // 移动分支时抛 `tryFollowPointer is not a function`（桌宠停止推进）。
        var behaviorChain = createBehaviorChain({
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
        });
        var { pickNext } = behaviorChain;

        // ---- 指针交互（点击/拖拽/右键菜单动作）在 interactions.js ----
        var interactions = useInteractions({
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
            react,
        });
        var {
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
        } = interactions;

        // ============================================================================
        // 渲染
        // ============================================================================
        // 落地对齐：视频是 640×360 画布、脚在 y=330，脚底距画布底 30px（8.33%）。
        // 舞台是 16:9（高 = size×9/16），bottomPad 把舞台下移这段距离，
        // 让"脚"正好落在视口底线上。
        var bottomPad = (((size * 9) / 16) * (CANVAS_H - FEET_Y)) / CANVAS_H;
        // 舞台样式：拖拽中无偏移；平时 translateY(bottomPad) 落地
        var stageStyle = dragging ? { transform: 'none' } : { transform: 'translateY(' + bottomPad + 'px)' };

        // 根容器样式：
        // - 拖拽中/惯性滑行中：回填 livePosRef 的最新指令式位置（位置由跟手/
        //   滑行逻辑直接写 inline style；回填是为了不让 React 的 style diff
        //   清空 left/top 导致闪回默认角落）
        // - 完全隐藏：整体移出屏幕；peek（召回）时沿隐藏边缘露出可见条，
        //   并跟随指针（指针始终落在露出条上，可直接抓住拖回）
        // - 有自定义位置（拖过/走过）：按"相对窗口比例 × 当前窗口尺寸"定位，
        //   经 clamp 钳制——允许停靠在屏幕外，但保留可见条可抓回
        // - 否则不设：走 CSS 的 data-corner 默认角落，天然响应式
        var rootStyle =
            dragging || sliding
                ? livePosRef.current
                    ? {
                          left: livePosRef.current.left + 'px',
                          top: livePosRef.current.top + 'px',
                          right: 'auto',
                          bottom: 'auto',
                      }
                    : {}
                : hide.active
                  ? (() => {
                        var px = pointerRef.current.x;
                        var py = pointerRef.current.y;
                        // 隐藏前的基础位置（停靠钳制位；无 customPos 时回默认角落）
                        var baseLeft = customPos
                            ? clampLeft(customPos.rx * window.innerWidth - halfW)
                            : window.innerWidth - 24 - size;
                        var baseTop = customPos
                            ? clampTop(customPos.ry * window.innerHeight - halfH)
                            : window.innerHeight - stageH;
                        var s = { right: 'auto', bottom: 'auto' };
                        if (hide.edge === 'left') {
                            s.left = (peek ? keepVisibleX - size : -size) + 'px';
                            s.top = (peek ? clampTop(py - halfH) : baseTop) + 'px';
                        } else if (hide.edge === 'right') {
                            s.left = (peek ? window.innerWidth - keepVisibleX : window.innerWidth) + 'px';
                            s.top = (peek ? clampTop(py - halfH) : baseTop) + 'px';
                        } else if (hide.edge === 'top') {
                            s.top = (peek ? keepVisibleY - stageH : -stageH) + 'px';
                            s.left = (peek ? clampLeft(px - halfW) : baseLeft) + 'px';
                        } else {
                            s.top = (peek ? window.innerHeight - keepVisibleY : window.innerHeight) + 'px';
                            s.left = (peek ? clampLeft(px - halfW) : baseLeft) + 'px';
                        }
                        return s;
                    })()
                  : customPos
                    ? (() => {
                          var left = clampLeft(customPos.rx * window.innerWidth - halfW);
                          var top = clampTop(customPos.ry * window.innerHeight - halfH);
                          return {
                              left: left + 'px',
                              top: top + 'px',
                              right: 'auto',
                              bottom: 'auto',
                          };
                      })()
                    : {};

        // 两个 video 共用的 props（纯播放属性，交互交给命中层）
        // ---- 静态降级提示：Safari / iOS 上解释一次为什么宠物不动 ----
        useEffect(() => {
            if (!staticMode) return;
            var timer = setTimeout(() => showBubble(tPet('staticFallbackHint')), 1600);
            return () => clearTimeout(timer);
        }, [staticMode, showBubble]);

        var commonVideoProps = {
            muted: true,
            playsInline: true,
            autoPlay: true,
            title: 'dsh-whale-pet',
            onPlaying: hidePoster,
        };
        // 命中层 props：覆盖 HIT_BOX 区域，承载全部交互事件与抓取光标。
        // 悬停只切换光标样式，不改朝向（朝向反转已移除，倾斜由交互动效层负责）。
        var hitProps = {
            className: 'wp-hit',
            style: {
                left: (HIT_BOX.x0 / CANVAS_W) * 100 + '%',
                top: (HIT_BOX.y0 / CANVAS_H) * 100 + '%',
                width: ((HIT_BOX.x1 - HIT_BOX.x0) / CANVAS_W) * 100 + '%',
                height: ((HIT_BOX.y1 - HIT_BOX.y0) / CANVAS_H) * 100 + '%',
            },
            onMouseEnter: (e) => {
                if (!dragRef.current.active) e.currentTarget.style.cursor = 'grab';
            },
            onMouseLeave: (e) => {
                if (!dragRef.current.active) e.currentTarget.style.cursor = 'default';
            },
            onClick: handleClick,
            onContextMenu: handleContextMenu,
            onPointerDown: handlePointerDown,
            onPointerMove: handlePointerMove,
            onPointerUp: handlePointerUp,
            onPointerCancel: handlePointerUp,
            title: 'dsh-whale-pet',
        };

        // 显示开关：visible=false 只隐藏桌宠 DOM（通知卡片保持独立，仍能收到完成提示）。
        // hooks 继续运行，重新开启时视频重建、状态保留在 refs 中。
        var petVisible = !(cfg && cfg.visible === false);
        // 非主标签不渲染宠物（设置卡仍在：两个标签都能改设置）
        if (!isLeader) return null;
        // 设置/插件配置页在场：整个桌宠层一起收起（含通知卡片与气泡），
        // 否则 fixed 覆盖层会挡住配置页右侧列开关，表现为「点不动/勾不上」。
        if (settingsPanelVisible) return null;

        // 渲染树：root > stage > [fx > breathe > [video A, video B], 命中层]
        // fx 层承载 JS 指令式形变（倾斜/拖拽拉伸），breathe 层承载 CSS 动画
        // （呼吸/弹跳/落定）；命中层在最上层承载交互，几何不受形变影响
        var petRoot = h('div', {
            ref: rootRef,
            className: 'wp-root' + (selected ? ' wp-selected' : ''),
            'data-corner': corner, // CSS 决定默认角落
            'data-facing': facing, // 预留：CSS 镜像（实际镜像走视频 inline transform）
            style: Object.assign({ '--wp-size': size + 'px' }, rootStyle),
            children: [
                h('div', {
                    ref: stageRef,
                    className: 'wp-stage',
                    style: stageStyle,
                    children: [
                        h('div', {
                            ref: fxRef,
                            className: 'wp-fx',
                            children: [
                                h('div', {
                                    ref: breatheRef,
                                    className: 'wp-breathe',
                                    // 一次性动画播完摘掉 class，下次触发可重放
                                    // （三个都要摘：squash-x 残留会按声明顺序覆盖 pop/settle）
                                    onAnimationEnd: (e) => {
                                        e.currentTarget.classList.remove(
                                            'wp-pop',
                                            'wp-squash-x',
                                            'wp-settle'
                                        );
                                    },
                                    children: staticMode
                                        ? [
                                              h('img', {
                                                  className: 'wp-video is-front',
                                                  'data-anim': staticAnim || IDLE,
                                                  src: staticFrameUrl(staticAnim || IDLE),
                                                  alt: '',
                                                  draggable: false,
                                                  // 极旧 WebKit 不认 webp：退回带 alpha 的 PNG 海报
                                                  onError: (e) => {
                                                      var el = e.currentTarget;
                                                      if (el.getAttribute('src') !== POSTER_URL)
                                                          el.setAttribute('src', POSTER_URL);
                                                  },
                                              }),
                                          ]
                                        : [
                                              posterOn &&
                                                  h('img', {
                                                      className: 'wp-poster',
                                                      src: POSTER_URL,
                                                      alt: '',
                                                      draggable: false,
                                                  }),
                                              h(
                                                  'video',
                                                  Object.assign({}, commonVideoProps, {
                                                      ref: videoARef,
                                                      className: 'wp-video is-front',
                                                  })
                                              ),
                                              h(
                                                  'video',
                                                  Object.assign({}, commonVideoProps, {
                                                      ref: videoBRef,
                                                      className: 'wp-video',
                                                  })
                                              ),
                                          ],
                                }),
                            ],
                        }),
                        h('div', hitProps),
                    ],
                    // 连续 SVG 云朵轮廓；常驻气泡不播放淡出动画
                }),
                h(NotificationBubble, {
                    key: bubble ? bubble.seq : 'no-bubble',
                    bubble,
                    tPet,
                    openNotifySession,
                    setBubbleHovered,
                    setBubbleFocused,
                }),
                h(BalanceBubble, {
                    hidden: !!bubble,
                    balanceBubble,
                    balancePanelOpen,
                    setBalancePanelOpen,
                    tPet,
                    AnimatedAmount,
                    formatClock,
                    formatQuotaReset,
                }),
                // 右键菜单：fixed 定位浮层（wp-root pointer-events:none，菜单自身 auto）
                h(PetMenu, {
                    menu,
                    menuRef,
                    tPet,
                    menuGoHome,
                    menuRefreshBalance,
                    menuOpenSettings,
                    menuHide,
                    lastNotify: lastNotifyRef.current,
                    onBackToDone: () => {
                        var target = lastNotifyRef.current;
                        setMenu(null);
                        openNotifySession(target && target.sessionId);
                    },
                }),
            ],
        });
        return petVisible ? petRoot : null;
    }

    return WhalePet;
}
