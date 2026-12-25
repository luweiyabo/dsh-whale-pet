import test from 'node:test';
import assert from 'node:assert/strict';
import { createUi } from '../src/client/ui.js';
import { createConfig, SETTINGS_NS } from '../src/client/config.js';

// 回归：保存过程中用户继续修改草稿，遇到 revision 冲突重读后必须把保存期间的
// 编辑一起并入并重发；旧实现只合并发起保存时的旧 draftToWrite，还会 setDraft
// 覆盖新草稿，导致 visible=false 等新编辑静默丢失。
function createHookRuntime() {
    const state = [];
    const refs = [];
    const effects = [];
    let cursor = 0;
    let dirty = false;
    const react = {
        useState(initial) {
            const i = cursor++;
            if (!(i in state)) state[i] = typeof initial === 'function' ? initial() : initial;
            return [
                state[i],
                (next) => {
                    const value = typeof next === 'function' ? next(state[i]) : next;
                    if (!Object.is(value, state[i])) {
                        state[i] = value;
                        dirty = true;
                    }
                },
            ];
        },
        useRef(initial) {
            const i = cursor++;
            if (!(i in refs)) refs[i] = { current: initial };
            return refs[i];
        },
        useEffect(fn, deps) {
            const i = cursor++;
            if (!effects[i]) effects[i] = { mounted: false, deps: null, cleanup: null };
            effects[i].pending = { fn, deps };
        },
    };
    function runEffects() {
        for (let i = 0; i < effects.length; i += 1) {
            const slot = effects[i];
            if (!slot || !slot.pending) continue;
            const { fn, deps } = slot.pending;
            slot.pending = null;
            const changed =
                !slot.mounted || !deps || !slot.deps || deps.some((d, j) => !Object.is(d, slot.deps[j]));
            if (!changed) continue;
            if (typeof slot.cleanup === 'function') slot.cleanup();
            slot.cleanup = fn();
            slot.deps = deps;
            slot.mounted = true;
        }
    }
    return {
        react,
        render(Component, props) {
            for (let round = 0; round < 30; round += 1) {
                cursor = 0;
                dirty = false;
                const tree = Component(props);
                runEffects();
                if (!dirty) return tree;
            }
            throw new Error('render loop did not settle');
        },
    };
}

async function flushMicrotasks() {
    for (let i = 0; i < 8; i += 1) await Promise.resolve();
}

test('设置保存冲突重试保留保存期间的新编辑', async () => {
    const prevWindow = globalThis.window;
    const prevDocument = globalThis.document;
    globalThis.window = {
        addEventListener() {},
        removeEventListener() {},
        matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    };
    globalThis.document = {
        visibilityState: 'visible',
        addEventListener() {},
        removeEventListener() {},
        documentElement: { lang: 'en' },
    };
    try {
        const initialValue = { size: 462, visible: true, bubbles: true };
        const freshValue = { size: 462, visible: true, bubbles: false }; // 另一标签改了 bubbles
        const patches = [];
        const pending = [];
        let updateCount = 0;
        const api = {
            settings: {
                describe: async () => ({
                    result: {
                        ok: true,
                        value: {
                            namespaces: [
                                {
                                    ns: SETTINGS_NS,
                                    value: updateCount === 0 ? initialValue : freshValue,
                                    revision: updateCount + 1,
                                },
                            ],
                        },
                    },
                }),
                update: (args) => {
                    updateCount += 1;
                    patches.push(args.patch);
                    return new Promise((resolve, reject) => pending.push({ resolve, reject }));
                },
            },
        };
        const cfg = createConfig({
            INTENT_ACTIONS: {
                WORKING: [],
                CODING: [],
                READING: [],
                RESEARCHING: [],
                THINKING: [],
                WAITING_USER: [],
                LISTENING: [],
                ERROR: [],
            },
            ACTS: [],
            MOVES: [],
            CLICKS: [],
            normalizeAnimId: (v) => v,
            normalizeRules: (r) => r,
        });
        const rt = createHookRuntime();
        const ui = createUi({
            react: rt.react,
            h: (type, props) => ({ type, props: props || {} }),
            ANIMS: [],
            mergeConfig: cfg.mergeConfig,
            diffConfigPatch: cfg.diffConfigPatch,
            SETTINGS_NS,
            probeVideoFile: async () => null,
            customVideoWarnings: () => [],
            enterSettingsPanel() {},
            leaveSettingsPanel() {},
            i18n: { useTranslate: () => (k) => k },
            kit: {
                ActionPicker: () => null,
                NumInput: () => null,
                IconPlus: () => null,
                IconChevron: () => null,
            },
            rulesUi: {
                RuleEditor: () => null,
                RulesSection: () => null,
                EVENT_TYPES: [],
                RULE_TEMPLATES: [],
                relTime: () => '',
                condSummary: () => '',
            },
            prefersReducedMotion: () => false,
            createSystemNotifier: () => ({
                permission: () => 'granted',
                requestPermission: async () => 'granted',
            }),
            notificationEnvironment: () => ({ secure: true, supported: false }),
            MOVES: [],
            CLICKS: [],
            ACTIVITY_PRESETS: { quiet: {}, balanced: {}, lively: {} },
            DEFAULT_NOTIFY: { enabled: true },
            DEFAULT_BALANCE: { alert: true },
        });
        const props = { api, store: null, locale: null, customStore: null, ruleRuntime: null, bare: true };
        let tree = rt.render(ui.SettingsCard, props);
        await flushMicrotasks();
        tree = rt.render(ui.SettingsCard, props);
        assert.equal(tree.props.draft.size, 462);

        tree.props.onPatch((d) => ({ ...d, size: 500 }));
        tree = rt.render(ui.SettingsCard, props);
        // 等待 300ms 防抖后发起第一次保存（保持挂起）
        await new Promise((resolve) => setTimeout(resolve, 360));
        await flushMicrotasks();
        tree = rt.render(ui.SettingsCard, props);
        assert.equal(pending.length, 1, '第一次保存已发起且挂起');
        assert.equal(tree.props.saving, true);

        // 保存进行中用户继续修改 visible=false
        tree.props.onPatch((d) => ({ ...d, visible: false }));
        tree = rt.render(ui.SettingsCard, props);
        assert.equal(tree.props.draft.visible, false);

        // 第一次保存冲突；重读后重试第二次保存（仍挂起）
        pending[0].reject(Object.assign(new Error('conflict'), { code: 'settings/conflict' }));
        await flushMicrotasks();
        await flushMicrotasks();
        tree = rt.render(ui.SettingsCard, props);
        assert.equal(pending.length, 2, '冲突后应自动发起重试保存');
        const retryDraft = tree.props.draft;
        assert.equal(retryDraft.size, 500);
        assert.equal(retryDraft.visible, false, '保存期间的编辑不能在冲突重读后被覆盖');
        assert.equal(retryDraft.bubbles, false, '另一标签的改动应合并保留');

        pending[1].resolve({ revision: 99 });
        await flushMicrotasks();
        await flushMicrotasks();
        tree = rt.render(ui.SettingsCard, props);
        assert.deepEqual(patches[0], { size: 500 });
        assert.equal(patches[1].visible, false, '保存期间的新编辑必须最终发送到宿主');
        assert.equal(patches[1].size, 500);
        assert.equal(tree.props.saving, false);
    } finally {
        if (prevWindow === undefined) delete globalThis.window;
        else globalThis.window = prevWindow;
        if (prevDocument === undefined) delete globalThis.document;
        else globalThis.document = prevDocument;
    }
});
