// Optional Linux integration test. Uses the specified Hub's own Playwright.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { seed } from './fixtures.mjs';

const hub = path.resolve(process.argv[2] || '../whub/research-hub');
const repo = path.resolve(import.meta.dirname, '..');
const { chromium } = await import(pathToFileURL(path.join(hub, 'node_modules/playwright/index.mjs')));
const { reviewFacts } = await import(pathToFileURL(path.join(hub, 'core/plugin-review.mjs')));
const { hashDir } = await import(pathToFileURL(path.join(hub, 'core/plugins.mjs')));
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'wishbench-plugin-ui-'));
const root = path.join(tmp, 'workspace');
const shots = path.resolve(process.argv[3] || path.join(tmp, 'screens'));
const names = {};
const commands = {
  'tex-references': ['check', '\\ref{fig:loss}'], 'figure-index': ['list'],
  'ai-pulse': ['top'], 'note-tasks': ['list'], deadlines: ['ics'], 'note-cards': ['due'],
  'experiment-board': ['results'], 'writing-stats': ['stats'], 'reading-habit': ['stats'],
  'related-papers': ['related', 'one (review)'], 'cite-check': ['scan'], 'focus-timer': ['status'], 'repo-watch': ['list']
};
const env = {
  HOME: tmp, PATH: path.join(tmp, 'bin') + path.delimiter + path.dirname(process.execPath) + ':/usr/bin:/bin',
  LANG: 'C.UTF-8', HUB_ROOT: root, HUB_AUTH: 'none', HOST: '127.0.0.1', HUB_PLUGIN_MARKETS: 'off',
  SHADOW_GIT: path.join(tmp, 'shadow.git'), PLUGIN_REGISTRY: path.join(tmp, 'approvals.json')
};
const cli = (...args) => execFileSync(process.execPath, [path.join(hub, 'bin/mynas.mjs'), 'plugin', ...args], {env, encoding: 'utf8'});
let server, browser;
try {
  await fs.mkdir(shots, { recursive: true });
  await fs.mkdir(path.join(tmp, 'bin'));
  for (const cmd of ['claude', 'codex', 'agy', 'ssh', 'tailscale', 'nvidia-smi']) {
    const body = cmd === 'claude' ? '[ "$1" = --version ] && { echo "2.1.99 (fixture)"; exit 0; }\n' : '';
    await fs.writeFile(path.join(tmp, 'bin', cmd), '#!/bin/sh\n' + body + 'exit 1\n', { mode: 0o755 });
  }
  await seed(root);
  await fs.appendFile(path.join(root, 'notes/plan.md'), '\n- [card:cost] What is the unit of compute cost? :: GPU hours.');
  await fs.writeFile(path.join(root, 'notes/large.md'), 'x'.repeat(262145));
  const now = new Date().toISOString();
  for (const [file, value] of Object.entries({
    'ai-pulse/items': ['Selective scan benchmarks', 'Reproducing the baseline'].map((title, i) => ({
      id: 'fixture' + i, title, summary: 'Throughput and memory use under matched <b>training</b> conditions.',
      state: 'new', url: 'https://example.invalid/' + i, published: now, category: 'papers',
      sourceId: 'hf-papers', sourceName: 'Hugging Face Trending', score: 12, hit: ['benchmark']
    })),
    'repo-watch/repos': [{repo: 'lab/kernels', stars: 42, tag: 'v1.2.0', releaseAt: Date.now(), checked: Date.now()}],
    'deadlines/deadlines': [{id: 'past', title: 'Abstract submission', at: '2020-01-01T12:00:00.000Z', created: now}]
  })) {
    const target = path.join(root, 'plugins/_data', file + '.json');
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, JSON.stringify(value));
  }
  const meta = path.join(root, 'papers/two/meta.yaml');
  await fs.writeFile(meta, JSON.stringify({...JSON.parse(await fs.readFile(meta)), last_read: now.slice(0, 10)}));
  await fs.rename(path.join(root, 'notes/plan.md'), path.join(root, 'notes/plan (review).md'));
  await fs.rename(path.join(root, 'blog/_drafts/post.md'), path.join(root, 'blog/_drafts/post (review).md'));
  for (const slug of ['one', 'two']) {
    await fs.rename(path.join(root, 'papers', slug), path.join(root, 'papers', slug + ' (review)'));
  }
  for (const id of Object.keys(commands)) {
    const dir = path.join(repo, id);
    const manifest = JSON.parse(await fs.readFile(path.join(dir, 'plugin.json')));
    names[id] = manifest.i18n;
    const files = [];
    for (const rel of await fs.readdir(dir, { recursive: true })) {
      if (/\.(?:m?js|html)$/i.test(rel)) files.push({ path: rel, text: await fs.readFile(path.join(dir, rel), 'utf8') });
    }
    const facts = reviewFacts(files, manifest);
    for (const flag of ['evaluate', 'dynamicImport', 'noTests', 'inline']) assert.equal(facts[flag], false, id + ': ' + flag);
    await fs.cp(path.join(repo, id), path.join(root, 'plugins/_proposed', id), {recursive: true});
    assert.match(cli('check', id), /ĐẠT/);
  }
  const listener = net.createServer().listen(0, env.HOST);
  await once(listener, 'listening');
  env.PORT = String(listener.address().port);
  await new Promise(resolve => listener.close(resolve));
  const base = 'http://127.0.0.1:' + env.PORT;
  const offline = path.join(tmp, 'offline.mjs');
  await fs.writeFile(offline, "globalThis.fetch = async () => { throw new Error('Fixture Hub is offline'); };");
  server = spawn(process.execPath, ['--import', offline, path.join(hub, 'server.js')], {cwd: root, env, stdio: ['ignore', 'ignore', 'inherit']});
  for (let i = 0; ; i++) {
    try { if ((await fetch(base)).ok) break; } catch {}
    if (i >= 100 || server.exitCode != null) throw new Error('Fixture Hub failed to start');
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  browser = await chromium.launch({env: {...env, FONTCONFIG_PATH: process.env.FONTCONFIG_PATH,
    FONTCONFIG_FILE: process.env.FONTCONFIG_FILE, LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH}});
  const errors = [];
  for (const width of [1440, 390]) for (const lang of ['en', 'vi']) for (const theme of ['light', 'dark']) {
    const height = width === 1440 ? 900 : 844;
    const context = await browser.newContext({viewport: {width, height}, locale: lang, colorScheme: theme,
      isMobile: width === 390, hasTouch: width === 390});
    await context.route('**/*', r => r.request().url().startsWith(base + '/') ? r.continue() : r.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', e => errors.push(e.message));
    const first = width === 1440 && lang === 'en' && theme === 'light';
    if (first) {
      await page.goto(base + '/#/plugins');
      for (const id of Object.keys(commands)) {
        const card = page.locator('[data-prop="' + id + '"]');
        await card.locator('[data-code]').click();
        await card.getByRole('button', {name: 'server.mjs', exact: true}).click();
        await card.locator('[data-approve]').click();
        await page.locator('[data-inst="' + id + '"]').waitFor();
        const ledger = JSON.parse(await fs.readFile(env.PLUGIN_REGISTRY, 'utf8'));
        assert.equal(ledger.approved[id].sha, await hashDir(path.join(repo, id)), id);
        assert.ok(cli('run', id, ...commands[id]).trim(), id);
      }
    }
    for (const id of Object.keys(commands)) {
      await page.goto(base + '/#/plugins/' + id);
      const iframe = page.locator('iframe#pframe[src*="/' + id + '/"]');
      await iframe.waitFor();
      const sandbox = (await iframe.getAttribute('sandbox')).split(/\s+/);
      assert.ok(sandbox.includes('allow-scripts') && !sandbox.includes('allow-same-origin'), id);
      const uiResponse = await context.request.get(new URL(await iframe.getAttribute('src'), base).href);
      assert.equal(uiResponse.status(), 200, id);
      const csp = uiResponse.headers()['content-security-policy'];
      assert.match(csp, /(?:^|; )script-src 'self';/);
      assert.match(csp, /(?:^|; )connect-src 'none';/);
      await uiResponse.dispose();
      const f = page.frameLocator('iframe#pframe[src*="/' + id + '/"]');
      await f.locator('#results > *').first().waitFor();
      assert.equal(await f.locator('h1').innerText(), names[id][lang].name, id);
      assert.equal(await f.locator('html').getAttribute('lang'), lang, id);
      assert.equal(await f.locator('html').evaluate(n => n.style.colorScheme), theme, id);
      assert.equal(await f.locator('#status.error').count(), 0, id);
      assert.ok(await f.locator('html').evaluate(n => n.scrollWidth <= innerWidth + 1), id + ' frame overflows at ' + width);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), id + ' Hub overflow');
      await page.screenshot({path: path.join(shots, [id, width, lang, theme].join('-') + '.png')});
      if (first) {
        await use(id, f, page);
        const api = '**/api/plugins/' + id + '/x/**';
        await page.route(api, route => route.fulfill({ status: 503, json: { error: 'Fixture unavailable' } }));
        await page.goto(base + '/#/plugins/' + id);
        await page.reload();
        if (id === 'tex-references') {
          await f.getByLabel('LaTeX source').fill('Fixture draft');
          await f.getByRole('button', { name: 'Check draft' }).click();
        }
        await f.locator('#status.error').filter({ hasText: 'Fixture unavailable' }).waitFor();
        await page.unroute(api);
      }
    }
    console.log('PASS', width, height, lang, theme);
    await context.close();
  }
  assert.deepEqual(errors, []);
  console.log(Object.keys(commands).length, 'approved plugins with CLI and iframe checks. Screenshots in', shots);
} finally {
  try { await browser?.close(); } finally {
    if (server && server.exitCode === null && server.signalCode === null) {
      const closed = once(server, 'close'); server.kill(); await closed;
    }
    await fs.rm(root, {recursive: true, force: true});
    if (!shots.startsWith(tmp + path.sep)) await fs.rm(tmp, {recursive: true, force: true});
  }
}

