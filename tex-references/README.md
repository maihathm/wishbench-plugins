# LaTeX reference check

Paste the LaTeX for your draft and the BibTeX entries it cites, then select **Check draft**. Each finding names the key and the 1-based source line. A label can appear after its first reference. For example, `\cite{lee2025}` with no matching BibTeX entry produces a missing-entry finding at the citation.

The checker recognizes literal keys in `\label`, `\ref`, `\eqref`, `\pageref`, `\autoref`, `\cref`, `\Cref`, `\cite`, `\citep`, `\citet`, `\autocite`, `\parencite`, `\textcite` and `\nocite`. It accepts starred commands, comma-separated citation and cleveref lists, and up to two simple optional arguments. It checks duplicate labels, duplicate BibTeX keys, missing targets, and malformed BibTeX entry headers or unclosed entries. It skips LaTeX percent comments, inline `\verb`, and verbatim, verbatim*, lstlisting, minted and comment environments.

This is a source check. Include the relevant text from multi-file drafts yourself. Macro expansion, conditionals, nested optional arguments, bibliographies written with `\bibitem` and full TeX/BibTeX syntax validation are outside its scope. Omitting the bibliography flags every explicit citation as missing. The limit is 256 KiB per input and 200 displayed findings. The total includes all findings.

## Data access

The manifest requests zero permissions. Clicking **Check draft** sends the two input strings through the iframe bridge to this plugin on your Hub. The plugin processes them in memory, returns the report to the iframe and writes nothing. The plugin sends no data to external services or agents. It does not read workspace files, run TeX or resolve includes.

The CLI accepts literal source strings as arguments. For example, in a POSIX shell:

```sh
mynas plugin run tex-references check '\ref{fig:loss} \cite{lee}' '@article{lee, title={Loss}}'
```

For confidential drafts, use the iframe to keep the source out of shell history.
