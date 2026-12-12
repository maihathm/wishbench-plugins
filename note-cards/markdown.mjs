import { scan } from './scan.mjs';

export async function markdown(ctx, root, visit, options = {}) {
  const files = scan(ctx, options);
  let partial = false;
  async function walk(dir) {
    let children;
    try { children = await files.list(dir); }
    catch (e) { if (e.code !== 'ENOENT') throw e; partial ||= dir !== root; return; }
    for (const entry of children) {
      const path = dir + '/' + entry.name;
      if (entry.dir) { await walk(path); continue; }
      if (!/\.md$/i.test(entry.name)) continue;
      let text;
      try { text = await files.read(path, options.fileBytes ?? 256 * 1024); }
      catch (e) {
        if (!['ELIMIT', 'ENOENT'].includes(e.code)) throw e;
        partial = true;
        continue;
      }
      // Generated single-line documents can dominate Markdown tokenization.
      if (text.split('\n').some(line => line.length > 8192)) { partial = true; continue; }
      visit(path, text);
    }
  }
  try { await walk(root); }
  catch (e) { if (e.code !== 'ELIMIT') throw e; partial = true; }
  return partial;
}
