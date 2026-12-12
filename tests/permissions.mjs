import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { mock } from 'node:test';
import path from 'node:path';
import { createHash } from 'node:crypto';

// Observe actual file effects, including writes performed outside the ctx helpers.
export async function workspaceFiles(root) {
  const files = new Map();
  async function walk(dir) {
    for (const entry of await fs.readdir(path.join(root, dir), {withFileTypes: true})) {
      const rel = path.posix.join(dir, entry.name);
      if (rel === 'plugins/_data') continue;
      if (entry.isDirectory()) await walk(rel);
      else files.set(rel, createHash('sha256').update(await fs.readFile(path.join(root, rel))).digest('hex'));
    }
  }
  await walk('');
  return files;
}

export function checkWrites(before, after, manifest) {
  const writes = new Set();
  for (const file of new Set([...before.keys(), ...after.keys()])) {
    if (before.get(file) !== after.get(file)) writes.add('write:' + file.split('/')[0]);
  }
  assert.deepEqual([...writes].sort(), manifest.permissions.filter(p => p.startsWith('write:')).sort());
}

export async function observeReads(ctx, manifest, run) {
  const mocks = ['open', 'opendir'].map(method => {
    const original = fs[method];
    return mock.method(fs, method, (target, ...args) => {
      const rel = path.relative(ctx.root, target);
      assert.ok(!rel.startsWith('..') && !path.isAbsolute(rel), rel);
      const [area, data, id] = rel.split(path.sep);
      if (area === 'plugins') {
        assert.equal(data, '_data'); assert.equal(id, manifest.id);
      } else {
        const mode = method === 'open' && args[0] === 'wx' ? 'write:' : 'read:';
        assert.ok(manifest.permissions.includes(mode + area), rel);
        if (mode === 'read:') ctx.seen.add(mode + area);
      }
      return original(target, ...args);
    });
  });
  try { await run(); } finally { for (const fn of mocks) fn.mock.restore(); }
}

export function offlineFeeds(manifest) {
  const hosts = new Set(), requests = [];
  function fetch(input, init) {
    const url = new URL(input);
    requests.push({ url, init });
    const host = url.hostname;
    hosts.add(host);
    if (host === 'api.github.com') return Response.json({stargazers_count: 42});
    return Response.json({items: [{title: 'Offline feed', url: 'https://example.invalid/story'}]});
  }
  // Assert after the plugin returns, since refresh handlers intentionally catch transport failures.
  function checkRequests() {
    assert.deepEqual([...hosts].sort(), [...(manifest.hosts || [])].sort(), manifest.id);
    for (const { url, init } of requests) {
      assert.equal(url.protocol, 'https:'); assert.equal(url.port + url.username + url.password, '');
      assert.ok(init.signal instanceof AbortSignal);
      assert.ok(['manual', 'error'].includes(init.redirect));
    }
  }
  return { fetch, checkRequests };
}
