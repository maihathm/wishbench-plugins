// Điểm tin & Xu hướng AI (ai-pulse):
// Gom paper nổi bật (Hugging Face Trending Papers, Papers With Code),
// mã nguồn mở tăng mạnh (Trendshift, GitHub Trending),
// và tin nóng / đột phá AI theo ngày/tuần/tháng (Hacker News AI, OpenAI, DeepMind,
// Hugging Face Blog, Simon Willison, TechCrunch AI, The Verge AI, Ars Technica AI, + RSS tùy chọn).
// Hỗ trợ tạo prompt tóm tắt tổng hợp hoặc tóm tắt từng mục để giao thẳng cho agent trên Hub.
// Dữ liệu riêng: @data/config.json, @data/items.json, @data/last.json.
import crypto from 'node:crypto';

export const BUILTIN_SOURCES = [
  { id: 'hf-papers', name: 'Hugging Face Trending Papers', category: 'papers', kind: 'hf-papers', url: 'https://huggingface.co/papers/trending', enabled: true },
  { id: 'pwc', name: 'Papers With Code', category: 'papers', kind: 'pwc', url: 'https://paperswithcode.co/', enabled: true },
  { id: 'trendshift', name: 'Trendshift.io', category: 'repos', kind: 'trendshift', url: 'https://trendshift.io/', enabled: true },
  { id: 'github-trending', name: 'GitHub Trending', category: 'repos', kind: 'github-trending', url: 'https://github.com/trending', enabled: true },
  { id: 'hn-ai', name: 'Hacker News AI & Đột phá', category: 'news', kind: 'hn-ai', url: 'https://news.ycombinator.com/', enabled: true },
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
const WINDOW_LABELS = { day: '24 giờ qua', week: 'tuần này (7 ngày)', month: 'tháng này (30 ngày)', all: 'tất cả thời gian' };
const CAT_LABELS = { all: 'tất cả nhóm', papers: 'Paper hot', repos: 'Repo / Trendshift', news: 'Tin & Đột phá AI' };
const AI_HN_RE = /\b(ai|llm|gpt|claude|anthropic|openai|gemini|deepmind|deepseek|qwen|llama|mistral|grok|xai|tesla|fsd|autopilot|autonomous|robot|robotics|diffusion|transformer|reasoning|agent|agentic|mcp|multimodal|vision|vla|benchmark|sota|arxiv|hugging\s?face|nvidia|cuda|inference|fine-?tun|rlhf|grpo|world\s+model|self-?driving|waymo)\b/i;

// ---- Kiểm tra URL công khai an toàn (chặn localhost / IP nội bộ) ----
export function isSafePublicUrl(raw) {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch { return { ok: false, reason: 'URL không hợp lệ' }; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return { ok: false, reason: 'Chỉ hỗ trợ http/https' };
  if (u.username || u.password) return { ok: false, reason: 'Không hỗ trợ URL chứa thông tin đăng nhập' };
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    return { ok: false, reason: 'Không truy cập địa chỉ nội bộ' };
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    const p = host.split('.').map(Number);
    if (
      p[0] === 0 || p[0] === 10 || p[0] === 127 ||
      (p[0] === 169 && p[1] === 254) ||
      (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
      (p[0] === 192 && p[1] === 168) ||
      (p[0] === 100 && p[1] >= 64 && p[1] <= 127)
    ) return { ok: false, reason: 'Không truy cập địa chỉ IP nội bộ' };
  }
  if (host.includes(':')) {
    if (host === '::1' || host === '::' || host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('::ffff:')) {
      return { ok: false, reason: 'Không truy cập địa chỉ IPv6 nội bộ' };
    }
  }
  return { ok: true, url: u.toString() };
}

// ---- Tiện ích HTML / XML / ngày tháng ----
export function decodeHtml(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch { return ''; } })
    .replace(/&#(\d+);/g, (_, d) => { try { return String.fromCodePoint(parseInt(d, 10)); } catch { return ''; } })
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&amp;/gi, '&');
}

