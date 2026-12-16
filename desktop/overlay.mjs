import { readFile, writeFile, cp, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export function applyUnifiedDiffToText(originalText, hunks, fileLabel = '') {
  const eol = originalText.includes('\r\n') ? '\r\n' : '\n';
  const hadTrailingNewline = originalText.endsWith('\n');
  const lines = originalText.replace(/\r\n/g, '\n').split('\n');
  if (hadTrailingNewline) lines.pop();

  let offset = 0;
  for (const hunk of hunks) {
    const startIdx = hunk.oldStart - 1 + offset;
    let cursor = startIdx;
    const replacement = [];
    for (const rawLine of hunk.lines) {
      const tag = rawLine[0];
      const text = rawLine.slice(1);
      if (tag === ' ') {
        if (lines[cursor] !== text) {
          throw new Error(`Patch context mismatch in ${fileLabel} at line ${cursor + 1}: expected ${JSON.stringify(text)}, got ${JSON.stringify(lines[cursor])}`);
        }
        replacement.push(lines[cursor]);
        cursor += 1;
      } else if (tag === '-') {
        if (lines[cursor] !== text) {
          throw new Error(`Patch removal mismatch in ${fileLabel} at line ${cursor + 1}: expected ${JSON.stringify(text)}, got ${JSON.stringify(lines[cursor])}`);
        }
        cursor += 1;
      } else if (tag === '+') {
        replacement.push(text);
      } else if (tag === '\\') {
        // "\ No newline at end of file" marker
      } else {
        throw new Error(`Unsupported patch line in ${fileLabel}: ${JSON.stringify(rawLine)}`);
      }
    }
    const removedCount = cursor - startIdx;
    lines.splice(startIdx, removedCount, ...replacement);
    offset += replacement.length - removedCount;
  }

  return lines.join(eol) + (hadTrailingNewline ? eol : '');
}

export function parseUnifiedPatch(patchText) {
  const lines = patchText.replace(/\r\n/g, '\n').split('\n');
  const files = [];
  let currentFile = null;
  let currentHunk = null;

  for (const line of lines) {
    if (line.startsWith('diff --git ')) {
      currentFile = { path: null, hunks: [] };
      files.push(currentFile);
      currentHunk = null;
      continue;
    }
    if (!currentFile) continue;
    if (line.startsWith('+++ ')) {
      const rawPath = line.slice(4).trim();
      currentFile.path = rawPath.startsWith('b/') ? rawPath.slice(2) : rawPath;
      continue;
    }
    if (line.startsWith('@@ ')) {
      const match = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
      if (!match) throw new Error(`Invalid hunk header: ${line}`);
      currentHunk = {
        oldStart: Number(match[1]),
        oldCount: match[2] === undefined ? 1 : Number(match[2]),
        newStart: Number(match[3]),
        newCount: match[4] === undefined ? 1 : Number(match[4]),
        lines: [],
      };
      currentFile.hunks.push(currentHunk);
      continue;
    }
    if (currentHunk && (line.startsWith(' ') || line.startsWith('+') || line.startsWith('-') || line.startsWith('\\'))) {
      currentHunk.lines.push(line);
    }
  }

  return files.filter((f) => f.path && f.hunks.length > 0);
}

export async function preparePatchedClient(desktopRoot) {
  const upstreamClientDir = path.resolve(desktopRoot, '../src/client');
  const patchPath = path.join(desktopRoot, 'patches/client.patch');
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'whalepet-client-overlay-'));
  const targetClientDir = path.join(tempRoot, 'src/client');
  try {
    await cp(upstreamClientDir, targetClientDir, { recursive: true });
    const patchText = await readFile(patchPath, 'utf8');
    const filePatches = parseUnifiedPatch(patchText);
    if (filePatches.length === 0) throw new Error(`No patches found in ${patchPath}`);
    for (const filePatch of filePatches) {
      const targetFile = path.join(tempRoot, filePatch.path);
      const original = await readFile(targetFile, 'utf8');
      const patched = applyUnifiedDiffToText(original, filePatch.hunks, filePatch.path);
      await writeFile(targetFile, patched, 'utf8');
    }
    return {
      tempRoot,
      entryFile: path.join(targetClientDir, 'index.js'),
      clientDir: targetClientDir,
      cleanup: () => rm(tempRoot, { recursive: true, force: true }),
    };
  } catch (error) {
    await rm(tempRoot, { recursive: true, force: true });
    throw error;
  }
}
