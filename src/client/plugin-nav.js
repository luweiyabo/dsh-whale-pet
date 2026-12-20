/**
 * 打开本插件配置页的宿主导航。
 *
 * DSH 没有公开的“打开设置”API：优先用 pluginNavigation / layout 两条官方导航，
 * 再按包名/标题与多语言动词点 DOM（“查看 → 配置”）。这里是全插件最依赖宿主 UI
 * 实现细节的一段，单独成模块并明确输入（getService/showBubble/tPet），
 * 宿主改 UI 时只需要修这一个文件。
 */
export const PACKAGE_NAME = '@luweiyabo/dsh-whale-pet';

// DSH 插件管理器的行按钮文案随语言变化。覆盖内置 8 种语言（de 的“Siehe”和 ru 的
// “Посмотреть”是 DSH 0.3.0 的实际写法），并保留旧版措辞以兼容旧宿主。
export const PLUGIN_ROW_OPEN_LABEL = /(查看|View|Ver|Voir|Siehe|Посмотреть|表示|Ansehen|Открыть)/i;
export const PLUGIN_ROW_CONFIGURE_LABEL =
    /(配置|设置|Configure|Configurar|Configurer|Konfigurieren|Настроить|設定)/i;

// 旧壳（0.1.x）设置弹窗里的“插件”导航入口文案（DSH 内置 8 种语言）。
export const PLUGIN_PANEL_LABELS = Object.freeze([
    '插件',
    'Plugins',
    'Complementos',
    'Plug-ins',
    'プラグイン',
    'Плагины',
]);

// ---- 打开本插件的配置页：桌面端与网页端共用同一条链路 ----
// 0.2.x 的配置页在「插件」主面板里本插件行上的「配置」按钮后面。宿主没有
// 公开的"打开设置"方法，但提供两条官方导航（都要在点击时现取，桌面端
// 启动顺序不同，挂载时可能还没就绪）：
//   1) pluginNavigation.openBundle(包名) —— 插件管理器的跨插件导航；
//   2) layout.selectPanel('plugins') —— 切到「插件」主面板。
// 打开面板后按「行标题/包名」定位「查看 → 配置」，语言无关。
// 0.1.x 旧壳没有这两个服务，才退回侧栏设置槽位（且绝不点账号菜单）。
/** 取元素的可见文本（无障碍名优先），用于跨语言的兜底定位 */
function readableText(el) {
    return (
        (el && (el.getAttribute('aria-label') || el.getAttribute('title'))) ||
        (el && el.textContent) ||
        ''
    ).trim();
}
/** 在 root 内按文本找可点击控件 */
function findControlByText(root, names, allowPrefix) {
    if (!root || typeof root.querySelectorAll !== 'function') return null;
    var controls = root.querySelectorAll('button,a,[role="button"],[role="tab"]');
    for (var i = 0; i < controls.length; i += 1) {
        var text = readableText(controls[i]);
        for (var j = 0; j < names.length; j += 1) {
            var name = names[j];
            if (!name) continue;
            if (text === name || (allowPrefix && text.indexOf(name) === 0)) return controls[i];
        }
    }
    return null;
}
/** 找本插件在"插件"页里的行（按包名匹配，桌面端行标题就是包名） */
function findPluginRow() {
    var nodes = document.querySelectorAll('button,[role="button"],li,article,section,div');
    var best = null;
    var bestLength = Infinity;
    for (var i = 0; i < nodes.length; i += 1) {
        var text = nodes[i].textContent || '';
        if (text.indexOf(PACKAGE_NAME) === -1) continue;
        // 越内层越准：取「包含包名且文本最短」的节点，避免高亮整页容器
        if (text.length < bestLength) {
            best = nodes[i];
            bestLength = text.length;
        }
    }
    return best;
}
/** 临时高亮一个元素（2.4s 后还原），引导用户点它的"配置" */
function highlightElement(el) {
    if (!el || !el.style) return;
    var previous = el.style.outline;
    el.style.outline = '2px dashed var(--dsw-alias-brand-primary)';
    el.style.outlineOffset = '3px';
    setTimeout(function () {
        if (el.style) el.style.outline = previous;
    }, 2400);
}

