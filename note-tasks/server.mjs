import { markdown } from './markdown.mjs';
import assert from 'node:assert/strict';

function tasks(markdown) {
  const result = [];
  let fence = '';
  for (const [index, line] of markdown.split(/\r?\n/).entries()) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = '';
      continue;
    }
    if (marker) { fence = marker[1]; continue; }
    const box = /^\s*(?:[-+*]|\d+[.)])\s+\[ \]\s+(.+?)\s*$/.exec(line);
    if (box) result.push({ line: index + 1, text: box[1] });
  }
  return result;
}

async function collect(ctx) {
  const rows = [];
  let truncated = false;
  const partial = await markdown(ctx, 'notes', (file, text) => {
    for (const row of tasks(text)) if (rows.length < 250) rows.push({ file, ...row });
    else truncated = true;
  });
  return { rows, partial: partial || truncated };
}

export default {
  routes: { 'GET /tasks': (_, ctx) => collect(ctx) },
  commands: { list: async (_, ctx) => {
    const { rows, partial } = await collect(ctx);
    return [...rows.map(r => r.file + ':' + r.line + ' ' + r.text), ...(partial ? ['[partial]'] : [])].join('\n');
  } },
  async test(ctx) {
    assert.deepEqual(tasks('- [x] done\r\n  - [ ] viết\r\n```md\n- [ ] sample\n```\n1. [ ] edit'), [
      { line: 2, text: 'viết' }, { line: 6, text: 'edit' }
    ]);
    assert.deepEqual(tasks('~~~~\n~~~\n- [ ] hidden\n~~~~\n- [ ] real'), [{ line: 5, text: 'real' }]);
    const fake = {
      list: async dir => dir === 'notes' ? [{ name: 'nested', dir: true }] : [{ name: 'x.md', dir: false }],
      read: async file => { assert.equal(file, 'notes/nested/x.md'); return '- [ ] check'; }
    };
    assert.deepEqual((await collect(fake)).rows, [{ file: 'notes/nested/x.md', line: 1, text: 'check' }]);
    assert.equal(await markdown({ list: async () => [{ name: 'huge.md', size: 999999 }] }, 'notes', () => assert.fail()), true);
  }
};
