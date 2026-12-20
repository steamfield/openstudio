# RFC 16 technical design: Local mode

> **Status:** REVIEWED (2026-11-30, devil's-advocate; findings folded); signed off 2026-11-30 with the recommended defaults; Open decisions 11 to 15, raised while planning, decided 2026-11-30; 16 (themes stay in the browser) decided 2026-12-01. Progress: phase 0 (workspace migration) done, tag `export-embed-phase-1`, merged to main 2026-12-01 with the export-embed sprint; phase 1a's first part (the `packages/library` move and the local server skeleton, plan phase 1) done on `deliver/local-mode`, tag `local-mode-phase-1`; the file store and HTTP surface (plan phase 2) done, tag `local-mode-phase-2`; the editor on files (plan phase 3, the rest of 1a) done, tag `local-mode-phase-3`; live outside changes (plan phase 4, RFC phase 1b) done, tag `local-mode-phase-4`; distribution (plan phase 5, RFC phase 2) done, tag `local-mode-phase-5`; final review fixes landed and merged to main 2026-12-01. Phase 3 (MCP) merged to main 2026-12-02 through [six delivery phases](../sprint-mcp.md). This RFC is complete.
> **Product plan:** [16 API, CLI and MCP](../../16-api-and-automation.md) (this RFC covers only its phase 1 part, local mode; the multi-user API, tokens and remote MCP get their own RFC after 12 and 13)
> **Design boards:** `LocalMode` on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z) (drawn 2026-11-30): the library and editor states with the folder copy, the two new notices and the command's output.
> **Execution plan:** [sprint-local-mode.md](../sprint-local-mode.md) (phases 1a, 1b, 2). Phase 3 (MCP): [sprint-mcp.md](../sprint-mcp.md), written 2026-12-02 (Open decision 15); it revises the tool list and adds the agent feedback design and the editor's handling of agent changes.
> **Depends on:** RFC 03 and RFC 20 (done: `ChartStore`, the operations registry). Phase 3 (MCP) also needs RFC 19's per-operation input schemas and evaluation set, and RFC 21's browser-free PNG for images. Blocks RFC 12, which adds accounts to the server this RFC creates. Ordering against RFC 11: Open decision 2.
> **Written against:** main at 4c98448, OpenChart 9.6.1

## Summary

The repo becomes a Bun workspace: `src/core` (with the samples and the fixtures its tests use) moves to `packages/core`, and later the store contract and chart records move to `packages/library`. A new `apps/api/` package holds a Hono app on `Bun.serve`. `openstudio local [folder]` serves the built editor on 127.0.0.1 and implements `ChartStore` over `.studio.json` files in the folder; the editor finds the server through a meta tag the server injects, and uses IndexedDB exactly as today when the tag is absent. A later phase mounts an MCP endpoint on the same app over the same operations. Local mode holds no provider key.

## Current state

- One Vite app at the root: `package.json:2-8` (`@opendata-ai/openstudio`, private, `vite` dev on 6007), `vite.config.ts:7`, one `tsconfig.json` including `src` (`:20`), Vitest projects `core` (node, `vitest.config.ts:7`) and `app` (browser, `:16`), Playwright building `dist` and serving it with `scripts/serve-dist.mjs` (`playwright.config.ts:30`). Bun 1.4.2 (`package.json:54`).
- `src/core` has an enforced boundary: OpenChart core and engine, d3-dsv and the root `package.json` only (`src/core/core-boundary.test.ts:12-18`), no browser globals by regex (`:21-31`); its tests may also import `src/test` and `src/samples` (`:34`), and 105 core test files do (`test/fixtures/*`, `test/table-fixtures`, `test/json-pointers`, `samples/patterns`), all of which import only core. Core uses `Blob` (`src/core/project.ts:38`, `:74`). The operations sprint chose a folder over a package and named local mode as the consumer that reopens it (`plans/archive/sprint-operations-library.md:70`). 213 files outside `src/core` import it.
- `ChartStore` (`src/store/types.ts:55-82`) has caller-owned meta: "The store knows nothing about projects" (`:4`). The contract suite (`src/store/contract.test.ts`) expects `put` to return `{ ...record.meta, revision: 1 }` (`:18`, `:135`), orders `list` by the caller's `updatedAt` (`:63-72`) and covers `purge` (`:107-123`); its fixture is `chartFixture` (`src/test/chart-fixtures.ts:12-30`, which imports `charts/`).
- The store is chosen in `openStore` (`src/store/open-store.ts:45-66`) and wrapped by `bootstrapLibrary` (`src/charts/bootstrap.ts:94-115`: legacy migration, a first-run sample behind a `localStorage` marker at `:83-86`, purge at `:110`).
- Meta is built in the browser by `recordFor` (`src/charts/chart-record.ts:17-33`, id from `crypto.randomUUID()` at `:23`); thumbnails come from `renderStaticSVG` (`src/charts/thumbnail.ts:4`, up to 16 KB at `:10`) and show as an `<img>` data URL (`src/library/ChartThumb.tsx:49-52`). `createChartSession` (`src/charts/chart-session.ts:130`) treats a revision mismatch as `conflict` (`:147`); "Keep this tab's version" refuses unless the stored body reads (`:106-109`). Files are one-line JSON (`serializeProject`, `src/core/project.ts:37`).
- Cross-tab updates: Web Locks (`src/charts/chart-lock.ts`) and `BroadcastChannel('openstudio.library')` (`src/charts/library-events.ts:4-35`), heard only by the library (`src/library/useLibraryCharts.ts:31`), carrying only an id.
- Chart routes accept `^[A-Za-z0-9-]{1,64}$` (`src/app/routes.ts:46`); `chartHash` builds links (`:60`).
- Playwright helpers read IndexedDB directly: `storedChart` (`e2e/support/tabs.ts:88-109`, used by `two-tabs.spec.ts`), `backdateLibraryChart` and `hasStoredChartTitle` (`e2e/support/library.ts:41-49`, `:150`).
- No server, Dockerfile or release workflow exists; CI builds and tests the static app and deploys Pages (`.github/workflows/ci.yml`).

