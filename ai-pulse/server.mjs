// Điểm tin & Xu hướng AI (ai-pulse):
// Gom paper nổi bật (Hugging Face Trending Papers, Papers With Code),
// mã nguồn mở tăng mạnh (Trendshift, GitHub Trending),
// và tin nóng / đột phá AI theo ngày/tuần/tháng (Hacker News AI, OpenAI, DeepMind,
// Hugging Face Blog, Simon Willison, TechCrunch AI, The Verge AI, Ars Technica AI, + RSS tùy chọn).
// Hỗ trợ tạo prompt tóm tắt tổng hợp hoặc tóm tắt từng mục để giao thẳng cho agent trên Hub.
// Dữ liệu riêng: @data/config.json, @data/items.json, @data/last.json.
import { formatInboxMarkdown, buildSummaryPrompt } from './digest.mjs';
export { formatInboxMarkdown, buildSummaryPrompt } from './digest.mjs';
import { parseHfPapers, parsePwcPapers, parseTrendshift, parseGithubTrending, parseHnAlgolia, parseFeed } from './feeds.mjs';
export * from './feeds.mjs';
import crypto from 'node:crypto';
import manifest from './plugin.json' with { type: 'json' };
import { locked, readState } from './state.mjs';
import { saveInbox } from './inbox.mjs';

export const BUILTIN_SOURCES = [
  { id: 'hf-papers', name: 'Hugging Face Trending Papers', category: 'papers', kind: 'hf-papers', url: 'https://huggingface.co/papers/trending', enabled: true },
  { id: 'pwc', name: 'Papers With Code', category: 'papers', kind: 'pwc', url: 'https://paperswithcode.co/', enabled: true },
  { id: 'trendshift', name: 'Trendshift.io', category: 'repos', kind: 'trendshift', url: 'https://trendshift.io/', enabled: true },
  { id: 'github-trending', name: 'GitHub Trending', category: 'repos', kind: 'github-trending', url: 'https://github.com/trending', enabled: true },
  { id: 'hn-ai', name: 'Hacker News AI', category: 'news', kind: 'hn-ai', url: 'https://news.ycombinator.com/', enabled: true },
  { id: 'openai-news', name: 'OpenAI News', category: 'news', kind: 'feed', url: 'https://openai.com/news/rss.xml', enabled: true },
  { id: 'deepmind-blog', name: 'Google DeepMind Blog', category: 'news', kind: 'feed', url: 'https://deepmind.google/blog/rss.xml', enabled: true },
  { id: 'hf-blog', name: 'Hugging Face Blog', category: 'news', kind: 'feed', url: 'https://huggingface.co/blog/feed.xml', enabled: true },
  { id: 'simon-willison', name: 'Simon Willison (LLM & Claude)', category: 'news', kind: 'feed', url: 'https://simonwillison.net/atom/everything/', enabled: true },
  { id: 'techcrunch-ai', name: 'TechCrunch AI', category: 'news', kind: 'feed', url: 'https://techcrunch.com/category/artificial-intelligence/feed/', enabled: true },
  { id: 'verge-ai', name: 'The Verge AI', category: 'news', kind: 'feed', url: 'https://www.theverge.com/rss/ai-artificial-intelligence/index.xml', enabled: true },
  { id: 'ars-ai', name: 'Ars Technica AI', category: 'news', kind: 'feed', url: 'https://arstechnica.com/tag/artificial-intelligence/feed/', enabled: true },
];

const DEFAULT_KEYWORDS = [
  'Claude', 'Anthropic', 'OpenAI', 'Gemini', 'DeepSeek',
  'Tesla', 'FSD', 'agent', 'reasoning', 'multimodal',
  'world model', 'robotics', 'open source', 'benchmark',
  'SOTA', 'release', 'v15', 'LLM',
];

const MAX_ITEMS = 800;
const MAX_FETCH_BYTES = 1_200_000;
const WINDOW_DAYS = { day: 1, week: 7, month: 30 };



// ---- Kiểm tra URL công khai an toàn (chặn localhost / IP nội bộ) ----
export function isSafePublicUrl(raw) {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch { return { ok: false, reason: 'URL không hợp lệ' }; }
  if (u.protocol !== 'https:' || u.port || u.username || u.password || !manifest.hosts.includes(u.hostname)) {
    return { ok: false, reason: 'Nguồn phải dùng HTTPS trên máy chủ đã duyệt' };
  }
  return { ok: true, url: u.toString() };
}

