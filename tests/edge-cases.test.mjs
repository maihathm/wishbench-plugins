import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import test from 'node:test';
import pulse, { makeItemId } from '../ai-pulse/server.mjs';
import deadline from '../deadlines/server.mjs';
import board from '../experiment-board/server.mjs';
import cards from '../note-cards/server.mjs';
import writing from '../writing-stats/server.mjs';
import citations from '../cite-check/server.mjs';
import { markdown } from '../note-tasks/markdown.mjs';
import { fixture, seed } from './fixtures.mjs';

async function workspace(t, id, permissions = []) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'plugin-fixture-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await seed(root);
  return fixture(root, { id, permissions });
}

test('missing notebooks are empty and UTF-8 bytes count toward both scan limits', async t => {
  const ctx = await workspace(t, 'note-tasks', ['read:notes']);
  assert.equal(await markdown(ctx, 'absent', assert.fail), false);
  const dir = path.join(ctx.root, 'notes', 'bytes');
  await fs.mkdir(dir);
  for (const [file, content] of Object.entries({ a: 'ếế', b: 'ế', c: 'ế', d: 'ế' })) {
    await fs.writeFile(path.join(dir, file + '.md'), content);
  }
  const seen = [];
  assert.equal(await markdown(ctx, 'notes/bytes', f => seen.push(f), {fileBytes: 4, totalBytes: 7}), true);
  assert.deepEqual(seen, ['notes/bytes/b.md', 'notes/bytes/c.md']);
});

test('private writing history stores one sample per UTC day and skips incomplete scans', async t => {
  const ctx = await workspace(t, 'writing-stats', ['read:blog']);
  const stats = () => writing.commands.stats([], ctx);
  const draft = path.join(ctx.root, 'blog/_drafts/post.md');
  await stats();
  await fs.writeFile(draft, 'One two three');
  await stats();
  assert.deepEqual(JSON.parse(await ctx.read('@data/writing.json')).history, [{day: ctx.today(), total: 3}]);
  ctx.today = () => '2028-03-01';
  await fs.writeFile(draft, 'a'.repeat(262145));
  assert.equal((await stats()).partial, true);
  assert.equal((await stats()).history.length, 1);
  await fs.writeFile(draft, 'Four');
  assert.deepEqual((await stats()).history.at(-1), {day: ctx.today(), total: 1});
});

test('a duplicate card ID is reported and cannot consume either card’s review', async t => {
  const ctx = await workspace(t, 'note-cards', ['read:notes']);
  await fs.writeFile(path.join(ctx.root, 'notes/other.md'), '- [card:scan] Other :: Answer');
  const {duplicates, rows} = await cards.commands.due([], ctx);
  assert.deepEqual(duplicates, ['scan']); assert.deepEqual(rows, []);
  await assert.rejects(cards.commands.grade(['scan', 'good'], ctx));
  assert.equal(await ctx.exists('@data/reviews.json'), false);
});

test('unstarted research area renders an empty board', async t => {
  const ctx = await workspace(t, 'experiment-board', ['read:research']);
  await fs.rm(path.join(ctx.root, 'research'), { recursive: true });
  assert.deepEqual(await board.routes['GET /results']({}, ctx), []);
});

test('calendar route returns copyable text and rejects offsets beyond 14 hours', async t => {
  const ctx = await workspace(t, 'deadlines');
  await assert.rejects(deadline.commands.add(['2028-03-01T00:00+14:30', 'invalid'], ctx));
  const text = await deadline.routes['GET /calendar']({}, ctx);
  assert.match(text, /^BEGIN:VCALENDAR\r\n/);
});

test('a read copy of a cited paper takes precedence over an unread duplicate', async t => {
  const ctx = await workspace(t, 'cite-check', ['read:notes', 'read:blog', 'read:papers']);
  await fs.writeFile(path.join(ctx.root, 'papers/two/meta.yaml'), JSON.stringify({
    url: 'https://arxiv.org/abs/2201.12345', status: 'todo', last_read: '2028-02-28'
  }));
  assert.deepEqual((await citations.commands.scan([], ctx)).rows.map(r => r.id), ['@none']);
});

test('changing keywords via the CLI updates scores and refuses malformed state before a write', async t => {
  const ctx = await workspace(t, 'ai-pulse', ['net', 'write:inbox']);
  await ctx.writeJson('@data/items.json', [{id: 'old', title: 'Benchmark', category: 'news', state: 'new'}]);
  await pulse.commands.keywords.run(['benchmark'], ctx);
  assert.deepEqual(JSON.parse(await ctx.read('@data/items.json'))[0].hit, ['benchmark']);
  const config = await ctx.read('@data/config.json');
  await ctx.writeJson('@data/items.json', {oldFormat: true});
  await assert.rejects(pulse.commands.keywords.run(['different'], ctx));
  assert.equal(await ctx.read('@data/config.json'), config);
  assert.deepEqual(JSON.parse(await ctx.read('@data/items.json')), {oldFormat: true});
  await ctx.writeJson('@data/config.json', {sources: {broken: true}});
  await assert.rejects(pulse.commands.sources.run(['toggle', 'pwc'], ctx));
  assert.deepEqual(JSON.parse(await ctx.read('@data/config.json')), {sources: {broken: true}});
});

test('refresh preserves a legacy saved ID and separates a case-sensitive URL collision', async t => {
  const ctx = await workspace(t, 'ai-pulse', ['net', 'write:inbox']);
  const url = 'https://example.org/Case';
  const legacyId = makeItemId({url: url.toLowerCase()}, ctx.fold);
  await ctx.writeJson('@data/items.json', [{id: legacyId, url, title: 'Original', published: ctx.today(), state: 'saved'}]);
  t.mock.method(globalThis, 'fetch', async () => Response.json({items: [url, url.toLowerCase()].map(url => ({
    url, title: url, date_published: ctx.today()
  }))}));
  await pulse.commands.fetch.run(['week', 'openai-news'], ctx);
  await pulse.commands.fetch.run(['week', 'openai-news'], ctx);
  const items = JSON.parse(await ctx.read('@data/items.json'));
  assert.equal(items.length, 2);
  assert.equal(items.find(r => r.url === url).id, legacyId);
  assert.equal(items.find(r => r.url === url).state, 'saved');
  assert.notEqual(items[0].id, items[1].id);
});

test('a slow scan merges with the keywords and source preferences saved while it was fetching', async t => {
  const ctx = await workspace(t, 'ai-pulse', ['net', 'write:inbox']);
  const started = Promise.withResolvers(), result = Promise.withResolvers();
  t.mock.method(globalThis, 'fetch', () => { started.resolve(); return result.promise; });
  const scanning = pulse.commands.fetch.run(['week', 'openai-news'], ctx);
  await started.promise;
  try {
    await pulse.commands.keywords.run(['throughput'], ctx);
    await pulse.routes['POST /sources/toggle']({body: {id: 'openai-news', enabled: false}}, ctx);
  } finally {
    result.resolve(Response.json({items: [{title: 'Throughput study', url: 'https://example.invalid/paper'}]}));
    await scanning;
  }
  const config = JSON.parse(await ctx.read('@data/config.json'));
  assert.equal(config.sources.find(s => s.id === 'openai-news').enabled, false);
  assert.deepEqual(JSON.parse(await ctx.read('@data/items.json'))[0].hit, ['throughput']);
});