## Design

### Router choice: Hono

Checked in `~/Projects/opendata` (read-only). Its one TypeScript HTTP service, the MCP server, is Hono on Bun: `hono` ^4.13.21 (`mcp/package.json:36`), `new Hono()` (`mcp/src/app.ts:219`) with `hono/body-limit` (`:205`), served by `Bun.serve({ fetch: app.fetch, idleTimeout: 60 })` (`mcp/src/index.ts:47-59`). Its MCP transport is `@modelcontextprotocol/server` 2.4.0 (`mcp/package.json:24`) with `WebStandardStreamableHTTPServerTransport` handed `c.req.raw` (`mcp/src/app.ts:583-599`). No manifest in that repo depends on `effect` or `@effect/*`. The rest is not TypeScript on Bun: FastAPI (`backend/pyproject.toml:27`) and Express under React Router (`frontend/server.mjs:10-13`). Its CLI is a `bun build --compile` binary (`cli/package.json:11`).

So the server uses Hono and, in phase 3, the same MCP package and transport. The app is a `fetch(Request): Response` function, so the server's own tests call `app.request()` in process. The editor's browser tests start the server as a process instead of importing it (Open decision 14).

### Scaffolding: the stacks CLI's `hono-api` stack

The server package starts from the `hono-api` stack of the stacks CLI (`stacks show hono-api`): Hono with zod-validated routes that generate an OpenAPI document (`@hono/zod-openapi`), one error envelope, request ids, pino JSON logs, and Vitest tests that call the app in process and over a real port. It was the closest of the catalog's entries (`stacks list`); `typescript-api` is Effect's HttpApi, which the router choice above rules out, and `typescript-cli` is an Effect CLI with no HTTP server.

`stacks new` creates a new project and `stacks add` applies only fragments to an existing one, so phase 1a's first commit initializes the stack in a folder outside this repo and moves it in: `stacks new hono-api <tmp>/openstudio-server --preset lean --name openstudio-server --no-launch` (a dry run plans 69 files), then a move into `apps/api/`. What moves: `src/` (18 files), `tests/` (5), `package.json` (renamed to `@opendata-ai/openstudio`, its dependencies onto the workspace), `tsconfig.json` (extending the root's), `vitest.config.ts`, `biome-plugins/boundaries.grit` under a nested `biome.json` with `"root": false`, and `docs/guidance/hono-api/` as `apps/api/docs/`. The stack's agent harness is merged into this repo's `.claude/` (today only `rules/testing.md`), re-scoped to `apps/api/`: `rules/hono-api/{api,testing,verification}.md` with `paths` under `apps/api/src/**` and `apps/api/tests/**` and links to `apps/api/docs/`; the `add-resource` skill as `server-route`, pointed at the chart routes once the notes example is gone; and the `guard-hono-api-commands.sh` hook (it refuses a foreground `bun run dev`, which never exits), widened to the editor's Vite dev server and wired in a new `.claude/settings.json`. Two edits on the way in: the stack's testing guidance says "Never `bun test`", which this RFC reverses for the server suites, and its `biome.json` sets double quotes, so the nested `apps/api/biome.json` keeps only the boundaries plugin and the stricter lint rules and inherits the root's formatter. `.claude/rules/testing.md` stays the top rule; the server guidance adds to it. Not taken: `CLAUDE.md`, `AGENTS.md`, `docs/guidance/engineering/` (this repo's `AGENTS.md`, `docs/architecture.md` and `DESIGN.md` cover them), `.stacks/`, `.gitignore`, `.editorconfig`, `scripts/prepare.ts`, `tsconfig.tools.json`, and the generic hooks (secret detection, destructive-command block, lint and typecheck on write, format on stop, session start) and permission list. Those would change every session in this repo, not only server work, so adopting them is a separate decision (Open decision 10). The stack's example resource (in-memory notes) is deleted once the chart routes replace it; its route, error-envelope, request-id and logging modules and its test layout stay. That move is its own commit, with the stack's tests passing in place, so the diff from the scaffold to the local-mode server is reviewable on its own. Its verify steps (lint, typecheck, test, an HTTP contract test, build, and a health start check) fold into this repo's gate as `test:server` and the phase 2 release test. The stack's choices stand except two. It runs the server and Vitest on Node and uses Bun only to install and bundle; here the shipped server runs on Bun (`bun build --target bun`, compiled binaries) and the server suites run under `bun test`, as Testing says, which Hono's runtime-neutral `fetch` app allows unchanged. And its health route moves to `/_studio/v1/health`. zod, `@hono/zod-openapi` and pino become `apps/api/` dependencies only; the editor and `packages/core` do not take them. The OpenAPI document of the internal API is kept as a build output, since RFC 16's public API will start from it.

Two other entries were checked and are not applied. The `bun-release` fragment (compiled binaries for macOS and Linux, SHA256SUMS, a checksum-verifying `install.sh`, a tag-triggered release workflow) and `docker-deploy` (multi-stage non-root healthchecked image, GHCR publish after the checks pass) list only other stacks under `appliesTo` (`typescript-cli`; the Python, Effect and Go API stacks), so `stacks add` does not take them here. Phase 2 follows their files as the model, read with `stacks show`, rather than inventing a release layout. `typescript-mcp` is a stdio server; phase 3 needs Streamable HTTP inside this same app, so it follows opendata's transport instead.

