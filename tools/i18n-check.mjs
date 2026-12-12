import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { bundle, catalogs, languages } from './messages.mjs';

export async function checkTranslations(root) {
  const dictionaries = await catalogs();
  const keys = Object.keys(dictionaries.en).sort();
  for (const lang of languages) {
    assert.deepEqual(Object.keys(dictionaries[lang]).sort(), keys, lang);
    for (const key of keys) assert.ok(dictionaries[lang][key]?.trim(), lang + ' missing ' + key);
  }
  let count = 0;
  for (const e of await fs.readdir(root, {withFileTypes: true})) {
    if (!e.isDirectory()) continue;
    const dir = path.join(root, e.name);
    if (!await fs.stat(path.join(dir, 'plugin.json')).catch(() => null)) continue;
    const packed = (await fs.readFile(path.join(dir, 'ui/messages.js'), 'utf8')).replaceAll('\r\n', '\n');
    assert.equal(packed, await bundle(dir, dictionaries), e.name + ': run node tools/messages.mjs');
    if (e.name === 'ai-pulse') {
      const cli = await fs.readFile(path.join(dir, 'cli-messages.json'), 'utf8');
      assert.equal(cli.replaceAll('\r\n', '\n'), await bundle(dir, dictionaries, { cli: true }));
      const server = await fs.readFile(path.join(dir, 'server.mjs'), 'utf8');
      for (const [, key] of server.matchAll(/\bcliText\('([^']+)'\)/g)) assert.ok(dictionaries.en[key], key);
    }
    for (const file of ['app.js', 'view.js']) {
      const source = await fs.readFile(path.join(dir, 'ui', file), 'utf8');
      for (const match of source.matchAll(/\b(?:__|start)\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')/g)) {
        const key = match[1] === undefined ? match[2].replaceAll("\\'", "'") : JSON.parse('"' + match[1] + '"');
        assert.ok(dictionaries.en[key], e.name + ' missing ' + key);
      }
    }
    count++;
  }
  return count + ' plugins, ' + keys.length + ' Vietnamese source strings, ' + languages.length + ' dictionaries';
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  console.log(await checkTranslations(path.resolve(import.meta.dirname, '..')));
}
