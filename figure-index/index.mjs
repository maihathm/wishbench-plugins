import { scan as scanWorkspace } from './scan.mjs';

// Index block-level Markdown only. Never resolve an image destination.
function cells(line) {
  const parts = [];
  let start = 0;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\') { i++; continue; }
    if (line[i] === '|') { parts.push(line.slice(start, i).trim()); start = i + 1; }
  }
  if (!parts.length) return [];
  parts.push(line.slice(start).trim());
  if (parts[0] === '') parts.shift();
  if (parts.at(-1) === '') parts.pop();
  return parts;
}

function imageTitle(line) {
  const alt = /^!\[((?:\\.|[^\]\\])*)\]/.exec(line);
  if (!alt) return null;
  const tail = line.slice(alt[0].length);
  if (!/^\[[^\]]*\]$/.test(tail)) {
    if (!tail.startsWith('(') || !tail.endsWith(')')) return null;
    let depth = 1;
    for (let i = 1; i < tail.length; i++) {
      if (tail[i] === '\\') { i++; continue; }
      if (tail[i] === '(') depth++;
      if (tail[i] === ')') {
        depth--;
        if (!depth && i !== tail.length - 1) return null;
      }
    }
    if (depth) return null;
  }
  return alt[1].replace(/\\([\[\]\\])/g, '$1').slice(0, 240);
}

export function indexNote(text, add) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n?|\n/);
  const frontEnd = lines[0]?.trimEnd() === '---'
    ? lines.findIndex((line, i) => i > 0 && /^(---|\.\.\.)\s*$/.test(line))
    : -1;
  let fence = '', comment = false;
  let heading = '', previous = '';
  for (const [i, raw] of lines.entries()) {
    const header = previous;
    previous = '';
    if (i <= frontEnd) continue;
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(raw);
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = '';
      continue;
    }
    if (!comment && marker) { fence = marker[1]; continue; }
    if (!comment && /^(?: {4}| {0,3}\t)/.test(raw)) continue;
    if (comment || raw.includes('<!--')) {
      let at = 0;
      for (;;) {
        const token = comment ? '-->' : '<!--';
        const next = raw.indexOf(token, at);
        if (next < 0) break;
        comment = !comment;
        at = next + token.length;
      }
      continue;
    }
    const line = raw.trim();
    const section = /^#{1,6}\s+(.+)/.exec(line);
    if (section) { heading = section[1].slice(0, 160); continue; }
    const title = imageTitle(line);
    if (title !== null) {
      add({ kind: 'figure', title, heading, line: i + 1 });
      continue;
    }
    if (header && line.includes('-') && /^[|\s:-]+$/.test(line)) {
      const rule = cells(line);
      if (rule.length && rule.every(s => /^:?-{3,}:?$/.test(s))) {
        const columns = cells(header);
        if (columns.length === rule.length) {
          add({ kind: 'table', title: columns.join(' · ').slice(0, 240), heading, line: i });
          continue;
        }
      }
    }
    previous = line;
  }
}

export function scan(ctx) { return scanWorkspace(ctx, indexNote); }
