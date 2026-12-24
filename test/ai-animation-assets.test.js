import test from 'node:test';
import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    ACTIONS,
    LOOP,
    REFERENCE_FRAME,
    despillGreen,
    extractCrispFrame,
    isContaminated,
    isHaloLike,
    keyAlpha,
    loopFrameWeights,
    maskFrame,
    rgbToHsv,
} from '../scripts/process-ai-animations.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

test('自制动作清单与源视频/参考首帧齐全', async () => {
    assert.deepEqual(ACTIONS.map((action) => action.id).sort(), [
        'arrival_wave',
        'attentive_listening',
        'target_point_run',
        'turn_into_ball',
    ]);
    await access(join(root, REFERENCE_FRAME));
    await Promise.all(
        ACTIONS.flatMap((action) => [
            access(join(root, action.source)),
            access(join(root, 'assets/thumb', action.category, action.id + '.webm')),
            access(join(root, 'assets/thumb/static', action.category, action.id + '.webp')),
            access(join(root, 'docs/images/actions', action.category, action.id + '.gif')),
        ])
    );
});

test('绿幕色相判定：背景与绿色阴影透明，角色蓝/白/青/肤色保留', () => {
    assert.ok(keyAlpha(98, 140, 111) < 0.02, '标准绿幕应透明');
    assert.ok(keyAlpha(75, 98, 82) < 0.02, '绿幕上的暗阴影也应透明');
    assert.ok(keyAlpha(50, 65, 55) < 0.2, '较暗的绿色阴影应基本透明');
    for (const [name, rgb] of [
        ['蓝色头发', [60, 78, 133]],
        ['白色蕾丝', [230, 225, 215]],
        ['青色尾巴', [40, 140, 180]],
        ['皮肤', [240, 210, 195]],
        ['深色裙摆', [40, 45, 70]],
    ]) {
        assert.ok(keyAlpha(...rgb) > 0.98, name + '不应被误抠');
    }
});

test('去绿溢色只压低超过 max(R,B) 的 G 通道', () => {
    assert.deepEqual(despillGreen(100, 130, 110), [100, 110, 110]);
    assert.deepEqual(despillGreen(60, 78, 133), [60, 78, 133]);
    assert.deepEqual(despillGreen(20, 30, 90), [20, 30, 90]);
});

test('轮廓过渡色判定：灰青/灰绿混合与绿溢色视为受污染，干净前景不受影响', () => {
    // 绿幕与深描边混出的低饱和灰青/灰绿过渡色
    assert.equal(isHaloLike(108, 130, 130), true);
    assert.equal(isHaloLike(104, 115, 114), true);
    // 干净的角色颜色：深色描边、蓝发、白蕾丝、肤色、青色尾鳍都不应判为过渡色
    assert.equal(isHaloLike(30, 35, 45), false);
    assert.equal(isHaloLike(60, 80, 140), false);
    assert.equal(isHaloLike(230, 225, 215), false);
    assert.equal(isHaloLike(240, 210, 195), false);
    assert.equal(isHaloLike(40, 140, 180), false);
    // 绿溢色（G 明显高于 max(R,B)）也视为受污染
    assert.equal(isContaminated(80, 118, 108), true);
    assert.equal(isContaminated(108, 130, 130), true);
    assert.equal(isContaminated(60, 78, 133), false);
    assert.equal(isContaminated(230, 225, 215), false);
});

test('二值轮廓 + 最近干净前景色传播：去掉灰青过渡边与孤立噪点', () => {
    const w = 8;
    const h = 8;
    const bg = [100, 140, 111];
    const outline = [30, 35, 45];
    const blue = [60, 80, 140];
    const rgb = new Uint8Array(w * h * 3);
    for (let i = 0; i < w * h; i += 1) rgb.set(bg, i * 3);
    const put = (x, y, c) => rgb.set(c, (y * w + x) * 3);
    // 4×4 角色块：外圈深色描边，内部 2×2 蓝色
    for (let y = 2; y < 6; y += 1) {
        for (let x = 2; x < 6; x += 1) {
            const inner = x >= 3 && x <= 4 && y >= 3 && y <= 4;
            put(x, y, inner ? blue : outline);
        }
    }
    // 轮廓外紧贴一个受污染的灰青过渡像素（旧软抠像会把它留成半透明毛边）
    put(6, 3, [108, 130, 130]);
    // 远处一个孤立灰青噪点（无干净前景种子，应被丢弃）
    put(0, 7, [108, 130, 130]);

    const frame = extractCrispFrame(rgb, w, h);
    const alpha = (x, y) => frame.mask[y * w + x];
    assert.equal(alpha(0, 0), 0, '绿幕背景透明');
    assert.equal(alpha(6, 3), 1, '紧贴轮廓的过渡像素纳入轮廓');
    assert.equal(alpha(0, 7), 0, '孤立污染噪点被丢弃');
    const at = (x, y) => Array.from(frame.rgb.slice((y * w + x) * 3, (y * w + x) * 3 + 3));
    assert.deepEqual(at(6, 3), outline, '过渡像素改用邻近干净描边色');
    assert.deepEqual(at(3, 3), blue, '内部角色颜色不变');
    // 绿幕像素 alpha 为 0（预乘帧全 0）
    assert.deepEqual(Array.from(frame.premul.slice(0, 4)), [0, 0, 0, 0]);
    // 二值遮罩不包含绿幕
    assert.equal(maskFrame(rgb, w, h)[0], 0);
});

test('循环收口权重：首尾均使用参考帧且权重归一', () => {
    const total = 241;
    const first = loopFrameWeights(0, total);
    const last = loopFrameWeights(total - 1, total);
    assert.deepEqual(first, { reference: 1, source: 0 });
    assert.deepEqual(last, { reference: 1, source: 0 });
    for (let i = 0; i < total; i += 1) {
        const w = loopFrameWeights(i, total);
        assert.ok(w.reference >= 0 && w.reference <= 1);
        assert.ok(Math.abs(w.reference + w.source - 1) < 1e-9);
        // 收口保持段：末帧前最后几帧完全等于首帧
        if (i >= total - LOOP.holdFrames) assert.equal(w.reference, 1);
    }
    // 中段完全使用源帧
    assert.deepEqual(loopFrameWeights(Math.floor(total / 2), total), { reference: 0, source: 1 });
    // 淡入段参考权重单调递减，淡回段参考权重单调递增
    let prev = 1;
    for (let i = 1; i < LOOP.startFrames; i += 1) {
        const cur = loopFrameWeights(i, total).reference;
        assert.ok(cur < prev);
        prev = cur;
    }
    prev = 0;
    for (let i = total - LOOP.endFrames - 2; i <= total - LOOP.holdFrames; i += 1) {
        const cur = loopFrameWeights(i, total).reference;
        assert.ok(cur >= prev);
        prev = cur;
    }
});

test('rgbToHsv 基本色相', () => {
    const [greenHue, greenSat, greenVal] = rgbToHsv(0, 255, 0);
    assert.equal(greenHue, 120);
    assert.equal(greenSat, 1);
    assert.equal(greenVal, 1);
    const [blueHue] = rgbToHsv(0, 0, 255);
    assert.equal(blueHue, 240);
});
