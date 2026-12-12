import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fixture, seed } from './tests/fixtures.mjs';
import { checkTranslations } from './tools/i18n-check.mjs';
import { workspaceFiles, checkWrites, observeReads, offlineFeeds } from './tests/permissions.mjs';
import { exercise } from './tests/contracts.mjs';

const permissions = {
  'figure-index': ['read:notes'], 'tex-references': [],
  'note-tasks': ['read:notes'], deadlines: [], 'note-cards': ['read:notes'], 'experiment-board': ['read:research'],
  'writing-stats': ['read:blog'], 'reading-habit': ['read:papers'], 'related-papers': ['read:papers'],
  'cite-check': ['read:blog', 'read:notes', 'read:papers'], 'focus-timer': [], 'repo-watch': ['net'], 'ai-pulse': ['net', 'write:inbox']
};
const root = import.meta.dirname;
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'wishbench-plugins-'));
const noNet = () => { throw new Error('Tests must inject an offline transport'); };
globalThis.fetch = noNet;
const regressions = [];
let count = 0;
try {
  console.log(await checkTranslations(root));
  await seed(tmp);
  for (const e of await fs.readdir(root, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const dir = path.join(root, e.name);
    let m;
    try { m = JSON.parse(await fs.readFile(path.join(dir, 'plugin.json'), 'utf8')); }
    catch (err) { if (err.code === 'ENOENT') continue; throw err; }
    assert.equal(m.id, e.name);
    assert.equal(m.server, 'server.mjs');
    assert.equal(m.ui, 'ui/index.html');
    assert.ok(m.icon?.trim());
    assert.deepEqual(m.permissions, permissions[m.id]);
    assert.equal(m.version, m.id === 'ai-pulse' ? '0.4.0' : '1.0.0');
    for (const lang of ['en', 'vi', 'zh-CN', 'ja', 'ko', 'es']) for (const key of ['name', 'description']) assert.ok(m.i18n[lang][key]?.trim());
    assert.equal(m.name, m.i18n.vi.name); assert.equal(m.description, m.i18n.vi.description);
    if (m.permissions.includes('net')) assert.ok(m.hosts.length && m.hosts.every(h => /^[a-z0-9.-]+$/.test(h)));
    else assert.ok(!m.hosts);
    const readme = await fs.readFile(path.join(dir, 'README.md'), 'utf8');
    for (const host of m.hosts || []) assert.ok(readme.includes('`' + host + '`'), m.id + ': undocumented host');
    if (!m.hosts) assert.ok(readme.includes('no data to external services'), m.id);
    const ui = path.join(dir, 'ui'), html = await fs.readFile(path.join(dir, m.ui), 'utf8');
    for (const [, attr, code] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      const src = /\bsrc="([^"]+)"/.exec(attr)?.[1];
      assert.ok(src && !code.trim(), 'Inline script in ' + m.id);
      if (src !== '/plugin-bridge.js') {
        assert.match(src, /^[a-z0-9-]+\.js$/);
        assert.ok((await fs.stat(path.join(ui, src))).isFile());
      }
    }
    assert.match(html, /src="\/plugin-bridge\.js"/);
    assert.doesNotMatch(html, /\son\w+\s*=|javascript:/i);
    for (const file of await fs.readdir(ui)) {
      const content = await fs.readFile(path.join(ui, file), 'utf8');
      assert.doesNotMatch(content, /https?:\/\/|(?:src|href)=["']\/\//i);
      assert.doesNotMatch(content, /\bdirect\s*:|\b(innerHTML|outerHTML)\s*=|\b(insertAdjacentHTML|sendBeacon|fetch|WebSocket|XMLHttpRequest|EventSource|eval|Function)\s*\(/, m.id);
    }
    const mod = await import(pathToFileURL(path.join(dir, m.server)).href);
    const ctx = await fixture(tmp, m);
    const before = await workspaceFiles(tmp);
    await mod.default.test(ctx);
    regressions.push(path.join(dir, 'tests/audit.test.mjs'));
    const net = offlineFeeds(m);
    globalThis.fetch = net.fetch;
    try {
      await observeReads(ctx, m, () => exercise(m.id, mod, ctx));
      if (m.id === 'ai-pulse') await mod.default.commands.fetch.run(['week'], ctx);
      if (m.id === 'repo-watch') await mod.default.commands.refresh(['lab/second'], ctx);
    } finally { globalThis.fetch = noNet; }
    net.checkRequests();
    checkWrites(before, await workspaceFiles(tmp), m);
    assert.deepEqual([...ctx.seen].sort(), m.permissions.filter(p => p.startsWith('read:')).sort());
    assert.equal(globalThis.fetch, noNet);
    console.log('PASS', m.id); count++;
  }
  assert.equal(count, Object.keys(permissions).length);
  execFileSync(process.execPath, ['--test', path.join(root, 'tests/edge-cases.test.mjs'), ...regressions], { stdio: 'inherit' });
  console.log(count + ' plugins passed');
} finally { await fs.rm(tmp, { recursive: true, force: true }); }
