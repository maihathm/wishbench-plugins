import fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

// The Hub and each CLI invocation run in different processes. Never steal a lock
// after a timeout: its owner may still be committing a change.
export async function locked(ctx, fn) {
  const lock = path.join(ctx.root, 'plugins', '_data', ctx.id, 'mutation.lock');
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

export async function readState(ctx, file, fallback) {
  try { return JSON.parse(await ctx.read(file)); }
  catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
}
