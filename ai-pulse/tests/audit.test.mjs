import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import plugin, { parseFeed } from '../server.mjs';

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wb-ai-pulse-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const data = path.join(root, 'plugins/_data/ai-pulse');
  await fs.mkdir(data, { recursive: true });
  return {
    root,
    id: 'ai-pulse',
    writeJson: (file, value) => fs.writeFile(path.join(data, path.basename(file)), JSON.stringify(value)),
    today: () => '2028-03-01',
    fold: text => String(text || '').toLowerCase(),
    log() {}
  };
}

test('unsafe feed values stay out of links, Markdown structure and generated commands', async t => {
  const ctx = await fixture(t);
  const raw = { id: 'story', title: '<literal>\n[title]', summary: '![figure](attachment)',
    url: 'data:text/plain,example', githubUrl: 'https://user@github.com/demo/repo', arxivId: 'invalid id',
    sourceName: 'Demo', state: 'new', category: 'news', published: ctx.today() };
  await ctx.writeJson('@data/items.json', [raw]);
  const { items } = await plugin.routes['GET /items']({ query: { window: 'all' } }, ctx);
  assert.equal(items[0].url + items[0].arxivId + items[0].githubUrl, '');
  await plugin.routes['POST /items/:id/state']({ params: { id: 'story' }, body: { state: 'saved', lang: 'es' } }, ctx);
  const md = await fs.readFile(path.join(ctx.root, 'inbox/ai-story.md'), 'utf8');
  assert.ok(md.includes('Resume la noticia'));
  assert.ok(md.includes('&lt;literal&gt;')); assert.ok(md.includes('\\[title\\]'));
  assert.ok(!md.includes('![figure]') && !md.includes('data:text') && !md.includes('mynas paper add'));
  const prompt = lang => plugin.routes['POST /summary-prompt']({ body: { itemId: 'story', lang } }, ctx);
  for (const lang of ['en', 'vi', 'es', 'ja', 'ko', 'zh-CN']) assert.ok((await prompt(lang)).text.includes('[title]'));
  assert.notEqual((await prompt('ja')).title, (await prompt('en')).title);
  await assert.rejects(plugin.routes['POST /summary-prompt']({ body: { window: '../other', state: 'all', saveNote: true } }, ctx));
});

test('malformed feeds are reported to the reader and real empty feeds stay empty', async t => {
  const ctx = await fixture(t);
  t.mock.method(globalThis, 'fetch', async () => new Response('{broken'));
  const scan = await plugin.routes['POST /fetch']({ body: { sourceId: 'openai-news' } }, ctx);
  assert.equal(scan.okCount, 0); assert.ok(scan.perSource[0].error);
  const data = await plugin.routes['GET /items']({ query: {} }, ctx);
  assert.equal(data.last.perSource[0].ok, false);
  assert.deepEqual(parseFeed('<rss><channel></channel></rss>', {}), []);
  assert.throws(() => parseFeed('<html>Unavailable</html>', {}));
});

test('a legacy source outside the allowlist is removable without contacting it', async t => {
  const ctx = await fixture(t);
  const custom = { id: 'rss-older', name: 'Older feed', kind: 'feed', url: 'https://other.invalid/', enabled: true, custom: true };
  await ctx.writeJson('@data/config.json', { sources: [custom] });
  let requests = 0;
  t.mock.method(globalThis, 'fetch', () => { requests++; throw new Error('unexpected request'); });
  const scan = await plugin.routes['POST /fetch']({ body: { sourceId: custom.id } }, ctx);
  assert.equal(scan.okCount, 0); assert.equal(requests, 0);
  const config = await plugin.routes['POST /sources/:id/delete']({ params: { id: custom.id } }, ctx);
  assert.ok(!config.sources.some(s => s.id === custom.id));
});

test('a refresh caps concurrent feeds and passes the deadline to the offline transport', async t => {
  const ctx = await fixture(t);
  let active = 0, peak = 0;
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    assert.ok(init.signal instanceof AbortSignal);
    active++;
    peak = Math.max(peak, active);
    await new Promise(resolve => setImmediate(resolve));
    active--;
    return Response.json({ items: [] });
  });
  const result = await plugin.routes['POST /fetch']({ body: {} }, ctx);
  assert.equal(peak, 4);
  assert.equal(result.checked, 12);
});

test('CLI messages follow the worker locale', async t => {
  const ctx = await fixture(t), previous = process.env.LANG;
  try {
    for (const [lang, expected] of [['es_ES.UTF-8', 'Palabras clave'], ['ja_JP.UTF-8', 'キーワード'], ['vi_VN.UTF-8', 'Từ khóa']]) {
      process.env.LANG = lang;
      assert.ok((await plugin.commands.keywords.run([], ctx)).startsWith(expected));
    }
  } finally {
    if (previous === undefined) delete process.env.LANG;
    else process.env.LANG = previous;
  }
});
