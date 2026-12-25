/**
 * DeepSeek 余额解析。
 *
 * 注意：请求端点不在这里解析——端点固定为官方白名单
 * （balance-providers.js 的 PROVIDERS 表），配置的 baseURL 只用于
 * 匹配服务商、绝不参与请求，因此无需按 baseURL 解析端点。
 */

/**
 * 把官方金额规范化成普通非负十进制字符串：
 * - 原样保留普通十进制字符串（含尾随零，如 "110.00"）；
 * - 接受 "5e-7" 等指数写法并展开为普通十进制（"0.0000005"）；
 * - 数字只在 allowNumber=true 时接受，同样展开指数写法。
 * 非法/负数/过大指数返回 undefined。
 */
export function normalizeBalanceAmount(value, allowNumber = false) {
    if (typeof value === 'number') {
        if (!allowNumber || !Number.isFinite(value) || value < 0) return undefined;
        value = String(value);
    }
    if (typeof value !== 'string') return undefined;
    const text = value.trim();
    if (!/^(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(text)) return undefined;
    if (!/[eE]/.test(text)) return text;
    const m = /^(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/.exec(text);
    if (!m) return undefined;
    const int = m[1];
    const frac = m[2] || '';
    const exp = parseInt(m[3], 10);
    if (!Number.isFinite(exp) || Math.abs(exp) > 1000) return undefined;
    const digits = int + frac;
    const point = int.length + exp;
    let plain;
    if (point <= 0) plain = '0.' + '0'.repeat(-point) + digits;
    else if (point >= digits.length) plain = digits + '0'.repeat(point - digits.length);
    else plain = digits.slice(0, point) + '.' + digits.slice(point);
    const parts = plain.split('.');
    const ip = parts[0].replace(/^0+/, '') || '0';
    const fp = (parts[1] || '').replace(/0+$/, '');
    return fp ? ip + '.' + fp : ip;
}

/**
 * 原样保留官方余额字符串，不转换为 JavaScript 数字，避免小数精度损失。
 *
 * @param {unknown} body - DeepSeek /user/balance 响应体
 * @returns {{ currency: 'CNY' | 'USD', total: string }[]} 规范化余额列表
 */
export function parseDeepSeekBalances(body) {
    if (!body || typeof body !== 'object' || !Array.isArray(body.balance_infos)) return [];
    return body.balance_infos.flatMap((info) => {
        if (!info || typeof info !== 'object') return [];
        const currency = info.currency;
        if (currency !== 'CNY' && currency !== 'USD') return [];
        const total = normalizeBalanceAmount(info.total_balance, false);
        if (total === undefined) return [];
        return [{ currency, total }];
    });
}
