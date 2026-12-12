import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import plugin from '../server.mjs';
import { scan } from '../scan.mjs';
import { indexNote } from '../index.mjs';

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wb-figure-index-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return { root };
}

test('workspace reads stay bounded and report partial results', async t => {
  const ctx = await fixture(t);
  await fs.mkdir(path.join(ctx.root, 'notes'), { recursive: true });
  await fs.writeFile(path.join(ctx.root, 'notes/ok.md'), '# Results\n![Loss](ignored.png)\n');
  await fs.writeFile(path.join(ctx.root, 'notes/large.md'), 'x'.repeat(262145));
  const result = await plugin.commands.list.run([], ctx);
  assert.equal(result.partial, true);
  assert.deepEqual(result.rows.map(row => [row.file, row.title]), [['notes/ok.md', 'Loss']]);
});

test('titles remain text and image destinations are never interpreted', () => {
  const rows = [];
  indexNote('![<img src=x onerror=alert(1)>](javascript:alert(1))', row => rows.push(row));
  assert.deepEqual(rows, [{ kind: 'figure', title: '<img src=x onerror=alert(1)>', heading: '', line: 1 }]);
});

test('entry, time, line and aggregate byte limits mark incomplete results', async t => {
  const ctx = await fixture(t);
  const notes = path.join(ctx.root, 'notes');
  await fs.mkdir(notes);
  const figure = '![λ](ignored.png)';
  await fs.writeFile(path.join(notes, 'a.md'), figure);
  await fs.writeFile(path.join(notes, 'b.md'), figure);
  for (const options of [{ maxEntries: 1 }, { timeoutMs: 0 }]) {
    assert.deepEqual(await scan(ctx, indexNote, options), { rows: [], partial: true });
  }
  const limited = await scan(ctx, indexNote, { totalBytes: Buffer.byteLength(figure) });
  assert.equal(limited.partial, true);
  assert.deepEqual(limited.rows.map(row => row.file), ['notes/a.md']);
  await fs.writeFile(path.join(notes, 'b.md'), figure + '\r' + 'x'.repeat(8193));
  assert.deepEqual(await plugin.routes['GET /index']({}, ctx), limited);
});

test('a full result page stays complete until the next figure or table', async t => {
  const ctx = await fixture(t);
  const notes = path.join(ctx.root, 'notes');
  await fs.mkdir(notes);
  const file = path.join(notes, 'results.md');
  const figure = '![](figure.png)\n';
  await fs.writeFile(file, figure.repeat(250));
  const full = await plugin.commands.list.run([], ctx);
  assert.equal(full.partial, false);
  assert.equal(full.rows.length, 250);
  await fs.appendFile(file, figure);
  assert.deepEqual(await plugin.commands.list.run([], ctx), { ...full, partial: true });
});
