import assert from 'node:assert/strict';
import { markdown } from './markdown.mjs';
import { locked, readState, writeState } from './state.mjs';

function parse(text, file) {
  const rows = [];
  let fence = '';
  for (const line of text.split(/\r?\n/)) {
    const mark = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) { if (mark && mark[1].startsWith(fence) && !mark[2].trim()) fence = ''; continue; }
    if (mark) { fence = mark[1]; continue; }
    const m = /^\s*- \[card:([a-z0-9-]{1,48})\]\s+(.+?)\s+::\s+(.+?)\s*$/i.exec(line);
    if (m) rows.push({ id: m[1], question: m[2], answer: m[3], file });
  }
  return rows;
}
function schedule(previous, grade, day) {
  const reps = grade === 'good' ? (previous?.reps || 0) + 1 : 0;
  const ease = Math.max(1.3, (previous?.ease || 2.5) + (reps ? 0.05 : -0.2));
  const interval = reps < 2 ? 1 : reps === 2 ? 6 : Math.min(36500, Math.round(previous.interval * ease));
  return { grade, day, reps, ease, interval, due: new Date(Date.parse(day) + interval * 86400000).toISOString().slice(0, 10) };
}
async function reviews(ctx) {
  const rows = await readState(ctx, '@data/reviews.json', []);
  if (!Array.isArray(rows) || rows.some(r => typeof r?.id !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(r.due)
    || !Number.isSafeInteger(r.reps) || !Number.isFinite(r.ease) || !Number.isSafeInteger(r.interval))) throw new Error('Dữ liệu không hợp lệ');
  return rows;
}
async function deck(ctx) {
  const rows = [];
  const partial = await markdown(ctx, 'notes', (file, text) => rows.push(...parse(text, file)));
  const ids = new Set(), duplicates = new Set();
  for (const r of rows) { if (ids.has(r.id)) duplicates.add(r.id); ids.add(r.id); }
  const history = await reviews(ctx);
  const last = new Map(history.map(r => [r.id, r]));
  const due = rows.filter(r => !duplicates.has(r.id) && (!last.has(r.id) || last.get(r.id).due <= ctx.today()));
  return { rows: due.slice(0, 300), duplicates: [...duplicates].slice(0, 300), partial: partial || due.length > 300 || duplicates.size > 300 };
}
function grade(ctx, id, answer) {
  if (!['again', 'good'].includes(answer)) throw new Error('Điểm không hợp lệ');
  return locked(ctx, async () => {
    const { rows } = await deck(ctx);
    if (!rows.some(r => r.id === id)) throw new Error('Thẻ chưa đến hạn hoặc trùng mã');
    const history = await reviews(ctx);
    const review = { id, ...schedule(history.findLast(r => r.id === id), answer, ctx.today()) };
    await writeState(ctx, '@data/reviews.json', [...history, review]); return review;
  });
}
export default {
  routes: { 'GET /due': (_, ctx) => deck(ctx), 'POST /grade': (r, ctx) => grade(ctx, r.body.id, r.body.grade) },
  commands: { due: (_, ctx) => deck(ctx), grade: ([id, g], ctx) => grade(ctx, id, g) },
  test() {
    assert.equal(parse('- [card:x] Hi :: Chào\n~~~\n- [card:y] No :: No\n~~~', 'a').length, 1);
    const first = schedule(null, 'good', '2028-02-28');
    assert.equal(first.due, '2028-02-29'); assert.equal(schedule(first, 'good', first.due).interval, 6);
    assert.equal(schedule(first, 'again', first.due).reps, 0);
  }
};
