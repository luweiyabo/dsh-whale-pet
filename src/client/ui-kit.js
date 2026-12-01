/**
 * 设置/规则界面共用的小组件：图标、动作选择器、数字输入。
 * 依赖宿主提供的 h 与 React hooks，由 createUiKit(deps) 注入。
 */
export function createUiKit({
    h,
    react,
    require,
    animEntry,
    animUrl,
    localizedAnimName,
    localizedAnimDescription,
}) {
    var { useState, useEffect, useRef } = react;

    // ---- 图标 ----
    // 优先用官方 primitives 图标组件（React 内联 SVG，fill: currentColor 轮廓路径，
    // 与官方设置卡片同源）；require 失败时回退手写 stroke 版（同尺寸同语义）
    var IconX, IconPlus, IconPlay, IconChevron;
    try {
        var primitives = require('@deepseek-ai/dsh-client-ui-primitives');
        IconX = primitives.IconCloseOutline16;
        IconPlus = primitives.IconPlusOutline16;
        IconPlay = primitives.IconPlayOutline16;
        IconChevron = primitives.IconChevronDownOutline14;
    } catch (e) {
        /* 环境无 primitives：走手写兜底 */
    }
    if (!IconX)
        IconX = () =>
            h('svg', {
                className: 'wp-sf-icon',
                width: 12,
                height: 12,
                viewBox: '0 0 12 12',
                fill: 'none',
                'aria-hidden': true,
                children: h('path', {
                    d: 'M2.5 2.5l7 7M9.5 2.5l-7 7',
                    stroke: 'currentColor',
                    'stroke-width': 1.5,
                    'stroke-linecap': 'round',
                }),
            });
    if (!IconPlus)
        IconPlus = () =>
            h('svg', {
                className: 'wp-sf-icon',
                width: 14,
                height: 14,
                viewBox: '0 0 14 14',
                fill: 'none',
                'aria-hidden': true,
                children: h('path', {
                    d: 'M7 3v8M3 7h8',
                    stroke: 'currentColor',
                    'stroke-width': 1.5,
                    'stroke-linecap': 'round',
                }),
            });
    if (!IconPlay)
        IconPlay = (playing) =>
            h('svg', {
                className: 'wp-sf-icon',
                width: 12,
                height: 12,
                viewBox: '0 0 12 12',
                'aria-hidden': true,
                children: h('path', { d: 'M4 2.8l5.2 3.2L4 9.2z', fill: 'currentColor' }),
            });
    if (!IconChevron)
        IconChevron = ({ className }) =>
            h('svg', {
                className: className,
                width: 14,
                height: 14,
                viewBox: '0 0 14 14',
                fill: 'none',
                'aria-hidden': true,
                children: h('path', {
                    d: 'M3 5l4 4 4-4',
                    stroke: 'currentColor',
                    'stroke-width': 1.5,
                    'stroke-linecap': 'round',
                    'stroke-linejoin': 'round',
                }),
            });

    function ActionPicker({ value, options, onChange, t }) {
        // chips 标签 + 搜索选择器：已选项显示为可移除标签，点击"＋添加"展开
        // 带搜索的浮层列表；每项带 ▶ 预览按钮，点击在**该条目下方**展开预览
        // （非浮层顶部）；值域为英文 id，展示英文名称与动作描述
        var [picking, setPicking] = useState(false);
        var [query, setQuery] = useState('');
        var [catFilter, setCatFilter] = useState(null); // 分类过滤：null=全部
        var [preview, setPreview] = useState(null);
        var wrapRef = useRef(null);
        // 点击浮层外部关闭
        useEffect(() => {
            if (!picking) return;
            var onDown = (e) => {
                if (wrapRef.current && !wrapRef.current.contains(e.target)) setPicking(false);
            };
            document.addEventListener('mousedown', onDown);
            return () => document.removeEventListener('mousedown', onDown);
        }, [picking]);
        var q = query.trim();
        // 分类 tab：从 options 派生语义分类；移动、点击、拖拽保留专用运行时分类，
        // custom=用户上传动作。
        var CAT_ORDER = [
            'idle',
            'turn',
            'daily',
            'work',
            'games',
            'music',
            'food',
            'festivals',
            'seasonal',
            'magic',
            'fun',
            'special',
            'memes',
            'moves',
            'clicks',
            'drag',
            'custom',
        ];
        var CAT_KEY = {
            idle: 'catIdle',
            turn: 'catTurn',
            daily: 'catDaily',
            work: 'catWork',
            games: 'catGames',
            music: 'catMusic',
            food: 'catFood',
            festivals: 'catFestivals',
            seasonal: 'catSeasonal',
            magic: 'catMagic',
            fun: 'catFun',
            special: 'catSpecial',
            memes: 'catMemes',
            moves: 'catMoves',
            clicks: 'catClicks',
            drag: 'catDrag',
            custom: 'catCustom',
        };
        var entryOf = (id) => animEntry(id);
        var cats = CAT_ORDER.filter((c) =>
            options.some((id) => {
                var e = entryOf(id);
                return e && e.category === c;
            })
        );
        // 有搜索词：全量搜索；否则按分类过滤
        var list = q
            ? options.filter((id) => {
                  var a = entryOf(id);
                  var haystack = [
                      id,
                      localizedAnimName(id, t),
                      localizedAnimDescription(id, t),
                      a && a.name,
                      a && a.description,
                      a && a.nameZh,
                      a && a.descriptionZh,
                  ]
                      .filter(Boolean)
                      .join(' ')
                      .toLowerCase();
                  return haystack.indexOf(q.toLowerCase()) !== -1;
              })
            : catFilter
              ? options.filter((id) => {
                    var e = entryOf(id);
                    return e && e.category === catFilter;
                })
              : options;
        var toggle = (id) => {
            var next = value.indexOf(id) !== -1 ? value.filter((x) => x !== id) : value.concat([id]);
            onChange(next);
        };
        return h('div', {
            ref: wrapRef,
            className: 'wp-sf-pickerWrap',
            children: [
                h('div', {
                    className: 'wp-sf-chips',
                    children: [
                        value.map((id) =>
                            h('span', {
                                key: id,
                                className: 'wp-sf-chip',
                                children: [
                                    localizedAnimName(id, t),
                                    h(
                                        'button',
                                        {
                                            type: 'button',
                                            className: 'wp-sf-chipX',
                                            'aria-label': t('removeAction') + localizedAnimName(id, t),
                                            onClick: () => onChange(value.filter((x) => x !== id)),
                                        },
                                        h(IconX, { className: 'wp-sf-icon' })
                                    ),
                                ],
                            })
                        ),
                        h('button', {
                            type: 'button',
                            className: 'wp-sf-add',
                            onClick: () => {
                                setPicking(!picking);
                                setQuery('');
                                setPreview(null);
                            },
                            children: picking
                                ? t('done')
                                : [h(IconPlus, { className: 'wp-sf-icon' }), t('addAction')],
                        }),
                    ],
                }),
                picking &&
                    h('div', {
                        className: 'wp-sf-picker',
                        children: [
                            h('input', {
                                className: 'wp-sf-pickerSearch',
                                placeholder: t('search'),
                                value: query,
                                autoFocus: true,
                                onChange: (e) => setQuery(e.target.value),
                            }),
                            // 分类 tab：点击过滤；有搜索词时隐藏（搜索已全量过滤）
                            !q &&
                                h('div', {
                                    className: 'wp-sf-cats',
                                    children: [
                                        h(
                                            'button',
                                            {
                                                type: 'button',
                                                className:
                                                    'wp-sf-cat' + (catFilter === null ? ' wp-sf-catOn' : ''),
                                                onClick: () => setCatFilter(null),
                                            },
                                            t('catAll') + ' ' + options.length
                                        ),
                                        cats.map((c) =>
                                            h(
                                                'button',
                                                {
                                                    type: 'button',
                                                    key: c,
                                                    className:
                                                        'wp-sf-cat' + (catFilter === c ? ' wp-sf-catOn' : ''),
                                                    onClick: () => setCatFilter(catFilter === c ? null : c),
                                                },
                                                t(CAT_KEY[c]) +
                                                    ' ' +
                                                    options.filter((id) => {
                                                        var e = entryOf(id);
                                                        return e && e.category === c;
                                                    }).length
                                            )
                                        ),
                                    ],
                                }),
                            h('div', {
                                className: 'wp-sf-pickerList',
                                children: list.map((id) =>
                                    h('div', {
                                        key: id,
                                        className: 'wp-sf-pickerEntry',
                                        children: [
                                            h('div', {
                                                className: 'wp-sf-pickerRow',
                                                children: [
                                                    h(
                                                        'button',
                                                        {
                                                            type: 'button',
                                                            className: 'wp-sf-previewBtn',
                                                            title:
                                                                preview === id
                                                                    ? t('stopPreview')
                                                                    : t('preview'),
                                                            'aria-label':
                                                                (preview === id
                                                                    ? t('stopPreview')
                                                                    : t('preview')) +
                                                                ' ' +
                                                                localizedAnimName(id, t),
                                                            onClick: () =>
                                                                setPreview(preview === id ? null : id),
                                                        },
                                                        h(IconPlay, { className: 'wp-sf-icon' })
                                                    ),
                                                    h(
                                                        'button',
                                                        {
                                                            type: 'button',
                                                            className: 'wp-sf-pickerItem',
                                                            'data-on': value.indexOf(id) !== -1,
                                                            onClick: () => toggle(id),
                                                        },
                                                        localizedAnimName(id, t)
                                                    ),
                                                ],
                                            }),
                                            // 预览展开在对应条目下方（非浮层顶部）
                                            preview === id &&
                                                h('video', {
                                                    key: id + ':preview',
                                                    className: 'wp-sf-previewVideo',
                                                    src: animUrl(id),
                                                    muted: true,
                                                    autoPlay: true,
                                                    loop: true,
                                                    playsInline: true,
                                                }),
                                        ],
                                    })
                                ),
                            }),
                        ],
                    }),
            ],
        });
    }

    // ============================================================================
    // 触发规则—— 共享运行时 + 设置卡片 UI（列表 / 模板 / 条件编辑器）
    // ============================================================================
    // ruleRuntime：宠物（传感器回调、试触发实现）与设置卡片（显示"上次触发"、
    // 发起试触发）之间的解耦点（与 customStore 同款共享实例模式）

    function NumInput({ value, onChange, step, min, max }) {
        var [text, setText] = useState(typeof value === 'number' ? String(value) : '');
        var editingRef = useRef(false);
        useEffect(() => {
            if (!editingRef.current) setText(typeof value === 'number' ? String(value) : '');
        }, [value]);
        var commit = () => {
            editingRef.current = false;
            var next = parseFloat(text);
            if (!isFinite(next)) next = typeof value === 'number' ? value : 0;
            if (typeof min === 'number' && next < min) next = min;
            if (typeof max === 'number' && next > max) next = max;
            setText(String(next));
            if (next !== value) onChange(next);
        };
        return h('input', {
            type: 'number',
            step: step || '1',
            ...(typeof min === 'number' ? { min: min } : {}),
            ...(typeof max === 'number' ? { max: max } : {}),
            className: 'wp-sf-input',
            value: text,
            onFocus: () => {
                editingRef.current = true;
            },
            onChange: (e) => {
                editingRef.current = true;
                setText(e.target.value);
            },
            onBlur: commit,
            onKeyDown: (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    commit();
                }
            },
        });
    }

    return { IconX, IconPlus, IconPlay, IconChevron, ActionPicker, NumInput };
}
