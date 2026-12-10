import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp, writeFile, rm, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scanCustomActions, validateCustomActionFileName, resolveExistingActionFile } from '../lib/index.js';

// 回归（大小写敏感文件系统上的真实缺陷）：
// 用户把动作文件直接放进自定义目录（文档化的用法），文件名带大写扩展名
// （Dance.MP4 / 挥手.WebM）。scanCustomActions 返回磁盘真实名 'Dance.MP4'，
// 客户端删除时把该名字回传；validateCustomActionFileName 会把它归一化成
// 'Dance.mp4'，删除路由若直接用这个名字拼路径 → ext4 上 ENOENT → 永远删不掉。
//
// 修复方式：删除路由先按客户端回传的原始名精确匹配，再回落到大小写不敏感匹配，
// 定位磁盘真实文件名（上传路径仍保持归一化行为不变）。

// 判断依据必须是“小写路径能否访问”，不能看 readdir 返回的名字：NTFS / APFS
// 大小写不敏感但保留创建时的大小写，readdir 仍返回 Probe.TXT，会被误判成
// 敏感盘，进而让下面的用例在不敏感盘上跑（最终断言归一化名必然失败）。
const isCaseSensitive = await (async () => {
    const d = await mkdtemp(join(tmpdir(), 'wp-case-'));
    try {
        await writeFile(join(d, 'Probe.TXT'), 'x');
        try {
            await access(join(d, 'probe.txt'));
            return false;
        } catch {
            return true;
        }
    } finally {
        await rm(d, { recursive: true, force: true });
    }
})();

test('大小写敏感文件系统：大写扩展名的动作必须能被定位并删除', async (t) => {
    if (!isCaseSensitive) {
        t.skip('当前文件系统大小写不敏感，该缺陷不适用');
        return;
    }
    const dir = await mkdtemp(join(tmpdir(), 'wp-del-'));
    try {
        await writeFile(join(dir, 'Dance.MP4'), 'fake');
        const listed = await scanCustomActions(dir);
        assert.equal(listed.length, 1, '应当扫描到该文件');
        assert.equal(listed[0].file, 'Dance.MP4', '列表返回磁盘真实文件名');

        // 客户端删除时回传 listed[0].file，服务端先归一化（上传语义）
        const action = validateCustomActionFileName(listed[0].file);
        assert.ok(action, '文件名应通过校验');
        // 归一化本身保持小写（上传路径依赖它，不能改）
        assert.equal(action.file, 'Dance.mp4', '归一化行为保持不变');

        // 关键：删除路由必须能解析出磁盘真实名
        const realName = await resolveExistingActionFile(dir, action.file);
        assert.equal(
            realName,
            'Dance.MP4',
            `必须解析出磁盘真实文件名；实际 ${realName}（为 undefined 时会 404，文件永远删不掉）`
        );

        // 端到端：按解析出的名字真的能删掉
        await unlink(join(dir, realName));
        const after = await scanCustomActions(dir);
        assert.equal(after.length, 0, '删除后目录应为空');
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
});

test('精确同名仍然优先命中（大小写敏感盘上的正常路径无额外开销）', async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'wp-del2-'));
    try {
        await writeFile(join(dir, 'wave.webm'), 'fake');
        const realName = await resolveExistingActionFile(dir, 'wave.webm');
        assert.equal(realName, 'wave.webm');
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
});

test('不存在的文件返回 undefined（不能误删别的东西）', async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'wp-del3-'));
    try {
        await writeFile(join(dir, 'other.mp4'), 'fake');
        const realName = await resolveExistingActionFile(dir, 'missing.mp4');
        assert.equal(realName, undefined);
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
});

test('仅大小写不同的两个文件：按原始名删除只删对应文件', async (t) => {
    if (!isCaseSensitive) {
        t.skip('当前文件系统大小写不敏感，无法构造仅大小写不同的两个文件');
        return;
    }
    const dir = await mkdtemp(join(tmpdir(), 'wp-del4-'));
    try {
        await writeFile(join(dir, 'Dance.MP4'), 'upper');
        await writeFile(join(dir, 'Dance.mp4'), 'lower');
        const listed = await scanCustomActions(dir);
        assert.equal(listed.length, 2);

        // 模拟删除路由：requestedName 是客户端回传的磁盘真实名
        const requestedName = 'Dance.MP4';
        const action = validateCustomActionFileName(requestedName);
        const realName =
            (await resolveExistingActionFile(dir, requestedName)) ??
            (await resolveExistingActionFile(dir, action.file));
        assert.equal(realName, 'Dance.MP4', '原始名必须精确命中，不能落到 Dance.mp4');

        await unlink(join(dir, realName));
        const after = await scanCustomActions(dir);
        assert.deepEqual(
            after.map((a) => a.file),
            ['Dance.mp4'],
            '只应删除 Dance.MP4，保留 Dance.mp4'
        );
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
});

test('回退匹配存在歧义时拒绝猜测（不误删）', async (t) => {
    if (!isCaseSensitive) {
        t.skip('当前文件系统大小写不敏感，无法构造仅大小写不同的两个文件');
        return;
    }
    const dir = await mkdtemp(join(tmpdir(), 'wp-del5-'));
    try {
        await writeFile(join(dir, 'Dance.MP4'), 'upper');
        await writeFile(join(dir, 'Dance.mp4'), 'lower');
        // 精确名不存在、且有两个仅大小写不同的候选：必须返回 undefined
        assert.equal(await resolveExistingActionFile(dir, 'DANCE.mp4'), undefined);
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
});