export function stripHtml(html) {
  return decodeHtml(
    String(html || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function safeIso(v) {
  if (!v) return new Date().toISOString();
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function parseNumber(s) {
  const m = String(s || '').replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*([kKmM])?/);
  if (!m) return 0;
  const n = Number(m[1]);
  const unit = (m[2] || '').toLowerCase();
  return Math.round(unit === 'm' ? n * 1_000_000 : unit === 'k' ? n * 1_000 : n);
}

function extractArxivId(text) {
  const s = String(text || '');
  const u = /arxiv\.org\/(?:abs|pdf|html)\/((?:[a-z-]+\/\d{7})|(?:\d{4}\.\d{4,5}))(?:v\d+)?/i.exec(s);
  if (u) return u[1];
  const b = /\barxiv\s*:\s*(\d{4}\.\d{4,5})(?:v\d+)?\b/i.exec(s);
  return b ? b[1] : '';
}

function extractGithubRepo(text) {
  const m = /https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)/i.exec(String(text || ''));
  return m ? `https://github.com/${m[1].replace(/\.git$/i, '').replace(/[),.;:]+$/, '')}` : '';
}

// ---- 1. Parser Hugging Face Daily / Trending Papers API ----
export function parseHfPapers(json) {
  const arr = Array.isArray(json) ? json : Array.isArray(json?.papers) ? json.papers : [];
  return arr.map((row) => {
    const p = row?.paper || row || {};
    const arxivId = String(p.id || row?.id || '').replace(/v\d+$/, '').trim();
    const title = String(p.title || row?.title || '').replace(/\s+/g, ' ').trim();
    if (!title) return null;
    const summary = String(p.ai_summary || row?.summary || p.summary || '').replace(/\s+/g, ' ').trim().slice(0, 1200);
    const authors = Array.isArray(p.authors)
      ? p.authors.map((a) => (typeof a === 'string' ? a : a?.name || '')).filter(Boolean).slice(0, 6)
      : [];
    const upvotes = Number(row?.upvotes ?? p.upvotes ?? 0) || 0;
    const comments = Number(row?.numComments ?? row?.comments ?? 0) || 0;
    const github = p.githubRepo ? String(p.githubRepo) : extractGithubRepo(summary);
    const url = arxivId ? `https://huggingface.co/papers/${arxivId}` : 'https://huggingface.co/papers/trending';
    return {
      sourceId: 'hf-papers',
      sourceName: 'Hugging Face Trending',
      category: 'papers',
      title,
      summary,
      url,
      published: safeIso(row?.publishedAt || p.publishedAt || row?.submittedOnDailyAt || row?.submitted_at),
      author: authors.join(', '),
      arxivId,
      githubUrl: github,
      metricLabel: upvotes ? `${upvotes} upvotes${comments ? ` · ${comments} bình luận` : ''}` : '',
      metricValue: upvotes,
    };
  }).filter(Boolean);
}

// ---- 2. Parser Papers With Code (paperswithcode.co API v1 + HTML fallback) ----
export function parsePwcPapers(body, isJson = true) {
  if (isJson) {
    let j = body;
    if (typeof body === 'string') { try { j = JSON.parse(body); } catch { j = null; } }
    const rows = Array.isArray(j?.results) ? j.results : Array.isArray(j) ? j : [];
    if (rows.length) {
      return rows.map((p) => {
        const title = String(p.title || '').replace(/\s+/g, ' ').trim();
        if (!title) return null;
        const arxivId = String(p.arxiv_id || extractArxivId(p.url_abs || p.url_pdf || '')).replace(/v\d+$/, '').trim();
        const url = p.url_abs || (p.id ? `https://paperswithcode.co/paper/${p.id}` : 'https://paperswithcode.co/');
        const summary = String(p.abstract || p.summary || '').replace(/\s+/g, ' ').trim().slice(0, 1200);
        const authors = Array.isArray(p.authors) ? p.authors.map((a) => (typeof a === 'string' ? a : a?.name || '')).filter(Boolean).slice(0, 6) : [];
        const stars = Number(p.stars ?? p.github_stars ?? p.repository?.stars ?? 0) || 0;
        const githubUrl = p.repository?.url || p.repo_url || extractGithubRepo(summary);
        return {
          sourceId: 'pwc',
          sourceName: 'Papers With Code',
          category: 'papers',
          title,
          summary,
          url,
          published: safeIso(p.published || p.date || p.created_at),
          author: authors.join(', ') || String(p.conference || ''),
          arxivId,
          githubUrl,
          metricLabel: stars ? `${stars.toLocaleString('en-US')} ★` : (p.conference ? String(p.conference) : ''),
          metricValue: stars,
        };
      }).filter(Boolean);
    }
  }

  // HTML fallback cho paperswithcode.co nếu trang chủ trả HTML
  const html = String(body || '');
  const out = [];
  const seen = new Set();
  for (const m of html.matchAll(/<a\b[^>]*href=["'](\/paper\/[^"'#?]+|https?:\/\/paperswithcode\.co\/paper\/[^"'#?]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = m[1].startsWith('http') ? m[1] : `https://paperswithcode.co${m[1]}`;
    const title = stripHtml(m[2]).replace(/\s+/g, ' ').trim();
    if (!title || title.length < 10 || seen.has(href)) continue;
    seen.add(href);
    out.push({
      sourceId: 'pwc',
      sourceName: 'Papers With Code',
      category: 'papers',
      title: title.slice(0, 200),
      summary: '',
      url: href,
      published: new Date().toISOString(),
      author: '',
      arxivId: extractArxivId(href),
      githubUrl: '',
      metricLabel: '',
      metricValue: 0,
    });
    if (out.length >= 25) break;
  }
  return out;
}

// ---- 3. Parser Trendshift.io (JSON API / __NEXT_DATA__ / RSC / HTML fallback) ----
function collectRepoObjects(node, out, depth = 0) {
  if (!node || depth > 8 || out.length >= 40) return;
  if (Array.isArray(node)) {
    for (const x of node) collectRepoObjects(x, out, depth + 1);
    return;
  }
  if (typeof node === 'object') {
    const fullName = node.full_name || node.fullName || node.repository_full_name || (node.owner && node.name && typeof node.owner === 'string' ? `${node.owner}/${node.name}` : '');
    if (typeof fullName === 'string' && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(fullName) && ('stars' in node || 'stargazers_count' in node || 'score' in node || 'description' in node || 'rank' in node)) {
      out.push({
        fullName,
        description: String(node.description || '').trim(),
        language: String(node.language || node.repository_language || '').trim(),
        stars: Number(node.stars ?? node.stargazers_count ?? node.repository_stars ?? 0) || 0,
        score: Number(node.score ?? node.best_ranking ?? 0) || 0,
        url: node.url && /^https?:\/\//.test(node.url) ? node.url : `https://github.com/${fullName}`,
        tsId: node.repository_id ?? node.id ?? '',
      });
      return;
    }
    for (const v of Object.values(node)) collectRepoObjects(v, out, depth + 1);
  }
}

export function parseTrendshift(body) {
  const raw = String(body || '').trim();
  if (!raw) return [];
  const found = [];

  if (raw.startsWith('{') || raw.startsWith('[')) {
    try { collectRepoObjects(JSON.parse(raw), found); } catch { /* thử bước sau */ }
  }
  if (!found.length) {
    const nd = /<script\b[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i.exec(raw);
    if (nd) {
      try { collectRepoObjects(JSON.parse(nd[1]), found); } catch { /* bỏ qua */ }
    }
  }
  if (!found.length) {
    const unesc = raw.replace(/\\"/g, '"');
    const seen = new Set();
    for (const m of unesc.matchAll(/"(?:full_name|fullName|repository_full_name)"\s*:\s*"([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)"([^}]{0,600})/g)) {
      const fullName = m[1];
      if (seen.has(fullName)) continue;
      seen.add(fullName);
      const chunk = m[2];
      const desc = /"description"\s*:\s*"([^"]*)"/.exec(chunk)?.[1] || '';
      const lang = /"language"\s*:\s*"([^"]*)"/.exec(chunk)?.[1] || '';
      const stars = Number(/"(?:stars|stargazers_count|repository_stars)"\s*:\s*(\d+)/.exec(chunk)?.[1] || 0);
      const score = Number(/"score"\s*:\s*(\d+)/.exec(chunk)?.[1] || 0);
      found.push({ fullName, description: decodeHtml(desc), language: lang, stars, score, url: `https://github.com/${fullName}` });
      if (found.length >= 30) break;
    }
  }
  if (!found.length) {
    const seen = new Set();
    for (const m of raw.matchAll(/href=["'](https?:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+))["']/gi)) {
      const fullName = m[2];
      if (seen.has(fullName) || /^(features|topics|trending|explore|orgs|sponsors|login|about|trendshift)\//i.test(fullName)) continue;
      seen.add(fullName);
      found.push({ fullName, description: '', language: '', stars: 0, score: 0, url: m[1] });
      if (found.length >= 25) break;
    }
  }

  const dedup = new Map();
  for (const r of found) if (!dedup.has(r.fullName.toLowerCase())) dedup.set(r.fullName.toLowerCase(), r);

  return [...dedup.values()].slice(0, 25).map((r, idx) => ({
    sourceId: 'trendshift',
    sourceName: 'Trendshift.io',
    category: 'repos',
    title: r.fullName,
    summary: r.description || `Repo đang nổi trên Trendshift${r.language ? ` (${r.language})` : ''}.`,
    url: r.url,
    published: new Date().toISOString(),
    author: r.language || r.fullName.split('/')[0],
    arxivId: extractArxivId(r.description),
    githubUrl: r.url.includes('github.com/') ? r.url : '',
    metricLabel: [
      `#${idx + 1} Trendshift`,
      r.stars ? `${r.stars.toLocaleString('en-US')} ★` : '',
      r.score ? `score ${r.score}` : '',
      r.language || '',
    ].filter(Boolean).join(' · '),
    metricValue: r.score || r.stars || Math.max(25 - idx, 1) * 20,
  }));
}

// ---- 4. Parser GitHub Trending HTML (daily / weekly / monthly) ----
export function parseGithubTrending(html, since = 'weekly') {
  const articles = [...String(html || '').matchAll(/<article\b[^>]*class=["'][^"']*Box-row[^"']*["'][^>]*>([\s\S]*?)<\/article>/gi)];
  return articles.slice(0, 25).map(([, block], idx) => {
    const linkM = /<h2\b[^>]*>[\s\S]*?<a\b[^>]*href=["']\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)["'][^>]*>/i.exec(block);
    if (!linkM) return null;
    const fullName = linkM[1].trim();
    const descM = /<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(block);
    const description = descM ? stripHtml(descM[1]).replace(/\s+/g, ' ').trim() : '';
    const langM = /itemprop=["']programmingLanguage["'][^>]*>([\s\S]*?)<\/span>/i.exec(block);
    const language = langM ? stripHtml(langM[1]).trim() : '';
    const starsTotalM = /href=["']\/[^"']+\/stargazers["'][^>]*>([\s\S]*?)<\/a>/i.exec(block);
    const totalStars = starsTotalM ? parseNumber(stripHtml(starsTotalM[1])) : 0;
    const velM = /([\d,]+)\s+stars?\s+(today|this\s+week|this\s+month)/i.exec(stripHtml(block));
    const gained = velM ? parseNumber(velM[1]) : 0;
    const periodLabel = since === 'daily' ? 'hôm nay' : since === 'monthly' ? 'tháng này' : 'tuần này';
    return {
      sourceId: 'github-trending',
      sourceName: 'GitHub Trending',
      category: 'repos',
      title: fullName,
      summary: description || `Kho mã nguồn thịnh hành trên GitHub (${periodLabel}).`,
      url: `https://github.com/${fullName}`,
      published: new Date().toISOString(),
      author: language || fullName.split('/')[0],
      arxivId: extractArxivId(description),
      githubUrl: `https://github.com/${fullName}`,
      metricLabel: [
        gained ? `+${gained.toLocaleString('en-US')} ★ ${periodLabel}` : `#${idx + 1} ${periodLabel}`,
        totalStars ? `${totalStars.toLocaleString('en-US')} ★ tổng` : '',
        language || '',
      ].filter(Boolean).join(' · '),
      metricValue: gained || totalStars || Math.max(25 - idx, 1) * 15,
    };
  }).filter(Boolean);
}

// ---- 5. Parser Hacker News Algolia API (lọc tin AI, Claude, LLM, Tesla FSD, đột phá) ----
export function parseHnAlgolia(json, { filterAi = true } = {}) {
  const hits = Array.isArray(json?.hits) ? json.hits : [];
  return hits.map((h) => {
    const title = String(h.title || '').replace(/\s+/g, ' ').trim();
    if (!title) return null;
    const storyUrl = h.url && /^https?:\/\//i.test(h.url) ? h.url : `https://news.ycombinator.com/item?id=${h.objectID}`;
    const summary = stripHtml(h.story_text || '').slice(0, 800);
    if (filterAi && !AI_HN_RE.test(`${title} ${storyUrl} ${summary}`)) return null;
    const points = Number(h.points || 0);
    const comments = Number(h.num_comments || 0);
    const hnLink = `https://news.ycombinator.com/item?id=${h.objectID}`;
    return {
      sourceId: 'hn-ai',
      sourceName: 'Hacker News AI',
      category: 'news',
      title,
      summary: summary || `Thảo luận nổi bật trên Hacker News (${points} điểm, ${comments} bình luận): ${hnLink}`,
      url: storyUrl,
      published: safeIso(h.created_at),
      author: String(h.author || ''),
      arxivId: extractArxivId(`${title} ${storyUrl} ${summary}`),
      githubUrl: extractGithubRepo(`${storyUrl} ${summary}`),
      metricLabel: `${points} điểm · ${comments} bình luận`,
      metricValue: points,
    };
  }).filter(Boolean);
}

// ---- 6. Parser RSS 2.0 / Atom / JSON Feed chuẩn ----
function firstTag(xml, names) {
  for (const n of names) {
    const re = new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${n}>`, 'i');
    const m = re.exec(xml);
    if (m && m[1].trim()) return m[1];
  }
  return '';
}

function atomLink(entry) {
  const links = [...entry.matchAll(/<link\b([^>]*)\/?>/gi)];
  const pick = links.find((m) => /rel\s*=\s*["']alternate["']/i.test(m[1])) || links[0];
  if (!pick) return '';
  const href = /href\s*=\s*["']([^"']+)["']/i.exec(pick[1]);
  return href ? decodeHtml(href[1]) : '';
}

export function parseFeed(text, src) {
  const s = String(text || '').trim();
  if (!s) return [];
  const sourceId = src.id || 'custom';
  const sourceName = src.name || 'RSS';
  const category = src.category || 'news';

  if (s.startsWith('{')) {
    let j;
    try { j = JSON.parse(s); } catch { return []; }
    const list = Array.isArray(j.items) ? j.items : [];
    return list.slice(0, 25).map((it) => {
      const title = stripHtml(it.title || '').replace(/\s+/g, ' ').trim();
      const summary = stripHtml(it.summary || it.content_text || it.content_html || '').slice(0, 1000);
      if (!title && !summary) return null;
      const url = String(it.url || it.external_url || '').trim();
      return {
        sourceId,
        sourceName,
        category,
        title: (title || summary.split('\n')[0]).slice(0, 200),
        summary,
        url,
        published: safeIso(it.date_published || it.date_modified),
        author: String(it.author?.name || it.authors?.[0]?.name || '').trim(),
        arxivId: extractArxivId(`${title} ${url} ${summary}`),
        githubUrl: extractGithubRepo(`${url} ${summary}`),
        metricLabel: '',
        metricValue: 0,
      };
    }).filter(Boolean);
  }

  if (/<item[\s>]/i.test(s)) {
    return [...s.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].slice(0, 25).map(([, e]) => {
      const title = stripHtml(firstTag(e, ['title'])).replace(/\s+/g, ' ').trim();
      const summary = stripHtml(firstTag(e, ['description', 'content:encoded', 'summary'])).slice(0, 1000);
      const url = stripHtml(firstTag(e, ['link', 'guid'])).trim();
      const author = stripHtml(firstTag(e, ['dc:creator', 'author', 'creator'])).trim();
      const pub = stripHtml(firstTag(e, ['pubDate', 'dc:date', 'published', 'updated']));
      if (!title && !summary) return null;
      return {
        sourceId,
        sourceName,
        category,
        title: (title || summary.split('\n')[0]).slice(0, 200),
        summary,
        url: /^https?:\/\//i.test(url) ? url : '',
        published: safeIso(pub),
        author,
        arxivId: extractArxivId(`${title} ${url} ${summary}`),
        githubUrl: extractGithubRepo(`${url} ${summary}`),
        metricLabel: '',
        metricValue: 0,
      };
    }).filter(Boolean);
  }

  if (/<entry[\s>]/i.test(s)) {
    return [...s.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)].slice(0, 25).map(([, e]) => {
      const title = stripHtml(firstTag(e, ['title'])).replace(/\s+/g, ' ').trim();
      const summary = stripHtml(firstTag(e, ['summary', 'content'])).slice(0, 1000);
      const url = atomLink(e);
      const authorBlock = firstTag(e, ['author']);
      const author = stripHtml(firstTag(authorBlock, ['name']) || authorBlock).trim();
      const pub = stripHtml(firstTag(e, ['published', 'updated']));
      if (!title && !summary) return null;
      return {
        sourceId,
        sourceName,
        category,
        title: (title || summary.split('\n')[0]).slice(0, 200),
        summary,
        url: /^https?:\/\//i.test(url) ? url : '',
        published: safeIso(pub),
        author,
        arxivId: extractArxivId(`${title} ${url} ${summary}`),
        githubUrl: extractGithubRepo(`${url} ${summary}`),
        metricLabel: '',
        metricValue: 0,
      };
    }).filter(Boolean);
  }

  return [];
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

export function makeItemId(item, fold) {
  const basis = item.arxivId
    ? `arxiv:${item.arxivId.toLowerCase()}`
    : item.category === 'repos' && item.githubUrl
      ? `repo:${item.githubUrl.toLowerCase().replace(/\/+$/, '')}`
      : item.url
        ? `url:${item.url.toLowerCase().replace(/\/+$/, '')}`
        : `txt:${item.sourceId}|${fold((item.title || '').slice(0, 140))}`;
  return crypto.createHash('sha256').update(basis).digest('hex').slice(0, 12);
}

export function formatInboxMarkdown(item, today) {
  const fm = [
    '---',
    'source: ai-pulse',
    `origin: ${JSON.stringify(item.sourceName || item.sourceId || 'ai-pulse')}`,
    `category: ${item.category || 'news'}`,
    item.url ? `url: ${item.url}` : null,
    item.arxivId ? `arxiv: ${JSON.stringify(item.arxivId)}` : null,
    item.githubUrl ? `github: ${item.githubUrl}` : null,
    `published: ${(item.published || today).slice(0, 10)}`,
    `added: ${today}`,
    '---',
  ].filter(Boolean).join('\n');

  const links = [];
  if (item.url) links.push(`- Nguồn gốc: ${item.url}`);
  if (item.arxivId) links.push(`- arXiv: https://arxiv.org/abs/${item.arxivId}`);
  if (item.githubUrl && item.githubUrl !== item.url) links.push(`- GitHub: ${item.githubUrl}`);

  const hint = item.arxivId
    ? `\nAgent: thêm paper vào thư viện bằng \`mynas paper add ${item.arxivId} --pdf\`.\n`
    : '\nAgent: tóm tắt nhanh điểm đột phá và đánh giá mức độ liên quan với hướng nghiên cứu trong workspace.\n';

  return `${fm}

# ${item.title}

${item.sourceName}${item.author ? ` · ${item.author}` : ''} · ${(item.published || today).slice(0, 10)}${item.metricLabel ? ` · ${item.metricLabel}` : ''}${item.hit?.length ? ` · Khớp: ${item.hit.join(', ')}` : ''}

${item.summary || '(Không có tóm tắt)'}
${links.length ? `\n## Liên kết\n\n${links.join('\n')}\n` : ''}${hint}`;
}

export function buildSummaryPrompt({ item = null, items = [], windowName = 'week', cat = 'all', query = '', saveNote = false, today = '2026-01-01' }) {
  if (item) {
    const noteLine = saveNote
      ? `\n5. Lưu bản tóm tắt vào \`notes/ai-pulse-${today}-${item.id}.md\` (có front matter: title, date, source: ai-pulse, url) và ghi 1 dòng vào \`activity.log\`.`
      : '';
    const arxivHint = item.arxivId
      ? ` Nếu đáng đọc, gợi ý thêm vào thư viện bằng \`mynas paper add ${item.arxivId} --pdf\`.`
      : '';
    return {
      title: `Tóm tắt AI: ${String(item.title || '').slice(0, 56)}`,
      text: `Tóm tắt chi tiết bằng tiếng Việt mục sau từ plugin Điểm tin & Xu hướng AI (ai-pulse). Nếu cần thêm ngữ cảnh kỹ thuật, có thể tra cứu thêm từ link gốc.

- Tiêu đề: ${item.title}
- Nguồn: ${item.sourceName} (${CAT_LABELS[item.category] || item.category})
- Ngày: ${(item.published || today).slice(0, 10)}${item.author ? `\n- Tác giả / ngôn ngữ: ${item.author}` : ''}${item.metricLabel ? `\n- Độ nóng: ${item.metricLabel}` : ''}
- Link: ${item.url || '(không có)'}${item.arxivId ? `\n- arXiv: https://arxiv.org/abs/${item.arxivId}` : ''}${item.githubUrl && item.githubUrl !== item.url ? `\n- GitHub: ${item.githubUrl}` : ''}
- Tóm tắt gốc: ${item.summary || '(chưa có)'}

Yêu cầu trả lời súc tích, rõ ràng:
1. **Điểm mới / đột phá cốt lõi** (2–4 gạch đầu dòng).
2. **Ý nghĩa thực tế** (tác động gì tới AI/ML hoặc công việc nghiên cứu).
3. **Điểm cần lưu ý / hạn chế** (nếu thấy rõ từ nguồn).
4. **Gợi ý bước tiếp theo** (nên đọc sâu, thử repo hay bỏ qua?).${arxivHint}${noteLine}`,
    };
  }

  const wLabel = WINDOW_LABELS[windowName] || WINDOW_LABELS.week;
  const cLabel = CAT_LABELS[cat] || CAT_LABELS.all;
  const top = items.slice(0, 24);
  const lines = top.map((x, idx) => {
    const meta = [
      x.sourceName,
      (x.published || '').slice(0, 10),
      x.metricLabel || '',
      x.arxivId ? `arXiv:${x.arxivId}` : '',
    ].filter(Boolean).join(' · ');
    const snippet = x.summary ? ` — ${x.summary.slice(0, 220).replace(/\s+/g, ' ')}` : '';
    return `${idx + 1}. [${x.category}] **${x.title}** (${meta})\n   Link: ${x.url || '-'}${snippet}`;
  }).join('\n');

  const noteLine = saveNote
    ? `\n5. Lưu bản điểm tin này vào \`notes/ai-pulse-${today}-${windowName}.md\` (front matter YAML: title, date: ${today}, source: ai-pulse) và thêm 1 dòng vào \`activity.log\`.`
    : '';

  return {
    title: `Tóm tắt điểm tin AI (${wLabel}${cat !== 'all' ? ` · ${cLabel}` : ''})`,
    text: `Tóm tắt bằng tiếng Việt các tin nổi bật và xu hướng AI trong **${wLabel}** (phạm vi: ${cLabel}${query ? `, lọc từ khóa "${query}"` : ''}) từ plugin \`ai-pulse\` (${top.length} mục nổi bật nhất bên dưới).

Yêu cầu trình bày ngắn gọn, đi thẳng vào chất lượng thông tin:
1. **Top 3–5 đột phá / sự kiện đáng chú ý nhất** (ra mắt mô hình mới, bước tiến như FSD/robotics/agents, thay đổi lớn trong ngành).
2. **Paper nổi bật đáng đọc** (nêu ý tưởng chính + kèm mã arXiv nếu có).
3. **Mã nguồn mở / công cụ đang lên** (Trendshift / GitHub Trending đáng thử).
4. **Đề xuất ưu tiên cho workspace**: nên lưu/thêm paper nào (ghi sẵn lệnh \`mynas paper add <id> --pdf\` nếu phù hợp) và chủ đề nào đáng theo dõi tiếp.${noteLine}

---
Danh sách dữ liệu từ ai-pulse:
${lines}`,
  };
}

// ---- Tải mạng có giới hạn dung lượng & kiểm tra redirect an toàn ----
async function fetchText(rawUrl, { timeoutMs = 7500, accept = 'application/json, application/rss+xml, application/xml, text/html;q=0.9, */*;q=0.5' } = {}) {
  const check = isSafePublicUrl(rawUrl);
  if (!check.ok) throw new Error(check.reason);
  const res = await fetch(check.url, {
    signal: AbortSignal.timeout(timeoutMs),
    redirect: 'follow',
    headers: {
      'user-agent': 'Mozilla/5.0 (compatible; Wishbench-AIPulse/0.3)',
      accept,
      'accept-language': 'en-US,en;q=0.9,vi;q=0.8',
    },
  });
  if (res.url) {
    const finalCheck = isSafePublicUrl(res.url);
    if (!finalCheck.ok) throw new Error(`Chuyển hướng không an toàn: ${finalCheck.reason}`);
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  const reader = res.body?.getReader?.();
  let text;
  if (!reader) {
    text = (await res.text()).slice(0, MAX_FETCH_BYTES);
  } else {
    const chunks = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      chunks.push(value);
      if (total >= MAX_FETCH_BYTES) { reader.cancel().catch(() => {}); break; }
    }
    text = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
  }
  return { text, contentType: ct, finalUrl: res.url || check.url };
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
  const saved = await ctx.readJson('@data/config.json', {});
  const overrides = new Map((Array.isArray(saved.sources) ? saved.sources : []).map((s) => [s.id, s]));
  const mergedBuiltins = BUILTIN_SOURCES.map((b) => {
    const o = overrides.get(b.id);
    return o ? { ...b, enabled: o.enabled !== false, lastAt: o.lastAt || null, lastError: o.lastError || '', lastCount: o.lastCount ?? null } : { ...b, lastAt: null, lastError: '', lastCount: null };
  });
  const builtinIds = new Set(BUILTIN_SOURCES.map((b) => b.id));
  const custom = (Array.isArray(saved.sources) ? saved.sources : []).filter((s) => !builtinIds.has(s.id));
  return {
    keywords: Array.isArray(saved.keywords) && saved.keywords.length ? saved.keywords : DEFAULT_KEYWORDS,
    sources: [...mergedBuiltins, ...custom],
    defaultWindow: ['day', 'week', 'month'].includes(saved.defaultWindow) ? saved.defaultWindow : 'week',
  };
}

async function getItems(ctx) {
  const list = await ctx.readJson('@data/items.json', []);
  return Array.isArray(list) ? list : [];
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
  const now = new Date().toISOString();
  const incoming = [];
  const errors = [];
  const perSource = [];

  for (let i = 0; i < targets.length; i++) {
    const src = targets[i];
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
  const byId = new Map(old.map((x) => [x.id, x]));
  let added = 0;
  const fresh = [];
  for (const it of incoming) {
    const ex = byId.get(it.id);
    if (!ex) {
      byId.set(it.id, it);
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

  const merged = [...fresh, ...old]
    .sort((a, b) => b.published.localeCompare(a.published) || (b.score - a.score))
    .slice(0, MAX_ITEMS);

  await ctx.writeJson('@data/items.json', merged);
  await ctx.writeJson('@data/config.json', cfg);
  const summary = { at: now, window: w, added, checked: targets.length, okCount: targets.length - errors.length, errors, perSource };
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
    const file = `inbox/ai-${it.id}.md`;
    await ctx.write(file, formatInboxMarkdown(it, ctx.today()));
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

export default {
  routes: {
    'GET /items': async (req, ctx) => {
      const state = req.query.state || 'new';
      const cat = req.query.cat || 'all';
      const source = String(req.query.source || '').trim();
      const windowName = req.query.window || 'week';
      const sort = req.query.sort === 'newest' ? 'newest' : 'score';
      const q = String(req.query.q || '');

      const all = await getItems(ctx);
      const { inTime, list } = filterItems(all, { state, cat, source, windowName, sort, q }, ctx.fold);
      const counts = { all: 0, papers: 0, repos: 0, news: 0, saved: 0, dismissed: 0, new: 0 };
      for (const x of inTime) {
        if (x.state === 'saved') counts.saved++;
        else if (x.state === 'dismissed') counts.dismissed++;
        else counts.new++;
        if (state === 'all' || x.state === state) {
          counts.all++;
          if (x.category in counts) counts[x.category]++;
        }
      }

      return {
        items: list.slice(0, 120),
        counts,
        config: await getConfig(ctx),
        last: await ctx.readJson('@data/last.json', null),
      };
    },

    'POST /summary-prompt': async (req, ctx) => {
      const b = req.body || {};
      const all = await getItems(ctx);
      const saveNote = Boolean(b.saveNote);
      if (b.itemId) {
        const item = all.find((x) => x.id === String(b.itemId));
        if (!item) throw Object.assign(new Error('Không tìm thấy mục này'), { status: 404 });
        return buildSummaryPrompt({ item, saveNote, today: ctx.today() });
      }
      const windowName = b.window || 'week';
      const cat = b.cat || 'all';
      const state = b.state || 'new';
      const source = String(b.source || '').trim();
      const q = String(b.q || '').trim();
      const sort = b.sort === 'newest' ? 'newest' : 'score';
      const { list } = filterItems(all, { state, cat, source, windowName, sort, q }, ctx.fold);
      if (!list.length) throw Object.assign(new Error('Không có mục nào trong bộ lọc hiện tại để tóm tắt. Hãy bấm "Cập nhật ngay" trước.'), { status: 400 });
      return buildSummaryPrompt({ items: list, windowName, cat, query: q, saveNote, today: ctx.today() });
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

    'POST /config': async (req, ctx) => {
      const b = req.body || {};
      const cfg = await getConfig(ctx);
      if (Array.isArray(b.keywords)) {
        cfg.keywords = b.keywords.map(String).map((s) => s.trim()).filter(Boolean).slice(0, 40);
      }
      if (['day', 'week', 'month'].includes(b.defaultWindow)) cfg.defaultWindow = b.defaultWindow;
      await ctx.writeJson('@data/config.json', cfg);
      const list = await getItems(ctx);
      for (const it of list) {
        const sc = scoreItem(it, cfg.keywords, ctx.fold);
        it.score = sc.score;
        it.hit = sc.hit;
      }
      await ctx.writeJson('@data/items.json', list);
      return cfg;
    },

    'POST /items/:id/state': async (req, ctx) => {
      const st = ['saved', 'dismissed', 'new'].includes(req.body?.state) ? req.body.state : 'dismissed';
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
        const cfg = await getConfig(ctx);
        if (args.length) {
          cfg.keywords = args.map((s) => s.trim()).filter(Boolean).slice(0, 40);
          await ctx.writeJson('@data/config.json', cfg);
        }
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
    if (!r1 || !r1.title.includes('Claude 4.5')) throw new Error('parseFeed RSS sai');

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
