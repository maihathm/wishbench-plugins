import assert from 'node:assert/strict';
import { lint } from './lint.mjs';

export default {
  routes: { 'POST /check': ({ body }) => lint(body?.tex, body?.bib) },
  commands: { check: { description: 'Check literal LaTeX source against optional BibTeX source.',
    run: ([tex, bib]) => lint(tex, bib) } },
  test() {
    const tex = String.raw`% \cite{ignored}
\ref{eq:cost} \citep[p. 2]{known,missing}
\label{eq:cost} \label{eq:cost}
\verb|\ref{example}|
\begin{verbatim}
\cite{example}
\end{verbatim}`;
    const bib = '@article(known, title={Energy (revised)})';
    assert.deepEqual(lint(tex, bib).rows, [
      { kind: 'missing-entry', source: 'tex', line: 2, key: 'missing' },
      { kind: 'duplicate-label', source: 'tex', line: 3, key: 'eq:cost' }
    ]);
  }
};
