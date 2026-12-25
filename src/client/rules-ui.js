/**
 * 触发规则编辑器：词汇表、模板、条件摘要与规则列表。
 * 事件匹配/冷却在 activity.js；依赖由 createRulesUi(deps) 注入。
 */
/** 简单模式只支持「事件类型 + 可选 toolName contains」；其它条件必须在高级模式编辑。 */
export function condsAreSimple(conds) {
    var list = conds || [];
    return (
        list.length >= 1 &&
        list.length <= 2 &&
        list.filter((c) => c.field === 'type' && c.op === 'eq').length === 1 &&
        list.every(
            (c) => (c.field === 'type' && c.op === 'eq') || (c.field === 'toolName' && c.op === 'contains')
        )
    );
}

export function createRulesUi({ h, react, kit, normalizeRule, isSafeRegexPattern, localizedAnimName }) {
    var { useState, useEffect } = react;
    var { ActionPicker, IconX, IconPlus, IconPlay, NumInput } = kit;

    // ---- 规则编辑词汇表（字段/op/事件类型下拉数据源） ----
    var FIELD_OPTS = [
        ['type', 'fieldType'],
        ['toolName', 'fieldTool'],
        ['sessionId', 'fieldSession'],
        ['running', 'fieldRunning'],
        ['data.error', 'fieldError'],
        // 时间维度：本地时钟 HH:MM 与星期（0=周日），配合 gt/lt 写作息类规则
        ['time', 'fieldTime'],
        ['dayOfWeek', 'fieldWeek'],
    ];
    var OP_OPTS = [
        ['eq', 'opEq'],
        ['ne', 'opNe'],
        ['contains', 'opContains'],
        ['regex', 'opRegex'],
        ['exists', 'opExists'],
        ['gt', 'opGt'],
        ['lt', 'opLt'],
    ];
    var EVENT_TYPES = [
        'tool/call',
        'tool/result',
        'turn/start',
        'turn/end',
        'step/start',
        'step/end',
        'assistant/chunk',
        'assistant/message',
        'user/message',
        'approval/requested',
        'approval/resolved',
        'question/requested',
        'question/resolved',
        'session/queue',
        'host/session-status',
        'host/agent-error',
    ];
    var EVENT_TYPE_KEYS = {
        'tool/call': 'eventToolCall',
        'tool/result': 'eventToolResult',
        'turn/start': 'eventTurnStart',
        'turn/end': 'eventTurnEnd',
        'step/start': 'eventStepStart',
        'step/end': 'eventStepEnd',
        'assistant/chunk': 'eventAssistantChunk',
        'assistant/message': 'eventAssistantMessage',
        'user/message': 'eventUserMessage',
        'approval/requested': 'eventApprovalRequested',
        'approval/resolved': 'eventApprovalResolved',
        'question/requested': 'eventQuestionRequested',
        'question/resolved': 'eventQuestionResolved',
        'session/queue': 'eventSessionQueue',
        'host/session-status': 'eventSessionStatus',
        'host/agent-error': 'eventAgentError',
    };
    // 新建规则的模板（预填条件；工具名 regex 留给用户填）
    var RULE_TEMPLATES = [
        ['tplToolCall', [{ field: 'type', op: 'eq', value: 'tool/call' }], ['coding']],
        [
            'tplToolErr',
            [
                { field: 'type', op: 'eq', value: 'tool/result' },
                { field: 'data.error', op: 'exists' },
            ],
            ['jump_scare'],
        ],
        ['tplAgentErr', [{ field: 'type', op: 'eq', value: 'host/agent-error' }], ['startled_awake']],
        ['tplTurnEnd', [{ field: 'type', op: 'eq', value: 'turn/end' }], ['happy_hop']],
        ['tplApproval', [{ field: 'type', op: 'eq', value: 'approval/requested' }], ['attentive_listening']],
    ];

    function fieldLabelOf(f, t) {
        for (var i = 0; i < FIELD_OPTS.length; i++) if (FIELD_OPTS[i][0] === f) return t(FIELD_OPTS[i][1]);
        return f || t('fieldCustom');
    }
    function eventLabelOf(value, t) {
        return EVENT_TYPE_KEYS[value] ? t(EVENT_TYPE_KEYS[value]) : value;
    }
    function opLabelOf(op, t) {
        for (var i = 0; i < OP_OPTS.length; i++) if (OP_OPTS[i][0] === op) return t(OP_OPTS[i][1]);
        return op;
    }
    // 条件摘要（列表行"当 … 且 … → 播放 N 个动画"）
    function condSummary(c, t) {
        if (c.field === 'type' && c.op === 'eq') return eventLabelOf(c.value, t);
        var s = fieldLabelOf(c.field, t) + ' ' + opLabelOf(c.op, t);
        if (c.op === 'exists') return s;
        return s + ' ' + (c.value === '' ? '∅' : c.value);
    }
    // 相对时间（s/m/h/d；通用符号，不做 i18n）
    function relTime(at, now) {
        var s = Math.max(0, Math.round((now - at) / 1000));
        if (s < 60) return s + 's';
        var m = Math.floor(s / 60);
        if (m < 60) return m + 'm';
        var hr = Math.floor(m / 60);
        if (hr < 24) return hr + 'h';
        return Math.floor(hr / 24) + 'd';
    }
    function newRuleId() {
        return 'r_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    }

    // 规则编辑器：条件行（字段下拉 + op 下拉 + 值）+ 优先级/冷却/保持/气泡 +
    // 动作池（复用 ActionPicker）+ 试触发。校验：≥1 条件、regex 可编译。
    function RuleEditor({ rule, isNew, options, onSave, onCancel, onTest, t }) {
        var [name, setName] = useState(rule.name || '');
        var [conds, setConds] = useState(
            (rule.when || []).map((c) => ({ field: c.field, op: c.op, value: c.value || '' }))
        );
        // 0 是合法值（priority 0 / holdMs 0），不能用 || 兜底改写默认值
        var numOr = (value, fallback) =>
            Number.isFinite(Number(value)) && value !== '' && value !== null ? Number(value) : fallback;
        var [priority, setPriority] = useState(numOr(rule.priority, 3));
        var [cooldownSec, setCooldownSec] = useState(
            Math.max(1, Math.round(numOr(rule.cooldownMs, 30000) / 1000))
        );
        var [holdSec, setHoldSec] = useState(Math.max(0, Math.round(numOr(rule.holdMs, 3000) / 1000)));
        var [bubble, setBubble] = useState(rule.bubble || '');
        var [actions, setActions] = useState((rule.actions || []).slice());
        var [touched, setTouched] = useState(false);
        var simpleRule = condsAreSimple(rule.when);
        var [advanced, setAdvanced] = useState(!isNew && !simpleRule);
        var patch = (fn) => {
            setTouched(true);
            fn();
        };
        var setCond = (i, part) =>
            patch(() =>
                setConds((cs) => {
                    var next = cs.map((c, j) => (j === i ? { ...c, ...part } : c));
                    if (part.op === 'exists') next[i] = { ...next[i], value: '' };
                    return next;
                })
            );
        var typeCondIndex = conds.findIndex((c) => c.field === 'type' && c.op === 'eq');
        var eventType = typeCondIndex >= 0 ? conds[typeCondIndex].value : 'turn/end';
        var toolCond = conds.find((c) => c.field === 'toolName');
        var setEventType = (value) =>
            patch(() =>
                setConds((cs) => {
                    var next = cs.filter(
                        (c) =>
                            c.field !== 'type' &&
                            (value === 'tool/call' || value === 'tool/result' || c.field !== 'toolName')
                    );
                    return [{ field: 'type', op: 'eq', value: value }].concat(next);
                })
            );
        var setSimpleTool = (value) =>
            patch(() =>
                setConds((cs) => {
                    var next = cs.filter((c) => c.field !== 'toolName');
                    return value.trim()
                        ? next.concat([{ field: 'toolName', op: 'contains', value: value }])
                        : next;
                })
            );
        // 内联 label 子元素：静态数组也统一带 key（消除 React 列表告警）
        var inline = (key0, label, control, hint, unit) =>
            h('label', { className: 'wp-sf-inline', key: key0, title: hint || undefined }, [
                label,
                h('span', {
                    key: key0 + '-c',
                    className: unit ? 'wp-rule-controlUnit' : 'wp-rule-control',
                    children: [control, unit ? h('span', { className: 'wp-rule-unit' }, unit) : null],
                }),
            ]);
        // 正则校验：语法错误 / 灾难性回撤形态（嵌套量词），任一命中禁保存
        var regexErr = null;
        conds.forEach((c) => {
            if (regexErr || c.op !== 'regex') return;
            try {
                new RegExp(c.value);
            } catch (e) {
                regexErr = 'syntax';
                return;
            }
            if (!isSafeRegexPattern(c.value)) regexErr = 'danger';
        });
        var build = () =>
            normalizeRule({
                id: rule.id,
                enable: rule.enable !== false,
                name: name.trim() || t('ruleNoName'),
                when: conds,
                priority: priority,
                cooldownMs: cooldownSec * 1000,
                holdMs: holdSec * 1000,
                actions: actions,
                bubble: bubble,
            });
        // 保存按钮必须反映 normalizeRule 的结果：自定义字段为空/超长等会返回 null，
        // 旧实现按钮照常可点、点了却没有任何反馈（用户以为按钮坏了）。
        var built = build();
        // normalizeRule 会过滤超过 64 字符/空 id 等非法 action；若保存结果与当前
        // 列表数量不一致，说明有条目会被静默丢弃，禁用保存并提示用户先移除。
        var actionsPreserved =
            !built || !Array.isArray(built.actions) || built.actions.length === actions.length;
        var canSave = conds.length >= 1 && !regexErr && !!built && actionsPreserved;
        var fieldSelect = (c, i) => {
            var known = FIELD_OPTS.some((f) => f[0] === c.field) || c.field === '';
            return h(
                'select',
                {
                    className: 'wp-sf-select',
                    value: known && c.field !== '' ? c.field : c.field === '' ? '' : '__custom__',
                    onChange: (e) =>
                        setCond(i, { field: e.target.value === '__custom__' ? 'data.' : e.target.value }),
                },
                FIELD_OPTS.map((f) => h('option', { key: f[0], value: f[0] }, t(f[1]))).concat([
                    h('option', { key: '__custom__', value: '__custom__' }, t('fieldCustom')),
                ])
            );
        };
        var valueInput = (c, i) => {
            if (c.op === 'exists') return null;
            if (c.field === 'type') {
                return h(
                    'select',
                    {
                        className: 'wp-sf-select',
                        value: c.value,
                        onChange: (e) => setCond(i, { value: e.target.value }),
                    },
                    h('option', { key: '', value: '' }, '—'),
                    EVENT_TYPES.map((et) => h('option', { key: et, value: et }, eventLabelOf(et, t)))
                );
            }
            return h('input', {
                className: 'wp-sf-input',
                value: c.value,
                onChange: (e) => setCond(i, { value: e.target.value }),
            });
        };
        if (isNew && !touched) {
            return h('div', {
                className: 'wp-rule-editor',
                children: [
                    h('div', {
                        className: 'wp-rule-templateBody',
                        children: [
                            h('div', { className: 'wp-rule-tplLabel' }, t('chooseTemplate')),
                            h('p', { className: 'wp-sf-customHint' }, t('templateHint')),
                            h('div', {
                                className: 'wp-rule-tpl',
                                children: RULE_TEMPLATES.map((tpl) =>
                                    h(
                                        'button',
                                        {
                                            type: 'button',
                                            key: tpl[0],
                                            className: 'wp-rule-btn',
                                            onClick: () =>
                                                patch(() => {
                                                    var tplConds = tpl[1].map((c) => ({ ...c }));
                                                    setName(t(tpl[0]));
                                                    setConds(tplConds);
                                                    setActions((tpl[2] || []).slice());
                                                    // 模板含简单模式无法表达的条件（如 tplToolErr 的
                                                    // data.error exists）时自动进高级模式，避免条件被隐藏。
                                                    setAdvanced(!condsAreSimple(tplConds));
                                                }),
                                        },
                                        t(tpl[0])
                                    )
                                ).concat([
                                    h(
                                        'button',
                                        {
                                            type: 'button',
                                            key: 'blank',
                                            className: 'wp-rule-btn',
                                            onClick: () =>
                                                patch(() => {
                                                    setConds([
                                                        { field: 'type', op: 'eq', value: 'turn/end' },
                                                    ]);
                                                    setAdvanced(true);
                                                }),
                                        },
                                        t('tplBlank')
                                    ),
                                ]),
                            }),
                        ],
                    }),
                    h('div', {
                        className: 'wp-rule-templateActions',
                        children: [
                            h(
                                'button',
                                { type: 'button', className: 'wp-rule-btn', onClick: onCancel },
                                t('cancelRule')
                            ),
                        ],
                    }),
                ],
            });
        }
        return h('div', {
            className: 'wp-rule-editor',
            children: [
                h('div', {
                    className: 'wp-rule-editorHead',
                    children: [
                        h('label', {
                            className: 'wp-rule-editorName',
                            children: [
                                t('ruleName'),
                                h('input', {
                                    className: 'wp-sf-input',
                                    value: name,
                                    onChange: (e) => patch(() => setName(e.target.value)),
                                }),
                            ],
                        }),
                    ],
                }),
                h('div', {
                    className: 'wp-rule-natural',
                    children: [
                        h('div', {
                            className: 'wp-rule-sentenceGroup',
                            children: [
                                h('span', { className: 'wp-rule-sentenceWord' }, t('ruleWhenNatural')),
                                h('div', {
                                    className: 'wp-rule-sentenceControls',
                                    children: [
                                        h(
                                            'select',
                                            {
                                                className: 'wp-sf-select',
                                                value: eventType,
                                                onChange: (e) => setEventType(e.target.value),
                                            },
                                            EVENT_TYPES.map((et) =>
                                                h('option', { key: et, value: et }, eventLabelOf(et, t))
                                            )
                                        ),
                                        (eventType === 'tool/call' || eventType === 'tool/result') &&
                                            h('input', {
                                                className: 'wp-sf-input',
                                                placeholder: t('toolNameOptional'),
                                                value: toolCond ? toolCond.value : '',
                                                onChange: (e) => setSimpleTool(e.target.value),
                                            }),
                                    ],
                                }),
                            ],
                        }),
                        h('div', {
                            className: 'wp-rule-sentenceGroup wp-rule-resultGroup',
                            children: [
                                h('span', { className: 'wp-rule-sentenceWord' }, t('ruleThenNatural')),
                                h('div', {
                                    className: 'wp-rule-actionPicker',
                                    title: t('ruleActionLabel'),
                                    children: [
                                        h(ActionPicker, {
                                            value: actions,
                                            options: (options || []).filter(
                                                (id) => typeof id === 'string' && id.length <= 64
                                            ),
                                            onChange: (v) => patch(() => setActions(v)),
                                            t,
                                        }),
                                    ],
                                }),
                            ],
                        }),
                    ],
                }),
                !actions.length &&
                    h('p', { className: 'wp-sf-customHint wp-rule-missing' }, t('ruleMissingActions')),
                h(
                    'button',
                    {
                        type: 'button',
                        className: 'wp-rule-btn wp-rule-advanced',
                        'aria-expanded': advanced,
                        disabled: advanced && !condsAreSimple(conds),
                        onClick: () => {
                            if (advanced && !condsAreSimple(conds)) return;
                            setAdvanced(!advanced);
                        },
                    },
                    advanced ? t('hideAdvanced') : t('advancedMode')
                ),
                advanced &&
                    h('div', {
                        key: 'advanced',
                        className: 'wp-rule-advancedPanel',
                        children: [
                            h('div', { key: 'conds', className: 'wp-rule-conditions' }, [
                                h('div', { key: 'hint', className: 'wp-rule-condTitle' }, t('ruleWhen')),
                                conds.map((c, i) =>
                                    h('div', {
                                        className: 'wp-rule-cond',
                                        key: i,
                                        children: [
                                            fieldSelect(c, i),
                                            h(
                                                'select',
                                                {
                                                    className: 'wp-sf-select',
                                                    value: c.op,
                                                    onChange: (e) => setCond(i, { op: e.target.value }),
                                                },
                                                OP_OPTS.map((o) =>
                                                    h('option', { key: o[0], value: o[0] }, t(o[1]))
                                                )
                                            ),
                                            valueInput(c, i),
                                            // 自定义路径（字段不在预设表）：文本输入点路径（任何 op 下都可编辑）
                                            !FIELD_OPTS.some((f) => f[0] === c.field)
                                                ? h('input', {
                                                      className: 'wp-sf-input',
                                                      placeholder: t('fieldCustomPh'),
                                                      value: c.field,
                                                      onChange: (e) => setCond(i, { field: e.target.value }),
                                                  })
                                                : null,
                                            h(
                                                'button',
                                                {
                                                    type: 'button',
                                                    className: 'wp-rule-btn',
                                                    'aria-label': t('deleteRule'),
                                                    onClick: () =>
                                                        patch(() =>
                                                            setConds((cs) => cs.filter((_, j) => j !== i))
                                                        ),
                                                },
                                                h(IconX, { className: 'wp-sf-icon' })
                                            ),
                                        ],
                                    })
                                ),
                                h(
                                    'button',
                                    {
                                        type: 'button',
                                        key: 'addCond',
                                        className: 'wp-sf-add',
                                        onClick: () =>
                                            patch(() =>
                                                setConds((cs) =>
                                                    cs.concat([{ field: 'type', op: 'eq', value: '' }])
                                                )
                                            ),
                                    },
                                    [h(IconPlus, { className: 'wp-sf-icon' }), t('addCond')]
                                ),
                                regexErr === 'syntax' &&
                                    h('p', { key: 'rxErr', className: 'wp-rule-error' }, t('invalidRegex')),
                                regexErr === 'danger' &&
                                    h(
                                        'p',
                                        { key: 'rxDanger', className: 'wp-rule-error' },
                                        t('dangerousRegex')
                                    ),
                            ]),
                            h('div', {
                                className: 'wp-rule-timing',
                                children: [
                                    inline(
                                        'cd',
                                        t('ruleCooldown'),
                                        h(NumInput, {
                                            value: cooldownSec,
                                            step: '1',
                                            min: 1,
                                            max: 3600,
                                            onChange: (v) => patch(() => setCooldownSec(v)),
                                        }),
                                        t('hintRuleCooldown'),
                                        t('ruleSecondsShort')
                                    ),
                                    advanced &&
                                        inline(
                                            'hold',
                                            t('ruleHold'),
                                            h(NumInput, {
                                                value: holdSec,
                                                step: '1',
                                                min: 0,
                                                max: 60,
                                                onChange: (v) => patch(() => setHoldSec(v)),
                                            }),
                                            t('hintRuleHold'),
                                            t('ruleSecondsShort')
                                        ),
                                    inline(
                                        'bub',
                                        t('ruleBubble'),
                                        h('input', {
                                            className: 'wp-sf-input',
                                            value: bubble,
                                            maxLength: 50,
                                            onChange: (e) => patch(() => setBubble(e.target.value)),
                                        }),
                                        t('hintRuleBubble')
                                    ),
                                ],
                            }),
                            h('label', {
                                className: 'wp-rule-priority',
                                title: t('hintRulePriority'),
                                children: [
                                    h('span', { className: 'wp-rule-priorityLabel' }, t('rulePriority')),
                                    h('input', {
                                        type: 'range',
                                        min: 0,
                                        max: 9,
                                        step: 1,
                                        className: 'wp-rule-prio',
                                        value: priority,
                                        onChange: (e) =>
                                            patch(() => setPriority(parseInt(e.target.value, 10) || 0)),
                                    }),
                                    h('span', { className: 'wp-rule-priorityValue' }, String(priority)),
                                ],
                            }),
                        ],
                    }),
                h('div', {
                    className: 'wp-rule-actions',
                    children: [
                        h(
                            'button',
                            { type: 'button', className: 'wp-rule-btn', onClick: () => onTest(build()) },
                            [h(IconPlay, { className: 'wp-sf-icon' }), t('testRule')]
                        ),
                        !canSave && h('span', { className: 'wp-rule-invalid' }, t('ruleInvalid')),
                        h('div', {
                            className: 'wp-rule-actionEnd',
                            children: [
                                h(
                                    'button',
                                    { type: 'button', className: 'wp-rule-btn', onClick: onCancel },
                                    t('cancelRule')
                                ),
                                h(
                                    'button',
                                    {
                                        type: 'button',
                                        className: 'wp-rule-btn wp-rule-btnPrimary',
                                        disabled: !canSave,
                                        onClick: () => {
                                            var r = build();
                                            if (r) onSave(r);
                                        },
                                    },
                                    t('saveRule')
                                ),
                            ],
                        }),
                    ],
                }),
            ],
        });
    }

    // 规则列表 + 新建/编辑入口（编辑态本地化在 RulesSection，draft.rules 由
    // SettingsForm 的 onPatch 持有）。ruleUi：{ firedAt, onTest }（来自
    // ruleRuntime；SSR/无运行时环境为安全默认值）
    function RulesSection({ rules, onPatch, t, options, ruleUi }) {
        var [editing, setEditing] = useState(null); // null | { isNew, rule }
        var [, tickNow] = useState(0);
        var firedAt = (ruleUi && ruleUi.firedAt) || {};
        var onTest = ruleUi && ruleUi.onTest;
        var update = (next) => onPatch((d) => ({ ...d, rules: next }));
        var hasFired = Object.keys(firedAt).length > 0;
        // “上次触发 Ns”需要每秒刷新，否则界面会永远停在触发那一刻的相对时间。
        useEffect(() => {
            if (!hasFired || editing) return;
            var timer = setInterval(() => tickNow((n) => n + 1), 1000);
            return () => clearInterval(timer);
        }, [hasFired, !!editing]);
        var now = Date.now();
        return h('div', { key: 'rules' }, [
            !editing &&
                h('div', { key: 'list', className: 'wp-rule-list' }, [
                    (rules || []).map((r) =>
                        h('div', {
                            key: r.id,
                            className: 'wp-rule-item',
                            children: [
                                h('div', {
                                    className: 'wp-rule-head',
                                    children: [
                                        h('input', {
                                            type: 'checkbox',
                                            className: 'wp-sf-checkbox',
                                            checked: r.enable !== false,
                                            'aria-label': r.name || t('ruleNoName'),
                                            onChange: () =>
                                                update(
                                                    rules.map((x) =>
                                                        x.id === r.id
                                                            ? { ...x, enable: !(x.enable !== false) }
                                                            : x
                                                    )
                                                ),
                                        }),
                                        h('div', {
                                            className: 'wp-rule-titleBlock',
                                            children: [
                                                h(
                                                    'span',
                                                    { className: 'wp-rule-name' },
                                                    r.name || t('ruleNoName')
                                                ),
                                            ],
                                        }),
                                        h(
                                            'button',
                                            {
                                                type: 'button',
                                                className: 'wp-rule-btn',
                                                onClick: () =>
                                                    setEditing({
                                                        isNew: false,
                                                        rule: {
                                                            ...r,
                                                            when: r.when.map((c) => ({ ...c })),
                                                        },
                                                    }),
                                            },
                                            t('editRule')
                                        ),
                                        h(
                                            'button',
                                            {
                                                type: 'button',
                                                className: 'wp-rule-btn wp-rule-btnDestructive',
                                                onClick: () => update(rules.filter((x) => x.id !== r.id)),
                                            },
                                            t('deleteRule')
                                        ),
                                    ],
                                }),
                                h(
                                    'div',
                                    { className: 'wp-rule-sum' },
                                    t('ruleWhenNatural') +
                                        ' ' +
                                        (r.when || [])
                                            .map((c) => condSummary(c, t))
                                            .join(t('ruleConditionJoin')) +
                                        ' → ' +
                                        t('ruleActionLabel') +
                                        ' ' +
                                        ((r.actions || [])
                                            .map((id) => localizedAnimName(id, t))
                                            .join(t('ruleActionJoin')) || t('ruleMissingActions'))
                                ),
                                h('div', {
                                    className: 'wp-rule-meta',
                                    children: [
                                        h(
                                            'span',
                                            null,
                                            Math.round((r.cooldownMs || 30000) / 1000) +
                                                ' ' +
                                                t('repeatEvery')
                                        ),
                                        h(
                                            'span',
                                            null,
                                            t('lastFired') +
                                                ' ' +
                                                (firedAt[r.id]
                                                    ? relTime(firedAt[r.id], now)
                                                    : t('neverFired'))
                                        ),
                                        onTest &&
                                            h(
                                                'button',
                                                {
                                                    type: 'button',
                                                    className: 'wp-rule-btn',
                                                    onClick: () => onTest(r),
                                                },
                                                [h(IconPlay, { className: 'wp-sf-icon' }), t('testRule')]
                                            ),
                                    ],
                                }),
                            ],
                        })
                    ),
                    h(
                        'button',
                        {
                            type: 'button',
                            key: 'add',
                            className: 'wp-sf-add wp-rule-add',
                            onClick: () =>
                                setEditing({
                                    isNew: true,
                                    rule: {
                                        id: newRuleId(),
                                        enable: true,
                                        name: '',
                                        when: [{ field: 'type', op: 'eq', value: 'tool/call' }],
                                        priority: 3,
                                        cooldownMs: 30000,
                                        holdMs: 3000,
                                        actions: [],
                                        bubble: '',
                                    },
                                }),
                        },
                        [h(IconPlus, { className: 'wp-sf-icon' }), t('addRule')]
                    ),
                    !(rules || []).length &&
                        h('p', { key: 'empty', className: 'wp-sf-customHint' }, t('ruleEmpty')),
                ]),
            editing &&
                h(RuleEditor, {
                    rule: editing.rule,
                    isNew: editing.isNew,
                    options,
                    t,
                    onTest: onTest || function () {},
                    onCancel: () => setEditing(null),
                    onSave: (saved) => {
                        update(
                            editing.isNew
                                ? rules.concat([saved])
                                : rules.map((x) => (x.id === saved.id ? saved : x))
                        );
                        setEditing(null);
                    },
                }),
        ]);
    }

    // 设置表单（纯展示）：数据与保存由 SettingsCard 持有，拆出便于 SSR 结构测试。
    // custom：{ ids: 自定义动作 id 数组, display, onRefresh } —— 缺省按空处理。
    // ruleUi：{ firedAt, onTest } —— 规则触发时间戳 + 试触发回调，缺省安全。
    // 数字输入：旧实现是"受控输入 + 每次按键都钳制"，用户键入 300 会得到
    // 3→钳成 220 →再键成 2200→钳成 900，根本无法用键盘输入常见值。
    // 现在保留本地字符串草稿，只在失焦/回车时解析并钳制后提交。

    return {
        RuleEditor,
        RulesSection,
        EVENT_TYPES,
        RULE_TEMPLATES,
        relTime,
        condSummary,
        condsAreSimple,
    };
}
