import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

export async function exercise(id, mod, ctx) {
  const plugin = mod.default;
  const run = (name, ...args) => {
    const cmd = plugin.commands[name]; return (typeof cmd === 'function' ? cmd : cmd.run)(args, ctx);
  };
  const route = (name, body = {}, query = {}) => plugin.routes[name]({ body, query, params: {} }, ctx);
  switch (id) {
    case 'tex-references': {
      const tex = String.raw`\ref{fig:loss} \citep[see][p. 2]{one,two}
\label{fig:loss} \label{fig:loss} % \cite{example}
\nocite{*} \begin{lstlisting}\cite{sample}\end{lstlisting}
\ref
  {sec:appendix} \verb*|\ref{example}|`;
      const bib = '@string{x="unused"}\r\n@article(one, title={Nested @misc{two, title={X}}})\r\n@book{one, title="T"}';
      const report = await route('POST /check', { tex, bib });
      assert.deepEqual(await run('check', tex, bib), report);
      assert.deepEqual(report.rows.map(r => [r.kind, r.source, r.line, r.key]), [
        ['missing-entry', 'tex', 1, 'two'], ['duplicate-label', 'tex', 2, 'fig:loss'],
        ['missing-label', 'tex', 4, 'sec:appendix'], ['duplicate-entry', 'bib', 3, 'one']
      ]);
      assert.equal((await run('check', String.raw`\ref{__proto__}\label{__proto__}`)).total, 0);
      assert.deepEqual((await run('check', 'Test', '@misc{,bad\n')).rows.map(r => r.kind), ['bib-key', 'bib-unclosed']);
      assert.throws(() => route('POST /check', { tex: [] }), { status: 400 });
      assert.throws(() => run('check', '文'.repeat(90000)), { status: 413 });
      const many = await run('check', '\\cite{x}\n'.repeat(201));
      assert.equal(many.total, 201);
      assert.equal(many.rows.length, 200);
      break;
    }
    case 'figure-index': {
      const report = await route('GET /index');
      assert.deepEqual(await run('list'), report);
      assert.deepEqual(report, { partial: false, rows: [
        { file: 'notes/results/ablation.md', kind: 'figure', title: 'Validation loss', heading: 'Ablation', line: 2 },
        { file: 'notes/results/ablation.md', kind: 'table', title: 'Model · Score', heading: 'Ablation', line: 4 }
      ] });
      const fixture = [
        '---', '![skip](x)', '---', '<!--', '![](x)', '-->', '    ![](x)',
        '~~~~', '```', '![sample](x)', '```', '~~~~', '![<svg/onload=x>][plot]',
        'A\\|B | C', ':--- | ---:', '![a](x) and ![b](y)', 'A | B', '--- | --- | ---'
      ].join('\r\n');
      const fake = {
        list: () => [{ name: 'big.md', size: 262145 }, { name: '../outside.md', size: 7 }, { name: 'x.md', size: fixture.length }],
        read: file => { assert.equal(file, 'notes/x.md'); return fixture; }
      };
      const partial = await plugin.commands.list.run([], fake);
      assert.equal(partial.partial, true);
      assert.deepEqual(partial.rows.map(r => [r.title, r.line]), [['<svg/onload=x>', 13], ['A\\|B · C', 14]]);
      fake.read = () => '![plot](x)\n'.repeat(251);
      const capped = await plugin.commands.list.run([], fake);
      assert.equal(capped.rows.length, 250);
      assert.equal(capped.partial, true);
      break;
    }
    case 'note-tasks': {
      const rows = await route('GET /tasks');
      assert.equal(rows.rows[0].line, 1); assert.equal(rows.partial, false);
      assert.match(await run('list'), /plan.md:1 Verify/); break;
    }
    case 'deadlines': {
      const [a, b] = await Promise.all([run('add', '2028-02-29 AoE', 'Demo'), run('add', '2028-02-29 AoE', 'Demo')]);
      assert.equal(a.id, b.id); assert.equal((await run('list')).length, 1); assert.match(await run('ics'), /20280301T115959Z/); break;
    }
    case 'note-cards': {
      assert.equal((await run('due')).rows.length, 1); await run('grade', 'scan', 'good');
      assert.deepEqual((await run('due')).rows, []); await assert.rejects(run('grade', 'scan', 'good'));
      break;
    }
    case 'experiment-board': assert.equal((await run('results', 'lab'))[0].result, 'baseline wins'); break;
    case 'writing-stats': {
      await run('goal', '5'); const d = await run('stats');
      assert.equal(d.total, 2); assert.equal(d.goal, 5); assert.equal((await run('stats')).history.length, 1); break;
    }
    case 'reading-habit': assert.equal((await run('next'))[0].slug, 'one'); assert.equal((await run('stats')).streak, 1); break;
    case 'related-papers': assert.deepEqual((await run('related', 'one'))[0].tags, ['ssm']); break;
    case 'cite-check': assert.deepEqual((await run('scan')).rows.map(r => r.kind), ['unread', 'missing']); break;
    case 'focus-timer': {
      const r = await run('start', '25', 'Read'); await assert.rejects(run('start', '10')); await assert.rejects(run('stop', 'wrong'));
      await run('stop', r.active.id); assert.equal((await run('status')).sessions.length, 1); break;
    }
    case 'repo-watch': {
      await run('add', 'Lab/One');
      let requests = 0;
      const api = async (url, init) => {
        assert.equal(new URL(url).hostname, 'api.github.com'); assert.equal(init.redirect, 'error'); requests++;
        return Response.json(url.endsWith('latest') ? { tag_name: 'v1' } : { stargazers_count: 12 });
      };
      const fetchAt = (now, transport = api) => mod.refresh(ctx, 'lab/one', transport, now);
      const started = Promise.withResolvers(), pending = Promise.withResolvers();
      const first = fetchAt(0, async (...args) => {
        const response = await api(...args);
        started.resolve();
        await pending.promise;
        return response;
      });
      await Promise.race([started.promise, first.then(() => assert.fail('Expected an HTTP request'))]);
      try {
        await run('add', 'lab/second');
        await fetchAt(1);
        assert.equal(requests, 1);
      } finally { pending.resolve(); await first; }
      assert.equal((await run('list')).length, 2);
      await fetchAt(3599999); assert.equal(requests, 1);
      assert.equal((await fetchAt(3600001)).tag, 'v1'); assert.equal(requests, 2);
      const offline = await fetchAt(7200001, async () => { throw new Error('offline'); });
      assert.equal(offline.stars, 12); assert.equal(offline.tag, 'v1'); assert.equal(offline.error, 'offline');
      break;
    }
    case 'ai-pulse': {
      await assert.rejects(mod.fetchText('https://openai.com/start', { transport: async (url, opts) => {
        assert.equal(opts.redirect, 'manual'); assert.equal(new URL(url).hostname, 'openai.com');
        return new Response('', { status: 302, headers: { location: 'https://other.invalid/feed' } });
      } }));
      await assert.rejects(mod.fetchText('https://openai.com/start', { transport: async () => new Response('a'.repeat(1200001)) }));
      const items = ['one', 'two'].map((title, i) => ({ id: 'audit' + i, state: 'new', url: 'https://example.org/' + title, published: ctx.today(), title, category: 'news', sourceName: 'Demo', score: 0 }));
      await ctx.writeJson('@data/items.json', items);
      await route('POST /config', { keywords: [] });
      const d = await route('GET /items', {}, { window: 'all', q: 'one' });
      assert.equal(d.counts.all, 1); assert.deepEqual(d.config.keywords, []);
      await Promise.all([run('save', 'audit0'), run('save', 'audit1')]);
      const note = path.join(ctx.root, 'inbox/ai-audit0.md');
      await fs.appendFile(note, '\nPersonal annotation.'); await run('save', 'audit0');
      assert.match(await fs.readFile(note, 'utf8'), /Personal annotation/);
      const saved = await route('GET /items', {}, { state: 'saved', window: 'all' }); assert.equal(saved.items.length, 2);
      const { text } = await route('POST /summary-prompt', { itemId: 'audit0', lang: 'en' }); assert.match(text, /quoted data/);
      await fs.writeFile(path.join(ctx.root, 'plugins/_data/ai-pulse/items.json'), '{broken');
      await assert.rejects(run('save', 'audit0'));
      await ctx.writeJson('@data/items.json', saved.items); break;
    }
  }
}