// ---- Chấm điểm, lọc khung thời gian, chống trùng, xuất Markdown & tạo prompt tóm tắt cho agent ----
export function scoreItem(item, keywords, fold) {
  const t = fold(item.title);
  const s = fold(`${item.summary || ''} ${item.author || ''} ${item.sourceName || ''}`);
  let n = 0;
  const hit = [];
  for (const k of keywords || []) {
    const kw = String(k || '').trim();
    if (!kw) continue;
    const f = fold(kw);
    if (!f) continue;
    if (t.includes(f)) { n += 3; hit.push(kw); }
    else if (s.includes(f)) { n += 1; hit.push(kw); }
  }
  const mv = Number(item.metricValue || 0);
  if (mv > 0) n += Math.min(6, Math.round(Math.log10(mv + 1) * 2));
  if (item.arxivId) n += 2;
  if (item.githubUrl) n += 1;
  return { score: n, hit };
}

export function inWindow(isoDate, windowName, nowMs = Date.now()) {
  const days = WINDOW_DAYS[windowName];
  if (!days) return true;
  const t = Date.parse(isoDate || '');
  if (Number.isNaN(t)) return true;
  return (nowMs - t) <= days * 86_400_000;
}

function canonicalUrl(raw) {
  try { const u = new URL(raw); u.hash = ''; return u.href; } catch { return String(raw); }
}
export function makeItemId(item, fold) {
  const basis = item.arxivId
    ? `arxiv:${item.arxivId.toLowerCase()}`
    : item.category === 'repos' && item.githubUrl
      ? `repo:${item.githubUrl.toLowerCase().replace(/\/+$/, '')}`
      : item.url
        ? `url:${canonicalUrl(item.url)}`
        : `txt:${item.sourceId}|${fold((item.title || '').slice(0, 140))}`;
  return crypto.createHash('sha256').update(basis).digest('hex').slice(0, 12);
}

// ---- Tải mạng có giới hạn dung lượng & kiểm tra redirect an toàn ----
export async function fetchText(rawUrl, { timeoutMs = 7500, accept = '*/*', transport = fetch } = {}) {
  const signal = AbortSignal.timeout(timeoutMs);
  let url = rawUrl;
  for (let hop = 0; hop < 4; hop++) {
    const check = isSafePublicUrl(url);
    if (!check.ok) throw new Error(check.reason);
    const res = await transport(check.url, { signal, redirect: 'manual', headers: { accept, 'user-agent': 'Wishbench-AIPulse/0.4' } });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      await res.body?.cancel();
      const location = res.headers.get('location');
      if (!location) throw new Error('Chuyển hướng thiếu địa chỉ');
      url = new URL(location, check.url).href;
      continue;
    }
    if (!res.ok) { await res.body?.cancel(); throw new Error('HTTP ' + res.status); }
    const chunks = [];
    let bytes = 0;
    for await (const chunk of res.body || []) {
      bytes += chunk.byteLength;
      if (bytes > MAX_FETCH_BYTES) throw new Error('Nguồn vượt giới hạn dung lượng');
      chunks.push(chunk);
    }
    return { text: Buffer.concat(chunks).toString('utf8'), contentType: res.headers.get('content-type') || '', finalUrl: check.url };
  }
  throw new Error('Quá nhiều lần chuyển hướng');
}

// ---- Quét từng loại nguồn ----
async function fetchOneSource(src, windowName) {
  if (src.kind === 'hf-papers') {
    const { text } = await fetchText('https://huggingface.co/api/daily_papers?sort=trending&limit=30', { accept: 'application/json' });
    return parseHfPapers(JSON.parse(text));
  }
  if (src.kind === 'pwc') {
    try {
      const { text, contentType } = await fetchText('https://paperswithcode.co/api/v1/papers/?items_per_page=25', { accept: 'application/json' });
      const list = parsePwcPapers(text, contentType.includes('json') || text.trim().startsWith('{'));
      if (list.length) return list;
    } catch { /* fallback sang HTML trang chủ paperswithcode.co */ }
    const { text } = await fetchText('https://paperswithcode.co/', { accept: 'text/html' });
    return parsePwcPapers(text, false);
  }
  if (src.kind === 'trendshift') {
    const { text } = await fetchText('https://trendshift.io/', { accept: 'text/html,application/json' });
    const list = parseTrendshift(text);
    if (!list.length) throw new Error('Không tách được danh sách repo từ Trendshift (trang có thể render hoàn toàn phía client)');
    return list;
  }
  if (src.kind === 'github-trending') {
    const since = windowName === 'day' ? 'daily' : windowName === 'month' ? 'monthly' : 'weekly';
    const { text } = await fetchText(`https://github.com/trending?since=${since}`, { accept: 'text/html' });
    return parseGithubTrending(text, since);
  }
  if (src.kind === 'hn-ai') {
    const days = WINDOW_DAYS[windowName] || 7;
    const sinceSec = Math.floor((Date.now() - days * 86_400_000) / 1000);
    const minPts = days <= 1 ? 60 : days <= 7 ? 120 : 220;
    const url = `https://hn.algolia.com/api/v1/search?tags=story&numericFilters=created_at_i>${sinceSec},points>${minPts}&hitsPerPage=60`;
    const { text } = await fetchText(url, { accept: 'application/json' });
    return parseHnAlgolia(JSON.parse(text), { filterAi: true });
  }
  const { text } = await fetchText(src.url);
  return parseFeed(text, src);
}

