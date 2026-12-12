import fs from 'node:fs/promises';
import path from 'node:path';
import { limit, readText } from './bounded.mjs';

export async function scan(ctx, indexNote, { totalBytes = 4 * 1024 * 1024, maxEntries = 3000, timeoutMs = 4000 } = {}) {
  const end = performance.now() + timeoutMs;
  const rows = [];
  let remaining = totalBytes, entries = 0, partial = false;

  function checkTime() {
    if (performance.now() >= end) throw limit();
  }

  async function directory(rel) {
    let dir = ctx.root;
    for (const part of rel.split('/')) {
      checkTime();
      dir = path.join(dir, part);
      if (!(await fs.lstat(dir)).isDirectory()) throw new Error('Tệp không hợp lệ');
    }
    return dir;
  }

  async function list(rel) {
    const children = [];
    const source = ctx.root ? await fs.opendir(await directory(rel)) : await ctx.list(rel);
    for await (const entry of source) {
      checkTime();
      if (++entries > maxEntries) throw limit();
      if (!entry.name || entry.name.startsWith('.') || /[\\/\x00-\x1f]/.test(entry.name)) continue;
      if (!ctx.root) children.push(entry);
      else if (entry.isDirectory() || entry.isFile()) children.push({ name: entry.name, dir: entry.isDirectory() });
    }
    return children.sort((a, b) => a.name.localeCompare(b.name));
  }

  async function read(rel, child) {
    const max = Math.min(remaining, 256 * 1024);
    if (ctx.root) return readText(path.join(await directory(rel), child.name), max);
    if (child.size > max) throw limit();
    const text = await ctx.read(rel + '/' + child.name);
    const bytes = Buffer.byteLength(text);
    if (bytes > max) throw limit();
    return { text, bytes };
  }

  async function walk(dir) {
    checkTime();
    let children;
    try { children = await list(dir); }
    catch (err) {
      if (err.code !== 'ENOENT') throw err;
      if (dir !== 'notes') partial = true;
      return;
    }
    for (const child of children) {
      checkTime();
      const file = dir + '/' + child.name;
      if (child.dir) { await walk(file); continue; }
      if (!/\.md$/i.test(child.name)) continue;
      let data;
      try { data = await read(dir, child); }
      catch (err) {
        if (!['ELIMIT', 'ENOENT'].includes(err.code)) throw err;
        partial = true;
        continue;
      }
      remaining -= data.bytes;
      checkTime();
      if (data.text.split(/\r\n?|\n/).some(line => line.length > 8192)) { partial = true; continue; }
      indexNote(data.text, row => {
        if (rows.length === 250) throw limit();
        rows.push({ file, ...row });
      });
    }
    checkTime();
  }

  try { await walk('notes'); }
  catch (err) {
    if (err.code !== 'ELIMIT') throw err;
    partial = true;
  }
  return { rows, partial };
}
