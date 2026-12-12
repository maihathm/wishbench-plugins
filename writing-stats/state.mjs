import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { limit, readText } from './bounded.mjs';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

async function dataDir(ctx) {
  const dir = path.join(ctx.root, 'plugins', '_data', ctx.id);
  if (!(await fs.lstat(dir)).isDirectory()) throw new Error('Tệp không hợp lệ');
  return dir;
}

// The Hub and each CLI invocation run in different processes. Never steal a lock
// after a timeout: its owner may still be committing a change.
export async function locked(ctx, fn) {
  const lock = path.join(await dataDir(ctx), 'mutation.lock');
  for (let i = 0; ; i++) {
    try { await fs.mkdir(lock); break; }
    catch (e) {
      if (e.code !== 'EEXIST') throw e;
      if (i >= 100) throw new Error('Dữ liệu đang được cập nhật');
      await wait(40);
    }
  }
  try { return await fn(); } finally { await fs.rmdir(lock); }
}

// Reject oversized writes before replacing the previous state.
const maxBytes = 8 * 1024 * 1024;

export async function readState(ctx, file, fallback) {
  const target = path.join(await dataDir(ctx), path.basename(file));
  try { return JSON.parse((await readText(target, maxBytes)).text); }
  catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
}

export async function writeState(ctx, file, value) {
  const text = JSON.stringify(value, null, 2);
  if (Buffer.byteLength(text) > maxBytes) throw limit();
  const dir = await dataDir(ctx), target = path.join(dir, path.basename(file));
  const tmp = path.join(dir, randomUUID() + '.tmp');
  const handle = await fs.open(tmp, 'wx', 0o600);
  try {
    try { await handle.writeFile(text); } finally { await handle.close(); }
    await fs.rename(tmp, target);
  } finally { await fs.rm(tmp, { force: true }); }
}
