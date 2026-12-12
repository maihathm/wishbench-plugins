import assert from 'node:assert/strict';
import { indexNote, scan } from './index.mjs';

export default {
  routes: { 'GET /index': (_, ctx) => scan(ctx) },
  commands: { list: { description: 'List figures and tables with their note paths and line numbers.',
    run: (_, ctx) => scan(ctx) } },
  test() {
    const rows = [];
    indexNote('# Ablation\r\n![Loss](fig.pdf)\r\n\r\nTrial | Loss\r\n--- | :---:\r\nA | 1\r\n~~~md\r\n![Example](x)\r\n~~~', row => rows.push(row));
    assert.deepEqual(rows, [
      { kind: 'figure', title: 'Loss', heading: 'Ablation', line: 2 },
      { kind: 'table', title: 'Trial · Loss', heading: 'Ablation', line: 4 }
    ]);
  }
};
