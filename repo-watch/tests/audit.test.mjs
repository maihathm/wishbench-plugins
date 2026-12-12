import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import plugin, { refresh } from '../server.mjs';

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wb-repo-watch-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const data = path.join(root, 'plugins/_data/repo-watch');
  await fs.mkdir(data, { recursive: true });
  return {
    root,
    id: 'repo-watch',
    writeJson: (file, value) => fs.writeFile(path.join(data, path.basename(file)), JSON.stringify(value))
  };
}

test('an oversized chunked API response is cancelled and the last good measurement survives', async t => {
  const ctx = await fixture(t);
  await ctx.writeJson('@data/repos.json', [{ repo: 'lab/models', stars: 42 }]);
  let cancelled = false;
  const transport = async (url, init) => {
    assert.equal(url, 'https://api.github.com/repos/lab/models');
    assert.equal(init.redirect, 'error');
    assert.ok(init.signal instanceof AbortSignal);
    return new Response(new ReadableStream({
      pull(controller) { controller.enqueue(new Uint8Array(64000)); },
      cancel() { cancelled = true; }
    }));
  };
  const row = await refresh(ctx, 'lab/models', transport, 1000);
  assert.equal(cancelled, true);
  assert.equal(row.stars, 42);
  assert.match(row.error, /Vượt giới hạn/);
  await ctx.writeJson('@data/repos.json', [{ repo: 'bad/name/more' }]);
  await assert.rejects(plugin.commands.list([], ctx));
});
