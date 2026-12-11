import assert from 'node:assert/strict';
import { markdown } from './markdown.mjs';
import { locked, readState } from './state.mjs';

const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });
function words(text) {
  let fence = '', count = 0;
  for (const line of text.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '').split(/\r?\n/)) {
    const mark = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) { if (mark && mark[1].startsWith(fence) && !mark[2].trim()) fence = ''; continue; }
    if (mark) { fence = mark[1]; continue; }
    const prose = line.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/`[^`]*`/g, '');
    for (const s of segmenter.segment(prose)) if (s.isWordLike) count++;
  }
  return count;
}
const state = ctx => readState(ctx, '@data/writing.json', { goal: 0, history: [] });
async function stats(ctx) {
  return locked(ctx, async () => {
    const rows = [];
    const partial = await markdown(ctx, 'blog/_drafts', (file, text) => rows.push({ file, words: words(text) }));
    const total = rows.reduce((n, r) => n + r.words, 0), day = ctx.today();
    const data = await state(ctx);
    const last = data.history.at(-1);
    if (!partial && (last?.day !== day || last.total !== total)) {
      if (last?.day === day) last.total = total;
      else data.history.push({ day, total });
      await ctx.writeJson('@data/writing.json', data);
    }
    const daily = [...new Map(data.history.map(r => [r.day, r])).values()];
    return { rows, partial, total, goal: data.goal, history: daily.slice(-30) };
  });
}
function setGoal(ctx, raw) {
  const goal = Number(raw);
  if (raw == null || raw === '' || !Number.isSafeInteger(goal) || goal < 0 || goal > 1e8) throw new Error('Mục tiêu không hợp lệ');
  return locked(ctx, async () => { const data = await state(ctx); await ctx.writeJson('@data/writing.json', { ...data, goal }); return { goal }; });
}
export default {
  routes: { 'GET /stats': (_, ctx) => stats(ctx), 'POST /goal': (r, ctx) => setGoal(ctx, r.body.goal) },
  commands: { stats: (_, ctx) => stats(ctx), goal: ([n], ctx) => setGoal(ctx, n) },
  test() {
    assert.equal(words('---\ntitle: hi\n---\n# Hai từ\n```js\nlet x = 3\n```\n[hello](ignore)'), 3);
    assert.equal(words('今日は晴れです') > 1, true); assert.equal(words(''), 0);
    assert.throws(() => setGoal({}, '-1'));
  }
};
