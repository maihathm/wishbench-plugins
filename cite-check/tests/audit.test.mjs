import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import plugin from '../server.mjs';

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wb-cite-check-'));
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

test('oversized metadata fails visibly and unmatched DOI parentheses are discarded', async t => {
  const ctx = await fixture(t);
  await ctx.put('papers/one/meta.yaml', ' '.repeat(262145));
  await assert.rejects(plugin.commands.scan([], ctx), { code: 'ELIMIT' });
  await ctx.put('papers/one/meta.yaml', '{}');
  await ctx.put('notes/cite.md', '(10.1234/X(A)' + ')'.repeat(3000));
  const { rows } = await plugin.commands.scan([], ctx);
  assert.equal(rows[0].id, 'doi:10.1234/x(a)');
});
