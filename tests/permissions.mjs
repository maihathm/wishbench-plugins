import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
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

export function offlineFeeds(manifest) {
  const hosts = new Set();
  function fetch(input) {
    const host = new URL(input).hostname;
    hosts.add(host);
    assert.ok(manifest.hosts?.includes(host), manifest.id + ': undeclared host ' + host);
    if (host === 'api.github.com') return Response.json({stargazers_count: 42});
    return Response.json({items: [{title: 'Offline feed', url: 'https://example.invalid/story'}]});
  }
  return {hosts, fetch};
}
