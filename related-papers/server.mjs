import assert from 'node:assert/strict';
import { scan } from './scan.mjs';
import { library } from './library.mjs';
const stop = new Set('this that with from using paper study model results their these which about have into more than also'.split(' '));
const names = xs => new Set((Array.isArray(xs) ? xs : typeof xs === 'string' ? [xs] : []).map(x => String(x).trim().toLowerCase()).filter(Boolean));
const terms = s => new Set((s.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || []).filter(t => !stop.has(t)));
function common(a, b) {
  const [smaller, larger] = a.size <= b.size ? [a, b] : [b, a];
  return [...smaller].filter(x => larger.has(x)).sort();
}
function rank(papers, slug) {
  const a = papers.find(p => p.slug === slug);
  if (!a) throw new Error('Không tìm thấy bài');
  const baseTags = names(a.tags), baseAuthors = names(a.authors);
  return papers.filter(b => b !== a).map(b => {
    const tags = common(baseTags, names(b.tags)), authors = common(baseAuthors, names(b.authors));
    const words = common(a.terms, b.terms).slice(0, 5);
    return { slug: b.slug, title: b.title, tags, authors, words, score: tags.length * 4 + authors.length * 3 + words.length };
  }).filter(r => r.score).sort((a, b) => b.score - a.score || a.slug.localeCompare(b.slug)).slice(0, 10);
}
async function papers(ctx) {
  const files = scan(ctx);
  const rows = await library(ctx, files);
  for (const p of rows) {
    const dir = 'papers/' + p.slug;
    let note = '';
    try { note = await files.read(dir + '/notes.md', 65536); }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
    p.terms = terms([p.abstract, p.summary, note].filter(Boolean).join(' '));
  }
  return rows;
}
const options = async ctx => (await library(ctx)).map(({ slug, title }) => ({ slug, title }));
export default {
  routes: { 'GET /papers': (_, ctx) => options(ctx), 'GET /related': async (r, ctx) => rank(await papers(ctx), r.query.slug) },
  commands: { papers: (_, ctx) => options(ctx), related: async ([slug], ctx) => rank(await papers(ctx), slug) },
  test() {
    const base = { slug: 'a', tags: ['SSM'], authors: 'Gu', terms: terms('this selective recurrence') };
    const hits = rank([base, { ...base, slug: 'b', tags: ['ssm'], authors: ['Gu'] }, { slug: 'c', terms: terms('different') }], 'a');
    assert.equal(hits.length, 1); assert.deepEqual(hits[0].words, ['recurrence', 'selective']); assert.equal(hits[0].score, 9);
  }
};
