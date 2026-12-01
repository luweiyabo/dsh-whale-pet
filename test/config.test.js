import test from 'node:test';
import assert from 'node:assert/strict';
import { createConfig, ACTIVITY_PRESETS, SETTINGS_NS } from '../src/client/config.js';

const { DEFAULT_CONFIG, mergeConfig, diffConfigPatch } = createConfig({
    INTENT_ACTIONS: {
        WORKING: ['eating_tokens'],
        CODING: ['coding'],
        READING: ['taking_notes'],
        RESEARCHING: ['taking_notes'],
        THINKING: ['deep_thought'],
        WAITING_USER: ['looking_around'],
        LISTENING: ['attentive_listening'],
        ERROR: ['jump_scare'],
    },
    ACTS: ['breathing', 'coding'],
    MOVES: ['crab_walk'],
    CLICKS: ['happy_hop'],
    normalizeAnimId: (id) => (id === 'legacy_id' ? 'coding' : id),
    normalizeRules: (rules) => rules.filter((rule) => rule && rule.id),
});

test('默认配置与共享常量自洽', () => {
    assert.equal(SETTINGS_NS, 'whale-pet');
    assert.equal(DEFAULT_CONFIG.size, 462);
    assert.deepEqual(DEFAULT_CONFIG.behavior, {
        ...ACTIVITY_PRESETS.balanced,
        debounceMs: 500,
        lingerMs: 1500,
        errorHoldMs: 3000,
    });
    assert.equal(DEFAULT_CONFIG.calendar.enabled, true);
    assert.equal(DEFAULT_CONFIG.balance.alert, true);
});

test('mergeConfig 只接受已知键并钳制脏值', () => {
    const merged = mergeConfig({
        size: 999,
        position: 'middle',
        posX: 2,
        bubbles: 'yes',
        balance: { alert: false, thresholds: { CNY: 8, USD: -1 }, refreshMs: 12345 },
        pools: { acts: ['legacy_id', 'missing'] },
        rules: [{ id: 'ok' }, { noId: true }],
    });
    assert.equal(merged.size, 999); // number 本身不钳制（schema 在宿主侧钳）
    assert.equal(merged.position, DEFAULT_CONFIG.position);
    assert.equal(merged.posX, DEFAULT_CONFIG.posX);
    assert.equal(merged.bubbles, true);
    assert.equal(merged.balance.alert, false);
    assert.equal(merged.balance.thresholds.CNY, 8);
    assert.equal(merged.balance.thresholds.USD, 1);
    assert.equal(merged.balance.refreshMs, 60000);
    assert.deepEqual(merged.pools.acts, ['coding', 'missing']);
    assert.deepEqual(merged.rules, [{ id: 'ok' }]);
});

test('旧版安静预设迁移到新的 quiet 概率', () => {
    const merged = mergeConfig({
        behavior: { idleProb: 0.55, turnProb: 0.1, actProb: 0.25, moveProb: 0.1 },
    });
    assert.deepEqual(
        {
            idleProb: merged.behavior.idleProb,
            turnProb: merged.behavior.turnProb,
            actProb: merged.behavior.actProb,
            moveProb: merged.behavior.moveProb,
        },
        ACTIVITY_PRESETS.quiet
    );
});

test('diffConfigPatch 只提交真正变化的顶层键', () => {
    const base = mergeConfig(null);
    assert.equal(diffConfigPatch(base, { ...base }), null);
    const patch = diffConfigPatch(base, { ...base, visible: false, posX: 0.5 });
    assert.deepEqual(patch, { visible: false, posX: 0.5 });
});
