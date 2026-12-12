import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import plugin from '../server.mjs';

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wb-writing-stats-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const data = path.join(root, 'plugins/_data/writing-stats');
  await fs.mkdir(data, { recursive: true });
  return {
    root,
    id: 'writing-stats',
    writeJson: (file, value) => fs.writeFile(path.join(data, path.basename(file)), JSON.stringify(value)),
    today: () => '2028-03-01',
    async put(file, text) {
      const dest = path.join(root, file);
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.writeFile(dest, text);
    }
  };
}

test('partial scans preserve history and invalid goal or history data is rejected', async t => {
  const ctx = await fixture(t);
  await ctx.put('blog/_drafts/doc.md', 'First draft');
  const original = await plugin.commands.stats([], ctx);
  await ctx.put('blog/_drafts/doc.md', 'x'.repeat(8193));
  const partial = await plugin.commands.stats([], ctx);
  assert.equal(partial.partial, true); assert.deepEqual(partial.history, original.history);
  assert.throws(() => plugin.routes['POST /goal']({ body: { goal: [12] } }, ctx));
  await ctx.writeJson('@data/writing.json', { goal: 10, history: [{ total: -1 }] });
  await assert.rejects(plugin.commands.goal(['3'], ctx), /Dữ liệu không hợp lệ/);
});
