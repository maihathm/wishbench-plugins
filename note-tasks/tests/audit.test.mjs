import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import plugin from '../server.mjs';
import { markdown } from '../markdown.mjs';

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wb-note-tasks-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return {
    root,
    async put(file, text) {
      const dest = path.join(root, file);
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.writeFile(dest, text);
    }
  };
}

test('entry, elapsed-time and per-line limits produce partial task lists', async t => {
  const ctx = await fixture(t);
  await ctx.put('notes/normal.md', '- [ ] useful');
  await ctx.put('notes/generated.md', '- [ ] ' + 'x'.repeat(8192));
  const result = await plugin.commands.list([], ctx);
  assert.match(result, /useful/); assert.match(result, /\[partial\]/);
  assert.ok(!result.includes('xxxx'));
  for (const options of [{ timeoutMs: 0 }, { maxEntries: 1 }]) {
    assert.equal(await markdown(ctx, 'notes', assert.fail, options), true);
  }
});