### Modules and boundaries

Phase 0 migrates the repo to the conventional workspace layout (Turborepo's and Nx's, and the stacks catalog's own `astro-fullstack` and `mobile-expo`): deployable applications under `apps/`, shared libraries under `packages/`, `"workspaces": ["apps/*", "packages/*"]`, and a root with no product code. The root `package.json` is renamed `openstudio-workspace` (private), freeing the published name, and keeps only the workspace scripts (`bun run --filter '*' <script>`), the dependency catalog, `tsconfig.base.json`, the root `biome.json`, CI, `.rr.yaml`, `docs/`, `plans/` and the cross-package Playwright suite in `e2e/`, which drives both the static build and the local server.

| Today | After phase 0 |
| --- | --- |
| `src/` minus core and samples, `index.html`, `public/`, `vite.config.ts`, `vitest.config.ts`, the browser tests | `apps/web/` (`@openstudio/web`, private): the editor app and its Vite and Vitest configs |
| `src/core`, `src/samples`, the core-only fixtures | `packages/core/` |
| (new, phase 1a) | `apps/api/` (the server), `packages/library/` |
| (new, RFC 11) | `packages/embed/` for the embed runtime's separate build |

Elsewhere in this RFC, editor paths are written as they are today (`src/charts/...`); after phase 0 they live under `apps/web/src/`. `apps/web` is the editor and `apps/api` the server that serves it, its internal API and later MCP, the names those templates use. The embed runtime is a library the editor and the server both ship, so it is a package.

| Module | Phase | Holds | May import |
| --- | --- | --- | --- |
| `packages/core` (`@openstudio/core`, private) | 0 | Today's `src/core`; `src/samples` as `samples/`; the core-only fixtures (`test/fixtures/*`, `table-fixtures`, `json-pointers`) under `test/`, exported for the app's tests. `exports` point at TypeScript source | OpenChart core and engine, d3-dsv, its own `package.json` (`APP_VERSION`); tests also `vitest` and `openchart-vanilla/static` |
| `packages/library` (`@openstudio/library`, private) | 1a | From `src/store`: `types.ts`, `errors.ts`, `memory-store.ts`, the contract suite as `describeChartStore(api, make, variant)`; from `src/charts`: `chart-record.ts`, `thumbnail.ts`, `readChart` (`chart-session.ts:41`); new `chart-id.ts` (the route regex), `wire.ts` (status mapping both sides use), `derive-meta.ts`, `location.ts` (`StoreLocation`, `readServerTag(content)`), `http-store.ts` (`createHttpStore`, `fetch` passed in; Open decision 14) | `core`, `@opendata-ai/openchart-vanilla/static` |
| `apps/api/` (`@opendata-ai/openstudio`, published) | 1a | `main.ts` (CLI), `app.ts` (`createApp(options)`), `guards.ts`, `assets.ts`, `file-store/` (`file-store.ts`, `index-file.ts`, `watch.ts`, `folder-lock.ts`), `routes/charts.ts`, `routes/events.ts`; phase 3 `mcp/` | `core`, `library`, `hono`, `@hono/zod-openapi`, `zod`, `pino` (from the `hono-api` stack), `node:*`; `Bun.*` only in `main.ts` |
| `apps/web/` (today's `src/`) | 1a, 1b | `src/charts/store-words.ts`; the one `document.querySelector` for the server tag in `open-store.ts`; 1b: `library-events.ts`, `chart-session.ts`, `src/editor/autosave.ts`, `EditorProvider.tsx` and `state/` for external changes | as `docs/architecture.md` says, with `core` and `library` as packages |

Import direction: `core` imports nothing of ours; `library` imports `core`; `server` and the editor import both; nothing imports `server`. `core-boundary.test.ts` moves with `core` and stays the enforcement (its regex, plus the move of `src/test` and `src/samples` inside the package so the allowance at `:34` becomes "own files"). Dropping the DOM lib is not attempted: core uses `Blob`, and `@types/node` declares `navigator`, `fetch` and `BroadcastChannel` anyway. `library` gets the same regex test, so the HTTP store takes `fetch` as an argument rather than using the global. No app imports another app: the workspace boundary test scans `apps/api` as well as `apps/web`, and the editor's test harness reaches the server only by spawning it (Open decision 14). A workspace test asserts every manifest carries the root's version. Specifiers are rewritten mechanically (`'../core/project'` becomes `'@openstudio/core/project'`). `docs/architecture.md` gains the packages and `apps/api/`. RFC 12 adds `apps/api/accounts/`, a SQLite store and RFC 19's key proxy behind `createApp({ mode: 'server' })`; local mode is `mode: 'local'`.

### The file-backed store

`createFileStore(folder, { now })` implements `ChartStore` on the server; the browser uses `createHttpStore(base, fetch)`. The contract splits in two (`describeChartStore(api, make, variant)`): a shared core (revisions on put, delete and restore; conditional put and `StaleWriteError.current`; soft delete, restore, `purge` with `keep`; copies) run by every store, with `make({ now })` taking the suite's clock, and a variant: **caller meta** (memory, IndexedDB: today's `{ ...record.meta, revision: 1 }` assertions) or **derived meta** (file and HTTP stores: title, type label, bytes, status and thumbnail equal what `recordFor` and `thumbnailFor` give for the body, `updatedAt` is the injected clock). Each variant has its own newest-first order test; the derived one drives `updatedAt` through the clock. `api` is the runner's `{ describe, it, expect }`, so the suite runs under Vitest and Bun's runner (Testing).

On disk:

```
<folder>/
  charts/<id>.studio.json        the project, pretty-printed with 2-space indent
  .openstudio/library.json       per id: the full ChartMeta except thumbnail, plus mtimeMs, ino, size, sha256; and "seeded"
  .openstudio/thumbs/<id>.svg    one thumbnail per chart, written only when it changes
  .openstudio/trash/<id>.studio.json, .openstudio/tmp/, .openstudio/lock, .openstudio/token
  .openstudio/.gitignore         "*", so a folder under git tracks only charts/
```

- **Ids.** Random ids as today in every store (`chart-record.ts:23`); file names are those ids (Open decision 3 covers readable names). Only `charts/*.studio.json` is considered, so `.DS_Store`, a README or temp leftovers are ignored. A `*.studio.json` whose stem fails the id regex (a Dropbox conflict copy, `Jobs Report.studio.json`) is not a row: the library shows one standing notice naming those files and the fix. The names travel in the list response, `GET /charts` returning `{ charts, misnamed }` (Open decision 11). A linked file (symlink) is listed as damaged with the reason "Linked files are not opened.", so the library's damaged count includes it, and its row has no Download raw file. Ids resolve by exact match against `readdir` names, never by opening a built path, so `Foo` cannot reach `foo` on a case-insensitive disk.
- **Meta is derived.** `PUT` carries the project text only; the route parses it with `parseProject` and refuses one that does not parse (422) before anything is written, so a bad request never becomes a damaged row. Meta comes from one library function, `deriveMeta(id, text, previous, now)`, composing `parseProject`, `recordFor` (with `previous`, so `createdAt` and `revision` carry over) and `thumbnailFor`. The same function reads files edited outside, so the file is the source of truth; only a file the store did not write can come back damaged. The file is written as `JSON.stringify(project, null, 2)` so it diffs and reads well; `bytes` and the hash are of the file as written, not the compact text. Download project stays one-line.
- **Size limit.** `MAX_PROJECT_BYTES` (20 MB) applies to the file as written. The pretty file is larger than the compact text, so the store serializes it first and refuses with `ImportRefusedError` (413, the existing 20 MB sentence) when it is over the limit, writing nothing; otherwise a project just under the limit would be saved and then read back as damaged (Open decision 12).
- **`updatedAt`.** For OpenStudio's writes, the server clock at the write. For an external edit, the server clock when it first sees the new hash: mtime can be preserved by copy tools, set to checkout time by git, or lie in the future on another machine's sync, while detection time is monotonic on this server and orders the library by when OpenStudio saw the change.
- **External edits.** `list` reads only the index plus one `stat` per file (no bodies; 200 stats keep RFC 03's 200 ms target, `03-chart-library.md:121`). A changed `mtimeMs`, `ino` or size makes the store hash the file; a new hash advances the revision and recomputes meta. A file that fails to parse right after a change is read again once after 500 ms before it is marked damaged, so a half-written save from another program does not flip the row. Every conditional `put` hashes the current file regardless of `stat`, so a same-size edit inside mtime resolution still throws `StaleWriteError`: one writer wins, visibly.
- **Writes.** One queue per id; bytes go to `.openstudio/tmp/` and are renamed over the file, then the index and, when changed, the thumbnail sidecar the same way. `ENOSPC` maps to `StoreFullError`.
- **Damaged and newer files.** Listed with their reason. In a folder, "Keep this tab's version" may overwrite a damaged file (the session's `readLiveMeta` allows it when the location is a folder; it still refuses a newer-version file).
- **Delete, restore, purge.** Delete moves the file into `.openstudio/trash/`; restore moves it back and refuses with `StaleWriteError` (current meta) when a live file already has that id. `purge` is a route like the rest; in local mode the server purges at start and daily, and `bootstrapLibrary` skips migration, seeding and purge when the location is a folder (one branch at `bootstrap.ts:94`). On first start in a folder with no `library.json`, the server writes the revenue sample once and sets `seeded`.
- **One server per folder.** `.openstudio/lock` records `{ pid, hostname }`, created exclusively. It is stale when its pid is not running, its hostname differs, or its pid is this process's own (the Docker case: every container run is pid 1). A live lock refuses to start ("Another OpenStudio is using this folder (process 4182). Stop it first."). A missing or corrupt `library.json` is rebuilt from the files with revision 1.

### How the editor picks a store

The server serves `index.html` with `Cache-Control: no-store` and `<meta name="openstudio-server" content="…">`, whose JSON (`token`, `folder`, `version`) is attribute-escaped (`&`, `<`, `>`, `"`, `'`). `openStore` reads it first (the editor passes the tag's content string to the library's `readServerTag`) and returns `{ store, unavailableReason, location }`, where `location` is `{ kind: 'browser' }` today, `{ kind: 'folder', path }` here, and `{ kind: 'server', host }` for RFC 12. Copy, persistence (`chart-session.ts:121`) and bootstrap key on `location`, not `store.kind`. With no tag, the IndexedDB path runs unchanged; the static build never contains the tag.

The token lives in `.openstudio/token` (mode 0600), created on first start and reused, so a tab survives a restart. On a 403 the HTTP store fetches `./` once, re-reads the tag and retries; a second 403 is `StoreUnavailableError`.

**Live changes (phase 1b).** One tab per origin holds the Web Lock `openstudio.events` and reads `/_studio/v1/events` with `fetch` (the token header goes with it); it rebroadcasts each event on the existing channel, so the per-origin connection limit never matters, and the lock passes to another tab when it closes. The server sends a comment every 20 s and runs with `idleTimeout: 60`, since Bun closes an idle connection after 10 s. Events are `{ id, revision }`, and `library-events.ts` messages gain the revision. A chart session ignores an event for a revision it wrote and holds events that arrive during its in-flight save until it settles. An external change to an open chart with no unsaved edits reloads in place as one undo step labelled "Change made outside the editor" (Open decision 6); with unsaved edits, the next save gets the conflict notice. After the stream reconnects, `autosave.ts` retries a save that failed while the server was gone. Two browsers rely on the revision check (`sprint-operations-library.md:83`).

Dev: `bun run dev:local` starts the server with `--dev-proxy http://127.0.0.1:6007`, proxying non-API requests to Vite and injecting the tag; Vite's HMR socket connects to 6007 directly.

### Themes in local mode

RFC 10 (phase 1 on main since 2026-12-01) keeps themes behind a `ThemeStore` in their own IndexedDB database, `openstudio-themes`, with `kind: 'indexeddb' | 'memory'` and a note that RFC 12 adds a server implementation. Each chart carries its theme's `ThemeConfig` as a snapshot in `spec.theme` and only a reference (`theme.ref: { id, name }`) to the stored theme, so a `.studio.json` file draws the same anywhere with no theme store at all. What lives only in the store is the theme library itself: named themes, the default for new charts, and uploaded WOFF2 files, which a snapshot names by `assetId`.

Recommended: local mode leaves themes in the browser in phases 1a and 1b. The editor at `http://127.0.0.1:6170/` opens `openstudio-themes` for that origin as it does on Pages, and nothing in this RFC's lanes touches `ThemeStore`. Because the port is fixed, the origin, and so the theme library, stays the same between runs. Three gaps, stated in the docs page phase 2 writes: a different `--port` or browser starts with an empty theme library; an agent or another machine reading the folder sees each chart's snapshot but not the library; and a chart whose snapshot uses an uploaded font draws with the fallback font where that font's asset is missing. Themes move into the folder (`themes/<id>.theme.json` and `themes/assets/<hash>.woff2`, served by a file `ThemeStore` behind `/_studio/v1/themes`) with RFC 12, which writes the server `ThemeStore` this would share, so the interface is designed once. Open decision 16.

### HTTP surface (internal)

Under `/_studio/v1`, leaving `/api` to RFC 16's public API: `GET /charts[?includeDeleted=1]`, `GET /charts/:id` (project text, revision in `ETag`, meta in a JSON envelope), `GET /charts/:id/meta`, `PUT /charts/:id` (raw project text; `If-Match: "<revision>"`, or `If-None-Match: *` for a new chart; returns meta), `DELETE /charts/:id?at=`, `POST /charts/:id/restore`, `POST /purge` (`{ before, keep }`), `GET /events`, `GET /health` (no token; answers `{ version }`). `GET /charts` answers `{ charts: ChartMeta[], misnamed: string[] }`. `library/wire.ts` maps 404 `ChartNotFoundError`, 409 and 412 `StaleWriteError` with current meta, 413 `ImportRefusedError` with the 20 MB sentence, 422 `ProjectFormatError`, 507 `StoreFullError`; a refused connection is `StoreUnavailableError`. The body limit is `MAX_PROJECT_BYTES` (`project.ts:29`) plus 64 KB, since the text is no longer escaped inside JSON.

### Security

Local mode trusts processes on the machine and defends against web pages in the author's browser. Anyone with an account on the same machine can load `/` and read the token; `--token` (Open decision 7) is for shared machines.

- **Listener.** `Bun.serve({ hostname: '127.0.0.1' })`; `--host` accepts only loopback, except in the Docker image (below).
- **DNS rebinding and one origin.** The `Host` hostname must be `127.0.0.1`, `localhost` or `[::1]` (any port, so Docker port maps and Vitest's random port work); else 421. A page request to `localhost` or `[::1]` is redirected (308) to `127.0.0.1` on the same port, so Web Locks, the channel and RFC 19's browser-held key live under one origin.
- **Origin and CSRF.** Every `/_studio` request carries `X-OpenStudio-Token`. A state-changing request must have an `Origin` equal to `http://` plus its own `Host`. No CORS headers are ever sent; `OPTIONS` gets 405.
- **Paths.** `:id` passes the regex and the `readdir` match before any file call; paths are built under the folder's `realpath` and asserted inside it; `lstat` refuses links ("Linked files are not opened.").
- **Headers.** `nosniff`, `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy: same-origin`, `frame-ancestors 'none'`. A full CSP follows RFC 19's `connect-src` rule and lands with RFC 19.
- **Docker.** The image binds `0.0.0.0` inside the container, and the docs only ever show `-p 127.0.0.1:6170:6170`; the Host check does not stop a non-browser LAN client if someone publishes on all interfaces, which the docs say. The strip shows `OPENSTUDIO_FOLDER_LABEL` (set to the host path in the documented command) instead of `/data/charts`. The lock rule above handles pid 1. MCP in the image starts only with `--token`.
- **MCP (phase 3).** The Host check; any `Origin` other than the server's is refused, as the Streamable HTTP transport asks; `Content-Type: application/json` required.

### CLI

`openstudio local [folder] [--port 6170] [--no-open] [--token]`, parsed with `node:util` `parseArgs`. The folder defaults to `~/OpenStudio` (Open decision 4). A taken port refuses ("Port 6170 is in use. Stop the other program or pass --port.") instead of moving, because the origin scopes browser state and the MCP URL must not move (Open decision 5). It prints:

```
OpenStudio 0.2.0, local mode
Charts   /Users/a/OpenStudio/charts (12 charts)
Editor   http://127.0.0.1:6170/
Only this computer can connect. Press Ctrl+C to stop.
```

Phase 3 adds `MCP      http://127.0.0.1:6170/mcp` and the paste line (`claude mcp add --transport http openstudio http://127.0.0.1:6170/mcp`). Ctrl+C drains requests, flushes the index and removes the lock.

### Project format and operations

No new fields or operations in phases 0 to 2. Phase 3 needs each operation's input described for tools; RFC 19 owns that addition to `OperationDef` (`operations/types.ts:24-44`), and MCP reads it.

### Engine work

Used as is in 9.6.1: `renderStaticSVG` (`openchart-vanilla/dist/static.d.ts:49`, `measureText` optional at `:22`) for server thumbnails, which may differ slightly from browser ones at 128 × 80; `validateSpec` (`openchart-engine/dist/index.d.ts:1639`) through `parseProject`. Phase 1a proves both run under Bun. Phase 3 uses `compileChart` (`:747`) for `diagnoseChart`'s layout (`:1895`) and RFC 21's browser-free PNG (existing item). Nothing new is filed.

### Interface

No new screens. `src/charts/store-words.ts` maps `location` to copy (proposed copy, for the `LocalMode` board; RFC 12 adds "Stored on studio.example.org", `12-self-hosted-server.md:56`):

| Site | Browser (today) | Folder |
| --- | --- | --- |
| `library/BackupStrip.tsx:29` | Stored in this browser. Back up to keep them safe. | Stored in /Users/a/OpenStudio/charts. |
| `editor/EditorNotice.tsx:11` | Your changes are not saved in this browser | Your changes are not saved to the chart's file |
| `EditorNotice.tsx:12`, `charts/chart-session.ts:86` | This browser is out of space | This computer is out of disk space |
| `EditorNotice.tsx:13`, `state/overlayReducers.ts:8`, `store/indexeddb-store.ts:108`, `memory-store.ts:32` | This chart was changed in another tab. | This chart's file was changed outside this tab. |
| `chart-session.ts:15` | This chart was deleted in another tab. | This chart's file was deleted or moved. |
| `chart-session.ts:76` | This browser could not save the chart. | OpenStudio could not write the chart's file. |
| `charts/library-failure.ts:24`, `:28`, `:30` | out of space; changed in another tab; no longer in this browser | out of disk space; changed outside this tab; no longer in the folder |
| `editor/commands/start-chart.ts:36` | …This browser is out of space… | …This computer is out of disk space… |
| `editor/open-chart.ts:49` | That chart is not in this browser. | That chart is not in the folder. |
| `steps/data/ImportDialog.tsx:202` | Your data stays in this browser. | Your data stays on this computer. |
| `store/errors.ts:40` | There is no chart <id> in this browser. | the HTTP store's own sentence |
| new standing notice | | Title "OpenStudio on this computer stopped", body "Start it again; your edits are kept in this tab." No buttons: saving resumes when the server answers again. A save that fails while stopped keeps Proceed as the one primary button |
| damaged row, linked file | | Linked files are not opened. (no Download raw file) |
| outside edit reloaded (1b) | | no notice; the Undo tooltip reads "Undo: change made outside the editor" |
| new library notice | | Title "2 files in charts were not opened", body "Rename them to letters, digits and dashes." with the names |

The title and body splits, the stopped notice without buttons, the linked-file row and the silent 1b reload are the `LocalMode` board's proposals, accepted 2026-11-30 (Open decision 13). DESIGN.md rules that apply: notices through `src/ui/Notice.tsx`, sentence case, a next step in every message.

### Errors

| Failure | Kind | Surface |
| --- | --- | --- |
| Folder not writable, port in use, folder locked | Expected, at start | One stderr line with the path, port or pid and the fix; exit 1 |
| Save after an external edit, another browser's save, or a restore onto a live id | Expected (`StaleWriteError`) | Conflict notice, folder copy |
| Project whose written file would pass 20 MB, or text that does not parse | Expected (413, 422) | Save failed notice with the sentence; nothing written |
| Disk full | Expected (`StoreFullError`) | The `StorageFull` notice, folder copy |
| Server stopped; token rejected twice | Standing condition | The stopped notice; retry on reconnect; the editor keeps the project |
| A damaged, newer or linked file; misnamed files | Standing | Damaged row with its reason; one library notice for misnamed files |
| Host, Origin or token check fails | Expected, not for authors | 421 or 403, no body; logged once per remote address at warn |
| Anything else in a route | Unexpected | 500 with a fixed sentence; logged once with the cause |

## Testing

Runners: the editor keeps Vitest (node and browser). `apps/api/` and `packages/library`'s file-touching suites run under Bun's runner (`bun test server packages/library`, a new `test:server` script in the gate), because the server ships on Bun and `node:fs`, `fs.watch` and rename behave per runtime. `describeChartStore` takes the runner's `{ describe, it, expect }`, so memory and IndexedDB run it in Vitest and the file and HTTP stores run it in `bun test`. This also settles RFC 12: its tests already run on Bun, so `bun:sqlite` needs no Node stand-in.

`bun test`:
- The contract, derived-meta variant, for the file store on a temp folder and the HTTP store against `app.request`.
- File store: an external write advances the revision and recomputes title and thumbnail; the same bytes touched do not; a same-size edit with the mtime restored still makes a conditional put throw `StaleWriteError`; a half-written file read again after 500 ms is not marked damaged; damaged, version 3, linked files list with the exact reason; `.DS_Store` and a `.tmp` leftover are ignored and a misnamed file reaches the notice list; `Foo` does not open `foo`; restore onto a live id refuses; delete, restore, purge; missing and corrupt index rebuild; a write into a read-only folder leaves the old bytes; a lock with a dead pid, another hostname or our own pid is taken over, a live one refuses with the pid; files are pretty-printed.
- Guards: each loopback hostname on any port passes and `evil.example`, a LAN IP and a missing Host fail; `localhost` page requests redirect; a `PUT` with a foreign Origin, an Origin naming another port than Host, or no token writes nothing (file bytes asserted); no response carries `Access-Control-Allow-Origin`; `..%2F`, an encoded slash and a 65-character id never reach the file system (a sentinel file outside is unchanged); the meta tag survives a folder path containing `"` and `<`.
- Events: a real write gives one `{ id, revision }` event; a heartbeat arrives within 25 s with a fake clock. The token persists across two app instances.
- CLI: printed lines, port-in-use and locked messages; the spawned process is killed in `afterEach`. `renderStaticSVG` and `parseProject` run with no DOM global.

Browser tests (Vitest): `renderStudio({ store: 'local' })` calls a browser command that creates a fresh temp folder and spawns `bun apps/api/src/main.ts local <folder> --port <free> --no-open` from Vitest's node side, killed in a finalizer; the harness passes `openStore` an HTTP store on that server. Nothing in `apps/web` imports `apps/api` (Open decision 14). Commands write and read files and stop a server by killing its process.
- The strip shows the folder; a save writes the pretty-printed project.
- 1b: an external edit while saved changes the canvas title and Undo restores the old one (the title was correct before the write); an own save produces no reload; with unsaved edits, the folder conflict copy on one surface, and both choices; a stopped server shows the notice, keeps the edit, and after a restart the next edit saves (1a) or the reconnect retries without one (1b); a second tab gets events through the channel while only one stream is open.

Playwright, new `local-desktop` project. A fixture starts `bun apps/api/dist/main.js local <fresh temp folder> --port <free-port> --no-open` per test, kills it in a finalizer, and sets `baseURL`. Helpers become store-agnostic: `storedChart`, `hasStoredChartTitle` and `backdateLibraryChart` read through `/_studio/v1` with the page's token when the tag is present, else IndexedDB.
- `local-mode.spec.ts`: create a chart, reload, and its file is on disk (real reload, real files); a page on a second origin cannot read or write and no file changes; two browser contexts edit one chart and the second save conflicts; a restart with the tab open keeps saving on the next edit (persisted token).
- Parity: `testMatch` runs `studio`, `shell`, `project-format`, `backup`, `xlsx-upload`, `two-tabs` and `table-export` specs; `testIgnore` leaves out `library.spec.ts`, whose cases are legacy-draft migration and IndexedDB storage. No new skips.
- Phase 2: the release test (below); a CI job builds the Docker image and runs the reload case against it. Phase 3 (its own execution plan): an MCP client creates and changes a chart over HTTP while an editor tab shows each change.

Each new test is watched failing once (remove the Host check, the forced hash on put, the temp-and-rename, the own-revision filter); the handback names what was broken.

## Phases

0. **Workspace migration.** No user-visible change: the editor moves to `apps/web` and core to `packages/core` (with `samples/` and the core-only fixtures); workspace manifests and catalog, root rename, `tsconfig.base.json`; Vite, Vitest, Playwright, Biome, CI, Pages-deploy and `.rr.yaml` paths; specifier rewrite; `docs/architecture.md` and `docs/testing.md`. Two commits: the moves with `git mv` only, then the path and config fixes, so history follows each file. Proof: the gate passes, the Pages build deploys, and `dist` lists the same files.
1a. **Local mode on files.** An author runs `bun apps/api/src/main.ts local ~/Charts` and edits charts that are files there; stale saves are refused; a restart keeps the tab working. First commit: `stacks new hono-api` in a folder outside the repo, moved into `apps/api/` with its tests passing (see Scaffolding). Modules: `packages/library`, `apps/api/` (app, guards, assets, file store, CLI), `http-store.ts`, `open-store.ts`, `bootstrap.ts`, `store-words.ts` and the copy sites, the harness option, the Playwright project.
1b. **Live external changes.** Edits made outside appear in open tabs and the library. Modules: `routes/events.ts`, `watch.ts`, `library-events.ts`, `chart-session.ts`, `autosave.ts`, `EditorProvider.tsx`, `state/`.
2. **Distribution.** Release and image files modeled on the stacks CLI's `bun-release` and `docker-deploy` fragments (see Scaffolding). `bun build --target bun` bundles the server, core and library into `apps/api/dist/main.js` with `dist` beside it, so the published package has no workspace dependencies. Compiled binaries for macOS (arm64, x64) and Linux (x64, arm64) embed `dist` through generated `with { type: 'file' }` imports; macOS binaries are unsigned in v1 and the docs give the quarantine step (Open decision 8). Docker as in Security. The release workflow's test, in the same commit: `npm pack`, install the tarball in a temp folder, run `bunx openstudio local <tmp> --port <free>`, `wait-for` `/_studio/v1/health`, and fetch `/` for the meta tag; the same for each Linux binary.
3. **MCP endpoint.** Its own execution plan, written once RFC 19's operation input schemas and evaluation set and RFC 21's browser-free PNG exist (Open decision 15); the design below stands. An agent connects to `/mcp`; the open editor shows its changes live. Tools, under a dozen: `list_chart_types`, `list_charts` (title search), `create_chart` (CSV or rows through `newChartFromText`, `core/new-chart.ts:68`, and `suggestChartTypes`), `read_chart`, `change_chart` (operation calls through `applyOperations`, `operations/apply.ts:121`, all or nothing, saved with the read revision), `replace_data` (`data.replaceData`, `operations/data.ts:235`), `check_chart`, `render_chart`, `list_operations`. Results carry the image, the open checks and the editor link (`chartHash`); tables carry their first rows as text.

## Alternatives considered

- **Effect `HttpApi`.** Not used anywhere in OpenData; the roadmap asks to match that stack.
- **`Bun.serve` routes with no router.** No middleware chain for the guards, and no in-process `app.request` for tests.
- **SQLite in local mode, like RFC 12.** The product plan wants charts as files an author, a script, git or an agent can read.
- **The File System Access API with no server.** Chromium only, a prompt per session, no MCP.
- **Keeping the editor at the repo root, with only new code in packages.** Fewer paths change in phase 0, but the root stays half app and half workspace: its `tsconfig`, Vite, Vitest and Biome configs serve the editor and the workspace at once, and every later package (server, embed) has to work around them. Phase 0 already rewrites every core import, so the extra cost is configs and paths, paid once.
- **Everything under `packages/`, or `packages/frontend` and `packages/backend`.** One glob, but it hides which packages deploy. Frontend and backend stop describing the code once the embed runtime is a second browser bundle and core runs on both sides.
- **Title-slug ids for readable file names.** New charts are titled "What does your data show?" (`core/new-chart.ts:57`) or "Untitled chart" (`chart-record.ts:13`), copies become `copy-of-…`, non-Latin titles slug to nothing, and it would change the static build's ids.
- **A desktop app.** The product plan's open question; a binary covers the terminal case first.

## Risks

- `fs.watch` misses events on network drives and Docker bind mounts on macOS; the forced hash on put keeps correctness, and only live refresh degrades.
- An external write between the put's hash and its rename is overwritten; the window is milliseconds.
- A port change is a new origin, so the assistant key and tabs do not follow it.
- Phase 0 touches 213 importers and 105 core tests, and moves the editor with its Vite, Vitest, Playwright, CI, Pages-deploy, `.rr.yaml` and Biome paths; it lands between sprints (Open decision 2), and the proof is the full gate plus a byte-identical file list of the built `dist`.

## Open decisions

1. **Local mode holds a provider key so the browser does not.** The assistant keeps the author's key in the browser (RFC 19, 2026-11-30); server-held keys and the model allowlist come with RFC 12. Recommended: not in v1; later, local mode can turn on RFC 12's proxy with the key in the OS keychain.
2. **Phase 0 against RFC 11.** RFC 11 adds `src/core/export-options.ts`, `embed-document.ts`, `embed-folder.ts` and `src/mount/`. Recommended: phase 0 lands before RFC 11's execution plan is written, so that plan names the new paths.
3. **Readable file names.** Recommended: later, by detecting renames in local mode (a file whose hash matches a just-vanished id keeps that id), so authors and agents can name files themselves.
4. **Default folder.** Recommended: `~/OpenStudio`, created on first run.
5. **Port.** Recommended: fixed 6170, refuse when taken, `--port` to choose.
6. **External changes to an open, saved chart.** Recommended: reload in place as one undo step.
7. **Token for shared machines.** Recommended: off by default on a laptop; `--token` makes the editor's first visit and MCP require it (the editor sets a `SameSite=Strict`, `HttpOnly` cookie from `?token=`); required for MCP in Docker.
8. **macOS signing.** Recommended: unsigned in v1 with the documented quarantine step; sign and notarize once an Apple developer account is set up. Windows waits until CI can test it.
9. **Local mode as the recommended setup for one person** (RFC 12's open question). Recommended: yes, in the docs once phase 2 ships.
10. **The stack's generic agent harness.** The `hono-api` scaffold also brings repo-wide Claude Code hooks (secret detection on edits, a destructive-command block, lint and typecheck on write, format on stop, a session-start summary) and a permission list. Recommended: not in phase 1a; try them in their own change once the server is in, since they affect every session here, and keep the ones that don't slow the Vitest browser loop.
11. **How misnamed files reach the editor.** Decided 2026-11-30: in the list response, `GET /charts` returning `{ charts, misnamed }`; the HTTP store's `list` returns the charts and keeps the names for the library notice. No separate route.
12. **Pretty files over 20 MB.** Decided 2026-11-30: refuse the save with 413 and the existing 20 MB sentence, measured on the pretty file before writing. The limit an author sees stays 20 MB; the read limit is not raised for files the store wrote.
13. **The `LocalMode` board's proposals beyond this RFC.** Decided 2026-11-30, all six accepted: notice title and body splits (they match how `Notice.tsx` renders); no buttons on the stopped notice (the only fix is restarting the server, and saving resumes on its own); no Download raw file for a linked file (its target can sit outside the folder); no visible notice for the 1b reload (agents may edit often, and the Undo label already says what happened); a linked file counts as damaged (the library count matches the rows); a save that fails while stopped keeps Proceed primary (Download project is not offered there).
14. **Where the HTTP store lives and how the editor's tests reach the server.** Decided 2026-11-30, following the monorepo convention that apps do not import apps and shared code lives in packages: `createHttpStore` is in `packages/library` with `fetch` passed in, `readServerTag` parses a string, the server's tests import it by package name, and the editor's browser and Playwright tests start the server as a process (as Playwright's `webServer` does) instead of importing `createApp`. The workspace boundary test scans `apps/api` too. `@types/bun` is scoped to `apps/api`'s own typecheck program so Bun globals never enter the editor's.
15. **MCP's execution.** Decided 2026-11-30: phase 3 is big enough for its own execution plan (a new transport and security rule, nine tools, an evaluation set, and two RFCs it waits on), written when RFC 19 and RFC 21 land. Its design stays in this RFC; the local-mode plan covers phases 1a, 1b and 2 only.
16. **Where themes live in local mode.** RFC 10 keeps themes in IndexedDB; charts carry a snapshot, so files draw correctly without the theme library. Recommended: themes stay in the browser for phases 1a and 1b (the fixed port keeps the origin, and so the library, stable), with the three gaps in "Themes in local mode" documented; themes move into the folder with RFC 12's server `ThemeStore`. The alternative is a phase after 1b here: a file `ThemeStore`, theme routes and an HTTP `ThemeStore`, about the size of phases 2 and 3 together for themes. Decided 2026-12-01: as recommended, themes stay in the browser; the docs page states the three gaps.
