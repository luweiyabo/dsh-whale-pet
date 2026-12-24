import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// 装配契约回归：行为链的 deps 在 createBehaviorChain 调用时按值捕获。
// tryFollowPointer / tryPlanMove 由后面的 useMotionRuntime 解构提供；若行为链
// 创建得更早，捕获到的是 undefined，待机动画播完进入移动分支时会抛
// `tryFollowPointer is not a function`，桌宠行为链停摆。
const here = dirname(fileURLToPath(import.meta.url));
const whalePetSource = readFileSync(join(here, '..', 'src', 'client', 'whale-pet.js'), 'utf8');

test('行为链在 motionRuntime 解构之后创建，且传入 tryFollowPointer / tryPlanMove', () => {
    const runtimeAt = whalePetSource.indexOf('var motionRuntime = useMotionRuntime({');
    const destructureAt = whalePetSource.indexOf('} = motionRuntime;');
    const chainAt = whalePetSource.indexOf('var behaviorChain = createBehaviorChain({');
    assert.ok(runtimeAt >= 0, '找不到 useMotionRuntime 调用点');
    assert.ok(destructureAt > runtimeAt, '找不到 motionRuntime 解构');
    assert.ok(chainAt > destructureAt, 'createBehaviorChain 必须在 motionRuntime 解构之后创建');
    const deps = whalePetSource.slice(chainAt, whalePetSource.indexOf('});', chainAt));
    assert.ok(deps.includes('tryFollowPointer'), '行为链 deps 缺少 tryFollowPointer');
    assert.ok(deps.includes('tryPlanMove'), '行为链 deps 缺少 tryPlanMove');
});
