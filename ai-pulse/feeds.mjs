const AI_HN_RE = /\b(ai|llm|gpt|claude|anthropic|openai|gemini|deepmind|deepseek|qwen|llama|mistral|grok|xai|tesla|fsd|autopilot|autonomous|robot|robotics|diffusion|transformer|reasoning|agent|agentic|mcp|multimodal|vision|vla|benchmark|sota|arxiv|hugging\s?face|nvidia|cuda|inference|fine-?tun|rlhf|grpo|world\s+model|self-?driving|waymo)\b/i;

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
    String(html || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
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
  return arr.slice(0, 60).map((row) => {
    const p = row?.paper || row || {};
    const arxivId = String(p.id || row?.id || '').replace(/v\d+$/, '').trim();
    const title = String(p.title || row?.title || '').replace(/\s+/g, ' ').trim();
    if (!title) return null;
    const summary = String(p.ai_summary || row?.summary || p.summary || '').replace(/\s+/g, ' ').trim().slice(0, 1200);
    const authors = Array.isArray(p.authors)
      ? p.authors.slice(0, 6).map((a) => (typeof a === 'string' ? a : a?.name || '')).filter(Boolean).slice(0, 6)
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
      metricLabel: upvotes ? `${upvotes} ▲${comments ? ` · ${comments} 💬` : ''}` : '',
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
      return rows.slice(0, 60).map((p) => {
        const title = String(p.title || '').replace(/\s+/g, ' ').trim();
        if (!title) return null;
        const arxivId = String(p.arxiv_id || extractArxivId(p.url_abs || p.url_pdf || '')).replace(/v\d+$/, '').trim();
        const url = p.url_abs || (p.id ? `https://paperswithcode.co/paper/${p.id}` : 'https://paperswithcode.co/');
        const summary = String(p.abstract || p.summary || '').replace(/\s+/g, ' ').trim().slice(0, 1200);
        const authors = Array.isArray(p.authors) ? p.authors.slice(0, 6).map((a) => (typeof a === 'string' ? a : a?.name || '')).filter(Boolean).slice(0, 6) : [];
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
    summary: r.description || '',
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
    const periodLabel = since === 'daily' ? '24h' : since === 'monthly' ? '30d' : '7d';
    return {
      sourceId: 'github-trending',
      sourceName: 'GitHub Trending',
      category: 'repos',
      title: fullName,
      summary: description,
      url: `https://github.com/${fullName}`,
      published: new Date().toISOString(),
      author: language || fullName.split('/')[0],
      arxivId: extractArxivId(description),
      githubUrl: `https://github.com/${fullName}`,
      metricLabel: [
        gained ? `+${gained.toLocaleString('en-US')} ★ ${periodLabel}` : `#${idx + 1} ${periodLabel}`,
        totalStars ? `${totalStars.toLocaleString('en-US')} ★` : '',
        language || '',
      ].filter(Boolean).join(' · '),
      metricValue: gained || totalStars || Math.max(25 - idx, 1) * 15,
    };
  }).filter(Boolean);
}

// ---- 5. Parser Hacker News Algolia API (lọc tin AI, Claude, LLM, Tesla FSD, đột phá) ----
export function parseHnAlgolia(json, { filterAi = true } = {}) {
  const hits = Array.isArray(json?.hits) ? json.hits : [];
  return hits.slice(0, 60).map((h) => {
    const title = String(h.title || '').replace(/\s+/g, ' ').trim();
    if (!title) return null;
    const storyUrl = h.url && /^https?:\/\//i.test(h.url) ? h.url : `https://news.ycombinator.com/item?id=${h.objectID}`;
    const summary = stripHtml(h.story_text || '').slice(0, 800);
    if (filterAi && !AI_HN_RE.test(`${title} ${storyUrl} ${summary}`)) return null;
    const points = Number(h.points || 0);
    const comments = Number(h.num_comments || 0);
    return {
      sourceId: 'hn-ai',
      sourceName: 'Hacker News AI',
      category: 'news',
      title,
      summary: summary,
      url: storyUrl,
      published: safeIso(h.created_at),
      author: String(h.author || ''),
      arxivId: extractArxivId(`${title} ${storyUrl} ${summary}`),
      githubUrl: extractGithubRepo(`${storyUrl} ${summary}`),
      metricLabel: `${points} ▲ · ${comments} 💬`,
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
  if (!s) throw new Error('Dữ liệu không hợp lệ');
  const sourceId = src.id || 'custom';
  const sourceName = src.name || 'RSS';
  const category = src.category || 'news';

  if (s.startsWith('{')) {
    const j = JSON.parse(s);
    if (!Array.isArray(j?.items)) throw new Error('Dữ liệu không hợp lệ');
    const list = j.items;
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
    const entries = s.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi).take(25).toArray();
    if (!entries.length) throw new Error('Dữ liệu không hợp lệ');
    return entries.map(([, e]) => {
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
    const entries = s.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi).take(25).toArray();
    if (!entries.length) throw new Error('Dữ liệu không hợp lệ');
    return entries.map(([, e]) => {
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

  if (/<(?:rss|feed|rdf:RDF)\b[^>]*>/i.test(s) && /<\/(?:rss|feed|rdf:RDF)>/i.test(s)) return [];
  throw new Error('Dữ liệu không hợp lệ');
}
