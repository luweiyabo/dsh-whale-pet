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
    keyAlpha,
    loopFrameWeights,
    rgbToHsv,
    unmixFromBackground,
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

test('半透明边缘按背景色反解前景色并去绿边', () => {
    const bg = [100, 140, 110];
    const fg = [30, 50, 90];
    const alpha = 0.5;
    const mixed = fg.map((v, i) => v * alpha + bg[i] * (1 - alpha));
    const restored = unmixFromBackground(...mixed, alpha, bg);
    for (let i = 0; i < 3; i += 1) assert.ok(Math.abs(restored[i] - fg[i]) < 1e-9);
    // 偏绿的混合像素在反解后不应残留 G 通道溢色
    const greenish = unmixFromBackground(80, 118, 108, 0.35, bg);
    assert.ok(greenish[1] <= Math.max(greenish[0], greenish[2]) + 1e-9);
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
