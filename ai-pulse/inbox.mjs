import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

// Publish complete bytes exactly once, even if a user creates the target during a save.
export async function saveInbox(ctx, id, text) {
  if (!/^[a-z0-9-]{1,64}$/i.test(id)) throw new Error('Mã mục không hợp lệ');
  const dir = path.join(ctx.root, 'inbox'), file = 'ai-' + id + '.md';
  await fs.mkdir(dir, { recursive: true });
  if (!(await fs.lstat(dir)).isDirectory()) throw new Error('Tệp không hợp lệ');
  const tmp = path.join(dir, '.ai-' + randomUUID() + '.tmp');
  const target = path.join(dir, file);
  const handle = await fs.open(tmp, 'wx', 0o600);
  try {
    try { await handle.writeFile(text); } finally { await handle.close(); }
    try { await fs.link(tmp, target); }
    catch (e) {
      if (e.code !== 'EEXIST') throw e;
      if (!(await fs.lstat(target)).isFile()) throw new Error('Tệp không hợp lệ');
    }
  } finally { await fs.unlink(tmp); }
  return 'inbox/' + file;
}
