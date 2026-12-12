import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import plugin from '../server.mjs';

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wb-deadlines-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const data = path.join(root, 'plugins/_data/deadlines');
  await fs.mkdir(data, { recursive: true });
  return {
    root,
    id: 'deadlines',
    writeJson: (file, value) => fs.writeFile(path.join(data, path.basename(file)), JSON.stringify(value))
  };
}

test('calendar fields from the workspace are validated before export', async t => {
  const ctx = await fixture(t);
  await assert.rejects(plugin.commands.add(['9999-12-31 AoE', 'out of range'], ctx));
  const row = { id: 'meeting', title: 'Planning', at: '2028-01-01T10:00:00.000Z', created: '2027-01-01T10:00:00.000Z' };
  for (const field of ['id', 'at', 'created']) {
    await ctx.writeJson('@data/deadlines.json', [{ ...row, [field]: 'invalid\nvalue' }]);
    await assert.rejects(plugin.commands.ics([], ctx), /Dữ liệu không hợp lệ/);
  }
  await ctx.writeJson('@data/deadlines.json', [row]);
  assert.match(await plugin.commands.ics([], ctx), /UID:meeting@wishbench/);
});
