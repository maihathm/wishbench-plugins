import { scan } from './scan.mjs';

export async function library(ctx, files = scan(ctx)) {
  let dirs;
  try { dirs = await files.list('papers'); }
  catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  const rows = [];
  for (const entry of dirs) {
    if (!entry.dir) continue;
    try {
      const meta = ctx.yaml.parse(await files.read('papers/' + entry.name + '/meta.yaml', 256 * 1024));
      if (!meta || typeof meta !== 'object' || Array.isArray(meta)) throw new Error('Dữ liệu không hợp lệ');
      rows.push({ ...meta, slug: entry.name, title: String(meta.title || entry.name) });
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  return rows;
}
