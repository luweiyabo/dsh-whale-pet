import { defineConfig } from '@playwright/test';

/**
 * 浏览器冒烟：默认连本机 DSH Web（http://127.0.0.1:62704）。
 * 需要先装一次浏览器：npx playwright install chromium
 * 运行：DSH_WEB_URL=http://127.0.0.1:62704 npm run test:e2e
 */
export default defineConfig({
    testDir: './e2e',
    timeout: 30_000,
    expect: { timeout: 10_000 },
    fullyParallel: false,
    workers: 1,
    reporter: [['list']],
    use: {
        baseURL: process.env.DSH_WEB_URL || 'http://127.0.0.1:62704',
        trace: 'retain-on-failure',
    },
});
