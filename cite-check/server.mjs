import assert from 'node:assert/strict';
import { markdown } from './markdown.mjs';
import { library } from './library.mjs';
function ids(line) {
  const out = new Set();
  for (const m of line.matchAll(/(?:arxiv\s*:\s*|arxiv\.org\/(?:abs|pdf)\/)(\d{4}\.\d{4,5}|[a-z-]+\/\d{7})(?:v\d+)?/gi)) out.add('arxiv:' + m[1].toLowerCase());
  for (const m of line.matchAll(/\b10\.\d{4,9}\/[-._;()/:A-Z0-9]+/gi)) {
    let doi = m[0].toLowerCase().replace(/[.,;:]+$/, '');
    const extra = (doi.match(/\)/g) || []).length - (doi.match(/\(/g) || []).length;
    let end = doi.length;
    while (doi.length - end < extra && doi[end - 1] === ')') end--;
    doi = doi.slice(0, end);
    out.add('doi:' + doi);
  }
  for (const m of line.matchAll(/(?<![\w.])@([a-z][\w:-]*|\d{4}-[\w-]+)/gi)) out.add('@' + m[1].toLowerCase());
  return [...out];
}
const hasRead = p => p.status === 'done' || p.status === 'reading' || Boolean(p.last_read);

function index(papers) {
  const entries = new Map();
  for (const p of papers) {
    const keys = ids([p.url, p.doi, p.arxiv ? 'arXiv:' + p.arxiv : '', p.arxiv_id ? 'arXiv:' + p.arxiv_id : ''].filter(Boolean).join(' '));
    for (const key of [...keys, '@' + p.slug.toLowerCase(), ...(p.citekey ? ['@' + String(p.citekey).toLowerCase()] : [])]) {
      if (!entries.has(key) || hasRead(p)) entries.set(key, p);
    }
  }
  return entries;
}
async function scan(ctx) {
  const catalog = index(await library(ctx)), rows = [];
  let partial = false;
  for (const root of ['notes', 'blog/_drafts']) {
    const skipped = await markdown(ctx, root, (file, text) => {
      let fence = '';
      for (const [i, line] of text.split(/\r?\n/).entries()) {
        const m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
        if (fence) { if (m && m[1].startsWith(fence) && !m[2].trim()) fence = ''; continue; }
        if (m) { fence = m[1]; continue; }
        for (const id of ids(line.replace(/`[^`]*`/g, ''))) {
          const p = catalog.get(id);
          if (p && hasRead(p)) continue;
          if (rows.length < 300) rows.push({ id, file, line: i + 1, kind: p ? 'unread' : 'missing' });
          else partial = true;
        }
      }
    });
    partial ||= skipped;
  }
  return { rows, partial };
}
export default {
  routes: { 'GET /scan': (_, ctx) => scan(ctx) }, commands: { scan: (_, ctx) => scan(ctx) },
  test() {
    assert.deepEqual(ids('a@lab.org [@smith] arXiv:2312.00752v3 (10.1234/A(B)).'), ['arxiv:2312.00752', 'doi:10.1234/a(b)', '@smith']);
    assert.equal(index([{ slug: 'x', url: 'https://arxiv.org/abs/2312.00752', status: 'done' }]).get('arxiv:2312.00752').slug, 'x');
  }
};
