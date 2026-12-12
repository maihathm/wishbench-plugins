import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { locked, readState, writeState } from './state.mjs';

function instant(value) {
  const s = String(value).trim().replace(/^(\d{4}-\d\d-\d\d) AoE$/i, '$1T23:59:59-12:00');
  const match = /^(\d{4}-\d\d-\d\d)T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?(?:Z|[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00))$/.exec(s);
  const day = match && Date.parse(match[1]);
  if (!match || !Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== match[1]) throw new Error('Cần ngày giờ kèm múi giờ hoặc ngày AoE');
  const utc = new Date(s).toISOString();
  if (!/^\d{4}-/.test(utc)) throw new Error('Cần ngày giờ kèm múi giờ hoặc ngày AoE');
  return utc;
}
async function list(ctx) {
  const rows = await readState(ctx, '@data/deadlines.json', []);
  const iso = value => typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value) && Number.isFinite(Date.parse(value));
  if (!Array.isArray(rows) || rows.some(r => !r || typeof r.id !== 'string' || !/^[a-z0-9-]{1,64}$/i.test(r.id)
    || !iso(r.at) || !iso(r.created) || typeof r.title !== 'string' || r.title.length > 200)) throw new Error('Dữ liệu không hợp lệ');
  return rows.sort((a, b) => a.at.localeCompare(b.at));
}
async function add(ctx, when, title) {
  const at = instant(when);
  title = typeof title === 'string' ? title.trim() : '';
  if (!title || title.length > 200) throw new Error('Tên không hợp lệ');
  return locked(ctx, async () => {
    const rows = await list(ctx);
    const old = rows.find(r => r.at === at && r.title === title);
    if (old) return old;
    const row = { id: randomUUID(), at, title, created: new Date().toISOString() };
    await writeState(ctx, '@data/deadlines.json', [...rows, row]);
    return row;
  });
}
function calendar(rows) {
  const stamp = s => s.replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const escape = s => s.replace(/\\/g, '\\\\').replace(/\r\n?|\n/g, '\\n').replace(/[,;]/g, c => '\\' + c);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Wishbench//Deadlines//EN'];
  for (const r of rows) lines.push('BEGIN:VEVENT', 'UID:' + r.id + '@wishbench', 'DTSTAMP:' + stamp(r.created), 'DTSTART:' + stamp(r.at), 'SUMMARY:' + escape(r.title), 'END:VEVENT');
  lines.push('END:VCALENDAR');
  const folded = [];
  for (const line of lines) {
    let part = '';
    for (const c of line) {
      if (Buffer.byteLength(part + c) > 75) { folded.push(part); part = ' '; }
      part += c;
    }
    folded.push(part);
  }
  return folded.join('\r\n') + '\r\n';
}
export default {
  routes: { 'GET /dates': (_, ctx) => list(ctx), 'GET /calendar': async (_, ctx) => calendar(await list(ctx)), 'POST /dates': (r, ctx) => add(ctx, r.body.when, r.body.title) },
  commands: { list: (_, ctx) => list(ctx), add: ([when, ...title], ctx) => add(ctx, when, title.join(' ')), ics: async (_, ctx) => calendar(await list(ctx)) },
  test() {
    assert.equal(instant('2028-02-29 AoE'), '2028-03-01T11:59:59.000Z');
    assert.equal(instant('2027-01-01T00:00+05:30'), '2026-12-31T18:30:00.000Z');
    for (const bad of ['2027-02-29 AoE', '2027-01-01T12:00', '2027-01-01T12:00+14:30']) assert.throws(() => instant(bad));
    const data = calendar([{ id: 'a', title: 'A,B\n' + 'ắ'.repeat(40), created: instant('2027-01-01 AoE'), at: instant('2027-01-01 AoE') }]);
    assert.ok(data.includes('SUMMARY:A\\,B\\n')); assert.ok(data.split('\r\n').every(line => Buffer.byteLength(line) <= 75));
  }
};
