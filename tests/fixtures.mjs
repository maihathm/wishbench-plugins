import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

export async function fixture(root, manifest) {
  const seen = new Set();
  const data = path.join(root, 'plugins', '_data', manifest.id);
  await fs.mkdir(data, { recursive: true });
  function resolve(rel, write = false) {
    const parts = rel.split('/');
    assert.ok(parts.every(p => p && !p.startsWith('.') && !p.includes('\\')));
    if (parts[0] === '@data') return path.join(data, ...parts.slice(1));
    const perm = (write ? 'write:' : 'read:') + parts[0];
    assert.ok(manifest.permissions.includes(perm), perm + ' undeclared');
    seen.add(perm);
    return path.join(root, ...parts);
  }
  return {
    seen, id: manifest.id, root, today: () => '2028-02-29', fold: s => String(s || '').toLowerCase(),
    yaml: { parse: JSON.parse }, log() {},
    read: rel => fs.readFile(resolve(rel), 'utf8'),
    exists: async rel => { try { await fs.access(resolve(rel)); return true; } catch (e) { if (e.code === 'ENOENT') return false; throw e; } },
    list: async rel => {
      const dir = resolve(rel);
      const entries = await fs.readdir(dir, { withFileTypes: true });
      return Promise.all(entries.map(async e => ({ name: e.name, dir: e.isDirectory(), size: (await fs.stat(path.join(dir, e.name))).size })));
    },
    writeJson: async (rel, value) => {
      const file = resolve(rel, true);
      // Match the Hub's process-scoped temp name, so simultaneous writes expose regressions.
      await fs.writeFile(file + '.' + process.pid + '.tmp', JSON.stringify(value));
      await fs.rename(file + '.' + process.pid + '.tmp', file);
    }
  };
}

export async function seed(root) {
  for (const [rel, text] of Object.entries({
    'papers/one/meta.yaml': JSON.stringify({ title: 'Selective scan', year: 2023, tags: ['ssm'], status: 'todo', url: 'https://arxiv.org/abs/2201.12345' }),
    'papers/two/meta.yaml': JSON.stringify({ title: 'Scan kernels', year: 2024, tags: ['ssm'], status: 'done', last_read: '2028-02-29' }),
    'notes/plan.md': '- [ ] Verify the benchmark\n- [card:scan] Rule :: Sum\nSee arXiv:2201.12345 and @none',
    'notes/results/ablation.md': '# Ablation\n![Validation loss](figures/loss.png)\n\nModel | Score\n--- | ---:\nBaseline | 95',
    'blog/_drafts/post.md': 'Two words',
    'research/lab/status.json': JSON.stringify({ ideas: [{ id: 'A', status: 'kill', result: 'baseline wins' }] })
  })) {
    const file = path.join(root, rel); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, text);
  }
}
