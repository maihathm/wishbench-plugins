import fs from 'node:fs/promises';
import path from 'node:path';
import { limit, readText } from './bounded.mjs';

export function scan(ctx, { totalBytes = 4 * 1024 * 1024, maxEntries = 3000, timeoutMs = 4000 } = {}) {
  const end = performance.now() + timeoutMs;
  let remaining = totalBytes, entries = 0;
  function checkTime() {
    if (performance.now() >= end) throw limit();
  }
  async function directory(rel) {
    let dir = ctx.root;
    for (const part of rel.split('/')) {
      if (!part || part.startsWith('.') || part.includes('\\')) throw new Error('Tệp không hợp lệ');
      dir = path.join(dir, part);
      if (!(await fs.lstat(dir)).isDirectory()) throw new Error('Tệp không hợp lệ');
    }
    return dir;
  }
  return {
    async list(rel) {
      checkTime();
      const rows = [];
      const dir = await fs.opendir(await directory(rel));
      for await (const entry of dir) {
        checkTime();
        if (++entries > maxEntries) throw limit();
        if (!entry.name.startsWith('.') && !entry.name.includes('\\') && (entry.isDirectory() || entry.isFile())) {
          rows.push({ name: entry.name, dir: entry.isDirectory() });
        }
      }
      return rows.sort((a, b) => a.name.localeCompare(b.name));
    },
    async read(rel, fileBytes) {
      checkTime();
      const dir = await directory(path.posix.dirname(rel));
      const data = await readText(path.join(dir, path.posix.basename(rel)), Math.min(remaining, fileBytes));
      remaining -= data.bytes;
      checkTime();
      return data.text;
    }
  };
}
