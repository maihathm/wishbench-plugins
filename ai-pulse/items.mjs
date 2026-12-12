// Article links are opened by the reader. Feed fetches use the manifest allowlist separately.
function articleUrl(value) {
  if (typeof value !== 'string' || value.length > 2048 || /[\x00-\x20\x7f]/.test(value)) return '';
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : '';
  } catch { return ''; }
}

function line(value, length) {
  return typeof value === 'string' ? value.replace(/[\s\p{Cc}]+/gu, ' ').trim().slice(0, length) : '';
}

export function cleanItem(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Kho tin không hợp lệ');
  if (raw.id != null && (typeof raw.id !== 'string' || !/^[a-z0-9-]{1,64}$/i.test(raw.id))) throw new Error('Mã mục không hợp lệ');
  const date = Date.parse(raw.published);
  const githubUrl = articleUrl(raw.githubUrl);
  return {
    ...raw,
    title: line(raw.title, 300), summary: line(raw.summary, 1200), author: line(raw.author, 200),
    sourceName: line(raw.sourceName, 100), metricLabel: line(raw.metricLabel, 100),
    category: ['news', 'papers', 'repos'].includes(raw.category) ? raw.category : 'news',
    published: Number.isFinite(date) ? new Date(date).toISOString() : '',
    url: articleUrl(raw.url), githubUrl: githubUrl && new URL(githubUrl).host === 'github.com' ? githubUrl : '',
    arxivId: typeof raw.arxivId === 'string' && /^(?:\d{4}\.\d{4,5}|[a-z-]+\/\d{7})(?:v\d+)?$/i.test(raw.arxivId) ? raw.arxivId : '',
    hit: Array.isArray(raw.hit) ? raw.hit.slice(0, 40).map(k => line(k, 64)) : [],
  };
}
