import assert from 'node:assert/strict';
import test from 'node:test';
import plugin from '../server.mjs';

test('pasted sources are bounded and malformed input returns visible findings', () => {
  assert.throws(() => plugin.commands.check.run(['x'.repeat(262145)]), { status: 413 });
  const report = plugin.commands.check.run(['\\cite{missing}\n', '@article{broken']);
  assert.deepEqual(report.rows.map(row => row.kind), ['missing-entry', 'bib-key', 'bib-unclosed']);
});

test('the route checks each source byte limit before inspecting its contents', () => {
  const check = (tex, bib) => plugin.routes['POST /check']({ body: { tex, bib } });
  assert.throws(() => check(' '.repeat(262145)), { status: 413 });
  assert.throws(() => check('Draft', '文'.repeat(87382)), { status: 413 });
  assert.equal(check('x'.repeat(262144), '文'.repeat(87381)).total, 0);
  assert.throws(() => check('   '), { status: 400 });
});
