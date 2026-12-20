import { test, expect } from '@playwright/test';

// 默认跳过：CI 没有运行中的 DSH，也没有装插件。显式设置 DSH_WEB_URL 才跑。
const enabled = Boolean(process.env.DSH_WEB_URL);

async function enterApp(page) {
    // 预览版说明 / 首次使用 onboarding 会用 mask 挡住后台（元素变 inert）。
    // 不同版本弹窗顺序不同：循环处理“继续 / 关闭 / Esc”，直到 mask 消失。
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

test.describe('whale-pet 浏览器冒烟', () => {
    test.skip(!enabled, '设置 DSH_WEB_URL（指向已安装本插件的 dsh web）后运行');

    test('宠物加载、拖拽、右键菜单、点击移动', async ({ page }) => {
        await page.setViewportSize({ width: 1400, height: 900 });
        await page.goto(process.env.DSH_WEB_URL);
        await expect(page.locator('.wp-root')).toBeVisible({ timeout: 20_000 });
        await page.waitForTimeout(1000);
        await enterApp(page);
        await expect(page.locator('[inert]')).toHaveCount(0);

        const pet = page.locator('.wp-root');
        const hit = page.locator('.wp-hit');
        await hit.hover();
        const hitBox = await hit.boundingBox();
        const styleBefore = await pet.getAttribute('style');

        // 拖拽：按住命中层右移 100px
        await page.mouse.down();
        await page.mouse.move(hitBox.x + hitBox.width / 2 + 100, hitBox.y + hitBox.height / 2 - 30, {
            steps: 12,
        });
        await page.mouse.up();
        await page.waitForTimeout(800);
        const styleAfterDrag = await pet.getAttribute('style');
        expect(styleAfterDrag).not.toBe(styleBefore);

        // 右键菜单
        await hit.click({ button: 'right', timeout: 5000 });
        await expect(page.locator('.wp-menu')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.locator('.wp-menu')).toBeHidden();

        // 单击选中宠物，再点会话空白区让宠物走过去
        await hit.click({ timeout: 5000 });
        await expect(pet).toHaveClass(/wp-selected/);
        await page.mouse.click(1100, 250);
        await page.waitForTimeout(2500);
        expect(await pet.getAttribute('style')).not.toBe(styleAfterDrag);
    });

    test('余额气泡悬停展开（需开启“显示余额”）', async ({ page }) => {
        await page.setViewportSize({ width: 1400, height: 900 });
        await page.goto(process.env.DSH_WEB_URL);
        await expect(page.locator('.wp-root')).toBeVisible({ timeout: 20_000 });
        await page.waitForTimeout(1000);
        await enterApp(page);
        const amount = page.locator('.wp-balanceAmount').first();
        if ((await amount.count()) === 0) {
            test.skip(true, '余额显示未开启：在设置里打开“显示余额”后重跑');
        }
        await amount.hover();
        await expect(page.locator('.wp-balancePanel')).toBeVisible();
    });
});
