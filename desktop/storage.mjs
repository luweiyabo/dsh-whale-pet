import { mkdir, readFile, writeFile, rename, readdir, stat, copyFile, unlink } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
// Windows 设备名按第一个点之前的部分判定：con.txt / con.txt.webm 都是保留名
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;

export async function createStorage(dataDir) {
  const actionsDir = path.join(dataDir, 'actions');
  const configPath = path.join(dataDir, 'settings.json');
  await mkdir(actionsDir, { recursive: true });
  let config = { pet: { visible: true, size: 462, bubbles: true, fx: true, meter: false, scope: 'any' }, displayId: null };
  let firstRun = false;
  try {
    const saved = JSON.parse(await readFile(configPath, 'utf8'));
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('Invalid settings file');
    // Desktop companion mode has no DSH host balance service or single-session scope.
    config = { ...config, ...saved, pet: { ...config.pet, ...saved.pet, meter: false, scope: 'any' } };
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error(`无法读取设置，原文件已保留：${configPath}\n${error.message}`);
    firstRun = true;
  }
  let writeQueue = Promise.resolve();
  function applyPatch(base, patch) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('无效设置');
    const next = { ...base, pet: { ...base.pet } };
    if ('displayId' in patch) {
      if (patch.displayId !== null && !Number.isInteger(patch.displayId)) throw new Error('无效显示器');
      next.displayId = patch.displayId;
    }
    if (patch.pet && typeof patch.pet === 'object' && !Array.isArray(patch.pet)) {
      const p = patch.pet;
      for (const k of ['visible', 'fx', 'bubbles']) if (typeof p[k] === 'boolean') next.pet[k] = p[k];
      if (Number.isFinite(p.size)) next.pet.size = Math.min(800, Math.max(200, Math.round(p.size)));
      if (['bottom-left', 'bottom-right', 'top-left', 'top-right'].includes(p.position)) next.pet.position = p.position;
      // 拖拽后的比例坐标（0..1）与"回家"重置值 -1；渲染层据此恢复位置
      for (const k of ['posX', 'posY']) {
        if (Number.isFinite(p[k]) && (p[k] === -1 || (p[k] >= 0 && p[k] <= 1))) next.pet[k] = p[k];
      }
      if (p.behavior && typeof p.behavior === 'object' && !Array.isArray(p.behavior)) {
        next.pet.behavior = { ...next.pet.behavior };
        for (const [k, v] of Object.entries(p.behavior)) {
          if (!UNSAFE_KEYS.has(k) && Number.isFinite(v) && v >= 0 && v <= 60000) next.pet.behavior[k] = v;
        }
      }
      for (const group of ['pools', 'intents']) if (p[group] && typeof p[group] === 'object' && !Array.isArray(p[group])) {
        next.pet[group] = { ...next.pet[group] };
        for (const [k, v] of Object.entries(p[group])) {
          if (!UNSAFE_KEYS.has(k) && Array.isArray(v)) {
            next.pet[group][k] = [...new Set(v.filter((id) => typeof id === 'string' && id.length <= 180))].slice(0, 250);
          }
        }
      }
    }
    return next;
  }
  function save(patch) {
    // Validate synchronously so invalid patches reject immediately before queuing.
    applyPatch(config, patch);
    const pending = writeQueue.then(async () => {
      const next = applyPatch(config, patch);
      const text = JSON.stringify(next, null, 2);
      const temp = `${configPath}.${randomUUID()}.tmp`;
      try {
        await writeFile(temp, text, 'utf8');
        await rename(temp, configPath);
      } finally {
        await unlink(temp).catch((error) => { if (error.code !== 'ENOENT') throw error; });
      }
      config = next;
      return config;
    });
    writeQueue = pending.catch(() => {});
    return pending;
  }
  async function actions() {
    const list = [];
    for (const item of await readdir(actionsDir, { withFileTypes: true })) {
      if (!item.isFile() || !/\.(webm|mp4)$/i.test(item.name)) continue;
      const info = await stat(path.join(actionsDir, item.name));
      const ext = path.extname(item.name).slice(1).toLowerCase();
      list.push({ id: `custom:${item.name.slice(0, -(ext.length + 1))}`, file: item.name, ext, mtime: info.mtimeMs, size: info.size });
    }
    return list.sort((a, b) => a.id.localeCompare(b.id));
  }
  async function importFiles(files) {
    const existing = await actions();
    let bytes = existing.reduce((sum, a) => sum + a.size, 0);
    const usedStems = new Set(existing.map((a) => a.id.slice('custom:'.length).toLowerCase()));
    const added = [];
    for (const file of files) {
      const ext = path.extname(file).toLowerCase();
      const info = await stat(file);
      if (!['.webm', '.mp4'].includes(ext) || !info.isFile()) throw new Error('仅支持 WebM / MP4 文件');
      if (info.size > 64 * 1024 * 1024) throw new Error('每个动作文件最大 64 MB');
      if (bytes + info.size > 512 * 1024 * 1024) throw new Error('自定义动作总容量最多 512 MB');
      const rawName = path.basename(file, path.extname(file));
      const cleanName = rawName
        .replace(/[\x00-\x1f/\\"*?:<>|%#]+/g, '-')
        .replace(/^\.+/, '')
        .slice(0, 130)
        .trim()
        .replace(/[. ]+$/g, '');
      let name = !cleanName || cleanName === '.' || cleanName === '..' || cleanName.startsWith('.upload-') || WINDOWS_RESERVED.test(cleanName)
        ? `action-${randomUUID().slice(0, 6)}`
        : cleanName;
      if (usedStems.has(name.toLowerCase())) name = `${name}-${randomUUID().slice(0, 6)}`;
      let dest = path.join(actionsDir, `${name}${ext}`);
      try { await copyFile(file, dest, fsConstants.COPYFILE_EXCL); }
      catch (error) {
        if (error.code !== 'EEXIST') throw error;
        name = `${name}-${randomUUID().slice(0, 6)}`;
        dest = path.join(actionsDir, `${name}${ext}`);
        await copyFile(file, dest, fsConstants.COPYFILE_EXCL);
      }
      usedStems.add(name.toLowerCase());
      bytes += info.size; added.push(path.basename(dest));
    }
    return added;
  }
  async function removeAction(id) {
    const action = (await actions()).find((a) => a.id === id);
    if (!action) throw new Error('动作不存在');
    await unlink(path.join(actionsDir, action.file));
    const patch = {};
    for (const group of ['pools', 'intents']) {
      patch[group] = {};
      for (const [key, ids] of Object.entries(config.pet[group] || {}))
        if (Array.isArray(ids)) patch[group][key] = ids.filter((entry) => entry !== id);
    }
    await save({ pet: patch });
  }
  return { getConfig: () => config, save, firstRun, actions, importFiles, removeAction, actionsDir, dataDir };
}
