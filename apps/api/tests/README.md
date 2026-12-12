# API test map

`bun test` runs these tests and the unit tests beside `../src/` modules (`src/errors.test.ts`, `src/logging.test.ts`). Never run them with Vitest. Run `cd apps/api && bun test <folder or file>`. `tests/release` and `tests/docker` are selected by those exact paths from package scripts and CI, and the default run skips them.

A test file's name is unique inside this tree. A file named `<feature>.test-support.ts` holds helpers shared by the split files beside it; it has no tests.

## Shared harness

- [helpers/app.ts](helpers/app.ts): `testApp()` builds a fresh app with an isolated store and captured logs, plus JSON request options.
- [helpers/accounts.ts](helpers/accounts.ts): an accounts-mode workspace, members and signed-in browsers.
- [helpers/mcp-client.ts](helpers/mcp-client.ts): an in-process MCP SDK client over a real app.
- [helpers/fake-provider.ts](helpers/fake-provider.ts): a fake assistant provider server.
- [helpers/process.ts](helpers/process.ts): child cleanup, port probes, bounded startup retries and readiness deadlines. [helpers/until.ts](helpers/until.ts): bounded condition polling while application timers are frozen. Both have their own tests beside them.
- [helpers/temp-folder.ts](helpers/temp-folder.ts): `tempFolder(prefix)` makes a folder under the OS temp folder and removes it when the test finishes, after the `afterEach` hooks. Its own test sits beside it.
- [helpers/docker.ts](helpers/docker.ts), [helpers/seed-usage.ts](helpers/seed-usage.ts), [helpers/disk-shim.ts](helpers/disk-shim.ts), [helpers/redirected-provider-main.ts](helpers/redirected-provider-main.ts): the image, usage seeding, disk-failure and provider-redirect helpers.
- [fixtures/](fixtures/): static editor assets and an image server for MCP tests.

## Folders

| Folder | Covers |
| --- | --- |
| `accounts/` | Accounts mode as a whole. Root files: the accounts clock, the fixture's refusal mapping, event streams and stream pruning. |
| `accounts/identity/` | Sign-up, sign-in, passwords, sessions, users, setup, backoff and shared handles. |
| `accounts/links/` | Invites, resets, agent tokens and link revocation. |
| `accounts/config/` | Accounts-mode configuration, the database file, its process and its start lines. |
| `accounts/mode/` | The accounts-mode server: chart and event routes, guards, logging, MCP links, OpenAPI, pages and sign-out. |
| `accounts/attribution/` | Who wrote each chart and the assistant record per member, the attributed store, pruning, races and startup. |
| `accounts/member-scope/` | MCP edits scoped to the requesting member's open chart. |
| `assistant-proxy/` | The assistant proxy: keyring, week boundaries; `settings/` (access, catalog, keys, limits, policy, validation) and `turn/` (concurrency, errors, lifecycle, refusals, streams, weekly usage limits and reports). |
| `backup/` | Backup and restore: snapshots, the command, routes, write holds, formats, streaming and recovery. |
| `boundaries/` | The Biome plugin's allowed and rejected source patterns. |
| `cli/` | The `openstudio local` command: arguments and usage lines, startup output, signals and shutdown, asset checks, folder failures and the folder token. |
| `db/` | Database migrations and the sign-in library's schema. |
| `deploy/` | The publish workflow and the compose file's published image. |
| `docker/` | The container image over a real Docker daemon (outside the default run). |
| `docs/` | The documented flags, environment variables and refusals match the server. |
| `events/` | The events stream with real folders and watchers: writes, heartbeats, recovery and shutdown. |
| `file-store/` | The production file store: charts, review, folder lock, uploads and origin. |
| `http/` | The public HTTP contract through `app.request()` (statuses, schemas, request ids) and the server over a real socket. |
| `http-store/`, `http-theme-store/` | The shared store contracts run through the HTTP store and the file store. |
| `local-mode/` | Local mode's guards (Host, Origin, token), served editor and assets, dev proxy, and the `--token` flag. |
| `logs/` | Log files: records, argument logging, rotation and levels. |
| `mcp/` | The MCP server: tools (create, change, read, inspect, render), maps (choropleth, symbols, uploaded boundaries, loading), transport, guards, budgets and conformance. |
| `pages/` | Server-rendered pages: sign-in, setup, invite, reset, countdown, fonts and styles. |
| `presence/` | Which chart each tab reports as open, per member and per route. |
| `public-mode/` | Public URL mode: settings and flags, start lines, sign-in, cookies, origin checks and the wrong-token limit. |
| `release/` | The packed package and binaries, `install.sh` and the tag check (outside the default run). |
| `routes/` | Chart, assistant and admin route handlers; `accounts/` holds the accounts routes. |
| `system/` | The System status and storage facts and their guard. |
| `theme-store/`, `theme-routes/` | The file theme store (integrity, lifetimes, publishing, workspace default) and the theme HTTP routes (writes, preconditions, fonts, OpenAPI). |
