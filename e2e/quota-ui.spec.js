import { test, expect } from '@playwright/test';

// 默认跳过：需要已安装本插件并运行中的 dsh web（DSH_WEB_URL 可直接带登录 token）。
const enabled = Boolean(process.env.DSH_WEB_URL);

const WEEK_LABELS = ['周', 'Weekly', 'semanal', 'hebdomadaire', '週間', 'неделя', 'Wochen'];
const MONTH_LABELS = ['月', 'Monthly', 'mensual', 'mensuel', '月間', 'месяц', 'Monats'];
const YEAR_LABELS = ['年', 'Yearly', 'anual', 'annuel', '年間', 'год', 'Jahres'];

async function enterApp(page) {
    for (let i = 0; i < 8; i += 1) {
        const cont = page.getByRole('button', { name: /继续|Continue/ }).first();
        if ((await cont.count()) > 0 && (await cont.isVisible())) {
            await cont.click().catch(() => {});
            await page.waitForTimeout(500);
        }
        const close = page.getByRole('button', { name: '关闭' }).first();
        if ((await close.count()) > 0 && (await close.isVisible())) {
            await close.click().catch(() => {});
            await page.waitForTimeout(500);
        }
        const hasDialog = (await page.locator('[role="dialog"]:visible').count()) > 0;
        const hasMask = (await page.locator('[class*="_mask"]:visible').count()) > 0;
        if (!hasDialog && !hasMask) return;
        await page.keyboard.press('Escape').catch(() => {});
        await page.waitForTimeout(500);
    }
}

/** 在浏览器侧模拟模型路由、来源分类与额度窗口响应，验证真实前端 bundle 的渲染。 */
async function mockQuota(page, { provider, providerLabel, planKind, model, windows }) {
    await page.route('**/whale-pet/api/model*', (route) =>
        route.fulfill({ json: { ok: true, current: { provider, model } } })
    );
    await page.route('**/whale-pet/api/balance**', (route) => {
        const url = new URL(route.request().url());
        const mode = url.searchParams.get('mode');
        if (mode === 'meta') {
            return route.fulfill({
                json: {
                    ok: true,
                    source: 'plan',
                    provider,
                    providerLabel,
                    planKind,
                    requiresConsent: false,
                    allowApiKey: true,
                    proxyEnv: { http: false, https: false, all: false, noProxy: false },
                    route: provider,
                    model,
                    reason: 'plan',
                },
            });
        }
        if (mode === 'quota') {
            return route.fulfill({
                json: {
                    ok: true,
                    source: 'plan',
                    status: 'ready',
                    provider,
                    providerLabel,
                    route: provider,
                    model,
                    windows,
                    at: Date.now(),
                },
            });
        }
        return route.fulfill({
            json: {
                ok: false,
                source: 'plan',
                status: 'plan',
                provider,
                providerLabel,
                planKind,
                route: provider,
                model,
                error: '套餐/订阅计费，不提供钱包余额',
            },
        });
    });
}

async function openBalancePanel(page) {
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.goto(process.env.DSH_WEB_URL);
    await expect(page.locator('.wp-root')).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1000);
    await enterApp(page);
    const bubble = page.locator('.wp-bubble-balance');
    await expect(bubble).toBeVisible({ timeout: 20_000 });
    await enterApp(page);
    await bubble.hover();
    await expect(page.locator('.wp-balancePanel')).toBeVisible();
    return bubble;
}

test.describe('whale-pet 套餐额度浏览器实测', () => {
    test.skip(!enabled, '设置 DSH_WEB_URL（指向已安装本插件的 dsh web）后运行');

    test('MiniMax：气泡显示 5h / 周窗口，详情展示进度与重置倒计时', async ({ page }) => {
        const now = Date.now();
        await mockQuota(page, {
            provider: 'minimax',
            providerLabel: 'MiniMax',
            planKind: 'coding-plan',
            model: 'minimax-m2',
            windows: [
                { key: 'rolling', label: '5h', usedPct: 8, resetAt: now + 3_600_000 },
                { key: 'weekly', label: '周', usedPct: 19, resetAt: now + 3 * 86_400_000 },
            ],
        });
        const bubble = await openBalancePanel(page);
        const text = await bubble.locator('.wp-bubbleText').innerText();
        expect(text).toContain('MiniMax');
        expect(text).toContain('8%');
        expect(text).toContain('19%');

        const rows = page.locator('.wp-balanceQuotaRow');
        await expect(rows).toHaveCount(2);
        await expect(rows.nth(0).locator('.wp-balanceQuotaLabel')).toHaveText('5h');
        expect(WEEK_LABELS).toContain(await rows.nth(1).locator('.wp-balanceQuotaLabel').innerText());
        await expect(rows.nth(0).locator('.wp-balanceQuotaPct')).toHaveText('8%');
        await expect(rows.nth(1).locator('.wp-balanceQuotaPct')).toHaveText('19%');
        await expect(rows.nth(0).locator('.wp-balanceQuotaReset')).not.toHaveText('');
        await expect(rows.nth(1).locator('.wp-balanceQuotaReset')).not.toHaveText('');
    });

    test('小米年度 Token Plan：显示年窗口而不是月窗口', async ({ page }) => {
        const now = Date.now();
        await mockQuota(page, {
            provider: 'xiaomi-token-plan-cn',
            providerLabel: 'Xiaomi Token Plan CN',
            planKind: 'token-plan',
            model: 'mimo-v2',
            windows: [{ key: 'yearly', label: '年', usedPct: 15, resetAt: now + 300 * 86_400_000 }],
        });
        const bubble = await openBalancePanel(page);
        expect(await bubble.locator('.wp-bubbleText').innerText()).toContain('15%');

        const rows = page.locator('.wp-balanceQuotaRow');
        await expect(rows).toHaveCount(1);
        const label = await rows.nth(0).locator('.wp-balanceQuotaLabel').innerText();
        expect(YEAR_LABELS).toContain(label);
        expect(MONTH_LABELS).not.toContain(label);
        await expect(rows.nth(0).locator('.wp-balanceQuotaPct')).toHaveText('15%');
        await expect(rows.nth(0).locator('.wp-balanceQuotaReset')).not.toHaveText('');
    });

    test('小米月度 Token Plan：仍显示月窗口', async ({ page }) => {
        await mockQuota(page, {
            provider: 'xiaomi-token-plan-ams',
            providerLabel: 'Xiaomi Token Plan AMS',
            planKind: 'token-plan',
            model: 'mimo-v2',
            windows: [{ key: 'monthly', label: '月', usedPct: 50, resetAt: Date.now() + 20 * 86_400_000 }],
        });
        await openBalancePanel(page);
        const rows = page.locator('.wp-balanceQuotaRow');
        await expect(rows).toHaveCount(1);
        const label = await rows.nth(0).locator('.wp-balanceQuotaLabel').innerText();
        expect(MONTH_LABELS).toContain(label);
        expect(YEAR_LABELS).not.toContain(label);
        await expect(rows.nth(0).locator('.wp-balanceQuotaPct')).toHaveText('50%');
    });
});
