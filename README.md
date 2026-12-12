# Wishbench plugins

These plugins for [Wishbench](https://github.com/maihathm/wishbench) were built with AI assistance and are provided as is. Each directory below installs independently. Open **Plugins → Pending approval** to inspect a proposal and approve the version you reviewed. Market downloads also arrive there. Approval belongs to the Hub owner.

| Plugin | What it does | What the plugin can access |
| --- | --- | --- |
| [AI Pulse](ai-pulse/) | Filter AI papers, repositories and news, save a story, or preview a summary request. | Contacts the feed hosts listed in its manifest and creates Markdown files in the inbox. |
| [Note tasks](note-tasks/) | List unchecked tasks with their source file and line number. | Reads notes. |
| [Deadlines](deadlines/) | Track upcoming and overdue dates, including Anywhere on Earth, and export calendar text. | Private plugin data only. |
| [Note cards](note-cards/) | Turn question-and-answer lines in notes into scheduled reviews. | Reads notes. Review history stays in private plugin data. |
| [Experiment board](experiment-board/) | Browse experiment outcomes by project, including negative results and GPU hours. | Reads research projects. |
| [Writing stats](writing-stats/) | Count draft words, set a goal and see daily totals. | Reads the blog area. Scans drafts and keeps its own history. |
| [Reading habit](reading-habit/) | See library status, publication years, a reading streak and suggestions. | Reads papers. |
| [Related papers](related-papers/) | Find papers in your library that share tags, authors or vocabulary. | Reads papers, including their notes. |
| [Citation check](cite-check/) | Find missing citations and cited papers with no recorded reading. | Reads notes, blog drafts and paper metadata. The Hub grants access at the area level. |
| [Focus timer](focus-timer/) | Time a focus session and see the session log and weekly total. | Private plugin data only. |
| [Repository watch](repo-watch/) | Follow GitHub stars and releases, including while offline. | Contacts only GitHub’s API. Refresh sends the owner/repository in the request path. Measurements are cached privately. |
| [LaTeX reference check](tex-references/) | Check a pasted manuscript for missing references and duplicate keys, with line numbers. | Processes pasted LaTeX and BibTeX on the Hub with zero permissions. |
| [Figure and table index](figure-index/) | Find Markdown figures and tables by heading, title or note, then open the source. | Reads notes. Image destinations are never loaded. |

Plugin data lives under `plugins/_data/<id>/` in the workspace. The UI follows the Hub’s language and theme. Each plugin’s README describes its local reads, writes and outbound data. Manifests and controls support English, Vietnamese, Simplified Chinese, Japanese, Korean and Spanish. The eleven plugins without network permission process data locally.

Workspace scans allow four seconds, 3,000 directory entries and 4 MiB per scan. Individual Markdown, metadata and experiment files have a 256 KiB limit. Related Papers allows 64 KiB per paper note. Markdown scanners flag partial results for oversized files or lines longer than 8,192 characters. The paper library and experiment board show an error if their scan exceeds a limit. Private JSON files have an 8 MiB read and write limit.

## Using the plugins

Prefix each example below with `mynas plugin run`. Run `mynas plugin show <id>` to list commands and routes.

### AI Pulse

Open **Sources and keywords** to enable feeds and enter one scoring keyword per line. Clearing the list turns off keyword bonuses. Refresh on demand, or run `ai-pulse fetch week hf-papers`. Use `ai-pulse top` or `ai-pulse digest week` to read the cache. Custom feeds and redirects must use HTTPS on an exact host in [the manifest](ai-pulse/plugin.json).

**Save to inbox** creates `inbox/ai-<id>.md`. Saving again preserves the existing file, including annotations. **Summarize** opens the Hub’s prompt preview, where you can choose the agent and model. Confirming sends selected excerpts and links to that agent. Scoring keywords stay local. Filters apply to the digest, and the category and status counts show what selecting each option would return.

### Note tasks

Write a Markdown list item such as `- [ ] Verify the baseline`. Open the plugin or run `note-tasks list`. Fenced examples and completed tasks are skipped. The scan shows up to 250 matches across nested notes. The workspace scan limits below apply. Both UI and CLI mark partial results.

### Deadlines

Run `deadlines add "2028-02-29 AoE" "Camera-ready paper"` or enter an ISO time with an explicit offset, such as `2028-02-29T18:00+07:00`. An AoE deadline ends at 23:59:59 UTC−12. The UI displays local times and lists overdue entries separately. Use **Export .ics** to select the calendar text, or run `mynas plugin run deadlines ics > deadlines.ics`.

### Note cards

Add `- [card:scan] What operation combines the states? :: A prefix scan.` to a note. Keep the ID when editing the question or moving the note. Open the plugin, reveal the answer and grade it. Repeated successes grow the interval from one day to six days and then by an ease factor. **Review again** returns the card the next day. Duplicate IDs are flagged. CLI examples are `note-cards due` and `note-cards grade scan good`.

### Experiment board

A project contributes results from `research/<project>/status.json`. The board shows ideas with a recorded result and an outcome of `pos`, `neg`, `kill`, `stop` or `done`. Select a project in the UI or run `experiment-board results lab`.

### Writing stats

Open the plugin or run `writing-stats stats` to count prose in Markdown under `blog/_drafts/`. The count skips front matter and fenced code. A complete scan records the latest total for that UTC day. The UI shows the last 30 recorded days. Use `writing-stats goal 5000` to set a total draft word goal, or set zero to clear it.

### Reading habit

Run `reading-habit stats` for the status and year breakdown and 35-day heatmap. Activity comes from each paper’s latest `last_read` in `meta.yaml`. Multiple reads of one paper on earlier days cannot be reconstructed from that field. The current streak can end today or yesterday. `reading-habit next` suggests up to five unfinished papers, prioritizing those in progress, then stars.

### Related papers

Choose a paper or run `related-papers related <paper-slug>`. Each shared tag adds four points, each shared author adds three, and up to five shared terms add one apiece. Terms come from the abstract, summary and paper notes up to 64 KiB. Results list the actual matches and link to the local paper.

### Citation check

Run `cite-check scan` or open the plugin. Write citations as Pandoc-style `@citekey` or `@paper-slug`, DOI strings, arXiv IDs prefixed with `arXiv:`, or arXiv abstract/PDF links. The scanner checks notes and blog drafts against library metadata and shows the source line for each finding. A reading/done status or a recorded last-read date counts as reading. A partial notice appears when scan limits or the 300-finding limit are reached.

### Focus timer

Start a session in the UI or run `focus-timer start 25 "Review results"`. The timer uses a saved start time, so closing the page preserves the session. End early using the active session ID from `focus-timer status`. Weekly totals count elapsed focus minutes since Monday 00:00 UTC, splitting sessions that cross that boundary.

### Repository watch

Use `repo-watch add owner/repo`, then `repo-watch refresh owner/repo`. Stars and latest releases use separate GitHub endpoints. The plugin alternates them on eligible refreshes, reserving the hourly slot before the request, including on failure. Opening the plugin or running `repo-watch list` reads the cache. A failed refresh leaves the last successful measurements visible.

## Review a plugin

1. Start with its manifest. Check each workspace area and each network host against the feature you intend to use.
2. Read the route and command handlers in `server.mjs` and follow their local imports. Stateful plugins serialize changes from the UI and CLI. AI Pulse uses an exclusive temporary file and a hard link to publish a complete inbox note without replacing a file.
3. Inspect the external scripts under `ui/`. Data is rendered with DOM text nodes. The bridge supplies the theme variables, API calls, Hub navigation and AI Pulse’s prompt preview.
4. Run the offline tests using Node 22. In a disposable Hub workspace, copy the plugin directory into `plugins/_proposed/`, run `mynas plugin check <id>`, then use **Review code → Approve & enable**.

If a worker is forcibly terminated during a mutation, its private `mutation.lock` directory can remain. Stop the Hub and any plugin CLI processes before removing that empty directory. The plugin deliberately leaves the state files intact. AI Pulse’s save operation requires hard-link support on the inbox filesystem.

## Test and add a plugin

```sh
node test.mjs
```

The dependency-free suite loads every manifest and server, checks UI assets and translations, exercises commands and routes against temporary fixtures, and runs each plugin’s sandbox-compatible self-test. CI runs the same command with Node 22 on Linux, macOS and Windows.

For the optional Linux browser test, use a Hub checkout with its Playwright installation and Chromium already available. The test creates a fresh workspace, approves each plugin through the Hub, compares the approval hash with the package, runs its CLI command and exercises its UI. It checks the served CSP, iframe sandbox and visible API error handling. Network plugins use seeded cache data. Feed parsing, redirects and the GitHub request budget are exercised in offline unit tests.

```sh
node tests/hub-ui.mjs ../whub/research-hub /tmp/wishbench-plugin-screens
```

To add a plugin, copy the layout of the closest example. Use a matching folder and manifest ID, version 1.0.0, Vietnamese source text, English and Vietnamese manifest entries, and the smallest necessary permission list. Put UI code and styles in external files and use the bridge theme variables. Add the plugin’s permission expectation to `test.mjs`, fixture assertions to `tests/contracts.mjs`, and a command and UI interaction to `tests/hub-ui.mjs`.

Add new Vietnamese strings to the five dictionaries in `public/i18n/`, then run `node tools/messages.mjs` to package just the strings used by each plugin. When working alongside Wishbench, its `i18n-add.mjs` helper accepts a JSON object mapping Vietnamese keys to the five translations. Run `node tools/i18n-check.mjs` to verify the dictionaries and packaged UI strings, then `node test.mjs` before proposing the plugin.

## Registry handoff

`registry-draft.json` contains the reviewed package hashes and host lists. After pushing, check out the published revision and generate release entries with the Hub's registry tool. Compare all thirteen hashes with the draft and use the published commit in the market entries.

```sh
node ../whub/research-hub/tools/registry.mjs . HEAD maihathm/wishbench-plugins
```

## License

Apache-2.0. See [LICENSE](LICENSE).
