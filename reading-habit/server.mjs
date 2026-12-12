import assert from 'node:assert/strict';
import { library } from './library.mjs';
const DAY = 86400000;
function report(papers, today) {
  const years = Object.create(null), states = {}, dates = new Map();
  for (const p of papers) {
    const year = /^\d{4}$/.test(String(p.year)) ? String(p.year) : '—', status = ['reading', 'done', 'todo'].includes(p.status) ? p.status : 'todo';
    years[year] = (years[year] || 0) + 1; states[status] = (states[status] || 0) + 1;
    const day = String(p.last_read || '').slice(0, 10);
    if (/^\d{4}-\d\d-\d\d$/.test(day) && day <= today) dates.set(day, (dates.get(day) || 0) + 1);
  }
  const dayAgo = n => new Date(Date.parse(today) - n * DAY).toISOString().slice(0, 10);
  let streak = 0, offset = dates.has(today) ? 0 : 1;
  while (dates.has(dayAgo(offset++))) streak++;
  const days = Array.from({ length: 35 }, (_, i) => { const day = dayAgo(34 - i); return { day, count: dates.get(day) || 0 }; });
  const next = papers.filter(p => p.status !== 'done').sort((a, b) =>
    Number(b.status === 'reading') - Number(a.status === 'reading') || Number(!!b.star) - Number(!!a.star) || a.slug.localeCompare(b.slug)
  ).slice(0, 5).map(({ title, slug }) => ({ title, slug }));
  return { years, states, streak, days, next };
}
async function load(ctx) { return report(await library(ctx), ctx.today()); }
export default {
  routes: { 'GET /habit': (_, ctx) => load(ctx) },
  commands: { stats: (_, ctx) => load(ctx), next: async (_, ctx) => (await load(ctx)).next },
  test() {
    const r = report([{ slug: 'a', status: 'done', year: 2024, last_read: '2028-02-29' }, { slug: 'b', status: 'reading', last_read: '2028-02-28' }], '2028-03-01');
    assert.equal(r.streak, 2); assert.equal(r.days.at(-2).count, 1); assert.equal(r.next[0].slug, 'b'); assert.equal(r.years['2024'], 1);
  }
};
