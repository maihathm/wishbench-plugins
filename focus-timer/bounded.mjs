import fs from 'node:fs/promises';
import { constants } from 'node:fs';

// Only regular files can be read. Bound actual bytes even if the file grows after stat.
export async function readText(file, maxBytes) {
  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0);
  if (!(await fs.lstat(file)).isFile()) throw new Error('Tệp không hợp lệ');
  const handle = await fs.open(file, flags);
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) throw new Error('Tệp không hợp lệ');
    if (stat.size > maxBytes) throw limit();
    const buffer = Buffer.allocUnsafe(stat.size + 1);
    let bytes = 0;
    while (bytes < buffer.length) {
      const { bytesRead } = await handle.read(buffer, bytes, buffer.length - bytes);
      if (!bytesRead) break;
      bytes += bytesRead;
    }
    if (bytes !== stat.size) throw new Error('Tệp không hợp lệ');
    return { bytes, text: buffer.toString('utf8', 0, bytes) };
  } finally { await handle.close(); }
}

export function limit() {
  return Object.assign(new Error('Vượt giới hạn xử lý dữ liệu'), { code: 'ELIMIT' });
}
