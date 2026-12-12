import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import plugin from '../server.mjs';

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wb-related-papers-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return {
    root,
    yaml: { parse: JSON.parse },
    async put(file, text) {
      const dest = path.join(root, file);
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.writeFile(dest, text);
    }
  };
}

test('metadata and optional paper notes both enforce the scan budget', async t => {
  const ctx = await fixture(t);
  await ctx.put('papers/one/meta.yaml', ' '.repeat(262145));
  await assert.rejects(plugin.commands.papers([], ctx), { code: 'ELIMIT' });
  await ctx.put('papers/one/meta.yaml', '{}');
  await ctx.put('papers/one/notes.md', 'A'.repeat(65537));
  await assert.rejects(plugin.commands.related(['one'], ctx), { code: 'ELIMIT' });
});