// ---- Lưu trữ @data/ ----
async function getConfig(ctx) {
  const saved = await readState(ctx, '@data/config.json', {});
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)
    || (saved.sources !== undefined && !Array.isArray(saved.sources))
    || (saved.keywords !== undefined && !Array.isArray(saved.keywords))) throw new Error('Cấu hình nguồn không hợp lệ');
  const overrides = new Map((Array.isArray(saved.sources) ? saved.sources : []).map((s) => [s.id, s]));
  const mergedBuiltins = BUILTIN_SOURCES.map((b) => {
    const o = overrides.get(b.id);
    return o ? { ...b, enabled: o.enabled !== false, lastAt: o.lastAt || null, lastError: o.lastError || '', lastCount: o.lastCount ?? null } : { ...b, lastAt: null, lastError: '', lastCount: null };
  });
  const builtinIds = new Set(BUILTIN_SOURCES.map((b) => b.id));
  const custom = (Array.isArray(saved.sources) ? saved.sources : []).filter((s) => !builtinIds.has(s.id));
  return {
    keywords: Array.isArray(saved.keywords) ? saved.keywords : DEFAULT_KEYWORDS,
    sources: [...mergedBuiltins, ...custom],
    defaultWindow: ['day', 'week', 'month'].includes(saved.defaultWindow) ? saved.defaultWindow : 'week',
  };
}

async function getItems(ctx) {
  const list = await readState(ctx, '@data/items.json', []);
  if (!Array.isArray(list)) throw new Error('Kho tin không hợp lệ');
  return list;
}

function filterItems(all, { state = 'new', cat = 'all', source = '', windowName = 'week', sort = 'score', q = '' }, fold) {
  const inTime = all.filter((x) => inWindow(x.published, windowName));
  const qf = fold(q || '').trim();
  let list = inTime.filter((x) => state === 'all' || x.state === state);
  if (cat !== 'all') list = list.filter((x) => x.category === cat);
  if (source) list = list.filter((x) => x.sourceId === source);
  if (qf) {
    list = list.filter((x) => fold(`${x.title} ${x.summary} ${x.author} ${x.sourceName} ${x.arxivId || ''}`).includes(qf));
  }
  list.sort((a, b) => (sort === 'newest'
    ? b.published.localeCompare(a.published) || (b.score - a.score)
    : (b.score - a.score) || (b.metricValue - a.metricValue) || b.published.localeCompare(a.published)));
  return { inTime, list };
}

async function fetchSources(ctx, { windowName = 'week', sourceId = '' } = {}) {
  const cfg = await getConfig(ctx);
  const w = ['day', 'week', 'month'].includes(windowName) ? windowName : cfg.defaultWindow;
  const targets = cfg.sources.filter((s) => (sourceId ? s.id === sourceId : s.enabled !== false));
  if (!targets.length) throw Object.assign(new Error('Không có nguồn nào đang bật.'), { status: 400 });

  const results = await Promise.allSettled(targets.map((s) => fetchOneSource(s, w)));
  return locked(ctx, () => mergeScan(ctx, targets, results, w));
}

