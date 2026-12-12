// Keep newlines and offsets stable so diagnostics refer to the pasted source.
function maskLiterals(tex) {
  const tokens = /%[^\n]*|\\begin\{(verbatim\*?|lstlisting|minted|comment)\}|\\verb(?![A-Za-z])\*?|\\(?:[A-Za-z]+|[^\n])/g;
  const parts = [];
  let start = 0;
  for (let m; (m = tokens.exec(tex));) {
    let end = tokens.lastIndex;
    if (m[1]) {
      const close = '\\end{' + m[1] + '}';
      const at = tex.indexOf(close, end);
      end = at < 0 ? tex.length : at + close.length;
    } else if (m[0] === '\\verb' || m[0] === '\\verb*') {
      const delimiter = tex[end];
      if (!delimiter || /\s/.test(delimiter)) continue;
      end++;
      while (end < tex.length && tex[end] !== delimiter && tex[end] !== '\n') end++;
      if (tex[end] === delimiter) end++;
    } else if (m[0][0] !== '%' && m[0] !== '\\\\') continue;
    parts.push(tex.slice(start, m.index), tex.slice(m.index, end).replace(/[^\n]/g, ' '));
    start = tokens.lastIndex = end;
  }
  return parts.join('') + tex.slice(start);
}

function lineLookup(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  return offset => {
    let lo = 0, hi = starts.length;
    while (lo + 1 < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (starts[mid] <= offset) lo = mid;
      else hi = mid;
    }
    return lo + 1;
  };
}

// Skip field values and directives, including apparent entry headers inside them.
function bibliography(text, define, report) {
  const header = /%[^\n]*|@([A-Za-z]+)\s*([({])/g;
  const key = /\s*([^\s{}(),="]+)\s*,/y;
  const lineAt = lineLookup(text);
  for (let m; (m = header.exec(text));) {
    if (!m[1]) continue;
    const line = lineAt(m.index);
    key.lastIndex = header.lastIndex;
    if (!/^(?:comment|string|preamble)$/i.test(m[1])) {
      const id = key.exec(text);
      if (id) define(id[1], line);
      else report('bib-key', 'bib', line, m[1]);
    }
    const close = m[2] === '(' ? ')' : '}';
    let depth = 0, quoted = false, closed = false;
    for (let i = header.lastIndex; i < text.length; i++) {
      const ch = text[i];
      if (ch === '\\') { i++; continue; }
      if (!depth && ch === '"') quoted = !quoted;
      if (!depth && !quoted && ch === close) { header.lastIndex = i + 1; closed = true; break; }
      if (ch === '{') depth++;
      if (ch === '}' && depth) depth--;
    }
    if (!closed) { report('bib-unclosed', 'bib', line, m[1]); break; }
  }
}

export function lint(tex, bib = '') {
  if (typeof tex !== 'string' || typeof bib !== 'string')
    throw Object.assign(new Error('Hãy nhập mã nguồn LaTeX.'), { status: 400 });
  if ([tex, bib].some(s => s.length > 256 * 1024 || Buffer.byteLength(s) > 256 * 1024))
    throw Object.assign(new Error('Mỗi nguồn được nhập tối đa 256 KiB.'), { status: 413 });

  if (!tex.trim()) throw Object.assign(new Error('Hãy nhập mã nguồn LaTeX.'), { status: 400 });

  tex = maskLiterals(tex.replace(/\r\n?/g, '\n'));
  bib = bib.replace(/\r\n?/g, '\n');
  const labels = new Set(), entries = new Set(), uses = [], rows = [];
  let total = 0;
  function report(kind, source, line, key) {
    total++;
    if (rows.length < 200) rows.push({ kind, source, line, key: key.length > 160 ? key.slice(0, 159) + '…' : key });
  }
  bibliography(bib, (key, line) => {
    if (entries.has(key)) report('duplicate-entry', 'bib', line, key);
    entries.add(key);
  }, report);
  const lineAt = lineLookup(tex);
  const command = /\\(label|ref|eqref|pageref|autoref|[cC]ref|cite[pt]?|autocite|parencite|textcite|nocite)(?![A-Za-z@])\*?/g;
  const args = /\s*(?:\[[^\[\]]*\]\s*){0,2}\{([^{}\\]*)\}/y;
  for (let m; (m = command.exec(tex));) {
    args.lastIndex = command.lastIndex;
    const match = args.exec(tex);
    if (!match) continue;
    command.lastIndex = args.lastIndex;
    const line = lineAt(m.index);
    const citation = m[1].includes('cite');
    const keys = citation || m[1].toLowerCase() === 'cref' ? match[1].split(',') : [match[1]];
    for (const part of keys) {
      const key = part.trim();
      if (!key || /\s/.test(key) || (m[1] === 'nocite' && key === '*')) continue;
      if (m[1] === 'label') {
        if (labels.has(key)) report('duplicate-label', 'tex', line, key);
        labels.add(key);
      } else uses.push({ key, line, citation });
    }
  }
  for (const { key, line, citation } of uses) {
    if (!(citation ? entries : labels).has(key))
      report(citation ? 'missing-entry' : 'missing-label', 'tex', line, key);
  }
  rows.sort((a, b) => (a.source === b.source ? a.line - b.line : a.source === 'tex' ? -1 : 1));
  return { rows, total, labels: labels.size, entries: entries.size };
}
