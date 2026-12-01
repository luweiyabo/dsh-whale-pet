/**
 * 桌宠右键菜单：回家 / 刷新余额 / 回到完成的会话 / 打开设置 / 隐藏。
 * 纯展示组件（菜单项由 props 传入），不读宿主服务；定位由父级的 menu 坐标决定。
 */
export function createPetMenu({ h }) {
    return function PetMenu({
        menu,
        menuRef,
        tPet,
        menuGoHome,
        menuRefreshBalance,
        menuOpenSettings,
        menuHide,
        lastNotify,
        onBackToDone,
    }) {
        if (!menu) return null;
        const canReturn = lastNotify && Date.now() - lastNotify.at < 120000 && lastNotify.sessionId;
        return h('div', {
            ref: menuRef,
            className: 'wp-menu',
            role: 'menu',
            'aria-label': tPet('menuLabel'),
            style: { left: menu.x + 'px', top: menu.y + 'px' },
            children: [
                h(
                    'button',
                    {
                        type: 'button',
                        role: 'menuitem',
                        className: 'wp-menuItem',
                        onClick: menuGoHome,
                    },
                    tPet('menuHome')
                ),
                h(
                    'button',
                    {
                        type: 'button',
                        role: 'menuitem',
                        className: 'wp-menuItem',
                        onClick: menuRefreshBalance,
                    },
                    tPet('menuRefreshBalance')
                ),
                canReturn &&
                    h(
                        'button',
                        {
                            type: 'button',
                            role: 'menuitem',
                            className: 'wp-menuItem',
                            onClick: onBackToDone,
                        },
                        tPet('menuBackToDone')
                    ),
                h(
                    'button',
                    {
                        type: 'button',
                        role: 'menuitem',
                        className: 'wp-menuItem',
                        onClick: menuOpenSettings,
                    },
                    tPet('menuSettings')
                ),
                h(
                    'button',
                    {
                        type: 'button',
                        role: 'menuitem',
                        className: 'wp-menuItem',
                        onClick: menuHide,
                    },
                    tPet('menuHide')
                ),
            ],
        });
    };
}
