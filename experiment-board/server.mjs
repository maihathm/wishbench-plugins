import assert from 'node:assert/strict';

import { scan } from './scan.mjs';

function outcomes(project, report) {
  if (!report || typeof report !== 'object' || Array.isArray(report) || !Array.isArray(report.ideas ?? [])) throw new Error('Dữ liệu không hợp lệ');
  return (report.ideas || []).filter(i => typeof i?.result === 'string' && i.result && ['pos', 'kill', 'stop', 'neg', 'done'].includes(i.status))
    .map(i => ({ project, id: i.id, title: i.title, outcome: i.status, result: i.result, hours: i.cost?.gpu_h ?? null, at: typeof i.at === 'string' ? i.at : '' }));
}
async function list(ctx) {
  const rows = [];
  const files = scan(ctx);
  let dirs;
  try { dirs = await files.list('research'); }
  catch (e) { if (e.code === 'ENOENT') return rows; throw e; }
  for (const entry of dirs) {
    if (!entry.dir) continue;
    const file = 'research/' + entry.name + '/status.json';
    try {
      for (const row of outcomes(entry.name, JSON.parse(await files.read(file, 256 * 1024)))) {
        if (rows.length >= 1000) throw new Error('Vượt giới hạn xử lý dữ liệu');
        rows.push(row);
      }
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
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
