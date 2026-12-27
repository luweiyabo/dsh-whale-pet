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
    if (typeof node.type === 'function') {
        flatten(node.type(node.props), acc);
        return acc;
    }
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

const noop = () => {};

test('气泡字体资源随包分发且带 OFL 许可（免费可商用）', async () => {
    const font = await readFile(`${root}assets/thumb/fonts/ZCOOLKuaiLe-Regular.woff2`);
    assert.equal(font.subarray(0, 4).toString('ascii'), 'wOF2');
    assert.ok(font.byteLength > 200 * 1024 && font.byteLength < 2 * 1024 * 1024, '字体应保持在 ~1MB 量级');
    const license = await read('assets/thumb/fonts/OFL.txt');
    assert.match(license, /SIL Open Font License, Version 1\.1/);
    assert.match(license, /The ZCOOL KuaiLe Project Authors/);
    assert.match(license, /Permission is hereby granted, free of charge/);
    assert.match(license, /redistribute, and sell modified and unmodified copies/);
    assert.match(license, /may be bundled,\s+redistributed and\/or sold with any software/);
});

test('宿主按字体 MIME 提供 woff2 资源', () => {
    assert.match(host, /'\.woff2': 'font\/woff2'/);
});

test('气泡样式：字体、调浅后的亮/深色鲸鱼配色、星星与小云朵尾巴', () => {
    assert.match(
        styles,
        /@font-face\{font-family:"ZCOOL KuaiLe"[^}]*url\("\/whale-pet\/fonts\/ZCOOLKuaiLe-Regular\.woff2"\) format\("woff2"\)/
    );
    assert.match(styles, /\.wp-bubble\{[^}]*font-family:"ZCOOL KuaiLe"/);
    assert.match(
        styles,
        /\.wp-bubble\{[^}]*--wp-bubble-top:#fbfdff;--wp-bubble-bottom:#dcecff;--wp-bubble-rim:#9cc5f4;--wp-bubble-puff-top:#ddeeff;--wp-bubble-puff-bottom:#bfdfff;/
    );
    assert.match(
        styles,
        /body\[data-ds-dark-theme\] \.wp-bubble\{[^}]*--wp-bubble-top:#455a8d;--wp-bubble-bottom:#2a385d;--wp-bubble-rim:#8fb0ee;--wp-bubble-puff-top:#4a6096;--wp-bubble-puff-bottom:#33466f;/
    );
    assert.match(styles, /\.wp-bubble::before\{[^}]*clip-path:polygon\(/);
    assert.doesNotMatch(styles, /\.wp-bubble::after\{/, '旧的标准圆形描边尾巴已移除');
    assert.match(styles, /\.wp-bubble-balance\{[^}]*border-radius:22px/);
    assert.match(clientBundle, /ZCOOLKuaiLe-Regular\.woff2/);
});

test('入场动画按 小云朵 → 中云朵 → 大云朵 → 文字/星星 的顺序渐进冒出', () => {
    const delayOf = (selector) => {
        const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const block = styles.match(new RegExp(escaped + '\\{([^}]*)\\}'));
        assert.ok(block, `缺少规则 ${selector}`);
        const m = block[1].match(/animation:[^;}]*?\s(\d*\.?\d+)s\s+both/);
        assert.ok(m, `${selector} 应声明带延迟的 both 填充动画`);
        return Number(m[1]);
    };
    const puff1 = delayOf('.wp-bubblePuff1');
    const puff2 = delayOf('.wp-bubblePuff2');
    const cloud = delayOf('.wp-bubbleCloud');
    const text = delayOf('.wp-bubbleText');
    const star = delayOf('.wp-bubble::before');
    assert.ok(puff1 < puff2, '先弹出小云朵（.wp-bubblePuff1）');
    assert.ok(puff2 < cloud, '再弹出中云朵（.wp-bubblePuff2）');
    assert.ok(cloud < text, '大云朵出现后文字才淡入');
    assert.ok(text < star, '星星最后亮起');
    for (const name of ['wpPuffIn', 'wpCloudIn', 'wpTextIn', 'wpStarIn', 'wpBubbleFade']) {
        assert.match(styles, new RegExp(`@keyframes ${name}\\{`));
    }
    // 常驻余额气泡与"减少动态效果"偏好下不播放入场/淡出动画，内容保持可见
    assert.match(styles, /\.wp-bubble-sticky\{animation:none\}/);
    assert.match(
        styles,
        /\.wp-bubble-sticky::before,\.wp-bubble-sticky \.wp-bubbleCloud,\.wp-bubble-sticky \.wp-bubbleText,\.wp-bubble-sticky \.wp-bubblePuff\{animation:none\}/
    );
    assert.match(
        styles,
        /@media \(prefers-reduced-motion: reduce\)\{\.wp-bubble,\.wp-bubble::before,\.wp-bubbleCloud,\.wp-bubbleText,\.wp-bubblePuff\{animation:none\}\}/
    );
});

test('云朵气泡使用渐变填充、高光弧与圆润的新轮廓', () => {
    const { NotificationBubble } = createPetBubbles({ h: makeH() });
    const tree = NotificationBubble({
        bubble: { text: '加油加油！', seq: 1 },
        tPet: (key) => key,
        openNotifySession: noop,
        setBubbleHovered: noop,
        setBubbleFocused: noop,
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

test('尾巴是两朵无描边的小云朵，按从小到大的顺序排列', () => {
    const { NotificationBubble, BalanceBubble } = createPetBubbles({ h: makeH() });
    const tree = NotificationBubble({
        bubble: { text: '加油加油！', seq: 1 },
        tPet: (key) => key,
        openNotifySession: noop,
        setBubbleHovered: noop,
        setBubbleFocused: noop,
    });
    const [puffs] = byClass(tree, 'wp-bubblePuffs');
    assert.ok(puffs, '通知气泡应渲染小云朵尾巴');
    assert.equal(puffs.props.viewBox, '0 0 46 34');
    const paths = flatten(puffs).filter((node) => node.type === 'path');
    assert.equal(paths.length, 2, '两朵小云朵');
    assert.deepEqual(
        paths.map((node) => node.props.className),
        ['wp-bubblePuff wp-bubblePuff2', 'wp-bubblePuff wp-bubblePuff1']
    );
    for (const path of paths) {
        assert.equal(path.props.stroke, undefined, '小云朵不带描边');
        assert.equal(path.props.fill, 'url(#wpPuffFill)');
        assert.ok(path.props.d.length > 40);
    }
    const gradient = flatten(puffs).find((node) => node.type === 'linearGradient');
    assert.deepEqual(
        flatten(gradient)
            .filter((node) => node.type === 'stop')
            .map((stop) => stop.props.style.stopColor),
        ['var(--wp-bubble-puff-top)', 'var(--wp-bubble-puff-bottom)']
    );
    // 余额气泡共用同款小云朵尾巴
    const balance = BalanceBubble({
        hidden: false,
        balanceBubble: {
            text: '余额 DeepSeek · CNY 128.00',
            seq: 1,
            mb: { status: 'ready', providerLabel: 'DeepSeek', balances: [], quota: null },
        },
        balancePanelOpen: false,
        setBalancePanelOpen: noop,
        tPet: (key) => key,
        AnimatedAmount: () => null,
        formatClock: () => '',
        formatQuotaReset: () => '',
    });
    assert.equal(byClass(balance, 'wp-bubblePuffs').length, 1);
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
        setBubbleHovered: noop,
        setBubbleFocused: noop,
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
        setBalancePanelOpen: noop,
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
