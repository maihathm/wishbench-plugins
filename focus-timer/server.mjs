import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { locked, readState, writeState } from './state.mjs';
const file = '@data/sessions.json';
function report(log, now) {
  const monday = new Date(now);
  monday.setUTCHours(0, 0, 0, 0); monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  const sessions = log.map(r => {
    const until = r.start + r.minutes * 60000;
    const end = Math.min(r.stopped ?? until, until);
    return { ...r, until, end, active: r.stopped == null && now < until };
  });
  // Attribute only the timed portion that actually falls in the current UTC week.
  const total = sessions.reduce((n, r) => n + Math.max(0, Math.min(r.end, now) - Math.max(+monday, r.start)), 0);
  return { active: sessions.findLast(r => r.active) || null, minutes: Math.floor(total / 60000), sessions: sessions.slice(-20).reverse() };
}
async function sessions(ctx) {
  const rows = await readState(ctx, file, []);
  if (!Array.isArray(rows) || rows.some(r => !r || typeof r.id !== 'string' || !Number.isSafeInteger(r.start)
    || !Number.isInteger(r.minutes) || r.minutes < 1 || r.minutes > 180 || typeof r.title !== 'string'
    || (r.stopped != null && (!Number.isSafeInteger(r.stopped) || r.stopped < r.start)))) throw new Error('Dữ liệu không hợp lệ');
  return rows;
}
const load = async ctx => report(await sessions(ctx), Date.now());
async function change(ctx, op, value, title) {
  return locked(ctx, async () => {
    const rows = await sessions(ctx), now = Date.now(), { active } = report(rows, now);
    if (op === 'start') {
      if (active) throw new Error('Đang có phiên tập trung');
      const minutes = Number(value);
      if (!['number', 'string'].includes(typeof value) || !Number.isInteger(minutes) || minutes < 1 || minutes > 180) throw new Error('Chọn từ 1 đến 180 phút');
      rows.push({ id: randomUUID(), start: now, minutes, title: String(title || '').trim().slice(0, 160) });
    } else {
      if (!active || active.id !== value) throw new Error('Phiên này đã kết thúc');
      rows.find(r => r.id === active.id).stopped = now;
    }
    await writeState(ctx, file, rows); return report(rows, now);
  });
}
export default {
  routes: { 'GET /timer': (_, ctx) => load(ctx), 'POST /start': (r, ctx) => change(ctx, 'start', r.body.minutes, r.body.title), 'POST /stop': (r, ctx) => change(ctx, 'stop', r.body.id) },
  commands: { status: (_, ctx) => load(ctx), start: ([n = 25, ...label], ctx) => change(ctx, 'start', n, label.join(' ')), stop: ([id], ctx) => change(ctx, 'stop', id) },
  test() {
    const start = Date.parse('2026-12-06T23:55Z'), row = { start, minutes: 25 };
    assert.equal(report([row], start + 10 * 60000).minutes, 5);
    assert.equal(report([row], start + 30 * 60000).active, null);
    assert.equal(report([{ ...row, stopped: start + 6 * 60000 }], start + 30 * 60000).minutes, 1);
  }
};
