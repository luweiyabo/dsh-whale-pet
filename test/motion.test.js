import test from 'node:test';
import assert from 'node:assert/strict';
import {
    animFacingTransform,
    characterCollisionBounds,
    clickZoneIndex,
    estimateVelocity,
    randomInt,
} from '../src/client/motion.js';

test('含文字的动画不做水平镜像', () => {
    for (const id of ['deep_thought', 'quick_nap', 'writing_the_fu_character', 'yeah_what_should_we_eat']) {
        assert.equal(animFacingTransform(id, 'right'), '', id);
        assert.equal(animFacingTransform(id, 'left'), '', id);
    }
    assert.equal(animFacingTransform('coding', 'right'), 'scaleX(-1)');
    assert.equal(animFacingTransform('coding', 'left'), '');
});

test('点击区按命中框纵向三等分', () => {
    assert.equal(clickZoneIndex(0.1), 0);
    assert.equal(clickZoneIndex(0.5), 1);
    assert.equal(clickZoneIndex(0.9), 2);
});

test('惯性速度只看 120ms 窗口，样本不足返回 null', () => {
    assert.equal(estimateVelocity(null), null);
    assert.equal(estimateVelocity([{ x: 0, y: 0, t: 0 }]), null);
    const v = estimateVelocity(
        [
            { x: 0, y: 0, t: 0 },
            { x: 100, y: 50, t: 100 },
        ],
        100
    );
    assert.equal(v.vx, 1);
    assert.equal(v.vy, 0.5);
    assert.ok(Math.abs(v.speed - Math.hypot(1, 0.5)) < 1e-9);
});

test('碰撞边界按人物框而不是 16:9 舞台', () => {
    assert.deepEqual(characterCollisionBounds(1000, 800, 640), {
        minX: 120,
        maxX: 880,
        minY: 130,
        maxY: 645,
    });
});

test('randomInt 落在闭区间内', () => {
    for (let i = 0; i < 50; i += 1) {
        const value = randomInt(2, 5);
        assert.ok(value >= 2 && value <= 5);
    }
});