async function mergeScan(ctx, targets, results, w) {
  const cfg = await getConfig(ctx);
  const now = new Date().toISOString();
  const incoming = [];
  const errors = [];
  const perSource = [];

  for (let i = 0; i < targets.length; i++) {
    const src = cfg.sources.find(s => s.id === targets[i].id);
    if (!src) continue;
    const r = results[i];
    if (r.status === 'fulfilled') {
      src.lastAt = now;
      src.lastError = '';
      src.lastCount = r.value.length;
      perSource.push({ id: src.id, name: src.name, ok: true, count: r.value.length });
      for (const raw of r.value) {
        const sc = scoreItem(raw, cfg.keywords, ctx.fold);
        incoming.push({
          id: makeItemId(raw, ctx.fold),
          ...raw,
          ...sc,
          found: now,
          state: 'new',
        });
      }
    } else {
      const msg = String(r.reason?.message || r.reason || 'Lỗi tải nguồn').slice(0, 180);
      src.lastAt = now;
      src.lastError = msg;
      errors.push(`${src.name}: ${msg}`);
      perSource.push({ id: src.id, name: src.name, ok: false, error: msg });
    }
  }

  const old = await getItems(ctx);
  // Keep pre-0.4 IDs and their inbox filenames when the same URL returns.
  const byId = new Map(old.map(x => [makeItemId(x, ctx.fold), x]));
  const used = new Set(old.map(x => x.id));
  let added = 0;
  const fresh = [];
  for (const it of incoming) {
    const ex = byId.get(it.id);
    if (!ex) {
      byId.set(it.id, it);
      while (used.has(it.id)) it.id = crypto.createHash('sha256').update('collision:' + it.id).digest('hex').slice(0, 12);
      used.add(it.id);
      fresh.push(it);
      added++;
    } else {
      if ((it.metricValue || 0) > (ex.metricValue || 0)) {
        ex.metricValue = it.metricValue;
        ex.metricLabel = it.metricLabel || ex.metricLabel;
        const sc = scoreItem(ex, cfg.keywords, ctx.fold);
        ex.score = sc.score;
        ex.hit = sc.hit;
      }
      if (!ex.summary && it.summary) ex.summary = it.summary;
      if (!ex.arxivId && it.arxivId) ex.arxivId = it.arxivId;
      if (!ex.githubUrl && it.githubUrl) ex.githubUrl = it.githubUrl;
    }
  }

  const sorted = [...fresh, ...old]
    .sort((a, b) => b.published.localeCompare(a.published) || (b.score - a.score));
  const merged = sorted.filter((item, index) => index < MAX_ITEMS || item.state !== 'new');

  await ctx.writeJson('@data/items.json', merged);
  await ctx.writeJson('@data/config.json', cfg);
  const summary = { at: now, window: w, added, checked: perSource.length, okCount: perSource.length - errors.length, errors, perSource };
  await ctx.writeJson('@data/last.json', summary);
  if (added) ctx.log(`AI Pulse: quét ${targets.length} nguồn (${w}), thêm ${added} mục mới`);
  return summary;
}

async function setState(ctx, id, state) {
  const list = await getItems(ctx);
  const it = list.find((x) => x.id === id);
  if (!it) throw Object.assign(new Error('Không có mục này'), { status: 404 });
  it.state = state;
  if (state === 'saved') {
    const file = await saveInbox(ctx, it.id, formatInboxMarkdown(it, ctx.today()));
    it.inbox = file;
    ctx.log(`AI Pulse: lưu ${it.id} vào ${file}`);
  }
  await ctx.writeJson('@data/items.json', list);
  return it;
}

function parseTopArgs(args) {
  let limit = 15, cat = 'all', windowName = 'week';
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--cat' && args[i + 1]) cat = args[++i];
    else if (a === '--window' && args[i + 1]) windowName = args[++i];
    else if (/^\d+$/.test(a)) limit = Math.min(Number(a), 50);
  }
  return { limit, cat, windowName };
}

async function updateConfig(req, ctx) {
  const b = req.body || {};
  const cfg = await getConfig(ctx);
  if (Array.isArray(b.keywords)) {
    cfg.keywords = b.keywords.map(String).map((s) => s.trim()).filter(Boolean).slice(0, 40);
  }
  if (['day', 'week', 'month'].includes(b.defaultWindow)) cfg.defaultWindow = b.defaultWindow;
  const list = await getItems(ctx);
  await ctx.writeJson('@data/config.json', cfg);
  for (const it of list) {
    const sc = scoreItem(it, cfg.keywords, ctx.fold);
    it.score = sc.score;
    it.hit = sc.hit;
  }
  await ctx.writeJson('@data/items.json', list);
  return cfg;
}