async function use(id, f, page) {
  const button = name => f.getByRole('button', {name, exact: true}).first();
  switch (id) {
    case 'ai-pulse':
      await f.getByText('Throughput and memory use under matched <b>training</b> conditions.', { exact: true }).first().waitFor();
      assert.equal(await f.locator('article b').count(), 0);
      await f.getByText('Sources and keywords', {exact: true}).click();
      await f.getByLabel('Keywords, one per line').fill('unfinished edit');
      await f.getByLabel('Search', {exact: true}).fill('literal*..');
      await f.locator('article').first().waitFor({ state: 'hidden' });
      assert.equal(await f.locator('#status.error').count(), 0);
      await f.getByLabel('Search', {exact: true}).fill('baseline');
      await f.locator('article').filter({hasText: 'Reproducing the baseline'}).waitFor();
      await f.locator('article').filter({hasText: 'Selective scan benchmarks'}).waitFor({state: 'hidden'});
      assert.equal(await f.getByLabel('Keywords, one per line').inputValue(), 'unfinished edit');
      await button('Save to inbox').press('Enter');
      await f.getByText('Filters', {exact: true}).click();
      await f.getByLabel('Status', {exact: true}).selectOption('saved');
      await button('Summarize').click();
      await page.locator('#agentPickDlg .dlgprompt').waitFor();
      assert.match(await page.locator('#agentPickDlg .dlgprompt').innerText(), /Reproducing the baseline/);
      await page.locator('#agentPickDlg #dlgNo').click();
      break;
    case 'tex-references':
      await f.getByLabel('LaTeX source').fill(String.raw`\ref{<img/src=x>} \citep{lee}`);
      await f.getByLabel('BibTeX source').fill('@article{lee, title={Test}}');
      await button('Check draft').click();
      await f.getByText('Missing label · <img/src=x>', { exact: true }).waitFor();
      assert.equal(await f.locator('#results img').count(), 0);
      await f.getByLabel('LaTeX source').fill(String.raw`\label{ok} \ref{ok}`);
      await button('Check draft').click();
      await f.getByText('No reference issues found in the supplied source.').waitFor();
      break;
    case 'figure-index':
      await f.getByLabel('Type', { exact: true }).selectOption('table');
      await f.getByLabel('Search', { exact: true }).fill('ablation');
      await f.getByText('Model · Score', { exact: true }).waitFor();
      assert.equal(await f.locator('article').count(), 1);
      await button('Open file').click();
      await page.waitForURL('**/#/files/**');
      assert.ok(decodeURIComponent(new URL(page.url()).hash).endsWith('/notes/results/ablation.md'));
      break;
    case 'note-tasks': case 'cite-check':
      assert.match(await f.locator('#status').innerText(), /Partial results/);
      await button('Open file').click(); await page.waitForURL('**/#/files/**'); break;
    case 'deadlines':
      await f.getByText('Add deadline', {exact: true}).click();
      await f.getByLabel('Name', {exact: true}).fill('Camera-ready manuscript');
      await f.getByLabel('AoE date or ISO time with offset').fill('2099-03-15 AoE');
      await button('Save').click();
      await f.getByRole('heading', {name: 'Upcoming'}).waitFor();
      await f.getByRole('heading', {name: 'Overdue'}).waitFor();
      await button('Export .ics').click();
      assert.match(await f.getByLabel('Calendar text').inputValue(), /DTSTART:20990316T115959Z/); break;
    case 'note-cards':
      await f.locator('article').filter({hasText: 'Rule'}).getByText('Reveal answer', {exact: true}).press('Enter');
      await button('Remembered').click(); await f.locator('article').filter({hasText: 'Rule'}).waitFor({state: 'hidden'}); break;
    case 'experiment-board':
      await f.getByLabel('Project').selectOption('lab'); await f.getByText('baseline wins').waitFor(); break;
    case 'writing-stats':
      await f.getByRole('spinbutton').fill('1500'); await button('Save').click();
      await f.getByRole('heading', {name: /1,500/}).waitFor();
      await button('Open file').click(); await page.waitForURL('**/#/files/**'); break;
    case 'reading-habit': case 'related-papers':
      if (id === 'related-papers') await f.getByRole('combobox').selectOption('two (review)');
      await button('Open paper').click(); await page.waitForURL('**/#/p/**'); break;
    case 'focus-timer':
      await f.getByLabel('Task (optional)').fill('Read the benchmark'); await button('Start timer').click();
      await button('End session').click(); await button('Start timer').waitFor(); break;
    case 'repo-watch':
      await button('Refresh').click();
      await f.getByLabel('GitHub repository').fill('lab/research'); await button('Watch').click();
      await f.getByText('lab/research', {exact: true}).waitFor(); break;
  }
}
