/**
 * 设置界面与国际化：插件页卡片、动作选择器、触发规则编辑器、8 语言词典桥接。
 *
 * 与 index.js 的边界：
 * - 本文件只负责“表单长什么样、保存什么”，不驱动桌宠动画；
 * - 宿主/设置服务、动画目录、配置合并等通过 createUi(deps) 注入，便于单独测试；
 * - DSH 的 React 只能由宿主提供，所以 h / hooks 也从 deps 传入，不在这里 import React。
 */
/** 保存失败时附加的本地化详情键：不把宿主/传输层的原始英文报错拼进界面。 */
export function saveErrorDetailKey(error) {
    return error && error.code === 'settings/timeout' ? 'saveTimeout' : 'saveHostError';
}

export function createUi(deps) {
    var {
        react,
        h,
        ANIMS,
        mergeConfig,
        diffConfigPatch,
        SETTINGS_NS,
        probeVideoFile,
        customVideoWarnings,
        enterSettingsPanel,
        leaveSettingsPanel,
        i18n,
        kit,
        rulesUi,
        prefersReducedMotion,
        createSystemNotifier,
        notificationEnvironment,
        MOVES,
        CLICKS,
        ACTIVITY_PRESETS,
        DEFAULT_NOTIFY,
        DEFAULT_BALANCE,
    } = deps;
    var { useState, useEffect, useRef } = react;
    var { useTranslate } = i18n;
    var { ActionPicker, NumInput, IconPlus, IconChevron } = kit;
    var { RuleEditor, RulesSection, EVENT_TYPES, RULE_TEMPLATES, relTime, condSummary } = rulesUi;

    // ============================================================================
    // 设置卡片—— 注册进官方"设置 → 插件"页（settings.plugin.item）
    // ============================================================================
    // 表单内容：意图→动作映射（多选）、动作池启用（多选）、显示与行为设置（开关/预设/下拉）。
    // 保存走 api.settings.update（宿主 schemastery 校验 + 持久化 settings.yaml），
    // 成功后配置存储刷新 → 宠物热生效（无需重启）。
    // 全部动画 id（配置值域）
    var ALL_ANIMS = ANIMS.map((a) => a.id);
    // 意图标签（翻译键）
    var INTENT_LABELS = {
        working: 'intentWorking',
        coding: 'intentCoding',
        reading: 'intentReading',
        researching: 'intentResearching',
        thinking: 'intentThinking',
        waitingUser: 'intentWaitingUser',
        listening: 'intentListening',
        error: 'intentError',
    };

    var INTENT_HINTS = {
        working: 'hintIntentWorking',
        coding: 'hintIntentCoding',
        reading: 'hintIntentReading',
        researching: 'hintIntentResearching',
        thinking: 'hintIntentThinking',
        waitingUser: 'hintIntentWaitingUser',
        listening: 'hintIntentListening',
        error: 'hintIntentError',
    };

    // ---- 国际化字典（locale 命名空间 'whale-pet'） ----
    function SettingsSummary({ locale }) {
        var t = useTranslate(locale);
        return t('desc');
    }

    function SettingsForm({
        draft,
        onPatch,
        saving,
        savedAt,
        error,
        open,
        onToggle,
        unsaved,
        custom,
        ruleUi,
        t,
        bare = false,
        loading = false,
    }) {
        var behavior = draft.behavior || {};
        var customIds =
            custom && Array.isArray(custom.ids)
                ? custom.ids.filter((id) => String(id).length <= 64 && ALL_ANIMS.indexOf(id) === -1)
                : [];
        // 桌宠层收起由 SettingsCard 负责（覆盖加载中/读取失败状态）。
        var uploadInputRef = useRef(null);
        var [uploadState, setUploadState] = useState({ busy: false, message: null, error: false });
        // 系统"减少动态效果"偏好（响应式）：开启时交互动效被运行时强制关闭，
        // 开关需如实反映生效状态（未勾选 + 禁用）；OS 偏好变化时实时同步 UI
        var [reducedMotion, setReducedMotion] = useState(prefersReducedMotion());
        useEffect(() => {
            var mq = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
            if (!mq) return;
            var onChange = (e) => setReducedMotion(e.matches);
            if (mq.addEventListener) mq.addEventListener('change', onChange);
            else mq.addListener(onChange); // 旧实现兜底
            return () => {
                if (mq.removeEventListener) mq.removeEventListener('change', onChange);
                else mq.removeListener(onChange);
            };
        }, []);
        // 系统通知能力与授权状态：决定「系统通知」开关是否可用
        var notifierRef = useRef(null);
        if (!notifierRef.current) notifierRef.current = createSystemNotifier();
        var notifyEnv = notificationEnvironment(typeof window !== 'undefined' ? window : null);
        var [sysPerm, setSysPerm] = useState(() => notifierRef.current.permission());
        var requestNotifyPermission = () => {
            notifierRef.current.requestPermission().then((perm) => setSysPerm(perm));
        };
        var uploadCustomFile = (event) => {
            var file = event.target.files && event.target.files[0];
            event.target.value = '';
            if (!file) return;
            if (!/\.(webm|mp4)$/i.test(file.name) || file.size <= 0) {
                setUploadState({ busy: false, message: t('uploadCustomInvalid'), error: true });
                return;
            }
            var actionStem = file.name.replace(/\.[^.]+$/, '');
            if (!actionStem || actionStem.length > 64) {
                setUploadState({ busy: false, message: t('uploadCustomInvalid'), error: true });
                return;
            }
            if (ALL_ANIMS.indexOf(actionStem) !== -1) {
                setUploadState({ busy: false, message: t('uploadCustomExists'), error: true });
                return;
            }
            if (file.size > 64 * 1024 * 1024) {
                setUploadState({ busy: false, message: t('uploadCustomTooLarge'), error: true });
                return;
            }
            setUploadState({ busy: true, message: t('uploadingCustom'), error: false });
            // 上传前先读元数据：只给建议、不阻断（元数据读不到也照常上传）
            probeVideoFile(file)
                .then((meta) => {
                    var warnings = customVideoWarnings(meta, file);
                    if (warnings.length) {
                        var list = warnings.map((key) => t(key)).join('；');
                        if (!window.confirm(t('uploadCustomWarn').replace('{list}', () => list))) return null;
                    }
                    return warnings;
                })
                .then((warnings) => {
                    if (warnings === null) {
                        setUploadState({ busy: false, message: null, error: false });
                        return null;
                    }
                    return Promise.resolve(
                        custom && custom.onUpload
                            ? custom.onUpload(file)
                            : Promise.reject(new Error('upload-failed'))
                    ).then(() =>
                        setUploadState({
                            busy: false,
                            message:
                                t('uploadCustomDone') +
                                (warnings && warnings.length
                                    ? ' · ' + warnings.map((key) => t(key)).join(' · ')
                                    : ''),
                            error: false,
                        })
                    );
                })
                .catch((uploadError) => {
                    var code = uploadError ? uploadError.message : 'upload-failed';
                    var key =
                        code === 'file-exists'
                            ? 'uploadCustomExists'
                            : code === 'invalid-file-size' || code === 'storage-quota-exceeded'
                              ? 'uploadCustomTooLarge'
                              : code === 'invalid-file-name'
                                ? 'uploadCustomInvalid'
                                : code === 'upload-api-unavailable'
                                  ? 'uploadCustomUnavailable'
                                  : 'uploadCustomFailed';
                    setUploadState({ busy: false, message: t(key), error: true });
                });
        };
        var deleteCustomAction = (id) => {
            if (!custom || !custom.onDelete) return;
            if (ALL_ANIMS.indexOf(id) !== -1) return; // 防御：内置动画 id 不参与自定义删除
            if (!window.confirm(t('deleteCustomConfirm').replace('{name}', () => id))) return;
            setUploadState({ busy: true, message: t('deletingCustom'), error: false });
            Promise.resolve(custom.onDelete(id))
                .then(() => {
                    onPatch((d) => ({
                        ...d,
                        intents: Object.fromEntries(
                            Object.entries(d.intents || {}).map(([key, ids]) => [
                                key,
                                (ids || []).filter((x) => x !== id),
                            ])
                        ),
                        pools: Object.fromEntries(
                            Object.entries(d.pools || {}).map(([key, ids]) => [
                                key,
                                (ids || []).filter((x) => x !== id),
                            ])
                        ),
                        rules: (d.rules || []).map((rule) => ({
                            ...rule,
                            actions: (rule.actions || []).filter((x) => x !== id),
                        })),
                    }));
                    setUploadState({ busy: false, message: t('deleteCustomDone'), error: false });
                })
                .catch((deleteError) => {
                    var key =
                        deleteError && deleteError.message === 'delete-api-unavailable'
                            ? 'deleteCustomUnavailable'
                            : 'deleteCustomFailed';
                    setUploadState({ busy: false, message: t(key), error: true });
                });
        };
        // 字段行（紧凑）：label 左 + 控件右，同一行；提示信息常显在 label 下方
        var field = (labelText, control, hintText, extraClass, tooltipText) =>
            h('div', {
                className: 'wp-sf-field' + (extraClass ? ' ' + extraClass : ''),
                children: [
                    h('div', {
                        className: 'wp-sf-label',
                        title: tooltipText || hintText || undefined,
                        children: [
                            labelText,
                            hintText && h('span', { className: 'wp-sf-fieldHint' }, hintText),
                        ],
                    }),
                    h('div', { className: 'wp-sf-control', children: control }),
                ],
            });
        var panel = (title, hint, content, extraClass) =>
            h('section', {
                className: 'wp-sf-panel' + (extraClass ? ' ' + extraClass : ''),
                children: [
                    h('div', {
                        className: 'wp-sf-sectionHead',
                        children: [
                            h('h3', { className: 'wp-sf-section' }, title),
                            hint && h('p', { className: 'wp-sf-sectionHint' }, hint),
                        ],
                    }),
                    content,
                ],
            });
        var numInput = (value, onChange, step, min, max) =>
            h(NumInput, { value: value, onChange: onChange, step: step, min: min, max: max });
        var singleSelect = (value, options, onChange) =>
            h('select', {
                className: 'wp-sf-select',
                value: value,
                onChange: (e) => onChange(e.target.value),
                children: options.map((o) => h('option', { key: o[0], value: o[0] }, o[1])),
            });
        var setIntent = (key) => (v) => onPatch((d) => ({ ...d, intents: { ...d.intents, [key]: v } }));
        var setPool = (key) => (v) => onPatch((d) => ({ ...d, pools: { ...d.pools, [key]: v } }));

        // 意图映射行：chips 选择器（留空 = 回落自主链）；自定义动作可被意图映射选中
        var intentRows = Object.keys(INTENT_LABELS).map((key) =>
            field(
                t(INTENT_LABELS[key]),
                h(ActionPicker, {
                    value: draft.intents[key] || [],
                    options: ALL_ANIMS.concat(customIds),
                    onChange: setIntent(key),
                    t,
                }),
                null,
                'wp-sf-fieldIntent',
                t(INTENT_HINTS[key])
            )
        );
        // 自主行为池行（自定义动作可加入动作池；移动/点击姿态需专用语义，保持内置）
        var poolLabels = { acts: t('poolActs'), moves: t('poolMoves'), clicks: t('poolClicks') };
        var poolOptions = { acts: ALL_ANIMS.concat(customIds), moves: MOVES, clicks: CLICKS };
        var poolHints = { acts: t('hintActs'), moves: t('hintMoves'), clicks: t('hintClicks') };
        var poolRows = ['acts', 'moves', 'clicks'].map((key) =>
            field(
                poolLabels[key],
                h(ActionPicker, {
                    value: draft.pools[key] || [],
                    options: poolOptions[key],
                    onChange: setPool(key),
                    t,
                }),
                poolHints[key]
            )
        );
        // 显示与行为设置：面向用户的开关、四角位置和活跃程度预设（一行多个控件）
        var activityLevel = Object.keys(ACTIVITY_PRESETS).reduce((best, key) => {
            var score = ['idleProb', 'turnProb', 'actProb', 'moveProb'].reduce(
                (sum, field) => sum + Math.pow((behavior[field] || 0) - ACTIVITY_PRESETS[key][field], 2),
                0
            );
            return !best || score < best.score ? { key, score } : best;
        }, null).key;
        var setActivityLevel = (level) =>
            onPatch((d) => ({ ...d, behavior: { ...d.behavior, ...ACTIVITY_PRESETS[level] } }));
        var toggleItem = (key, label, hint, checked, onChange, disabled) =>
            h('label', {
                key,
                className: 'wp-sf-toggleItem' + (disabled ? ' wp-sf-toggleSuspended' : ''),
                children: [
                    h('span', {
                        className: 'wp-sf-toggleText',
                        children: [
                            h('span', { className: 'wp-sf-toggleTitle' }, label),
                            h('span', { className: 'wp-sf-toggleHint' }, hint),
                        ],
                    }),
                    h('input', {
                        type: 'checkbox',
                        className: 'wp-sf-checkbox',
                        checked,
                        onChange,
                        disabled,
                    }),
                ],
            });
        var settingItem = (key, label, hint, control) =>
            h('label', {
                key,
                className: 'wp-sf-settingItem',
                children: [
                    h('span', {
                        className: 'wp-sf-settingLabel',
                        children: [
                            h('span', { className: 'wp-sf-settingTitle' }, label),
                            hint && h('span', { className: 'wp-sf-settingHint' }, hint),
                        ],
                    }),
                    control,
                ],
            });
        // 回合提示：只暴露一个总开关。系统通知何时用由运行时判定（页面不可见时），
        // 这里只在"开着但系统通知还没准备好"时给一行状态 + 授权按钮。
        var notifySettings = draft.notify || DEFAULT_NOTIFY;
        var notifyEnabled = notifySettings.enabled !== false;
        var patchNotify = (key, value) =>
            onPatch((d) => ({ ...d, notify: { ...(d.notify || DEFAULT_NOTIFY), [key]: value } }));
        var systemAvailable = notifyEnv.secure && notifyEnv.supported;
        var permText = !notifyEnv.supported
            ? t('notifyPermUnsupported')
            : !notifyEnv.secure
              ? t('notifyPermInsecure')
              : sysPerm === 'denied'
                ? t('notifyPermDenied')
                : sysPerm === 'granted'
                  ? t('notifyPermReady')
                  : t('notifyPermAsk');
        // 授权就绪时不需要任何状态行；其它情况（未授权/被拒/非安全上下文/不支持）才提示
        var notifyWarn =
            notifyEnabled && sysPerm !== 'granted'
                ? h('div', {
                      className: 'wp-sf-notifyStatus',
                      children: [
                          h('p', { className: 'wp-sf-customHint' }, permText),
                          systemAvailable && sysPerm === 'default'
                              ? h(
                                    'button',
                                    {
                                        type: 'button',
                                        className: 'wp-sf-add',
                                        onClick: requestNotifyPermission,
                                    },
                                    t('notifyPermAsk')
                                )
                              : null,
                      ],
                  })
                : null;
        // 余额配置不再单独成区：低余额提醒开关并入「显示与行为」。
        // 阈值、刷新间隔、API-key 授权、回合刷新与额度阈值不显示，
        // 但可在配置文件里手动修改。
        var balanceSettings = draft.balance || DEFAULT_BALANCE;
        var balanceToggle = toggleItem(
            'balanceAlert',
            t('labelBalanceAlert'),
            t('hintBalanceAlert'),
            !!balanceSettings.alert,
            (e) =>
                onPatch((d) => ({
                    ...d,
                    balance: {
                        ...(d.balance || DEFAULT_BALANCE),
                        alert: e.target.checked,
                    },
                }))
        );

        var paramsContent = h('div', {
            children: [
                h('div', {
                    className: 'wp-sf-toggleGrid',
                    children: [
                        toggleItem('visible', t('labelVisible'), t('hintVisible'), !!draft.visible, (e) =>
                            onPatch((d) => ({ ...d, visible: e.target.checked }))
                        ),
                        toggleItem('bubbles', t('labelBubbles'), t('hintBubbles'), !!draft.bubbles, (e) =>
                            onPatch((d) => ({ ...d, bubbles: e.target.checked }))
                        ),
                        toggleItem('notify', t('labelNotify'), t('hintNotifyToggle'), notifyEnabled, (e) => {
                            var on = e.target.checked;
                            patchNotify('enabled', on);
                            // 勾选本身就是用户手势：顺手把浏览器通知权限问一次；
                            // 被拒也没关系，提示音 + 标题会兜底
                            if (on && systemAvailable && sysPerm === 'default') requestNotifyPermission();
                        }),
                        toggleItem('meter', t('labelMeter'), t('hintMeter'), !!draft.meter, (e) =>
                            onPatch((d) => ({ ...d, meter: e.target.checked }))
                        ),
                        toggleItem(
                            'fx',
                            t('labelFx'),
                            // 系统减少动态效果时动效被运行时关闭：开关显示为未勾选并禁用
                            reducedMotion ? t('hintFxSuspended') : t('hintFx'),
                            !!draft.fx && !reducedMotion,
                            (e) => onPatch((d) => ({ ...d, fx: e.target.checked })),
                            reducedMotion
                        ),
                        balanceToggle,
                    ],
                }),
                notifyWarn,
                h('div', {
                    className: 'wp-sf-settingGrid',
                    children: [
                        settingItem(
                            'size',
                            t('labelSize'),
                            t('hintSize'),
                            numInput(draft.size, (v) => onPatch((d) => ({ ...d, size: v })), '10', 220, 900)
                        ),
                        settingItem(
                            'corner',
                            t('labelCorner'),
                            null,
                            singleSelect(
                                draft.position,
                                [
                                    ['bottom-right', t('cornerBottomRight')],
                                    ['bottom-left', t('cornerBottomLeft')],
                                    ['top-right', t('cornerTopRight')],
                                    ['top-left', t('cornerTopLeft')],
                                ],
                                (v) => onPatch((d) => ({ ...d, position: v }))
                            )
                        ),
                        settingItem(
                            'scope',
                            t('labelScope'),
                            t('hintScope'),
                            singleSelect(
                                draft.scope,
                                [
                                    ['current', t('scopeCurrent')],
                                    ['any', t('scopeAny')],
                                ],
                                (v) => onPatch((d) => ({ ...d, scope: v }))
                            )
                        ),
                    ],
                }),
                h('div', {
                    className: 'wp-sf-activityRow',
                    children: [
                        h('div', {
                            className: 'wp-sf-activityText',
                            children: [
                                t('labelActivity'),
                                h('span', { className: 'wp-sf-toggleHint' }, t('hintActivity')),
                            ],
                        }),
                        h('div', {
                            className: 'wp-sf-segments',
                            role: 'group',
                            'aria-label': t('labelActivity'),
                            children: [
                                ['quiet', t('activityQuiet')],
                                ['balanced', t('activityBalanced')],
                                ['lively', t('activityLively')],
                            ].map((option) =>
                                h(
                                    'button',
                                    {
                                        type: 'button',
                                        key: option[0],
                                        className: 'wp-sf-segment',
                                        'aria-pressed': activityLevel === option[0],
                                        onClick: () => setActivityLevel(option[0]),
                                    },
                                    option[1]
                                )
                            ),
                        }),
                    ],
                }),
            ],
        });
        var customContent = h('div', {
            className: 'wp-sf-field wp-sf-customField',
            children: [
                h('div', {
                    className: 'wp-sf-label',
                    title: t('hintCustomDir'),
                    children: [
                        t('labelCustomDir'),
                        h('span', { className: 'wp-sf-fieldHint' }, t('hintCustomDir')),
                    ],
                }),
                h('div', {
                    className: 'wp-sf-control',
                    children: [
                        h('div', {
                            className: 'wp-sf-customDir',
                            children: [
                                h(
                                    'span',
                                    {
                                        className: 'wp-sf-customPath',
                                        title: (custom && custom.display) || undefined,
                                    },
                                    (custom && custom.display) || '…'
                                ),
                                h('input', {
                                    ref: uploadInputRef,
                                    type: 'file',
                                    className: 'wp-sf-fileInput',
                                    accept: '.webm,.mp4,video/webm,video/mp4',
                                    onChange: uploadCustomFile,
                                }),
                                h(
                                    'button',
                                    {
                                        type: 'button',
                                        className: 'wp-sf-add',
                                        disabled: uploadState.busy,
                                        onClick: () =>
                                            uploadInputRef.current && uploadInputRef.current.click(),
                                    },
                                    [
                                        h(IconPlus, { className: 'wp-sf-icon' }),
                                        uploadState.busy ? t('uploadingCustom') : t('uploadCustom'),
                                    ]
                                ),
                                h(
                                    'button',
                                    {
                                        type: 'button',
                                        className: 'wp-sf-add',
                                        onClick: (custom && custom.onRefresh) || function () {},
                                    },
                                    t('refreshCustom')
                                ),
                            ],
                        }),
                        h('p', {
                            className: 'wp-sf-customHint',
                            children: customIds.length
                                ? customIds.length + ' · ' + t('hintCustomCategory')
                                : t('customEmpty'),
                        }),
                        h('div', {
                            className: 'wp-sf-customList',
                            children: customIds.map((id) =>
                                h('div', {
                                    key: id,
                                    className: 'wp-sf-customItem',
                                    children: [
                                        h('span', { title: id }, id),
                                        h(
                                            'button',
                                            {
                                                type: 'button',
                                                className: 'wp-rule-btn wp-rule-btnDestructive',
                                                disabled: uploadState.busy,
                                                onClick: () => deleteCustomAction(id),
                                            },
                                            t('deleteCustom')
                                        ),
                                    ],
                                })
                            ),
                        }),
                        uploadState.message &&
                            h(
                                'p',
                                {
                                    className:
                                        'wp-sf-uploadStatus' +
                                        (uploadState.error ? ' wp-sf-uploadError' : ''),
                                    role: 'status',
                                },
                                uploadState.message
                            ),
                    ],
                }),
            ],
        });

        var bodyContent = [
            panel(t('secParams'), null, paramsContent),
            panel(t('secIntents'), null, h('div', { className: 'wp-sf-fieldGrid', children: intentRows })),
            panel(
                t('secPools'),
                null,
                h('div', {
                    className: 'wp-sf-fieldGrid wp-sf-fieldGridPools',
                    children: poolRows,
                })
            ),
            panel(t('secCustom'), t('hintCustomCategory'), customContent),
            panel(
                t('secRules'),
                t('hintRules'),
                h(RulesSection, {
                    rules: draft.rules || [],
                    onPatch,
                    t,
                    options: ALL_ANIMS.concat(customIds),
                    ruleUi,
                })
            ),
            error &&
                !bare &&
                h('div', {
                    className: 'wp-sf-footer',
                    children: [h('p', { className: 'wp-sf-error', role: 'status' }, error)],
                }),
        ];
        // 插件页（bare）没有折叠卡片页头：自动保存状态/错误改在表单顶部显示，
        // 否则「已保存 / 等待保存 / 保存失败」完全不可见（错误要滚到底才知道）。
        var statusBadges = [];
        if (saving) statusBadges.push(h('span', { className: 'wp-sf-badge', key: 'saving' }, t('saving')));
        else if (unsaved)
            statusBadges.push(h('span', { className: 'wp-sf-badge', key: 'unsaved' }, t('unsaved')));
        else if (savedAt > 0)
            statusBadges.push(h('span', { className: 'wp-sf-badge', key: 'saved' }, t('saved')));
        var statusRow =
            bare && (loading || statusBadges.length > 0 || error)
                ? h('div', {
                      className: 'wp-sf-statusRow',
                      role: 'status',
                      children: [
                          loading
                              ? h('span', { className: 'wp-sf-loadingText' }, error || t('loading'))
                              : null,
                          loading ? null : statusBadges,
                          !loading && error ? h('p', { className: 'wp-sf-error' }, error) : null,
                      ],
                  })
                : null;
        if (bare && statusRow) bodyContent = [statusRow].concat(bodyContent);
        // bare（0.2.0 插件页的 page 视图）已自带页头，去掉折叠卡片外壳直接渲染表单。
        if (bare) {
            return h('div', {
                className: 'wp-sf-card wp-sf-cardBare' + (loading ? ' wp-sf-loading' : ''),
                children: [h('div', { className: 'wp-sf-body', children: bodyContent })],
            });
        }
        return h('li', {
            className: 'wp-sf-card' + (open ? ' wp-sf-cardOpen' : '') + (loading ? ' wp-sf-loading' : ''),
            children: [
                h('button', {
                    type: 'button',
                    className: 'wp-sf-header',
                    'aria-expanded': open,
                    onClick: onToggle,
                    children: [
                        h('span', {
                            className: 'wp-sf-headText',
                            children: [
                                h('span', { className: 'wp-sf-name' }, t('title')),
                                h('span', { className: 'wp-sf-desc' }, t('desc')),
                            ],
                        }),
                        saving && h('span', { className: 'wp-sf-badge' }, t('saving')),
                        !saving && unsaved && h('span', { className: 'wp-sf-badge' }, t('unsaved')),
                        !saving &&
                            !unsaved &&
                            savedAt > 0 &&
                            h('span', { className: 'wp-sf-badge' }, t('saved')),
                        h(IconChevron, {
                            className: 'wp-sf-chevron' + (open ? ' wp-sf-chevronOpen' : ''),
                        }),
                    ],
                }),
                open && h('div', { className: 'wp-sf-body', children: bodyContent }),
            ],
        });
    }

    function SettingsCard({ api, store, locale, customStore, ruleRuntime, bare = false }) {
        var [draft, setDraft] = useState(null); // 编辑中的配置（mergeConfig 合并）
        var [saving, setSaving] = useState(false);
        var [savedAt, setSavedAt] = useState(0);
        var [error, setError] = useState(null);
        // 加载阶段：loading（尚未读到配置）/ ready / failed（读取失败，重开页面可重试）。
        // ready 之前不渲染可交互表单：旧实现用默认值渲染开关且 onPatch 为空，
        // 用户点开关会闪一下又弹回，看起来像"勾选框坏了"。
        var [loadPhase, setLoadPhase] = useState('loading');
        // bare（0.2.0 插件页 section）默认展开；0.1.x 官方设置卡片默认折叠。
        var [open, setOpen] = useState(bare);
        var toggleOpen = () => {
            setOpen((current) => !current);
            if (!open && customStore) customStore.load();
        };
        var t = useTranslate(locale);
        // 配置卡片在场期间收起整个桌宠层（含通知卡片）：舞台与通知栈都是 fixed
        // 覆盖层，会拦下配置页右侧列开关的点击（点不动/勾不上）。放在卡片层，
        // 加载中/读取失败也能罩住；卸载时计数归零即恢复。
        useEffect(() => {
            enterSettingsPanel();
            return leaveSettingsPanel;
        }, []);
        // 规则触发时间戳：订阅共享运行时（规则命中时传感器回调 notify）
        var [, ruleTick] = useState(0);
        useEffect(() => {
            if (!ruleRuntime) return;
            return ruleRuntime.subscribe(() => ruleTick((x) => x + 1));
        }, [ruleRuntime]);
        var ruleUi = {
            firedAt: ruleRuntime ? ruleRuntime.firedAt : {},
            onTest: ruleRuntime
                ? (rule) => {
                      if (rule && ruleRuntime.trigger) ruleRuntime.trigger(rule.actions, rule.bubble);
                  }
                : null,
        };
        // 未保存跟踪：上次保存/加载时的 draft 快照；不同则显示"未保存"徽章
        var savedKeyRef = useRef(null);
        var saveInFlightRef = useRef(false);
        var queuedSaveRef = useRef(null);
        // 命名空间 revision：并发写保护。0.2.2 的 update(ns, patch, expectedRevision)
        // 在 revision 不符时返回 settings/conflict —— 另一个标签或宠物位置写入改过
        // 配置时，重读后把本次改动并进最新配置再写，而不是静默覆盖别人的值。
        var revisionRef = useRef(null);
        var retryTimerRef = useRef(null);
        var retryCountRef = useRef(0);
        // 离开配置页/页面隐藏时补交：防抖窗口内的修改不能丢（否则切走再回来"回到原样"）
        var draftRef = useRef(null);
        var persistRef = useRef(null);
        draftRef.current = draft;
        // 自定义动作清单：订阅 store，卡片打开/点刷新时重拉（文件增删同步）
        var [customActions, setCustomActions] = useState(
            customStore ? customStore.get() : { actions: [], display: null }
        );
        useEffect(() => {
            if (!customStore) return;
            setCustomActions(customStore.get());
            var un = customStore.subscribe((v) => setCustomActions(v));
            customStore.load();
            return un;
        }, [customStore]);
        useEffect(() => {
            if (!store) return;
            store.load();
        }, [store]);

        // 加载：describe → 找到 whale-pet 命名空间 → 合并为可编辑配置
        useEffect(() => {
            if (!api || !api.settings) {
                setError({ key: 'settingsUnavailable' });
                setLoadPhase('failed');
                return;
            }
            var cancelled = false;
            setLoadPhase('loading');
            setError(null);
            api.settings
                .describe({})
                .then((res) => {
                    if (cancelled) return;
                    var payload = res && res.result && res.result.ok ? res.result.value : null;
                    var list = (payload && payload.namespaces) || [];
                    var ns = list.find((n) => n.ns === SETTINGS_NS);
                    if (!ns) {
                        // 读不到命名空间时不能拿默认值当"已加载"：否则用户一改动
                        // 就会把真实配置覆盖成默认值。标记失败，重开页面可重试。
                        setError({ key: 'loadFailed' });
                        setLoadPhase('failed');
                        return;
                    }
                    var loaded = mergeConfig(ns.value);
                    setDraft(loaded);
                    savedKeyRef.current = JSON.stringify(loaded);
                    revisionRef.current = typeof ns.revision === 'number' ? ns.revision : null;
                    setError(null);
                    setLoadPhase('ready');
                })
                .catch(() => {
                    if (cancelled) return;
                    setError({ key: 'loadFailed' });
                    setLoadPhase('failed');
                });
            return () => {
                cancelled = true;
            };
        }, [api]);

        // 表单修改后立即广播给桌宠；持久化仍保持下方防抖与串行写入。
        useEffect(() => {
            if (draft && store && store.set) store.set(draft);
        }, [draft, store]);

        // 只提交真正改变的顶层键（见 diffConfigPatch）。
        var changedPatch = (nextDraft) =>
            diffConfigPatch(savedKeyRef.current ? JSON.parse(savedKeyRef.current) : null, nextDraft);
        var writePatch = (patch) =>
            api.settings
                .update({
                    ns: SETTINGS_NS,
                    patch: patch,
                    expectedRevision:
                        typeof revisionRef.current === 'number' ? revisionRef.current : undefined,
                })
                .then((view) => {
                    if (view && typeof view.revision === 'number') revisionRef.current = view.revision;
                    return view;
                });
        // 传输层可能不 settle（0.1.x RPC 分支/宿主卡死）：超时后释放串行锁，避免
        // 后续所有保存永久排队在"正在保存"。
        var withTimeout = (promise, ms) =>
            new Promise((resolve, reject) => {
                var timer = setTimeout(() => {
                    var error = new Error('settings save timeout');
                    error.code = 'settings/timeout';
                    reject(error);
                }, ms);
                promise.then(
                    (value) => {
                        clearTimeout(timer);
                        resolve(value);
                    },
                    (error) => {
                        clearTimeout(timer);
                        reject(error);
                    }
                );
            });
        var finishSave = () => {
            saveInFlightRef.current = false;
            var queued = queuedSaveRef.current;
            queuedSaveRef.current = null;
            if (queued && JSON.stringify(queued) !== savedKeyRef.current) persistDraft(queued);
            else setSaving(false);
        };
        // 防抖自动保存：请求串行执行；保存途中产生的新修改排队补交最新快照。
        var persistDraft = (nextDraft) => {
            if (!nextDraft || !api || !api.settings) return;
            if (JSON.stringify(nextDraft) === savedKeyRef.current) return;
            if (saveInFlightRef.current) {
                queuedSaveRef.current = nextDraft;
                return;
            }
            saveInFlightRef.current = true;
            setSaving(true);
            setError(null);
            var scheduleRetry = () => {
                if (retryCountRef.current >= 3 || retryTimerRef.current) return;
                retryCountRef.current += 1;
                retryTimerRef.current = setTimeout(() => {
                    retryTimerRef.current = null;
                    persistDraft(draftRef.current);
                }, 1000 * retryCountRef.current);
            };
            var run = async (draftToWrite, conflictRetried) => {
                var patch = changedPatch(draftToWrite);
                if (!patch) {
                    savedKeyRef.current = JSON.stringify(draftToWrite);
                    return;
                }
                try {
                    await withTimeout(writePatch(patch), 12000);
                    savedKeyRef.current = JSON.stringify(draftToWrite);
                    retryCountRef.current = 0;
                    setSavedAt(Date.now());
                    if (store) store.load();
                } catch (err) {
                    if (err && err.code === 'settings/conflict' && !conflictRetried) {
                        // 并发写冲突：重读最新配置，把本地相对上次成功快照的全部改动
                        // （包括本次保存期间产生的更新草稿）并入最新配置后再写一次，
                        // 不能只用发起保存时的旧 draftToWrite，否则会丢掉保存期间的新编辑。
                        var baseSnapshot = savedKeyRef.current ? JSON.parse(savedKeyRef.current) : null;
                        var res = await api.settings.describe({});
                        var payload = res && res.result && res.result.ok ? res.result.value : null;
                        var namespaces = (payload && payload.namespaces) || [];
                        var ns = null;
                        for (var i = 0; i < namespaces.length; i += 1) {
                            if (namespaces[i].ns === SETTINGS_NS) ns = namespaces[i];
                        }
                        if (!ns) throw err;
                        var fresh = mergeConfig(ns.value);
                        var latestDraft = draftRef.current || draftToWrite;
                        var localPatch = diffConfigPatch(baseSnapshot, latestDraft) || {};
                        var merged = Object.assign({}, fresh);
                        var changed = Object.keys(localPatch);
                        for (var j = 0; j < changed.length; j += 1)
                            merged[changed[j]] = localPatch[changed[j]];
                        revisionRef.current = typeof ns.revision === 'number' ? ns.revision : null;
                        savedKeyRef.current = JSON.stringify(fresh);
                        setDraft(merged);
                        return run(merged, true);
                    }
                    throw err;
                }
            };
            run(nextDraft, false)
                .catch((err) => {
                    setError({ key: 'saveFailed', detailKey: saveErrorDetailKey(err) });
                    scheduleRetry();
                })
                .finally(finishSave);
        };
        persistRef.current = persistDraft;
        // 卸载时清掉待重试计时器（组件已不在，重试没有意义）
        useEffect(
            () => () => {
                if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
                retryTimerRef.current = null;
            },
            []
        );
        useEffect(() => {
            if (!draft || savedKeyRef.current === null) return;
            if (saveInFlightRef.current) {
                queuedSaveRef.current = draft;
                return;
            }
            if (JSON.stringify(draft) === savedKeyRef.current) return;
            var timer = setTimeout(() => persistDraft(draft), 300);
            return () => clearTimeout(timer);
        }, [draft, api]);
        // 离开配置页/页面隐藏/关闭：补交尚未落盘的修改。防抖计时器会在卸载时
        // 被 clear，若用户改完很快切走，旧实现会把这次修改直接丢掉。
        useEffect(() => {
            var flush = () => {
                var latest = draftRef.current;
                if (!latest || savedKeyRef.current === null) return;
                if (JSON.stringify(latest) === savedKeyRef.current) return;
                if (typeof persistRef.current === 'function') persistRef.current(latest);
            };
            var onVisibility = () => {
                if (typeof document !== 'undefined' && document.visibilityState === 'hidden') flush();
            };
            window.addEventListener('pagehide', flush);
            if (typeof document !== 'undefined') {
                document.addEventListener('visibilitychange', onVisibility);
            }
            return () => {
                window.removeEventListener('pagehide', flush);
                if (typeof document !== 'undefined') {
                    document.removeEventListener('visibilitychange', onVisibility);
                }
                flush();
            };
        }, []);

        var unsaved =
            !!draft && savedKeyRef.current !== null && savedKeyRef.current !== JSON.stringify(draft);
        // 错误状态只保存翻译键：切换语言后错误文案也要跟着变，而不是停在旧语言。
        var errorText = error
            ? t(error.key) + (error.detailKey ? t(error.detailKey) : error.detail || '')
            : null;
        var loading = loadPhase !== 'ready';
        return h(SettingsForm, {
            draft: draft || mergeConfig(null),
            saving: loading ? false : saving,
            savedAt: loading ? 0 : savedAt,
            error: loading ? errorText || t('loading') : errorText,
            open,
            unsaved: loading ? false : unsaved,
            t,
            bare,
            loading,
            ruleUi,
            custom: customStore
                ? {
                      ids: ((customActions && customActions.actions) || []).map((a) => a.id),
                      display: customActions && customActions.display,
                      onRefresh: function () {
                          customStore.load();
                      },
                      onUpload: function (file) {
                          return customStore.upload(file);
                      },
                      onDelete: function (id) {
                          return customStore.remove(id);
                      },
                  }
                : undefined,
            onPatch: loading
                ? function () {
                      /* 加载中：忽略修改，避免把默认值写进真实配置 */
                  }
                : setDraft,
            // 展开卡片时顺带刷新自定义动作清单（文件增删后重新打开即同步）
            onToggle: toggleOpen,
        });
    }

    return {
        useTranslate,
        ALL_ANIMS,
        EVENT_TYPES,
        RULE_TEMPLATES,
        relTime,
        condSummary,
        SettingsSummary,
        SettingsForm,
        SettingsCard,
        ActionPicker,
        RulesSection,
        RuleEditor,
    };
}
