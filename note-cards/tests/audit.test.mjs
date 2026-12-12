import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import plugin from '../server.mjs';

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wb-note-cards-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const data = path.join(root, 'plugins/_data/note-cards');
  await fs.mkdir(data, { recursive: true });
  return {
    root,
    id: 'note-cards',
    writeJson: (file, value) => fs.writeFile(path.join(data, path.basename(file)), JSON.stringify(value)),
    today: () => '2028-03-01',
    async put(file, text) {
      const dest = path.join(root, file);
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.writeFile(dest, text);
    }
  };
}

test('large decks flag truncation and corrupt review history cannot change the schedule', async t => {
  const ctx = await fixture(t);
  const deck = Array.from({ length: 305 }, (_, n) => '- [card:q' + n + '] Question :: Answer').join('\n');
  await ctx.put('notes/cards.md', deck);
  const due = await plugin.commands.due([], ctx);
  assert.equal(due.rows.length, 300); assert.equal(due.partial, true);
  await ctx.writeJson('@data/reviews.json', [{ id: 'q0', due: 'unknown' }]);
  await assert.rejects(plugin.commands.grade(['q0', 'good'], ctx), /Dữ liệu không hợp lệ/);
});
