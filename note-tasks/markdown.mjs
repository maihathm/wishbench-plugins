// Work is bounded even for notebooks containing large generated Markdown files.
export async function markdown(ctx, root, visit, { fileBytes = 256 * 1024, totalBytes = 4 * 1024 * 1024 } = {}) {
  let remaining = totalBytes, entries = 0, skipped = 0;
  async function walk(dir) {
    let children;
    try { children = await ctx.list(dir); }
    catch (e) { if (e.code !== 'ENOENT') throw e; if (dir !== root) skipped++; return; }
    for (const entry of children.sort((a, b) => a.name.localeCompare(b.name))) {
      if (++entries > 3000) { skipped++; return; }
      const path = dir + '/' + entry.name;
      if (entry.dir) { await walk(path); continue; }
      if (!/\.md$/i.test(entry.name)) continue;
      if (entry.size > fileBytes || entry.size > remaining) { skipped++; continue; }
      let text;
      try { text = await ctx.read(path); }
      catch (e) { if (e.code !== 'ENOENT') throw e; skipped++; continue; }
      const bytes = Buffer.byteLength(text);
      if (bytes > fileBytes || bytes > remaining) { skipped++; continue; }
      remaining -= bytes;
      visit(path, text);
    }
  }
  await walk(root);
  return skipped > 0;
}
