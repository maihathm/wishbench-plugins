# Figure and table index

Open the index to find figures and pipe tables across Markdown files in `notes/`. Search by caption (image alt text), column header, nearest Markdown heading or filename. Filter by figure or table. Each result gives the note path and 1-based source line. **Open file** opens the note in the Hub editor. **Refresh** rescans after an edit. The CLI returns the same rows and a `partial` flag:

```sh
mynas plugin run figure-index list
```

For example, this note contributes a figure on line 2 and a table on line 4:

```md
## Ablation
![Validation loss](figures/loss.png)

| Model | Loss |
| --- | ---: |
| Baseline | 0.35 |
```

Use one Markdown image per line, with an inline destination or an explicit reference such as `![Loss][plot]`. For tables, place a pipe-delimited header above a matching delimiter row with at least three hyphens per cell. Outer pipes are optional. Escape literal pipes inside cells. Fenced examples, indented code, leading YAML front matter and HTML comment lines are skipped. Inline prose images, HTML figures and TeX floats are outside the index.

A scan allows four seconds, 3,000 directory entries and 4 MiB of Markdown in total. It skips notes larger than 256 KiB or containing a line longer than 8,192 characters, and returns up to 250 rows. The UI and CLI flag results cut short by a limit or a file disappearing during the scan.

## Data access

The manifest requests only `read:notes`. The plugin lists note directories and reads Markdown text through the Hub. The bridge returns the matching titles, headings, paths and line numbers to the iframe. Search and filtering run in the iframe. Image destinations are never requested or opened. The plugin writes nothing. The plugin sends no data to external services or agents.
