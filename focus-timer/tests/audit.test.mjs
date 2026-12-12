import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import plugin from '../server.mjs';

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wb-focus-timer-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const data = path.join(root, 'plugins/_data/focus-timer');
  await fs.mkdir(data, { recursive: true });
  return {
    root,
    id: 'focus-timer',
    writeJson: (file, value) => fs.writeFile(path.join(data, path.basename(file)), JSON.stringify(value))
  };
}

test('invalid stored sessions and non-scalar durations cannot start or change a timer', async t => {
  const ctx = await fixture(t);
  const start = minutes => plugin.routes['POST /start']({ body: { minutes } }, ctx);
  await assert.rejects(start([25]), /180/);
  await ctx.writeJson('@data/sessions.json', [{ id: 'one', minutes: 25, start: 'invalid', title: 'Read' }]);
  await assert.rejects(start(10), /Dữ liệu không hợp lệ/);
  const file = path.join(ctx.root, 'plugins/_data', ctx.id, 'sessions.json');
  const handle = await fs.open(file, 'w');
  try { await handle.truncate(8 * 1024 * 1024 + 1); } finally { await handle.close(); }
  await assert.rejects(plugin.commands.status([], ctx), { code: 'ELIMIT' });
});
