# Repository watch

Reads and writes watched repository names, cached stars, release tags, errors and check times in private `@data/repos.json`. On refresh it sends the selected owner/repository in an HTTPS GET to `api.github.com` for public stars or the latest release. Requests include Accept and User-Agent headers.

The plugin uses no GitHub token. Opening the UI reads the local cache.
