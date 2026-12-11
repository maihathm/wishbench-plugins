import assert from 'node:assert/strict';

function outcomes(project, report) {
  return (report.ideas || []).filter(i => i.result && ['pos', 'kill', 'stop', 'neg', 'done'].includes(i.status))
    .map(i => ({ project, id: i.id, title: i.title, outcome: i.status, result: i.result, hours: i.cost?.gpu_h ?? null, at: i.at || '' }));
}
async function list(ctx) {
  const rows = [];
  if (!await ctx.exists('research')) return rows;
  for (const entry of await ctx.list('research')) {
    if (!entry.dir) continue;
    const file = 'research/' + entry.name + '/status.json';
    if (await ctx.exists(file)) rows.push(...outcomes(entry.name, JSON.parse(await ctx.read(file))));
  }
  return rows.sort((a, b) => b.at.localeCompare(a.at) || a.project.localeCompare(b.project));
}
export default {
  routes: { 'GET /results': (_, ctx) => list(ctx) },
  commands: { results: async ([project], ctx) => (await list(ctx)).filter(r => !project || r.project === project) },
  test() {
    const ideas = [{ id: 'I7', status: 'pos', result: 'faster', cost: { gpu_h: 0 } }, { id: 'I8', status: 'kill', result: 'duplicate' }, { id: 'I9', status: 'run', result: 'pending' }];
    assert.deepEqual(outcomes('lab', { ideas }).map(x => [x.id, x.hours]), [['I7', 0], ['I8', null]]);
  }
};