export function createPluginNavigator({ getService, showBubble, tPet }) {
    // 打开本插件的配置页（"图1"）：0.2.x 里这一页在「插件」主面板中，
    // 由插件行上的「配置」按钮打开。宿主没有公开的"打开设置"方法，因此：
    //   1) pluginNavigation.openBundle(包名)（插件管理器的跨插件导航）；
    //   2) 退化到 layout.selectPanel('plugins') 切到「插件」主面板；
    //   3) 进入列表/详情后按「行标题/包名」点「查看」→「配置」；
    //   4) 全都失败才高亮本插件行 + 气泡提示。
    // 只点「查看 / 配置」动词的按钮：详情页头部还有「更新 / 卸载 / 启用」等
    // aria-label 同样含插件名的按钮（更新在行按钮之前），白名单避免误点更新流程。
    var findRowButton = () => {
        // 行标题随语言变化，包名保持不变：两者都匹配（宿主的行标题来自
        // 本插件的 locale/*.json，正常情况下与 tPet('title') 相同）。
        var names = [PACKAGE_NAME, 'whale-pet', tPet('title')];
        var buttons = document.querySelectorAll('button[aria-label]');
        var configureHit = null;
        var openHit = null;
        for (var i = 0; i < buttons.length; i += 1) {
            var button = buttons[i];
            if (button.offsetParent === null) continue;
            if (button.disabled === true) continue;
            if (button.getAttribute('role') === 'switch') continue;
            if (button.getAttribute('aria-checked') !== null) continue;
            var label = button.getAttribute('aria-label') || '';
            var lower = label.toLowerCase();
            var matched = false;
            for (var j = 0; j < names.length && !matched; j += 1) {
                var name = String(names[j] || '').toLowerCase();
                if (name && lower.indexOf(name) !== -1) matched = true;
            }
            if (!matched) continue;
            // 「配置」优先（详情页），其次「查看」（列表页）；更新/卸载/开关一律不点
            if (PLUGIN_ROW_CONFIGURE_LABEL.test(label)) {
                if (!configureHit) configureHit = button;
            } else if (PLUGIN_ROW_OPEN_LABEL.test(label)) {
                if (!openHit) openHit = button;
            }
        }
        return configureHit || openHit;
    };
    var goPetConfigPage = () => {
        var opened = false;
        var navigation = getService('pluginNavigation');
        if (navigation && typeof navigation.openBundle === 'function') {
            try {
                navigation.openBundle(PACKAGE_NAME);
                opened = true;
            } catch (e) {
                opened = false;
            }
        }
        if (!opened) {
            var panel = getService('layout');
            if (panel && typeof panel.selectPanel === 'function') {
                try {
                    panel.selectPanel('plugins');
                    opened = true;
                } catch (e) {
                    opened = false; // 面板未注册（更旧的壳）：交给 legacy 路径
                }
            }
        }
        if (!opened) return false;
        var attempts = 0;
        var clicks = 0;
        var step = () => {
            attempts += 1;
            if (document.querySelector('.wp-sf-section')) return; // 已到配置页
            // 列表页 →「查看」→ 包详情页 →「配置」：最多两次
            if (clicks < 2) {
                var button = findRowButton();
                if (button) {
                    clicks += 1;
                    button.click();
                    setTimeout(step, 320);
                    return;
                }
            }
            if (attempts < 40) {
                setTimeout(step, 150);
                return;
            }
            var row = findPluginRow();
            if (row) {
                if (row.scrollIntoView) row.scrollIntoView({ block: 'center' });
                highlightElement(row);
            }
            showBubble(tPet('settingsRowHint'));
        };
        setTimeout(step, 150);
        return true;
    };

    // 0.1.x（老壳）：只有"设置 → 插件"卡片这一条路，按槽位锚点 + 文本兜底
    var openSettingsLegacy = () => {
        // 只认显式的设置-modal 触发器：账号菜单按钮（aria-haspopup=menu）
        // 绝不能被当成设置入口——那正是桌面端误弹左下角菜单的原因。
        var trigger =
            document.querySelector(
                '[data-slot="sidebar.settings"] button[aria-haspopup="dialog"], ' +
                    '[data-slot="sidebar.settings"] button'
            ) || document.querySelector('.hHd-Xa_settingsArea button[aria-haspopup="dialog"]');
        if (!trigger) {
            showBubble(tPet('settingsHint'));
            return;
        }
        // 只在未打开时点一次：重复 click 会把已经打开的模态再切一次
        if (trigger.getAttribute('aria-expanded') !== 'true') trigger.click();
        var attempts = 0;
        var lastNavClick = null;
        var step = () => {
            attempts += 1;
            var dialog = document.querySelector('[role="dialog"]') || document;
            var petCard = findControlByText(dialog, [tPet('title'), '大肥鱼桌宠', 'Whale Pet'], true);
            if (petCard) {
                if (petCard.getAttribute('aria-expanded') !== 'true') petCard.click();
                if (petCard.scrollIntoView) petCard.scrollIntoView({ block: 'center' });
                return;
            }
            var pluginsNav = findControlByText(dialog, PLUGIN_PANEL_LABELS, false);
            if (pluginsNav && pluginsNav !== lastNavClick) {
                lastNavClick = pluginsNav;
                pluginsNav.click();
            }
            if (attempts < 12) setTimeout(step, 100);
            else showBubble(tPet('settingsHint'));
        };
        setTimeout(step, 60);
    };

    function openSettings() {
        if (!goPetConfigPage()) openSettingsLegacy();
    }

    return { openSettings };
}
