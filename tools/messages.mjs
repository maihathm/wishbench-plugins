// The sandbox cannot fetch JSON. Ship only the translations a plugin uses.
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
export const languages = ['en', 'zh-CN', 'ja', 'ko', 'es'];

export async function catalogs() {
  const dictionaries = {};
  for (const lang of languages) {
    dictionaries[lang] = JSON.parse(await fs.readFile(path.join(root, 'public/i18n', lang + '.json'), 'utf8'));
  }
  return dictionaries;
}

export async function bundle(dir, dictionaries, { cli = false } = {}) {
  const files = (await fs.readdir(dir)).filter(f => f.endsWith('.mjs'));
  if (!cli) files.push('ui/app.js', 'ui/view.js');
  const source = (await Promise.all(files.map(f => fs.readFile(path.join(dir, f), 'utf8')))).join('\n');
  const keys = Object.keys(dictionaries.en).filter(key => source.includes("'" + key + "'") || source.includes(JSON.stringify(key)));
  const output = {};
  for (const lang of languages) {
    output[lang] = Object.fromEntries(keys.map(key => [key, dictionaries[lang][key]]));
  }
  const json = JSON.stringify(output, null, 2);
  return cli ? json + '\n' : 'const messages = ' + json + ';\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const dictionaries = await catalogs();
  for (const e of await fs.readdir(root, { withFileTypes: true })) {
    const dir = path.join(root, e.name);
    if (e.isDirectory() && await fs.stat(path.join(dir, 'plugin.json')).catch(() => null)) {
      await fs.writeFile(path.join(dir, 'ui/messages.js'), await bundle(dir, dictionaries));
      if (e.name === 'ai-pulse') await fs.writeFile(path.join(dir, 'cli-messages.json'), await bundle(dir, dictionaries, { cli: true }));
    }
  }
}
