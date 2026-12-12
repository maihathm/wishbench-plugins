import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import plugin from '../server.mjs';

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wb-experiment-board-'));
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

test('research reads are bounded before parsing and malformed reports surface an error', async t => {
  const ctx = await fixture(t);
  const read = () => plugin.commands.results([], ctx);
  await ctx.put('research/demo/status.json', ' '.repeat(262145));
  await assert.rejects(read(), { code: 'ELIMIT' });
  await ctx.put('research/demo/status.json', '{"ideas":{}}');
  await assert.rejects(read(), /Dữ liệu không hợp lệ/);
  const idea = { title: 'demo', result: 'recorded', status: 'pos' };
  await ctx.put('research/demo/status.json', JSON.stringify({ ideas: Array(1001).fill(idea) }));
  await assert.rejects(read(), /Vượt giới hạn/);
});
