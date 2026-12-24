import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// 装配契约回归（v0.4.1 真实缺陷）：useMotionRuntime 在调用当下按值解构 deps，
// 而 fxBounce / fxCoast / fxSettle 来自 useFxRuntime 的返回值。此前 fxRuntime
// 在 motionRuntime 之后创建并解构，惯性滑行闭包捕获的是 undefined：
// 松手后首帧调 fxCoast（撞边时先调 fxBounce）直接抛 TypeError，rAF 中断，
// 变球后既不滑行也不反弹（表现为在 dsh web 里快速拖动变球后撞边不反弹）。
const here = dirname(fileURLToPath(import.meta.url));
const whalePetSource = readFileSync(join(here, '..', 'src', 'client', 'whale-pet.js'), 'utf8');

test('fxRuntime 在 motionRuntime 之前创建并解构，且惯性所需的 fx 回调全部传入', () => {
    const fxCallAt = whalePetSource.indexOf('var fxRuntime = useFxRuntime({');
    const fxDestructureAt = whalePetSource.indexOf('} = fxRuntime;');
    const motionAt = whalePetSource.indexOf('var motionRuntime = useMotionRuntime({');
    assert.ok(fxCallAt >= 0, '找不到 useFxRuntime 调用点');
    assert.ok(fxDestructureAt > fxCallAt, '找不到 fxRuntime 解构');
    assert.ok(motionAt >= 0, '找不到 useMotionRuntime 调用点');
    assert.ok(
        motionAt > fxDestructureAt,
        'useMotionRuntime 必须在 fxRuntime 创建并解构之后调用（它按值捕获 fxBounce/fxCoast/fxSettle）'
    );

    const deps = whalePetSource.slice(motionAt, whalePetSource.indexOf('});', motionAt));
    for (const name of ['fxBounce', 'fxCoast', 'fxSettle']) {
        assert.ok(
            new RegExp('\\b' + name + '\\b').test(deps),
            `motionRuntime deps 缺少 ${name}（undefined 会在滑行首帧/落定时抛错）`
        );
    }
});
