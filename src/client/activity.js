// 每次 DSH factory 调用都创建独立状态，避免注册表与缓存跨实例共享。
export function createActivitySystem({ normalizeAnimId }) {
    // ============================================================================
    // 意图系统（事件驱动核心）—— 感知层与决策层的纯函数部分
    // ============================================================================
    // 意图（intent）：Harness 活动归一化后的"宠物该演什么"。
    // 纯函数 applyFrame 把事件流帧映射为意图活跃集合，单测友好（见
    // exports.__internals）。
    var INTENT = {
        IDLE: 'IDLE', // 无活动：自主行为链
        WORKING: 'WORKING', // Agent 运行中（兜底意图）
        CODING: 'CODING', // 写代码/操作类工具
        READING: 'READING', // 阅读/检索类工具
        RESEARCHING: 'RESEARCHING', // 联网查询类工具
        THINKING: 'THINKING', // 模型思考/输出中
        WAITING_USER: 'WAITING_USER', // 等待用户审批/回答
        LISTENING: 'LISTENING', // 用户消息到达/排队（倾听）
        ERROR: 'ERROR', // 工具失败 / Agent 出错
    };
    // 意图优先级：数值越大越优先（仲裁时取最高）
    var INTENT_PRIORITY = {
        ERROR: 9,
        WAITING_USER: 8,
        LISTENING: 7,
        CODING: 6,
        READING: 5,
        RESEARCHING: 4,
        THINKING: 3,
        WORKING: 2,
        IDLE: 0,
    };
    // 工具名 → 意图分类（代码默认表；设置仅覆盖意图对应的动作池）
    var TOOL_INTENTS = {
        bash: 'CODING',
        pwsh: 'CODING',
        write: 'CODING',
        edit: 'CODING',
        str_replace_editor: 'CODING',
        todo_write: 'CODING',
        workflow: 'CODING',
        read: 'READING',
        read_image: 'READING',
        glob: 'READING',
        grep: 'READING',
        skill: 'READING',
        web_search: 'RESEARCHING',
        web_fetch: 'RESEARCHING',
    };
    // 意图 → 候选动作池：每次仲裁切换随机选一个，完整播放一次后回自主链。
    // 注意：looking_around（东张西望）同时是转向动画，播完会翻转 facing（左右张望，符合倾听语义）
    var INTENT_ACTIONS = {
        WORKING: ['eating_tokens'],
        CODING: ['coding'],
        READING: ['taking_notes'],
        RESEARCHING: ['taking_notes'],
        THINKING: ['deep_thought'],
        WAITING_USER: ['looking_around'],
        LISTENING: ['attentive_listening'],
        ERROR: ['jump_scare'],
    };

    // 意图状态：{ active: {intent: 最近活跃时间戳}, toolCounts: {intent: 计数},
    //            stepTools: {'call:<callId>'|'turn:step': [intent,...]}, running: bool }
    var emptyIntentState = () => ({ active: {}, toolCounts: {}, stepTools: {}, running: false });

    // 从活跃集合取最高优先级意图（无 → IDLE）。ruleMeta：规则元数据
    // （{ 'rule:<id>': rule }），规则与内置意图同一张牌桌比优先级。
    // 同优先级 tie-break：IDLE 让位给任何活跃意图；其余按 id 字典序（确定性）
    function highestIntent(active, ruleMeta) {
        var best = INTENT.IDLE;
        var bestP = INTENT_PRIORITY[INTENT.IDLE];
        for (var k in active) {
            var p = intentPriorityOf(k, ruleMeta);
            if (
                p > bestP ||
                (p === bestP && best === INTENT.IDLE && k !== INTENT.IDLE) ||
                (p === bestP && best !== INTENT.IDLE && k < best)
            ) {
                best = k;
                bestP = p;
            }
        }
        return best;
    }

    // 事件流帧 → 意图状态（不可变更新）。帧形状与官方 api.events 一致：
    //   host:  { type:'host/session-status', running } | { type:'host/agent-error' }
    //   mux:   { type:'session/event', event } | { type:'approval/requested' } |
    //          { type:'approval/resolved' } | { type:'question/requested' } |
    //          { type:'question/resolved' } | { type:'session/queue' }
    // tool/call 与 tool/result 的配对键。DSH 0.2.2 的真实形状：
    //   tool/call   data = { turn, step, callId, name, arguments }
    //   tool/result data = { turn, step, message: ToolResultMessage, error?, meta? }
    // 其中 ToolResultMessage 的调用 ID 在顶层 message.toolCallId；0.1.x/0.2.0
    // 宿主可能把 toolCallId 放在 message.content[0] 里，一并兼容。
    // 两者都没 ID 时退回 turn:step（同一 turn/step 内工具串行，可安全配对）。
    function toolKey(data) {
        const d = data || {};
        const callId = d.callId || d.message?.toolCallId || d.message?.content?.[0]?.toolCallId;
        return callId ? 'call:' + callId : d.turn + ':' + d.step;
    }
    // 工具结果是否失败：0.2.2 看 ToolResultMessage 顶层 message.isError；
    // 旧宿主看 data.error 或 message.content[0].isError（三处都是布尔/对象真值）。
    function toolResultFailed(data) {
        const d = data || {};
        return !!d.error || d.message?.isError === true || d.message?.content?.[0]?.isError === true;
    }
    // 该帧是否「激活」ERROR 脉冲（保持窗口需要从这次重新计时）。
    // 与 applyFrame 的错误判定保持同一套规则：host/agent-error、失败的工具结果、
    // 以 error 结束的回合。
    function frameTouchesError(frame) {
        if (!frame) return false;
        if (frame.type === 'host/agent-error') return true;
        if (frame.type !== 'session/event') return false;
        const ev = frame.event || {};
        if (ev.type === 'tool/result') return toolResultFailed(ev.data || {});
        if (ev.type === 'turn/end') return ev.data?.reason?.kind === 'error';
        return false;
    }
    function applyFrame(state, frame, now) {
        var next = {
            active: { ...state.active },
            toolCounts: { ...state.toolCounts },
            stepTools: state.stepTools,
            running: state.running,
        };
        var touch = (i) => {
            next.active[i] = now;
        };
        var clear = (i) => {
            delete next.active[i];
        };

        if (frame.type === 'host/session-status') {
            next.running = !!frame.running;
            if (frame.running) {
                clear(INTENT.LISTENING);
                touch(INTENT.WORKING);
            } else {
                clear(INTENT.WORKING);
                clear(INTENT.THINKING);
            }
            return next;
        }
        if (frame.type === 'host/agent-error') {
            touch(INTENT.ERROR);
            return next;
        }
        if (frame.type === 'approval/requested' || frame.type === 'question/requested') {
            touch(INTENT.WAITING_USER);
            return next;
        }
        if (frame.type === 'approval/resolved' || frame.type === 'question/resolved') {
            clear(INTENT.WAITING_USER);
            return next;
        }
        if (frame.type === 'session/queue') {
            // 排队中的用户消息（busy 时输入进队列）：用户在"说话"→ LISTENING；
            // 队列清空（取消/发送完毕）时必须清除，否则没有后续 turn/start 时
            // LISTENING 会永久残留（它优先级高于 WORKING/THINKING）
            if (Array.isArray(frame.items)) {
                if (frame.items.length) touch(INTENT.LISTENING);
                else clear(INTENT.LISTENING);
            }
            return next;
        }
        if (frame.type === 'session/event') {
            var ev = frame.event || {};
            var d = ev.data || {};
            if (ev.type === 'approval/asked') {
                touch(INTENT.WAITING_USER);
                return next;
            }
            if (ev.type === 'approval/decided') {
                clear(INTENT.WAITING_USER);
                return next;
            }
            if (ev.type === 'tool/call') {
                clear(INTENT.LISTENING);
                // 模型请求工具：分类意图 + 按调用键记账（callId / turn:step，
                // tool/result 自身不带工具名，靠它配对，见 toolKey）
                var ti = TOOL_INTENTS[d.name] || null;
                touch(INTENT.WORKING);
                if (ti) {
                    touch(ti);
                    next.toolCounts[ti] = (next.toolCounts[ti] || 0) + 1;
                }
                var stepKey = toolKey(d);
                next.stepTools = {
                    ...next.stepTools,
                    [stepKey]: [...(next.stepTools[stepKey] || []), ti],
                };
                return next;
            }
            if (ev.type === 'tool/result') {
                if (toolResultFailed(d)) touch(INTENT.ERROR);
                // 消退该调用键最近一次调用的工具意图（0.2.2：message.toolCallId 配对）
                var key = toolKey(d);
                var arr = next.stepTools[key];
                if (arr && arr.length) {
                    next.stepTools = { ...next.stepTools, [key]: arr.slice(0, -1) };
                    var done = arr[arr.length - 1];
                    if (done) {
                        next.toolCounts[done] = (next.toolCounts[done] || 1) - 1;
                        if (next.toolCounts[done] <= 0) {
                            delete next.toolCounts[done];
                            clear(done);
                        }
                    }
                }
                return next;
            }
            if (ev.type === 'user/message') {
                touch(INTENT.LISTENING);
                return next;
            }
            if (ev.type === 'turn/start') {
                clear(INTENT.LISTENING);
                touch(INTENT.WORKING);
                return next;
            }
            if (ev.type === 'turn/end') {
                // 回合结束：清空全部工作类意图、ERROR 与工具记账。
                // 不清 WAITING_USER：审批/问答可能跨回合，只有 approval/question
                // resolved 才能结束等待态（见 intent-behavior 行为矩阵说明）。
                clear(INTENT.WORKING);
                clear(INTENT.THINKING);
                clear(INTENT.CODING);
                clear(INTENT.READING);
                clear(INTENT.RESEARCHING);
                clear(INTENT.LISTENING);
                clear(INTENT.ERROR);
                if (d.reason?.kind === 'error') touch(INTENT.ERROR);
                next.toolCounts = {};
                next.stepTools = {};
                return next;
            }
            if (ev.type === 'step/start') {
                clear(INTENT.LISTENING);
                touch(INTENT.THINKING);
                touch(INTENT.WORKING);
                return next;
            }
            if (ev.type === 'step/end') {
                clear(INTENT.THINKING);
                return next;
            }
            if (ev.type === 'assistant/chunk') {
                clear(INTENT.LISTENING);
                touch(INTENT.THINKING); // 只刷新时间戳，不计数
                return next;
            }
            return next;
        }
        return next;
    }

    // ============================================================================
    // 触发规则 —— 纯函数匹配层（applyFrame 之后的第二级意图生产者）
    // ============================================================================
    // 规则 = 声明式条件列表（AND）+ 动作池 + 优先级/冷却/保持。命中 → 激活
    // 'rule:<id>' 意图进仲裁器（与内置意图同一张牌桌）；脉冲语义：holdMs 后
    // 自动摘除（同 ERROR 模式）。全部纯函数、无副作用，进 __internals 可单测。
    var RULE_PREFIX = 'rule:';
    var isRuleIntent = (intent) => typeof intent === 'string' && intent.lastIndexOf(RULE_PREFIX, 0) === 0;
    var intentActionIsOnce = (intent) => intent !== INTENT.IDLE;
    var RULE_MIN_COOLDOWN_MS = 1000;
    var RULE_MAX_COOLDOWN_MS = 3600000;
    // gt/lt 为数值比较（时间字段按「当日分钟数」比较，见 toComparable）
    var COND_OPS = ['eq', 'ne', 'contains', 'regex', 'exists', 'gt', 'lt'];
    var RULE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
    // 被测字符串截断长度：约束 contains/regex 的输入规模与内存（长 error
    // 消息场景）。注意：截断不能防灾难性回溯（200 字符对指数型正则仍是
    // 天文数字），真正的门禁是下方 danger 检测拒绝此类模式
    var RULE_VALUE_MAX = 200;
    // 编译后正则缓存：chunk 洪流下避免每帧每条件重复编译（实测省 ~50%）
    var REGEX_CACHE_MAX = 128;
    var regexCache = new Map();
    // 只接受可静态判定为安全的正则子集：拒绝反向引用、lookaround/命名组，
    // 对“包含 alternation 或其他量词”的组再次量化（(a+)+、(a|aa)+），
    // 并在任意嵌套层级拒绝相邻的两个量词原子（a?a?a?…、a+a+ 等）：相邻量词
    // 在匹配失败时会产生指数级回溯，而原实现只在括号组内检查，顶层 a? 可绕过。
    // 普通 ^foo|bar$、(ab)+、\d+\.\d+ 仍可使用。
    function isSafeRegexPattern(pattern) {
        if (typeof pattern !== 'string' || pattern.length > 256) return false;
        // 读 i 处的量词（含惰性后缀 ?）；不是量词返回 null
        function readQuantifier(at) {
            var c = pattern[at];
            if (c === '+' || c === '*' || c === '?') {
                var end = at + 1;
                if (pattern[end] === '?') end += 1;
                return { next: end, unbounded: c === '+' || c === '*' };
            }
            if (c === '{') {
                var m = /^\{\d+(?:,(\d*))?\}/.exec(pattern.slice(at));
                if (!m) return null;
                var next = at + m[0].length;
                if (pattern[next] === '?') next += 1;
                return { next: next, unbounded: m[1] === '' };
            }
            return null;
        }
        // 顶层也是隐式分组：{ complex, lastQuantified, hasAtom }
        var frames = [{ complex: false, lastQuantified: false, hasAtom: false }];
        // 无界量词（+ / * / {n,}）数量：>=3 个时 200 字符输入也可能指数级回溯
        // （如 .*a.*a.*a.*ab），统一拒绝；\d+\.\d+ 这类两个量词仍允许。
        var unbounded = 0;
        var i = 0;
        var n = pattern.length;
        while (i < n) {
            var ch = pattern[i];
            if (ch === '\\') {
                if (i + 1 >= n) return false;
                var escaped = pattern[i + 1];
                // 零宽断言不打断相邻量词检测（a?\Ba? 也是灾难性回溯形态）。
                if (escaped === 'b' || escaped === 'B') {
                    i += 2;
                    continue;
                }
                if (/[1-9]/.test(escaped) || escaped === 'k') return false;
                i += 2;
                var frameEsc = frames[frames.length - 1];
                frameEsc.hasAtom = true;
                var qEsc = readQuantifier(i);
                if (qEsc) {
                    if (frameEsc.lastQuantified) return false;
                    if (qEsc.unbounded && ++unbounded > 2) return false;
                    frameEsc.lastQuantified = true;
                    frameEsc.complex = true;
                    i = qEsc.next;
                } else {
                    frameEsc.lastQuantified = false;
                }
                continue;
            }
            if (ch === '[') {
                // 字符类整体算一个原子；类内反斜杠转义不影响外层括号栈
                i += 1;
                var closed = false;
                while (i < n) {
                    if (pattern[i] === '\\') {
                        i += 2;
                        continue;
                    }
                    if (pattern[i] === ']') {
                        i += 1;
                        closed = true;
                        break;
                    }
                    i += 1;
                }
                if (!closed) return false;
                var frameClass = frames[frames.length - 1];
                frameClass.hasAtom = true;
                var qClass = readQuantifier(i);
                if (qClass) {
                    if (frameClass.lastQuantified) return false;
                    if (qClass.unbounded && ++unbounded > 2) return false;
                    frameClass.lastQuantified = true;
                    frameClass.complex = true;
                    i = qClass.next;
                } else {
                    frameClass.lastQuantified = false;
                }
                continue;
            }
            if (ch === '(') {
                if (pattern[i + 1] === '?') return false;
                frames.push({ complex: false, lastQuantified: false, hasAtom: false });
                i += 1;
                continue;
            }
            if (ch === ')') {
                if (frames.length <= 1) return false;
                var group = frames.pop();
                var groupComplex = group.complex || !group.hasAtom;
                var parent = frames[frames.length - 1];
                var qGroup = readQuantifier(i + 1);
                if (qGroup) {
                    if (parent.lastQuantified || groupComplex) return false;
                    if (qGroup.unbounded && ++unbounded > 2) return false;
                    parent.lastQuantified = true;
                    parent.complex = true;
                    i = qGroup.next;
                } else {
                    parent.lastQuantified = false;
                    if (groupComplex) parent.complex = true;
                    i += 1;
                }
                parent.hasAtom = true;
                continue;
            }
            if (ch === '|') {
                var frameAlt = frames[frames.length - 1];
                frameAlt.complex = true;
                frameAlt.lastQuantified = false;
                i += 1;
                continue;
            }
            // 锚点为零宽断言：不重置 lastQuantified，避免 a?^a? 这类形态绕过。
            if (ch === '^' || ch === '$') {
                i += 1;
                continue;
            }
            // 量词出现在没有原子的位置（或连续量词）不合法
            if (ch === '+' || ch === '*' || ch === '?' || (ch === '{' && readQuantifier(i))) return false;
            // 普通字符（含非量词的 { }）视为一个原子
            var frameAtom = frames[frames.length - 1];
            frameAtom.hasAtom = true;
            var qAtom = readQuantifier(i + 1);
            if (qAtom) {
                if (frameAtom.lastQuantified) return false;
                if (qAtom.unbounded && ++unbounded > 2) return false;
                frameAtom.lastQuantified = true;
                frameAtom.complex = true;
                i = qAtom.next;
            } else {
                frameAtom.lastQuantified = false;
                i += 1;
            }
        }
        return frames.length === 1;
    }

    // 安全取点路径（'data.error' → frame.data.error；缺字段 → undefined）
    function getPath(obj, path) {
        if (!path) return undefined;
        var parts = String(path).split('.');
        var cur = obj;
        for (var i = 0; i < parts.length; i++) {
            if (cur === null || cur === undefined) return undefined;
            cur = cur[parts[i]];
        }
        return cur;
    }

    // 正则匹配：编译结果缓存（含失败 → null，坏正则不反复编译）；
    // 编译失败 → false，不让手写 settings.yaml 的坏正则炸掉事件流
    function safeRegexTest(pattern, value) {
        var re = regexCache.get(pattern);
        if (re === undefined) {
            if (!isSafeRegexPattern(pattern)) re = null;
            else
                try {
                    re = new RegExp(pattern);
                } catch (e) {
                    re = null;
                }
            if (regexCache.size >= REGEX_CACHE_MAX) regexCache.clear();
            regexCache.set(pattern, re);
        }
        return re ? re.test(value) : false;
    }

    // 比较用的数值化：纯数字 → Number；"HH:MM" → 当日分钟数；其余 → NaN。
    // 这样 gt/lt 既能写「工具耗时 > 5000」，也能写「时间 > 22:00」。
    function toComparable(value) {
        if (value === undefined || value === null) return NaN;
        var s = String(value);
        var m = /^(\d{1,2}):(\d{2})$/.exec(s);
        if (m) return Number(m[1]) * 60 + Number(m[2]);
        var n = Number(s);
        return isFinite(n) ? n : NaN;
    }

    // 单条件匹配。缺失字段语义：eq/ne/contains/regex/gt/lt 一律 false（"字段不存在"
    // 是否算"不等于"有歧义，判存在请用 exists），exists 显式判 undefined。
    // 字符串值先截断（RULE_VALUE_MAX）——约束输入规模。
    function condMatch(c, nframe) {
        if (!c || typeof c.field !== 'string' || !c.field) return false;
        var v = getPath(nframe, c.field);
        if (typeof v === 'string' && v.length > RULE_VALUE_MAX) v = v.slice(0, RULE_VALUE_MAX);
        switch (c.op) {
            case 'exists':
                return v !== undefined;
            case 'eq':
                return v !== undefined && String(v) === c.value;
            case 'ne':
                return v !== undefined && String(v) !== c.value;
            case 'contains':
                return typeof v === 'string' && v.indexOf(c.value) !== -1;
            case 'regex':
                return typeof v === 'string' && safeRegexTest(c.value, v);
            case 'gt':
            case 'lt': {
                var lhs = toComparable(v);
                var rhs = toComparable(c.value);
                if (!isFinite(lhs) || !isFinite(rhs)) return false;
                return c.op === 'gt' ? lhs > rhs : lhs < rhs;
            }
        }
        return false;
    }

    // 传感器帧 → 规则匹配用规范化帧（统一形状 + toolName 增强：
    // tool/result 帧本身无工具名，按调用键（callId / turn:step）从配对表回查
    // 上一次 tool/call，见 toolKey）
    function ruleFrameOf(frame, lastToolByStep, now) {
        var ev = (frame && frame.event) || {};
        // 时间维度：本地时钟 HH:MM 与星期（0=周日）。规则里可直接写
        // 「time gt 22:00」「dayOfWeek eq 0」，配合节日/作息类动作。
        var at = new Date(typeof now === 'number' && isFinite(now) ? now : Date.now());
        var n = {
            stream: frame.type || '',
            type: ev.type || (frame && frame.type) || '',
            sessionId: frame.sessionId,
            running: frame.running,
            items: frame.items,
            data: ev.data || {},
            time: String(at.getHours()).padStart(2, '0') + ':' + String(at.getMinutes()).padStart(2, '0'),
            dayOfWeek: String(at.getDay()),
        };
        if (ev.type === 'tool/call') {
            n.toolName = ev.data && typeof ev.data.name === 'string' ? ev.data.name : '';
        } else if (ev.type === 'tool/result') {
            var k = toolKey(ev.data || {});
            n.toolName = lastToolByStep[k] || '';
        }
        return n;
    }

    // 规则集匹配（纯函数）：返回 { fired: 命中规则数组, state: 新规则状态 }。
    // state = { lastFired: {id: ts}, lastToolByStep: {'call:<callId>'|'turn:step': name} }。
    // cooldown 在此钳制（双保险：normalizeRule 已钳，手写数据再兜一次）。
    function matchRules(rules, frame, state, now) {
        var st = state || { lastFired: Object.create(null), lastToolByStep: {} };
        var nframe = ruleFrameOf(frame, st.lastToolByStep, now);
        // tool/call 时记账工具名（配对表超 500 项整体重置，防长会话膨胀）
        var nextTool = st.lastToolByStep;
        var ev = frame && frame.type === 'session/event' ? frame.event || null : null;
        if (ev && ev.type === 'tool/call' && ev.data && typeof ev.data.name === 'string') {
            nextTool = Object.assign({}, st.lastToolByStep);
            if (Object.keys(nextTool).length > 500) nextTool = {};
            nextTool[toolKey(ev.data)] = ev.data.name;
        }
        var fired = [];
        var nextLast = st.lastFired;
        var touched = false;
        var list = rules || [];
        for (var i = 0; i < list.length; i++) {
            var r = list[i];
            if (!r || r.enable === false || !Array.isArray(r.when) || !r.when.length) continue;
            var cd = Math.min(
                Math.max(r.cooldownMs || RULE_MIN_COOLDOWN_MS, RULE_MIN_COOLDOWN_MS),
                RULE_MAX_COOLDOWN_MS
            );
            var last = Object.prototype.hasOwnProperty.call(st.lastFired, r.id)
                ? st.lastFired[r.id]
                : undefined;
            if (last !== undefined && now - last < cd) continue;
            var ok = true;
            for (var j = 0; j < r.when.length; j++) {
                if (!condMatch(r.when[j], nframe)) {
                    ok = false;
                    break;
                }
            }
            if (!ok) continue;
            if (!touched) {
                nextLast = Object.assign(Object.create(null), st.lastFired);
                touched = true;
            }
            nextLast[r.id] = now;
            fired.push(r);
        }
        return { fired: fired, state: { lastFired: nextLast, lastToolByStep: nextTool } };
    }

    // 规则清洗（手写 settings.yaml / 旧版数据 → 安全形状）。非法（id 不合规、
    // 条件缺字段、op 不在白名单、regex 编译失败）→ 整条丢弃返回 null。
    // 数量不设上限：宿主 schema 没有条件/动作数量约束，静默截断会让用户
    // 「保存后少了几条」，且下一次任意保存会把裁掉的内容持久化；只做逐条校验。
    // 注意：actions 不按 animEntry 过滤（自定义动作清单可能晚于设置加载），
    // 悬空 id 由运行时 onIntent 的池过滤兜底。
    function normalizeRule(r) {
        if (!r || typeof r !== 'object') return null;
        if (typeof r.id !== 'string' || !RULE_ID_RE.test(r.id)) return null;
        var when = [];
        if (Array.isArray(r.when)) {
            for (var i = 0; i < r.when.length; i++) {
                var c = r.when[i];
                if (!c || typeof c !== 'object') return null;
                if (typeof c.field !== 'string' || !c.field || c.field.length > 128) return null;
                if (COND_OPS.indexOf(c.op) === -1) return null;
                var val = String(c.value === undefined ? '' : c.value);
                if (val.length > 256) return null;
                // time 字段：把 9:05 规范成 09:05（eq 走字符串比较，必须补零）
                if (c.field === 'time') {
                    var tm = /^(\d{1,2}):(\d{2})$/.exec(val.trim());
                    if (tm) val = String(Number(tm[1])).padStart(2, '0') + ':' + tm[2];
                }
                if (c.op === 'regex') {
                    try {
                        new RegExp(val);
                    } catch (e) {
                        return null;
                    }
                    if (!isSafeRegexPattern(val)) return null;
                }
                when.push({ field: c.field, op: c.op, value: val });
            }
        }
        if (!when.length) return null;
        var acts = [];
        if (Array.isArray(r.actions)) {
            for (var k = 0; k < r.actions.length; k++) {
                var id = normalizeAnimId(String(r.actions[k]));
                if (id && id.length <= 64) acts.push(id);
            }
        }
        var pr = Math.round(Number(r.priority));
        if (!isFinite(pr)) pr = 3;
        var cd = Math.round(Number(r.cooldownMs));
        if (!isFinite(cd)) cd = 30000;
        var hd = Math.round(Number(r.holdMs));
        if (!isFinite(hd)) hd = 3000;
        return {
            id: r.id,
            enable: r.enable !== false,
            name: typeof r.name === 'string' ? r.name.slice(0, 64) : '',
            when: when,
            priority: Math.min(Math.max(pr, 0), 9),
            cooldownMs: Math.min(Math.max(cd, RULE_MIN_COOLDOWN_MS), RULE_MAX_COOLDOWN_MS),
            holdMs: Math.min(Math.max(hd, 0), 60000),
            actions: acts,
            bubble: typeof r.bubble === 'string' ? r.bubble.slice(0, 50) : '',
        };
    }

    function normalizeRules(list) {
        if (!Array.isArray(list)) return [];
        var out = [];
        var seen = new Set(); // id 去重：重复 id 会让 ruleMeta/冷却记账串扰，保留首条
        // 不按数量截断（宿主 schema 无上限；截断会静默丢用户规则）
        for (var i = 0; i < list.length; i++) {
            var r = normalizeRule(list[i]);
            if (r && !seen.has(r.id)) {
                seen.add(r.id);
                out.push(r);
            }
        }
        return out;
    }

    // 意图优先级查表：内置表 → 规则元数据（rule:<id>）→ -1（未知）
    function intentPriorityOf(id, ruleMeta) {
        var p = INTENT_PRIORITY[id];
        if (p !== undefined) return p;
        if (ruleMeta && id.lastIndexOf(RULE_PREFIX, 0) === 0) {
            var m = ruleMeta[id];
            return m ? Number(m.priority) || 0 : -1;
        }
        return -1;
    }

    // ============================================================================
    // 意图仲裁器（决策层）—— 工厂函数，纯逻辑 + setTimeout 调度
    // ============================================================================
    // 输入：活跃意图集合（感知层持续更新）；输出：当前应播放的意图。
    // 时序语义：
    //   - 升级（更高优先级意图出现）：debounceMs 后应用（工具快速连发不抖动）
    //   - 降级（当前意图消退）：lingerMs 后应用（动作不闪断）
    //   - 调度期间活跃集合再变：用最新集合重算（timer 刷新）
    // 应用时通过 subscribe 监听器通知（播放器抢占动作）。
    function createArbiter(opts) {
        var current = INTENT.IDLE;
        var timer = null;
        var listeners = new Set();
        var active = {};
        // 当前已排定的目标意图：只在"目标"真正变化时才重排 timer。
        // 否则流式输出（assistant/chunk，每秒数十帧）会持续 clear+重排 debounce，
        // 让已就绪的高优先级意图（错误/待确认）永远轮不到执行。
        var pendingTarget = null;

        var applyNow = () => {
            timer = null;
            pendingTarget = null;
            var next = highestIntent(active, opts.ruleMeta);
            if (next !== current) {
                current = next;
                listeners.forEach((fn) => fn(next));
            }
        };
        return {
            get current() {
                return current;
            },
            // 感知层每次活跃集合变化时调用
            update(nextActive) {
                active = nextActive;
                var raw = highestIntent(active, opts.ruleMeta);
                if (raw === current) {
                    if (timer) {
                        clearTimeout(timer);
                        timer = null;
                        pendingTarget = null;
                    }
                    return;
                }
                // 目标意图没变（同一高优先级意图持续存在，只是活跃集合被高频帧刷新）
                // → 保留已排定的 timer，不重排，否则 debounce 永不到期。
                if (timer && pendingTarget === raw) return;
                // 动态读 opts（设置保存后无需重建仲裁器即生效）
                var delay =
                    intentPriorityOf(raw, opts.ruleMeta) > intentPriorityOf(current, opts.ruleMeta)
                        ? opts.debounceMs
                        : opts.lingerMs;
                if (timer) clearTimeout(timer);
                pendingTarget = raw;
                timer = setTimeout(applyNow, delay);
            },
            subscribe(fn) {
                listeners.add(fn);
                return () => listeners.delete(fn);
            },
            dispose() {
                if (timer) clearTimeout(timer);
                timer = null;
                pendingTarget = null;
                listeners.clear();
            },
        };
    }

    // ============================================================================
    // 活动传感器（感知层）—— 订阅官方事件流，产出意图活跃集合
    // ============================================================================
    // 用 connection 服务的 api.events 双流（host + mux）：
    //   - host 流：会话运行状态翻转、Agent 出错
    //   - mux 流：会话事件透传（tool/call、assistant/chunk…）+ 审批/问答帧
    // 帧 → applyFrame（纯函数）→ 活跃集合 → onState 回调（仲裁器消费）。
    // ERROR 为"脉冲"意图：激活 errorHoldMs 后自动消退；反复出错会重置保持窗口。
    // 流结束（非主动 abort）→ 2 秒后重开（断线重连）。
    // 返回清理函数：abort 流 + 清定时器。
    // @returns {() => void} dispose
    function startActivitySensor(api, onState, opts) {
        var ctrl = new AbortController();
        var state = emptyIntentState();
        var sessionStates = new Map();
        var ruleStates = new Map();
        var mergeSessions = () => ({
            ...emptyIntentState(),
            active: Object.assign(
                Object.fromEntries(Object.entries(state.active).filter(([key]) => isRuleIntent(key))),
                ...Array.from(sessionStates.values(), (s) => s.active)
            ),
        });
        var reconnectTimer = null;
        var errorTimer = null;
        var disposed = false;
        // 规则状态（matchRules 纯函数维护：lastFired=冷却记账，
        // lastToolByStep=tool/result 的工具名配对表）+ 脉冲摘除定时器
        var ruleState = { lastFired: {}, lastToolByStep: {} };
        var ruleTimers = {};

        var publish = () => {
            if (!disposed) onState(state);
        };
        var clearError = () => {
            errorTimer = null;
            for (const s of sessionStates.values()) delete s.active[INTENT.ERROR];
            if (state.active[INTENT.ERROR]) {
                state = { ...state, active: { ...state.active } };
                delete state.active[INTENT.ERROR];
                publish();
            }
        };
        // 子代理（subagent）会话：宿主把子代理做成独立的子会话，它们会出现在会话
        // 列表里、各自发 turn/end 与审批帧 —— 但「用户在对话的会话」只有父会话。
        // 这里只把它们喂给宠物动作，通知与统计一律跳过。
        // 判定要查宿主会话目录，按会话缓存（同一会话的判定不会变）。
        var subagentCache = new Map();
        var isSubagentSession = (sessionId) => {
            if (!opts.isSubagentSession || !sessionId) return false;
            if (subagentCache.has(sessionId)) return subagentCache.get(sessionId);
            var value = false;
            try {
                value = opts.isSubagentSession(sessionId) === true;
            } catch (e) {
                value = false;
            }
            if (subagentCache.size > 200) subagentCache.clear();
            subagentCache.set(sessionId, value);
            return value;
        };
        // 只有这些帧会影响提示/统计；assistant/chunk 之类的高频帧不付判定成本
        var NOTIFY_RELEVANT_EVENTS = {
            'turn/start': true,
            'turn/end': true,
            'step/start': true,
            'assistant/message': true,
            'tool/call': true,
            'approval/asked': true,
            'approval/decided': true,
        };
        var notifyRelevant = (frame) => {
            if (frame.type !== 'session/event')
                return (
                    frame.type === 'approval/requested' ||
                    frame.type === 'approval/resolved' ||
                    frame.type === 'question/requested' ||
                    frame.type === 'question/resolved'
                );
            var ev = frame.event || {};
            return NOTIFY_RELEVANT_EVENTS[ev.type] === true;
        };
        var handle = (raw) => {
            // 解包 RpcRequest：api.events 流 yield 的是 { rpcId, payload: Frame }，
            // 业务字段（type/sessionId/event）都在 payload 里。
            var frame = raw && raw.payload ? raw.payload : raw;
            if (!frame) return;
            if (frame.type === 'activity/reset') {
                sessionStates.delete(frame.sessionId);
                ruleStates.delete(frame.sessionId);
                state = mergeSessions();
                publish();
                return;
            }
            // 通知与统计：不受感知范围（scope）限制——后台会话的完成提示依赖它。
            // 这里先记账与派发，后面 filter 只影响意图/规则/余额这些"宠物行为"。
            // 子代理会话（subagent）的回合属于实现细节：跳过提示与统计，动作照常。
            var subagent = notifyRelevant(frame) && isSubagentSession(frame.sessionId);
            if (opts.onNotify && !subagent) opts.onNotify(frame);
            if (!subagent && frame.type === 'session/event' && !frame.snapshot) {
                var ev0 = frame.event || {};
                var data0 = ev0.data || {};
                var stepMeta = { turn: data0.turn, step: data0.step };
                if (opts.onUsage && ev0.type === 'assistant/message' && data0.usage)
                    opts.onUsage(data0.usage, frame.sessionId, stepMeta);
                // 模型步数：一次 step/start = 一步（与 Harness 的「轮/步」统计同口径）
                if (opts.onStep && ev0.type === 'step/start') opts.onStep(frame.sessionId, stepMeta);
                if (opts.onTurn) {
                    if (ev0.type === 'turn/start')
                        opts.onTurn({
                            phase: 'start',
                            sessionId: frame.sessionId,
                            at: Date.now(),
                            seq: ev0.seq,
                            turn: ev0.data && ev0.data.turn,
                        });
                    else if (ev0.type === 'turn/end')
                        opts.onTurn({
                            phase: 'end',
                            sessionId: frame.sessionId,
                            at: Date.now(),
                            seq: ev0.seq,
                            turn: ev0.data && ev0.data.turn,
                            reason: ev0.data && ev0.data.reason,
                        });
                }
            }
            // 多会话感知范围过滤（scope=current 时只收当前会话帧）
            if (opts.filter && !opts.filter(frame)) return;
            // request/context 携带本次真实 provider/model（余额只跟当前会话）
            if (frame.type === 'session/event') {
                var ev1 = frame.event || {};
                if (
                    opts.onModel &&
                    (!frame.snapshot || ev1.type === 'model/selection') &&
                    (ev1.type === 'request/context' || ev1.type === 'model/selection') &&
                    ev1.data
                )
                    opts.onModel(ev1.data, frame.sessionId);
            }
            if (api.subscribeActivity) {
                const next = applyFrame(
                    sessionStates.get(frame.sessionId) || emptyIntentState(),
                    frame,
                    Date.now()
                );
                if (frame.snapshot) delete next.active[INTENT.ERROR];
                sessionStates.set(frame.sessionId, next);
                state = mergeSessions();
                if (frame.snapshot) {
                    const restored = matchRules(
                        [],
                        frame,
                        {
                            lastFired: ruleState.lastFired,
                            lastToolByStep: ruleStates.get(frame.sessionId) || {},
                        },
                        Date.now()
                    );
                    ruleStates.set(frame.sessionId, restored.state.lastToolByStep);
                }
            } else state = applyFrame(state, frame, Date.now());
            // 触发规则：applyFrame 之后匹配（读取器函数热更新——设置保存
            // 即生效，无需重建事件流）。命中 → 激活 rule:<id> 意图 + holdMs
            // 脉冲摘除（重触发刷新保持窗口；同 ERROR 的 errorTimer 模式）
            if (opts.rules && !frame.snapshot) {
                var ruleList = typeof opts.rules === 'function' ? opts.rules() : opts.rules;
                if (ruleList && ruleList.length) {
                    var nowMs = Date.now();
                    var scopedRuleState = api.subscribeActivity
                        ? {
                              lastFired: ruleState.lastFired,
                              lastToolByStep: ruleStates.get(frame.sessionId) || {},
                          }
                        : ruleState;
                    var mr = matchRules(ruleList, frame, scopedRuleState, nowMs);
                    ruleState = mr.state;
                    if (api.subscribeActivity) ruleStates.set(frame.sessionId, mr.state.lastToolByStep);
                    for (var fi = 0; fi < mr.fired.length; fi++) {
                        var fr = mr.fired[fi];
                        var iid = RULE_PREFIX + fr.id;
                        state = { ...state, active: { ...state.active, [iid]: nowMs } };
                        if (opts.onRuleFired) opts.onRuleFired(fr.id, nowMs);
                        if (ruleTimers[iid]) clearTimeout(ruleTimers[iid]);
                        ruleTimers[iid] = setTimeout(
                            (function (iid2, holdMs2) {
                                return function () {
                                    delete ruleTimers[iid2];
                                    if (state.active[iid2]) {
                                        state = { ...state, active: { ...state.active } };
                                        delete state.active[iid2];
                                        publish();
                                    }
                                };
                            })(iid, fr.holdMs),
                            fr.holdMs ?? 3000
                        );
                    }
                }
            }
            // ERROR 脉冲：激活后 errorHoldMs 自动消退（动态读 opts；支持函数——
            // 传入 arbOptsRef 读取器，设置自动保存即热生效，无需重建事件流）。
            // 每次「错误激活」（agent-error / 失败工具结果 / 错误回合结束）都先清旧
            // timer 再重新计时：3 秒内连续出错，保持窗口从最后一次重新开始，不会被
            // 第一次的 timer 提前清掉。
            if (state.active[INTENT.ERROR] && (!errorTimer || frameTouchesError(frame))) {
                if (errorTimer) clearTimeout(errorTimer);
                var holdMs = typeof opts.errorHoldMs === 'function' ? opts.errorHoldMs() : opts.errorHoldMs;
                errorTimer = setTimeout(clearError, holdMs ?? 3000);
            }
            publish();
        };
        var consume = async (openStream, gen) => {
            try {
                for await (var frame of openStream()) handle(frame);
            } catch (e) {
                // 流中断（含 abort）：统一走下面的重连判定
            }
            // 本代流已被新一轮 openStreams 取代（或已销毁）：不重连
            if (disposed || gen.signal.aborted) return;
            // 流正常结束或出错：延时重开。共享的重连定时器先清再排——
            // 双流同时断开时这里会各到一次，不清旧定时器会排两个
            // openStreams()，每开一对新流 → 订阅对翻倍（帧重复雪崩）
            if (reconnectTimer) clearTimeout(reconnectTimer);
            reconnectTimer = setTimeout(() => {
                reconnectTimer = null;
                openStreams();
            }, opts.reconnectMs || 2000);
        };
        var openStreams = () => {
            if (disposed) return;
            // abort 上一代流再开新的：单流断开重连时不复制仍健康的另一条
            ctrl.abort();
            ctrl = new AbortController();
            var gen = ctrl;
            consume(() => api.events.host({}, gen.signal), gen);
            consume(() => api.events.mux({}, gen.signal), gen);
        };
        var stopSubscription = api.subscribeActivity
            ? api.subscribeActivity(handle, opts)
            : (openStreams(), null);

        return () => {
            disposed = true;
            if (stopSubscription) stopSubscription();
            ctrl.abort();
            if (reconnectTimer) clearTimeout(reconnectTimer);
            if (errorTimer) clearTimeout(errorTimer);
            for (var k in ruleTimers) clearTimeout(ruleTimers[k]);
            ruleTimers = {};
        };
    }

    return {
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
    };
}
