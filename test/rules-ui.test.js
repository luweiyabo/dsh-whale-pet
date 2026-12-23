import test from 'node:test';
import assert from 'node:assert/strict';
import { createRulesUi } from '../src/client/rules-ui.js';

function editorInitials(rule) {
    const initials = [];
    const react = {
        useState: (value) => {
            initials.push(value);
            return [value, () => {}];
        },
    };
    const kit = {
        ActionPicker: () => ({}),
        IconX: () => ({}),
        IconPlus: () => ({}),
        IconPlay: () => ({}),
    };
    const ui = createRulesUi({
        h: () => ({}),
        react,
        kit,
        normalizeRule: (value) => value,
        isSafeRegexPattern: () => true,
        localizedAnimName: (value) => value,
    });
    ui.RuleEditor({
        rule,
        isNew: false,
        options: [],
        onSave() {},
        onCancel() {},
        onTest() {},
        t: (key) => key,
    });
    return initials;
}

test('规则编辑器保留合法的 priority 0 与 holdMs 0（不被 || 改成默认值）', () => {
    const initials = editorInitials({
        id: 'r1',
        priority: 0,
        cooldownMs: 1000,
        holdMs: 0,
        when: [{ field: 'type', op: 'eq', value: 'turn/end' }],
        actions: [],
    });
    // 顺序：name, conds, priority, cooldownSec, holdSec, ...
    assert.equal(initials[2], 0, 'priority 0 必须保留为 0');
    assert.equal(initials[3], 1, 'cooldownMs 1000 保留为 1s');
    assert.equal(initials[4], 0, 'holdMs 0 必须保留为 0');
});

test('规则编辑器缺省值仍回落到 priority 3 / 30s / 3s', () => {
    const initials = editorInitials({
        id: 'r2',
        when: [{ field: 'type', op: 'eq', value: 'turn/end' }],
        actions: [],
    });
    assert.equal(initials[2], 3);
    assert.equal(initials[3], 30);
    assert.equal(initials[4], 3);
});
