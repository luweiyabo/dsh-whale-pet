/**
 * 桌宠气泡：通知气泡（页内完成/待确认提示）与余额气泡（悬停展开详情）。
 *
 * 纯展示组件：数据、翻译函数与金额动画组件都由父级注入，不读宿主服务。
 */
export function createPetBubbles({ h }) {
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
                    h('path', {
                        d: 'M30 78C14 78 5 67 8 53C10 41 19 33 31 30C32 16 43 7 57 8C66 1 80 2 90 10C102 1 118 3 127 14C141 7 158 10 166 24C180 14 201 20 207 39C225 40 236 52 233 67C231 81 215 88 198 84C180 91 160 87 146 83C126 92 105 89 91 83C71 90 48 86 30 78Z',
                        fill: 'var(--dsw-alias-bg-layer-3)',
                        stroke: 'var(--dsw-alias-border-l2)',
                        strokeWidth: 1.5,
                        vectorEffect: 'non-scaling-stroke',
                    })
                ),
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
                        rows || h('p', { className: 'wp-balanceDetail' }, balanceBubble.text),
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
