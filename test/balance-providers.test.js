import test from 'node:test';
import assert from 'node:assert/strict';
import {
    BALANCE_PROVIDER_IDS,
    getBalanceProvider,
    matchBalanceProviderBaseURL,
    parseProviderBalances,
} from '../lib/balance-providers.js';

test('只公开固定的官方余额端点', () => {
    assert.deepEqual(BALANCE_PROVIDER_IDS, ['deepseek', 'moonshot', 'stepfun']);
    assert.equal(getBalanceProvider('deepseek').endpoint, 'https://api.deepseek.com/user/balance');
    assert.equal(getBalanceProvider('moonshot').endpoint, 'https://api.moonshot.cn/v1/users/me/balance');
    assert.equal(getBalanceProvider('stepfun').endpoint, 'https://api.stepfun.com/v1/accounts');
    assert.equal(getBalanceProvider('zhipu'), undefined);
});

test('按官方基础地址映射，不根据路由或模型名称猜测', () => {
    assert.equal(matchBalanceProviderBaseURL('https://api.moonshot.cn/v1'), 'moonshot');
    assert.equal(matchBalanceProviderBaseURL('https://api.stepfun.com/v1'), 'stepfun');
    assert.equal(matchBalanceProviderBaseURL('https://proxy.example/v1'), undefined);
    // 设计上不再做 route/模型名子串推断（kimi、deepseek 等都不能直接映射钱包）。
    assert.equal(getBalanceProvider('team-kimi'), undefined);
    assert.equal(getBalanceProvider('kimi-coding'), undefined);
    assert.equal(getBalanceProvider('deepseek-account'), undefined);
});

test('解析 Kimi 可用余额且不估算 Token 成本', () => {
    assert.deepEqual(
        parseProviderBalances('moonshot', {
            status: true,
            data: { available_balance: 49.58894, voucher_balance: 46.58893, cash_balance: 3.00001 },
        }),
        [{ currency: 'CNY', total: '49.58894' }]
    );
    assert.deepEqual(
        parseProviderBalances('moonshot', { status: false, data: { available_balance: 10 } }),
        []
    );
});

test('解析阶跃星辰可用余额并拒绝格式错误的值', () => {
    assert.deepEqual(
        parseProviderBalances('stepfun', {
            object: 'account',
            type: 'prepaid',
            balance: 26.0,
        }),
        [{ currency: 'CNY', total: '26' }]
    );
    assert.deepEqual(parseProviderBalances('stepfun', { object: 'account', balance: -1 }), []);
    assert.deepEqual(parseProviderBalances('unknown', {}), []);
});

test('钱包金额接受指数写法并展开为普通十进制', () => {
    assert.deepEqual(
        parseProviderBalances('moonshot', { status: true, data: { available_balance: 5e-7 } }),
        [{ currency: 'CNY', total: '0.0000005' }],
        '数字 5e-7 不应被误判为协议错误'
    );
    assert.deepEqual(
        parseProviderBalances('moonshot', { status: true, data: { available_balance: '5e-7' } }),
        [{ currency: 'CNY', total: '0.0000005' }]
    );
    assert.deepEqual(parseProviderBalances('stepfun', { object: 'account', balance: '1.20e2' }), [
        { currency: 'CNY', total: '120' },
    ]);
    assert.deepEqual(parseProviderBalances('stepfun', { object: 'account', balance: '1e1001' }), []);
});
