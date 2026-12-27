/**
 * 桌宠气泡：通知气泡（页内完成/待确认提示）与余额气泡（悬停展开详情）。
 *
 * 纯展示组件：数据、翻译函数与金额动画组件都由父级注入，不读宿主服务。
 */
// 云朵气泡外轮廓（240×96 viewBox；preserveAspectRatio="none" 让它随文字多少伸缩）。
// 比旧轮廓更圆润对称：顶部四连鼓包 + 底部三连鼓包，配 2px 天蓝描边与渐变填充（见 styles.js）。
const CLOUD_PATH =
    'M34 83C18 81 8 69 11 55C13 43 22 35 35 33C35 19 47 9 61 11C69 1 89 0 99 10C111 0 133 2 141 14C153 7 169 12 175 26C191 18 209 28 211 44C227 46 235 58 231 70C227 82 213 88 197 84C181 92 159 90 145 84C127 92 105 92 89 84C71 90 49 88 34 83Z';
// 左上方一道柔和高光，给云朵一点果冻/奶油质感。
const CLOUD_GLOSS = 'M45 27C55 18 73 13 90 15';
// 尾巴上的两朵小云朵（46×34 viewBox，CSS 1:1 渲染）：没有描边，填充与主云朵一致的渐变，
// 比旧的两颗标准圆点更柔和协调；出场时先小云朵、再中云朵、最后弹出大云朵。
const PUFF_MEDIUM =
    'M19 21C14 21 11 18 12 14C13 10 17 9 21 10C23 5 28 3 32 5C36 3 40 5 41 9C44 9 46 12 45 15C44 19 41 21 37 20C35 22 31 22 28 21C26 22 22 22 19 21Z';
const PUFF_SMALL =
    'M7 32C4 32 2 29 3 26C4 23 7 22 10 23C11 20 14 19 17 20C20 20 22 23 21 26C22 29 19 32 16 31C14 33 9 33 7 32Z';

