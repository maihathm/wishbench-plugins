export async function library(ctx) {
  const rows = [];
  if (!await ctx.exists('papers')) return rows;
  for (const entry of await ctx.list('papers')) {
    if (!entry.dir) continue;
    try {
      const meta = ctx.yaml.parse(await ctx.read('papers/' + entry.name + '/meta.yaml'));
      if (meta && typeof meta === 'object') rows.push({ ...meta, slug: entry.name, title: String(meta.title || entry.name) });
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  return rows.sort((a, b) => a.slug.localeCompare(b.slug));
}
