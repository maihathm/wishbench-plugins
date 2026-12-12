import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import plugin from '../server.mjs';

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wb-reading-habit-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return {
    root,
    yaml: { parse: JSON.parse },
    today: () => '2028-03-01',
    async put(file, text) {
      const dest = path.join(root, file);
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.writeFile(dest, text);
    }
  };
}

test('invalid publication years are grouped as unknown and oversized metadata is rejected', async t => {
  const ctx = await fixture(t);
  for (const [slug, year] of [['one', 'constructor'], ['two', '__proto__'], ['three', 2026]]) {
    await ctx.put('papers/' + slug + '/meta.yaml', JSON.stringify({ year }));
  }
  const report = await plugin.commands.stats([], ctx);
  assert.deepEqual({ ...report.years }, { '—': 2, 2026: 1 });
  await ctx.put('papers/one/meta.yaml', ' '.repeat(262145));
  await assert.rejects(plugin.commands.stats([], ctx), { code: 'ELIMIT' });
});
