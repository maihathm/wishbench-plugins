import assert from 'node:assert/strict';
import { locked, readState } from './state.mjs';
const file = '@data/repos.json', hour = 3600000;
const load = ctx => readState(ctx, file, []);
function name(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9][a-z0-9._-]{0,99}$/.test(s)) throw new Error('Cần tên dạng owner/repo');
  return s;
}
function add(ctx, raw) {
  const repo = name(raw);
  return locked(ctx, async () => {
    const rows = await load(ctx);
    if (!rows.some(r => r.repo === repo)) { rows.push({ repo }); await ctx.writeJson(file, rows); }
    return rows;
  });
}
// GitHub serves stars and latest release on separate endpoints. Alternate hourly.
async function refresh(ctx, raw, transport = fetch, timestamp) {
  const repo = name(raw);
  const slot = await locked(ctx, async () => {
    const rows = await load(ctx), r = rows.find(x => x.repo === repo);
    if (!r) throw new Error('Hãy thêm kho mã trước');
    const now = timestamp ?? Date.now();
    if (r.checked != null && now - r.checked < hour) return { cached: r };
    r.checked = now;
    r.lastKind = r.lastKind === 'stars' ? 'release' : 'stars';
    await ctx.writeJson(file, rows);
    return { checked: now, release: r.lastKind === 'release' };
  });
  if (slot.cached) return slot.cached;

  const update = {};
  try {
    const response = await transport('https://api.github.com/repos/' + repo + (slot.release ? '/releases/latest' : ''), {
      redirect: 'error', signal: AbortSignal.timeout(5000), headers: { 'User-Agent': 'Wishbench-repo-watch', Accept: 'application/vnd.github+json' }
    });
    if (slot.release && response.status === 404) update.tag = null;
    else {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const data = await response.json();
      if (slot.release && typeof data.tag_name === 'string') update.tag = data.tag_name;
      else if (!slot.release && Number.isSafeInteger(data.stargazers_count)) update.stars = data.stargazers_count;
      else throw new Error('Dữ liệu không hợp lệ');
    }
    update[slot.release ? 'releaseAt' : 'starsAt'] = slot.checked;
    update.error = '';
  } catch (e) { update.error = e.message; }

  return locked(ctx, async () => {
    const rows = await load(ctx), r = rows.find(x => x.repo === repo);
    if (r.checked === slot.checked) {
      Object.assign(r, update);
      await ctx.writeJson(file, rows);
    }
    return r;
  });
}
export default {
  routes: { 'GET /repos': (_, ctx) => load(ctx), 'POST /repos': (r, ctx) => add(ctx, r.body.repo), 'POST /refresh': (r, ctx) => refresh(ctx, r.body.repo) },
  commands: { list: (_, ctx) => load(ctx), add: ([r], ctx) => add(ctx, r), refresh: ([r], ctx) => refresh(ctx, r) },
  test() { assert.equal(name('Demo/Project'), 'demo/project'); for (const n of ['../x', 'me/repo?q=x', 'me/a/b']) assert.throws(() => name(n)); }
};
export { refresh };