const plugin = {
  routes: {
    'GET /items': async (req, ctx) => {
      const state = req.query.state || 'new';
      const cat = req.query.cat || 'all';
      const source = String(req.query.source || '').trim();
      const windowName = req.query.window || 'week';
      const sort = req.query.sort === 'newest' ? 'newest' : 'score';
      const q = String(req.query.q || '');

      const all = await getItems(ctx);
      const { list: pool } = filterItems(all, { state: 'all', source, windowName, sort, q }, ctx.fold);
      const list = pool.filter(x => (state === 'all' || x.state === state) && (cat === 'all' || x.category === cat));
      const counts = { all: 0, papers: 0, repos: 0, news: 0, saved: 0, dismissed: 0, new: 0 };
      for (const x of pool) {
        if (cat === 'all' || cat === x.category) counts[x.state]++;

        if (state === 'all' || x.state === state) {
          counts.all++;
          if (x.category in counts) counts[x.category]++;
        }
      }

      return {
        items: list.slice(0, 120),
        counts,
        config: await getConfig(ctx),
        last: await readState(ctx, '@data/last.json', null),
      };
    },

    'POST /summary-prompt': async (req, ctx) => {
      const b = req.body || {};
      const all = await getItems(ctx);
      const saveNote = Boolean(b.saveNote);
      if (b.itemId) {
        const item = all.find((x) => x.id === String(b.itemId));
        if (!item) throw Object.assign(new Error('Không tìm thấy mục này'), { status: 404 });
        return buildSummaryPrompt({ item, saveNote, lang: b.lang, today: ctx.today() });
      }
      const windowName = b.window || 'week';
      const cat = b.cat || 'all';
      const state = b.state || 'new';
      const source = String(b.source || '').trim();
      const q = String(b.q || '').trim();
      const sort = b.sort === 'newest' ? 'newest' : 'score';
      const { list } = filterItems(all, { state, cat, source, windowName, sort, q }, ctx.fold);
      if (!list.length) throw Object.assign(new Error('Không có mục nào trong bộ lọc hiện tại để tóm tắt. Hãy bấm "Cập nhật ngay" trước.'), { status: 400 });
      return buildSummaryPrompt({ items: list, windowName, cat, query: q, saveNote, lang: b.lang, today: ctx.today() });
    },

    'POST /fetch': async (req, ctx) => fetchSources(ctx, {
      windowName: req.body?.window || 'week',
      sourceId: req.body?.sourceId || '',
    }),

    'POST /sources/toggle': async (req, ctx) => {
      const id = String(req.body?.id || '').trim();
      const cfg = await getConfig(ctx);
      const s = cfg.sources.find((x) => x.id === id);
      if (!s) throw Object.assign(new Error('Không có nguồn này'), { status: 404 });
      s.enabled = req.body?.enabled !== undefined ? Boolean(req.body.enabled) : !s.enabled;
      await ctx.writeJson('@data/config.json', cfg);
      return cfg;
    },

    'POST /sources': async (req, ctx) => {
      const b = req.body || {};
      const name = String(b.name || '').trim().slice(0, 100);
      const url = String(b.url || '').trim();
      const category = ['papers', 'repos', 'news'].includes(b.category) ? b.category : 'news';
      if (!name || !url) throw Object.assign(new Error('Cần nhập tên nguồn và link RSS/Atom/JSON'), { status: 400 });
      const safe = isSafePublicUrl(url);
      if (!safe.ok) throw Object.assign(new Error(safe.reason), { status: 400 });
      const cfg = await getConfig(ctx);
      if (cfg.sources.length >= 35) throw Object.assign(new Error('Tối đa 35 nguồn'), { status: 400 });
      const id = `rss-${crypto.createHash('sha256').update(safe.url).digest('hex').slice(0, 8)}`;
      cfg.sources = cfg.sources.filter((x) => x.id !== id);
      cfg.sources.push({ id, name, category, kind: 'feed', url: safe.url, enabled: true, custom: true, lastAt: null, lastError: '', lastCount: null });
      await ctx.writeJson('@data/config.json', cfg);
      return cfg;
    },

    'POST /sources/:id/delete': async (req, ctx) => {
      const builtinIds = new Set(BUILTIN_SOURCES.map((b) => b.id));
      if (builtinIds.has(req.params.id)) throw Object.assign(new Error('Nguồn mặc định chỉ tắt, không xóa'), { status: 400 });
      const cfg = await getConfig(ctx);
      cfg.sources = cfg.sources.filter((x) => x.id !== req.params.id);
      await ctx.writeJson('@data/config.json', cfg);
      return cfg;
    },

    'POST /config': updateConfig,

    'POST /items/:id/state': async (req, ctx) => {
      const st = req.body?.state;
      if (!['saved', 'dismissed', 'new'].includes(st)) throw new Error('Trạng thái không hợp lệ');
      return setState(ctx, req.params.id, st);
    },
  },

  commands: {
    fetch: {
      description: 'Quét các nguồn AI đang bật: fetch [day|week|month] [source-id]',
      run: async (args, ctx) => {
        const windowName = ['day', 'week', 'month'].includes(args[0]) ? args[0] : 'week';
        const sourceId = ['day', 'week', 'month'].includes(args[0]) ? (args[1] || '') : (args[0] || '');
        const r = await fetchSources(ctx, { windowName, sourceId });
        const errTxt = r.errors.length ? `\nNguồn lỗi (${r.errors.length}): ${r.errors.join('; ')}` : '';
        return `Đã quét ${r.okCount}/${r.checked} nguồn (${r.window}), thêm ${r.added} mục mới.${errTxt}`;
      },
    },
    top: {
      description: 'Xem mục nổi bật nhất: top [số lượng] [--cat papers|repos|news] [--window day|week|month|all]',
      run: async (args, ctx) => {
        const { limit, cat, windowName } = parseTopArgs(args);
        const list = (await getItems(ctx))
          .filter((x) => x.state === 'new' && inWindow(x.published, windowName))
          .filter((x) => cat === 'all' || x.category === cat)
          .sort((a, b) => (b.score - a.score) || (b.metricValue - a.metricValue) || b.published.localeCompare(a.published))
          .slice(0, limit);
        if (!list.length) return 'Chưa có mục mới trong khung thời gian này. Hãy chạy lệnh `fetch`.';
        return list.map((x) => `${x.id} [${x.score}|${x.category}] (${x.sourceName}) ${x.title}${x.metricLabel ? ` · ${x.metricLabel}` : ''}${x.arxivId ? ` · arXiv:${x.arxivId}` : ''}`).join('\n');
      },
    },
    digest: {
      description: 'Điểm tin nhanh chia 3 nhóm (Paper · Repo · Tin đột phá): digest [day|week|month]',
      run: async (args, ctx) => {
        const w = ['day', 'week', 'month'].includes(args[0]) ? args[0] : 'week';
        const items = (await getItems(ctx)).filter((x) => x.state !== 'dismissed' && inWindow(x.published, w));
        const pick = (cat, n) => items
          .filter((x) => x.category === cat)
          .sort((a, b) => (b.score - a.score) || (b.metricValue - a.metricValue))
          .slice(0, n)
          .map((x) => `- [${x.id}] ${x.title} (${x.sourceName}${x.metricLabel ? `, ${x.metricLabel}` : ''}) — ${x.url}`)
          .join('\n') || '- (chưa có)';
        const label = w === 'day' ? '24 giờ qua' : w === 'month' ? '30 ngày qua' : '7 ngày qua';
        return `## Điểm tin AI (${label})\n\n### Paper nổi bật\n${pick('papers', 6)}\n\n### Mã nguồn mở đang lên\n${pick('repos', 6)}\n\n### Tin nóng & Đột phá AI\n${pick('news', 8)}`;
      },
    },
    prompt: {
      description: 'Tạo prompt tóm tắt cho agent: prompt [day|week|month] [--save]',
      run: async (args, ctx) => {
        const w = ['day', 'week', 'month', 'all'].includes(args[0]) ? args[0] : 'week';
        const saveNote = args.includes('--save');
        const all = await getItems(ctx);
        const { list } = filterItems(all, { state: 'new', cat: 'all', windowName: w, sort: 'score' }, ctx.fold);
        if (!list.length) return 'Chưa có mục mới để tạo prompt tóm tắt.';
        return buildSummaryPrompt({ items: list, windowName: w, cat: 'all', saveNote, today: ctx.today() }).text;
      },
    },
    search: {
      description: 'Tìm trong kho tin AI: search <từ khóa>',
      run: async (args, ctx) => {
        const q = ctx.fold(args.join(' ')).trim();
        if (!q) return 'Cách dùng: search <từ khóa>';
        const hits = (await getItems(ctx))
          .filter((x) => ctx.fold(`${x.title} ${x.summary} ${x.sourceName} ${x.author} ${x.arxivId || ''}`).includes(q))
          .slice(0, 20);
        if (!hits.length) return 'Không tìm thấy mục phù hợp.';
        return hits.map((x) => `${x.id} [${x.category}|${x.score}] (${x.sourceName}) ${x.title}`).join('\n');
      },
    },
    save: {
      description: 'Lưu mục vào inbox/: save <id>',
      run: async (args, ctx) => {
        if (!args[0]) return 'Cách dùng: save <id>';
        const it = await setState(ctx, args[0], 'saved');
        return `Đã lưu ${it.inbox}`;
      },
    },
    sources: {
      description: 'Xem nguồn, bật/tắt hoặc thêm RSS: sources | sources toggle <id> | sources add "<tên>" <papers|repos|news> <url>',
      run: async (args, ctx) => {
        const cfg = await getConfig(ctx);
        if (args[0] === 'toggle' && args[1]) {
          const s = cfg.sources.find((x) => x.id === args[1]);
          if (!s) return `Không có nguồn ${args[1]}`;
          s.enabled = !s.enabled;
          await ctx.writeJson('@data/config.json', cfg);
          return `Nguồn ${s.id} (${s.name}): ${s.enabled ? 'ĐANG BẬT' : 'ĐÃ TẮT'}.`;
        }
        if (args[0] === 'add') {
          const name = String(args[1] || '').trim();
          const category = ['papers', 'repos', 'news'].includes(args[2]) ? args[2] : 'news';
          const url = String(args[3] || '').trim();
          if (!name || !url) return 'Cách dùng: sources add "<tên>" <papers|repos|news> <rss-url>';
          const safe = isSafePublicUrl(url);
          if (!safe.ok) throw new Error(safe.reason);
          const id = `rss-${crypto.createHash('sha256').update(safe.url).digest('hex').slice(0, 8)}`;
          if (cfg.sources.length >= 35 && !cfg.sources.some(x => x.id === id)) throw new Error('Tối đa 35 nguồn');
          cfg.sources = cfg.sources.filter((x) => x.id !== id);
          cfg.sources.push({ id, name, category, kind: 'feed', url: safe.url, enabled: true, custom: true, lastAt: null, lastError: '', lastCount: null });
          await ctx.writeJson('@data/config.json', cfg);
          return `Đã thêm nguồn [${id}] ${name} (${category}).`;
        }
        return cfg.sources.map((s) => `${s.enabled ? '[BẬT]' : '[TẮT]'} ${s.id} (${s.category}) · ${s.name}${s.lastError ? ` · lỗi: ${s.lastError}` : ''}`).join('\n');
      },
    },
    keywords: {
      description: 'Xem hoặc đặt từ khóa ưu tiên: keywords ["Claude" "FSD" …]',
      run: async (args, ctx) => {
        const cfg = args.length ? await updateConfig({ body: { keywords: args } }, ctx) : await getConfig(ctx);
        return `Từ khóa: ${cfg.keywords.join('; ')}`;
      },
    },
  },

  // Tự kiểm tra ngoại tuyến (không gọi mạng, không tạo file rác trong @data/)
  async test(ctx) {
    if (!isSafePublicUrl('https://huggingface.co/api/daily_papers').ok) throw new Error('Chặn nhầm URL hợp lệ');
    for (const bad of ['http://127.0.0.1:8787', 'http://localhost:8788', 'http://10.0.0.1/feed', 'http://[::1]/', 'file:///etc/passwd']) {
      if (isSafePublicUrl(bad).ok) throw new Error(`Không chặn được URL nội bộ: ${bad}`);
    }

    const [hf] = parseHfPapers([{
      paper: { id: '2612.01234', title: 'World Models for Autonomous Driving', summary: 'New benchmark with https://github.com/org/world-vla', publishedAt: '2026-12-08T00:00:00Z', authors: [{ name: 'Alice' }] },
      upvotes: 142, numComments: 18,
    }]);
    if (hf?.arxivId !== '2612.01234' || hf.metricValue !== 142 || !hf.githubUrl.includes('org/world-vla')) throw new Error('parseHfPapers sai');

    const [pwc] = parsePwcPapers({ results: [{ id: 'p1', title: 'Fast Reasoning Agents', abstract: 'Achieves SOTA.', arxiv_id: '2612.05555', url_abs: 'https://arxiv.org/abs/2612.05555', published: '2026-12-07', stars: 850 }] }, true);
    if (pwc?.arxivId !== '2612.05555' || pwc.metricValue !== 850) throw new Error('parsePwcPapers JSON sai');
    const [pwcHtml] = parsePwcPapers('<a href="/paper/fast-reasoning-agents">Fast Reasoning Agents with Code</a>', false);
    if (!pwcHtml || !pwcHtml.url.startsWith('https://paperswithcode.co/paper/')) throw new Error('parsePwcPapers HTML fallback sai');

    const tsHtml = '<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"repos":[{"full_name":"deepseek-ai/DeepSeek-V4","description":"Open reasoning LLM","language":"Python","stars":24500,"score":980}]}}}</script>';
    const [ts] = parseTrendshift(tsHtml);
    if (ts?.title !== 'deepseek-ai/DeepSeek-V4' || ts.metricValue !== 980) throw new Error('parseTrendshift __NEXT_DATA__ sai');

    const ghHtml = '<article class="Box-row"><h2><a href="/anthropics/claude-code">anthropics / claude-code</a></h2><p>Agentic coding tool for Claude.</p><span itemprop="programmingLanguage">TypeScript</span><a href="/anthropics/claude-code/stargazers">45,200</a><span>2,340 stars this week</span></article>';
    const [gh] = parseGithubTrending(ghHtml, 'weekly');
    if (gh?.title !== 'anthropics/claude-code' || gh.metricValue !== 2340) throw new Error('parseGithubTrending sai');

    const hn = parseHnAlgolia({
      hits: [
        { objectID: '1', title: 'Tesla FSD v15 unsupervised milestone in Austin', url: 'https://example.com/fsd-v15', points: 420, num_comments: 310, author: 'bob', created_at: '2026-12-08T10:00:00Z' },
        { objectID: '2', title: 'How to bake sourdough bread at home', url: 'https://example.com/bread', points: 300, num_comments: 90, author: 'chef', created_at: '2026-12-08T09:00:00Z' },
      ],
    });
    if (hn.length !== 1 || !hn[0].title.includes('FSD v15')) throw new Error('parseHnAlgolia lọc AI sai');

    const rss = '<rss><channel><item><title>Claude 4.5 preview announced</title><link>https://example.com/claude</link><description><![CDATA[Major leap in reasoning and agents.]]></description><pubDate>Tue, 09 Dec 2026 02:00:00 GMT</pubDate></item></channel></rss>';
    const [r1] = parseFeed(rss, { id: 'tc', name: 'TechCrunch AI', category: 'news' });
    if (r1?.summary !== 'Major leap in reasoning and agents.' || !r1.title.includes('Claude 4.5')) throw new Error('parseFeed RSS sai');

    if (makeItemId({ url: 'https://example.org/A' }, ctx.fold) === makeItemId({ url: 'https://example.org/a' }, ctx.fold)) throw new Error('URL case collision');
    const sc = scoreItem(hf, DEFAULT_KEYWORDS, ctx.fold);
    if (sc.score < 8) throw new Error(`scoreItem sai: ${sc.score}`);
    const nowMs = Date.parse('2026-12-09T12:00:00Z');
    if (!inWindow('2026-12-08T00:00:00Z', 'week', nowMs) || inWindow('2026-10-01T00:00:00Z', 'month', nowMs)) throw new Error('inWindow sai');
    const hfWithId = { ...hf, id: makeItemId(hf, ctx.fold), hit: sc.hit };
    const md = formatInboxMarkdown(hfWithId, '2026-12-09');
    if (!md.includes('source: ai-pulse') || !md.includes('mynas paper add 2612.01234 --pdf')) throw new Error('formatInboxMarkdown sai');

    // Kiểm tra tạo prompt tóm tắt bằng agent (tổng hợp + từng mục)
    const pAll = buildSummaryPrompt({ items: [hfWithId, hn[0]], windowName: 'week', cat: 'all', saveNote: true, today: '2026-12-09' });
    if (!pAll.title.includes('tuần này') || !pAll.text.includes('notes/ai-pulse-2026-12-09-week.md') || !pAll.text.includes('FSD v15')) throw new Error('buildSummaryPrompt tổng hợp sai');
    const pOne = buildSummaryPrompt({ item: hfWithId, saveNote: false, today: '2026-12-09' });
    if (!pOne.title.includes('World Models') || !pOne.text.includes('mynas paper add 2612.01234 --pdf')) throw new Error('buildSummaryPrompt đơn mục sai');

    return 'Đạt: URL an toàn, HF Trending, Papers With Code, Trendshift, GitHub Trending, HN AI, RSS/Atom, chấm điểm, xuất inbox và prompt tóm tắt agent.';
  },
};

// Both entry points use the same filesystem lock, including cold CLI processes.
for (const [key, route] of Object.entries(plugin.routes)) {
  if (key.startsWith('POST ') && !['POST /fetch', 'POST /summary-prompt'].includes(key)) plugin.routes[key] = (r, ctx) => locked(ctx, () => route(r, ctx));
}
for (const key of ['save', 'sources', 'keywords']) {
  const command = plugin.commands[key].run;
  plugin.commands[key].run = (args, ctx) => locked(ctx, () => command(args, ctx));
}
export default plugin;
