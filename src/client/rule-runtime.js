/**
 * 规则触发运行时：记录每条规则的最近触发时间，并通知订阅者（设置页的
 * “最近触发”状态与宠物动画共用）。与 React 无关，单独成模块便于测试与复用。
 */
function createRuleRuntime() {
    var firedAt = {};
    var listeners = new Set();
    return {
        notify(id, at) {
            firedAt[id] = at;
            listeners.forEach((fn) => fn(firedAt));
        },
        subscribe(fn) {
            listeners.add(fn);
            return () => listeners.delete(fn);
        },
        get firedAt() {
            return firedAt;
        },
        trigger: null,
    };
}

export { createRuleRuntime };
