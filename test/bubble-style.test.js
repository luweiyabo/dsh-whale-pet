import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createPetBubbles } from '../src/client/pet-bubbles.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFile(`${root}${rel}`, 'utf8');

const styles = await read('src/client/styles.js');
const clientBundle = await read('lib/client.js');
const host = await read('lib/index.js');
const desktopMain = await read('desktop/main.mjs');
const desktopCss = await read('desktop/renderer/styles.css');

// 测试用的轻量 h：直接生成可断言的节点树（气泡组件是纯展示组件，不依赖 React 运行时）。
function makeH() {
    return (type, props, ...children) => ({
        type,
        props: props || {},
        children: children.length ? children : (props && props.children) || [],
    });
}

function flatten(node, acc = []) {
    if (node === null || node === undefined || node === false) return acc;
    if (Array.isArray(node)) {
        node.forEach((child) => flatten(child, acc));
        return acc;
    }
    if (typeof node !== 'object') return acc;
    acc.push(node);
    (node.children || []).forEach((child) => flatten(child, acc));
    return acc;
}

function byClass(tree, className) {
    return flatten(tree).filter((node) =>
        String((node.props && node.props.className) || '')
            .split(/\s+/)
            .includes(className)
    );
}

test('气泡字体资源随包分发且带 OFL 许可', async () => {
    const font = await readFile(`${root}assets/thumb/fonts/ZCOOLKuaiLe-Regular.woff2`);
    assert.equal(font.subarray(0, 4).toString('ascii'), 'wOF2');
    assert.ok(font.byteLength > 200 * 1024 && font.byteLength < 2 * 1024 * 1024, '字体应保持在 ~1MB 量级');
    const license = await read('assets/thumb/fonts/OFL.txt');
    assert.match(license, /SIL Open Font License, Version 1\.1/);
    assert.match(license, /The ZCOOL KuaiLe Project Authors/);
});

test('宿主与桌面端都按字体 MIME 提供 woff2 资源', () => {
    assert.match(host, /'\.woff2': 'font\/woff2'/);
    assert.match(desktopMain, /'\.woff2': 'font\/woff2'/);
});

test('气泡样式：字体、亮/深色鲸鱼配色、星星与小泡泡尾巴', () => {
    assert.match(
        styles,
        /@font-face\{font-family:"ZCOOL KuaiLe"[^}]*url\("\/whale-pet\/fonts\/ZCOOLKuaiLe-Regular\.woff2"\) format\("woff2"\)/
    );
    assert.match(styles, /\.wp-bubble\{[^}]*font-family:"ZCOOL KuaiLe"/);
    assert.match(styles, /\.wp-bubble\{[^}]*--wp-bubble-top:#e6f2ff;--wp-bubble-bottom:#c4e1ff/);
    assert.match(
        styles,
        /body\[data-ds-dark-theme\] \.wp-bubble\{[^}]*--wp-bubble-top:#3d5080;--wp-bubble-bottom:#232e4e/
    );
    assert.match(styles, /\.wp-bubble::before\{[^}]*clip-path:polygon\(/);
    assert.match(styles, /\.wp-bubble::after\{[^}]*radial-gradient\(/);
    assert.match(styles, /\.wp-bubble-balance\{[^}]*border-radius:22px/);
    assert.match(styles, /@media \(prefers-reduced-motion: reduce\)\{\.wp-bubble\{animation:none\}\}/);
    assert.match(clientBundle, /ZCOOLKuaiLe-Regular\.woff2/);
});

test('云朵气泡使用渐变填充、高光弧与圆润的新轮廓', () => {
    const { NotificationBubble } = createPetBubbles({ h: makeH() });
    const tree = NotificationBubble({
        bubble: { text: '加油加油！', seq: 1 },
        tPet: (key) => key,
        openNotifySession: () => {},
        setBubbleHovered: () => {},
        setBubbleFocused: () => {},
    });
    const [svg] = byClass(tree, 'wp-bubbleCloud');
    assert.ok(svg, '应渲染云朵 SVG');
    assert.equal(svg.props.viewBox, '0 0 240 96');
    assert.equal(svg.props.preserveAspectRatio, 'none');
    const paths = flatten(svg).filter((node) => node.type === 'path');
    assert.equal(paths.length, 2, '云朵主体 + 高光弧');
    assert.match(paths[0].props.d, /^M34 83C18 81 8 69 11 55/);
    assert.equal(paths[0].props.fill, 'url(#wpBubbleFill)');
    assert.equal(paths[0].props.stroke, 'var(--wp-bubble-rim)');
    assert.equal(paths[1].props.stroke, 'var(--wp-bubble-gloss)');
    const gradient = flatten(svg).find((node) => node.type === 'linearGradient');
    assert.equal(gradient.props.id, 'wpBubbleFill');
    const stops = flatten(gradient)
        .filter((node) => node.type === 'stop')
        .map((stop) => stop.props.style.stopColor);
    assert.deepEqual(stops, ['var(--wp-bubble-top)', 'var(--wp-bubble-bottom)']);
    assert.deepEqual(byClass(tree, 'wp-bubbleText')[0].children, ['加油加油！']);
});

test('可点击通知气泡保留交互语义与悬停暂停类', () => {
    const { NotificationBubble } = createPetBubbles({ h: makeH() });
    let opened = '';
    const tree = NotificationBubble({
        bubble: { text: '回合完成，点击返回会话', seq: 2, sessionId: 'sess-1' },
        tPet: () => '回到会话',
        openNotifySession: (id) => {
            opened = id;
        },
        setBubbleHovered: () => {},
        setBubbleFocused: () => {},
    });
    assert.equal(tree.props.role, 'button');
    assert.match(tree.props.className, /wp-bubble-action/);
    assert.match(tree.props.className, /wp-bubble-notify/);
    tree.props.onClick();
    assert.equal(opened, 'sess-1');
    tree.props.onKeyDown({ key: 'Enter', preventDefault() {} });
    assert.equal(opened, 'sess-1');
});

test('套餐额度展开面板不重复显示摘要文案，缺失额度数据时仍显示说明', () => {
    const { BalanceBubble } = createPetBubbles({ h: makeH() });
    const baseProps = {
        hidden: false,
        balancePanelOpen: true,
        setBalancePanelOpen: () => {},
        tPet: (key) => key,
        AnimatedAmount: () => null,
        formatClock: () => '12:30',
        formatQuotaReset: () => '2h',
    };
    const plan = {
        text: '余额 Codex · 5h 42%',
        seq: 1,
        mb: {
            status: 'plan',
            providerLabel: 'Codex',
            balances: null,
            updatedAt: Date.now(),
            quota: {
                status: 'ready',
                windows: [{ key: 'weekly', usedPct: 42, resetAt: Date.now() + 3600_000 }],
            },
        },
    };
    const withQuota = BalanceBubble({ ...baseProps, balanceBubble: plan });
    assert.equal(byClass(withQuota, 'wp-balanceQuotaRow').length, 1);
    assert.equal(byClass(withQuota, 'wp-balanceDetail').length, 0, '额度行已覆盖摘要，不再重复整句');

    const withoutQuota = BalanceBubble({
        ...baseProps,
        balanceBubble: {
            ...plan,
            mb: { ...plan.mb, status: 'error', quota: { status: 'error', error: 'x' } },
        },
    });
    assert.equal(byClass(withoutQuota, 'wp-balanceDetail').length, 1);
});

test('桌面端不再用旧的矩形投影覆盖气泡样式', () => {
    assert.doesNotMatch(desktopCss, /\.pet-page \.wp-bubble\s*\{\s*box-shadow/);
});
