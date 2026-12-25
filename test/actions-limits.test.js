import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdtemp, mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { apply, scanCustomActions, validateCustomActionFileName } from '../lib/index.js';

function createHost() {
    const routes = new Map();
    const ctx = {
        settings: {
            register() {},
            get() {
                return undefined;
            },
        },
        get() {
            return undefined;
        },
        effect(register) {
            return register();
        },
        webServer: {
            register(route) {
                routes.set(route.path, route.handler);
                return () => {};
            },
        },
    };
    apply(ctx, {});
    return routes;
}

async function invokeJson(handler, { body = '', method = 'POST', url }) {
    const payload = Buffer.from(body);
    const req = Readable.from(payload.length ? [payload] : []);
    req.method = method;
    req.url = url;
    req.headers = {
        host: 'localhost:8123',
        origin: 'http://localhost:8123',
        'sec-fetch-site': 'same-origin',
        'content-length': String(payload.length),
    };
    req.socket = { remoteAddress: '127.0.0.1' };
    let status;
    let headers;
    let responseBody = '';
    const res = {
        setHeader() {},
        writeHead(nextStatus, nextHeaders) {
            status = nextStatus;
            headers = nextHeaders || {};
        },
        end(chunk = '') {
            responseBody += String(chunk);
        },
    };
    await handler(req, res);
    const isJson = String(headers && headers['content-type']).includes('application/json');
    return { status, body: isJson && responseBody ? JSON.parse(responseBody) : responseBody };
}

test('上传拒绝与内置动画重名的自定义动作，并限制 id 不超过 64 字符', async () => {
    const root = await mkdtemp(join(tmpdir(), 'wp-actions-limits-'));
    const previousDshHome = process.env.DSH_HOME;
    process.env.DSH_HOME = root;
    try {
        const routes = createHost();
        const upload = routes.get('/whale-pet/api/actions/upload');
        const builtin = await invokeJson(upload, {
            body: 'x',
            url: '/whale-pet/api/actions/upload?name=breathing.webm',
        });
        assert.equal(builtin.status, 409);
        assert.equal(builtin.body.error, 'file-exists', '内置同名不能被上传覆盖/静默失效');
        assert.equal(
            await stat(join(root, 'whale-pet', 'actions', 'breathing.webm')).catch(() => null),
            null
        );

        const longId = 'a'.repeat(65);
        const tooLong = await invokeJson(upload, {
            body: 'x',
            url: '/whale-pet/api/actions/upload?name=' + longId + '.webm',
        });
        assert.equal(tooLong.status, 400);
        assert.equal(tooLong.body.error, 'invalid-file-name');
        assert.equal(validateCustomActionFileName(longId + '.webm'), undefined);
        assert.ok(validateCustomActionFileName('a'.repeat(64) + '.webm'));

        const ok = await invokeJson(upload, {
            body: 'valid-body',
            url: '/whale-pet/api/actions/upload?name=' + 'a'.repeat(64) + '.webm',
        });
        assert.equal(ok.status, 201);
    } finally {
        if (previousDshHome === undefined) delete process.env.DSH_HOME;
        else process.env.DSH_HOME = previousDshHome;
        await rm(root, { recursive: true, force: true });
    }
});

test('自定义动作扫描过滤内置同名与超长 id 的文件', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'wp-actions-scan-'));
    try {
        await mkdir(dir, { recursive: true });
        await writeFile(join(dir, 'breathing.webm'), 'x');
        await writeFile(join(dir, 'a'.repeat(65) + '.webm'), 'x');
        await writeFile(join(dir, 'valid.webm'), 'x');
        const list = await scanCustomActions(dir);
        assert.deepEqual(
            list.map((a) => a.id),
            ['valid'],
            '重名内置/超长 id 的文件不能出现在自定义清单里'
        );
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
});
