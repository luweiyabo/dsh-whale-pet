import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
    PLUGIN_PANEL_LABELS,
    PLUGIN_ROW_CONFIGURE_LABEL,
    PLUGIN_ROW_OPEN_LABEL,
} from '../src/client/plugin-nav.js';
import { saveErrorDetailKey } from '../src/client/ui.js';

// 与 DSH 0.3.0 plugin-manager 的 locales.ts 保持一致：按钮 aria-label 含插件名。
const DSH_PLUGIN_LABELS = {
    zh: { view: '查看 @luweiyabo/dsh-whale-pet', configure: '配置 @luweiyabo/dsh-whale-pet', panel: '插件' },
    en: {
        view: 'View @luweiyabo/dsh-whale-pet',
        configure: 'Configure @luweiyabo/dsh-whale-pet',
        panel: 'Plugins',
    },
    ja: {
        view: '表示 @luweiyabo/dsh-whale-pet',
        configure: '設定 @luweiyabo/dsh-whale-pet',
        panel: 'プラグイン',
    },
    es: {
        view: 'Ver @luweiyabo/dsh-whale-pet',
        configure: 'Configurar @luweiyabo/dsh-whale-pet',
        panel: 'Complementos',
    },
    fr: {
        view: 'Voir @luweiyabo/dsh-whale-pet',
        configure: 'Configurer @luweiyabo/dsh-whale-pet',
        panel: 'Plugins',
    },
    de: {
        view: 'Siehe @luweiyabo/dsh-whale-pet',
        configure: 'Konfigurieren Sie @luweiyabo/dsh-whale-pet',
        panel: 'Plugins',
    },
    ru: {
        view: 'Посмотреть @luweiyabo/dsh-whale-pet',
        configure: 'Настроить @luweiyabo/dsh-whale-pet',
        panel: 'Плагины',
    },
    pt: {
        view: 'Ver @luweiyabo/dsh-whale-pet',
        configure: 'Configurar @luweiyabo/dsh-whale-pet',
        panel: 'Plug-ins',
    },
};

test('插件导航按钮文案覆盖 DSH 内置 8 种语言', () => {
    for (const [lang, labels] of Object.entries(DSH_PLUGIN_LABELS)) {
        assert.ok(PLUGIN_ROW_OPEN_LABEL.test(labels.view), lang + ' view: ' + labels.view);
        assert.ok(
            PLUGIN_ROW_CONFIGURE_LABEL.test(labels.configure),
            lang + ' configure: ' + labels.configure
        );
        assert.ok(PLUGIN_PANEL_LABELS.includes(labels.panel), lang + ' panel: ' + labels.panel);
    }
});

test('保存失败详情只使用本地化词条，不拼接原始英文错误', async () => {
    assert.equal(saveErrorDetailKey({ code: 'settings/timeout' }), 'saveTimeout');
    assert.equal(saveErrorDetailKey({ code: 'SETTINGS_NOT_READY' }), 'saveHostError');
    assert.equal(saveErrorDetailKey(new Error('Host settings update failed')), 'saveHostError');

    const langs = ['zh', 'en', 'ja', 'es', 'fr', 'de', 'ru', 'pt'];
    for (const lang of langs) {
        const pack = JSON.parse(
            await readFile(new URL('../src/client/locales/' + lang + '.json', import.meta.url), 'utf8')
        );
        for (const key of ['saveTimeout', 'saveHostError']) {
            assert.equal(typeof pack.strings[key], 'string', lang + '.' + key);
            assert.ok(pack.strings[key].length > 0, lang + '.' + key);
        }
    }
});
