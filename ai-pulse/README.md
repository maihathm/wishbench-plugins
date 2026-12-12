# AI Pulse

Reads public feeds and the private source settings, keywords, story cache and last scan. Refresh sends HTTPS GET requests to the hosts below, including the URL path and query for a custom feed. Filters and scoring keywords stay local. Saving a story creates `inbox/ai-<id>.md`. The Hub activity log records scan counts and saved paths.

Feed hosts are `hn.algolia.com`, `huggingface.co`, `paperswithcode.co`, `trendshift.io`, `github.com`, `openai.com`, `deepmind.google`, `simonwillison.net`, `techcrunch.com`, `www.theverge.com`, `arstechnica.com`.

The summary preview contains selected story excerpts, titles, source names and links. Confirming it sends the prompt to the chosen Hub agent, which may use an external provider. The optional save instruction asks the agent to create a note. Opening an original article contacts its website in the browser.