export function createPetBubbles({ h }) {
    // 气泡尾巴的小云朵（纯装饰，不拦点击/不读屏）
    function BubblePuffs() {
        return h('svg', { className: 'wp-bubblePuffs', viewBox: '0 0 46 34', 'aria-hidden': true }, [
            h(
                'defs',
                { key: 'defs' },
                h('linearGradient', { id: 'wpPuffFill', x1: 0, y1: 0, x2: 0, y2: 1 }, [
                    h('stop', { key: 'top', offset: 0, style: { stopColor: 'var(--wp-bubble-puff-top)' } }),
                    h('stop', {
                        key: 'bottom',
                        offset: 1,
                        style: { stopColor: 'var(--wp-bubble-puff-bottom)' },
                    }),
                ])
            ),
            h('path', {
                key: 'medium',
                className: 'wp-bubblePuff wp-bubblePuff2',
                d: PUFF_MEDIUM,
                fill: 'url(#wpPuffFill)',
            }),
            h('path', {
                key: 'small',
                className: 'wp-bubblePuff wp-bubblePuff1',
                d: PUFF_SMALL,
                fill: 'url(#wpPuffFill)',
            }),
        ]);
    }

    function NotificationBubble({ bubble, tPet, openNotifySession, setBubbleHovered, setBubbleFocused }) {
        if (!bubble) return null;
        return h('div', {
            key: bubble.seq,
            className:
                'wp-bubble' +
                (bubble.sticky ? ' wp-bubble-sticky' : '') +
                (bubble.sessionId ? ' wp-bubble-action' : '') +
                (bubble.sessionId ? ' wp-bubble-notify' : ''),
            onMouseEnter: () => setBubbleHovered(true),
            onMouseLeave: () => setBubbleHovered(false),
            onFocus: () => setBubbleFocused(true),
            onBlur: () => setBubbleFocused(false),
            role: bubble.sessionId ? 'button' : 'status',
            style: bubble.sessionId ? { pointerEvents: 'auto', zIndex: 47 } : undefined,
            tabIndex: bubble.sessionId ? 0 : undefined,
            title: bubble.sessionId ? tPet('notifyOpen') : undefined,
            onClick: bubble.sessionId
                ? () => {
                      openNotifySession(bubble.sessionId);
                  }
                : undefined,
            onKeyDown: bubble.sessionId
                ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openNotifySession(bubble.sessionId);
                      }
                  }
                : undefined,
            children: [
                h(
                    'svg',
                    {
                        className: 'wp-bubbleCloud',
                        viewBox: '0 0 240 96',
                        preserveAspectRatio: 'none',
                        'aria-hidden': true,
                    },
                    [
                        h(
                            'defs',
                            { key: 'defs' },
                            h('linearGradient', { id: 'wpBubbleFill', x1: 0, y1: 0, x2: 0, y2: 1 }, [
                                h('stop', {
                                    key: 'top',
                                    offset: 0,
                                    style: { stopColor: 'var(--wp-bubble-top)' },
                                }),
                                h('stop', {
                                    key: 'bottom',
                                    offset: 1,
                                    style: { stopColor: 'var(--wp-bubble-bottom)' },
                                }),
                            ])
                        ),
                        h('path', {
                            key: 'cloud',
                            className: 'wp-bubbleCloudBody',
                            d: CLOUD_PATH,
                            fill: 'url(#wpBubbleFill)',
                            stroke: 'var(--wp-bubble-rim)',
                            strokeWidth: 2.4,
                            strokeLinejoin: 'round',
                            vectorEffect: 'non-scaling-stroke',
                        }),
                        h('path', {
                            key: 'gloss',
                            className: 'wp-bubbleCloudGloss',
                            d: CLOUD_GLOSS,
                            fill: 'none',
                            stroke: 'var(--wp-bubble-gloss)',
                            strokeWidth: 3.6,
                            strokeLinecap: 'round',
                            vectorEffect: 'non-scaling-stroke',
                        }),
                    ]
                ),
                h(BubblePuffs, { key: 'puffs' }),
                h('span', { className: 'wp-bubbleText' }, bubble.text),
            ],
        });
    }

    function BalanceBubble({
        hidden,
        balanceBubble,
        balancePanelOpen,
        setBalancePanelOpen,
        tPet,
        AnimatedAmount,
        formatClock,
        formatQuotaReset,
    }) {
        if (hidden || !balanceBubble) return null;
        var mb = balanceBubble.mb || {};
        var amountKeyOf = (item) => (mb.source || '') + ':' + (mb.provider || '') + ':' + item.currency;
        var windowLabelOf = (w) => {
            var key = String((w && w.key) || '').toLowerCase();
            if (key === 'weekly') return tPet('quotaWindowWeek');
            if (key === 'monthly') return tPet('quotaWindowMonth');
            if (key === 'yearly') return tPet('quotaWindowYear');
            return (w && w.label) || '5h';
        };
        var quotaRows =
            mb.quota && mb.quota.status === 'ready' && Array.isArray(mb.quota.windows)
                ? mb.quota.windows.map((w) => {
                      var hasUsed =
                          w.usedPct !== null && w.usedPct !== undefined && Number.isFinite(Number(w.usedPct));
                      var used = hasUsed ? Math.max(0, Math.min(100, Number(w.usedPct))) : null;
                      return h('div', { key: w.key, className: 'wp-balanceQuotaRow' }, [
                          h('span', { className: 'wp-balanceQuotaLabel' }, windowLabelOf(w)),
                          hasUsed
                              ? h(
                                    'span',
                                    { className: 'wp-balanceQuotaBar' },
                                    h('span', {
                                        className: 'wp-balanceQuotaFill',
                                        style: { width: used + '%' },
                                    })
                                )
                              : h('span', { className: 'wp-balanceQuotaBar' }),
                          h(
                              'span',
                              { className: 'wp-balanceQuotaPct' },
                              hasUsed ? Math.round(used) + '%' : '—'
                          ),
                          w.resetAt
                              ? h('span', { className: 'wp-balanceQuotaReset' }, formatQuotaReset(w.resetAt))
                              : null,
                      ]);
                  })
                : null;
        var closedParts = [];
        if (mb.status === 'ready' && Array.isArray(mb.balances) && mb.balances.length) {
            closedParts.push(
                h(
                    'span',
                    { key: 'head' },
                    tPet('meterBalance') + (mb.providerLabel ? mb.providerLabel + ' · ' : '')
                )
            );
            mb.balances.forEach((item, index) => {
                if (index) {
                    closedParts.push(h('span', { key: 'sep' + index, className: 'wp-balanceSep' }, ' · '));
                }
                closedParts.push(
                    h(AnimatedAmount, {
                        key: item.currency,
                        value: item.total,
                        currency: item.currency,
                        cacheKey: amountKeyOf(item),
                    })
                );
            });
        }
        var rows =
            mb.status === 'ready' && Array.isArray(mb.balances)
                ? mb.balances.map((item) =>
                      h('div', { key: item.currency, className: 'wp-balanceRow' }, [
                          h('span', { className: 'wp-balanceCurrency' }, item.currency),
                          h(AnimatedAmount, {
                              value: item.total,
                              currency: '',
                              cacheKey: amountKeyOf(item),
                          }),
                      ])
                  )
                : null;
        return h(
            'div',
            {
                key: 'balance-bubble',
                className:
                    'wp-bubble wp-bubble-balance wp-bubble-action wp-bubble-sticky' +
                    (balancePanelOpen ? ' is-open' : ''),
                role: 'status',
                onMouseEnter: () => setBalancePanelOpen(true),
                onMouseLeave: () => setBalancePanelOpen(false),
            },
            [
                h(BubblePuffs, { key: 'puffs' }),
                h(
                    'span',
                    { className: 'wp-bubbleText' },
                    closedParts.length ? closedParts : balanceBubble.text
                ),
                balancePanelOpen &&
                    h('div', { className: 'wp-balancePanel' }, [
                        h('div', { className: 'wp-balancePanelHead' }, [
                            h('strong', null, mb.providerLabel || tPet('balanceAccountLabel')),
                            h(
                                'span',
                                { className: 'wp-balanceUpdated' },
                                mb.updatedAt ? formatClock(mb.updatedAt) : ''
                            ),
                        ]),
                        // 套餐额度条目已经逐条列出百分比与重置时间，不再重复同一句摘要文案
                        rows ||
                            (quotaRows
                                ? null
                                : h('p', { className: 'wp-balanceDetail' }, balanceBubble.text)),
                        quotaRows && h('div', { className: 'wp-balanceQuota' }, quotaRows),
                        mb.quota &&
                            mb.quota.status === 'expired' &&
                            h(
                                'p',
                                { className: 'wp-balanceDetail' },
                                tPet('quotaExpired') + (mb.quota.at ? ' · ' + formatClock(mb.quota.at) : '')
                            ),
                    ]),
            ]
        );
    }

    return { NotificationBubble, BalanceBubble };
}
