# Plan: local-mode

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.0.10/shared/scripts/plan_graph.py
Status: RUNNING. Started: 2026-12-01 from main at ada0d34 (RFC 10 phase 1 merged). Timebox: none. Landing branch: deliver/local-mode. Progress: phase 1 done (tag `local-mode-phase-1`, 2026-12-01); phase 2 next.
Gate: `bun run lint && bun run typecheck && bun run test && bun run test:server && bun run test:e2e` (about 260s), or `rr gate` once `.rr.yaml` gains the `test:server` task. Filtered tests: `bunx vitest run <path or pattern>`; server suites `bun test <path>`; one Playwright spec: `bunx playwright test e2e/<name>.spec.ts`. Typecheck: `bun run typecheck`.
Runner: `rr gate` for the full gate; plain commands inside lanes.
Worktree setup: `bun install --frozen-lockfile && bunx playwright install chromium`.
Suppressions: biome-ignore, @ts-expect-error, test.fixme
Manifests: bun.lock

> **Product plan:** [16 API, CLI and MCP](16-api-and-automation.md) (local mode, its phase 1 part)
> **Technical RFC:** [technical/16-local-mode.md](technical/16-local-mode.md) (reviewed and signed off 2026-11-30; its phase 0 is on main through [sprint-export-embed.md](sprint-export-embed.md), tag `export-embed-phase-1`)
> **Execution plan:** this file
> **Design boards:** `LocalMode` on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z) (`project/LocalMode.dc.html`, mirrored in `design/mocks/`), drawn 2026-11-30

Lanes run as Codex delegates through foreman (`foreman start <name> --new-worktree --from <scaffold sha> --setup "<worktree setup>" --contract <file> --write --model <model>`). Models: `gpt-6.1-sol` for lanes that need judgment, `gpt-6.1-terra` for settled or mechanical ones, never a 6.2 model. Each contract carries the lane brief, `.claude/rules/testing.md`, and from phase 2 the stack's `.claude/rules/hono-api/` rules for `apps/api/` work, and drops foreman's in-run Codex review. Every lane gets a lane review by a `ce:code-reviewer` agent on opus, and the final review is opus too; the orchestrator also reads every diff and runs `check-lane` and the gate before merging. Files and folders move only with `git mv` or a script looping it, never by rewriting contents at a new path; a lane that moves files reports its rename count. Each delegate's report starts with a "Read" line per defining document (this plan, the RFC sections its brief names, `.claude/rules/testing.md`, `docs/architecture.md`); a report without them is sent back.

## Spec

`openstudio local [folder]` runs the editor on one machine at `http://127.0.0.1:6170/`, with every chart a pretty-printed `.studio.json` file in the folder that an author, a script, git or an agent can read and edit. The editor finds the server through a meta tag the server injects and otherwise uses IndexedDB exactly as today, so the static build is unchanged. This plan lands RFC 16 local mode phases 1a (files), 1b (live outside edits) and 2 (distribution). Phase 3 (MCP) gets its own execution plan once RFC 19 and RFC 21 land (RFC 16 Open decision 15).

In scope: RFC 16 phases 1a, 1b and 2 as written; every RFC 16 open decision as signed off 2026-11-30 (no provider key, random ids, `~/OpenStudio`, fixed port 6170 refusing when taken, outside edits to a saved open chart reload as one undo step, `--token` off on a laptop and required for MCP in Docker, unsigned macOS binaries with the quarantine step, the stack's generic hooks not adopted); the `LocalMode` board's screens; Hono on `Bun.serve`, scaffolded from the stacks CLI's `hono-api` stack.
Out of scope: RFC 16 phase 3 (MCP; its own execution plan, written when RFC 19's operation input schemas and evaluation set and RFC 21's browser-free PNG exist); accounts, SQLite and the key proxy (RFC 12); the public `/api` (RFC 16's later RFC); readable file names (Open decision 3, later); a desktop app; the stack's repo-wide hooks and permission list (Open decision 10); Windows binaries.
Assumptions:
- Paths. The RFC was written against main at 4c98448, before phase 0, and names editor files as `src/...`. They are `apps/web/src/...` now; every path below is the current one, checked against main at 8021de7 and again at ada0d34 after RFC 10 phase 1 merged. Line numbers in the RFC are approximate after the move; the briefs name functions instead.
- Phase 1 starts from main after `deliver/themes` (RFC 10) merges. Overlap with that branch's announced files: `apps/web/src/charts/bootstrap.ts` (this plan's phase 3 lane a adds the folder branch), `apps/web/src/app/routes.ts` (phase 1 lane a swaps the inline id regex for `@openstudio/library/chart-id`), `apps/web/src/store/` (phase 1 lane a moves `types.ts`, `errors.ts`, `memory-store.ts` and the contract suite out to `packages/library`; any new theme store file that imports `./types` or `./errors` breaks on merge), and `apps/web/src/charts/backup.ts` (phase 1 lane a rewrites its store imports only). `apps/web/src/app/StoreProvider.tsx`, the Layout tab, `apps/web/src/themes/`, `apps/web/src/theme-editor/` and `packages/core/src/theme/` are not touched by any lane here. Decided 2026-11-30: phase 1 waits for `deliver/themes` to merge. Rechecked 2026-12-01 after RFC 10 phase 1 merged (ada0d34): `apps/web/src/store/open-theme-store.ts` imports `./errors` (lane a rewrites it with the other importers, in its owned `store/`); `ChartMeta` gained `themeId`, written by `recordFor` from `chartTheme(project).ref?.id`, so it moves with `chart-record.ts` and `deriveMeta` carries it (phase 2 contract case); `openStore` gained an `onVersionChange` option that phase 3 lane a keeps; 16 browser tests under `apps/web/src/steps/` import `chart-fixtures` and join lane a's files for their specifier rewrite only. Themes stay in the browser in local mode (RFC 16 Open decision 16, decided 2026-12-01); phase 5 lane b's `docs/local-mode.md` states the three gaps.
- Server-side meta derivation is one library function, `deriveMeta(id, text, previous, now)`, used by the chart routes for every PUT and by the file store for outside edits. `previous` carries `createdAt` and `revision` forward as `recordFor` does today; `bytes` (and the file store's hash) are of the pretty text actually written, not the compact text `recordFor` measures. The routes call `parseProject` before anything is written, so an unparseable PUT body is a 422 and never a damaged row; only the file store, reading a file it did not write, produces `status: 'damaged'`. The routes therefore work over any `ChartStore`, so the HTTP store's derived-meta contract can run against `createApp` backed by the memory store before the file store exists, and again over the file store in phase 3.
- Size limit. `MAX_PROJECT_BYTES` (20 MB) is checked on compact text by `serializeProject` and on any text by `parseProject`, and the pretty-printed file is larger than the compact form, so a project just under the limit would be written and then read back as damaged. The file store serializes pretty text first and refuses with `ImportRefusedError` (413, the existing 20 MB sentence) when that text is over the limit, before writing. Decided 2026-11-30 (RFC 16 Open decision 12).
- No app imports another app (`docs/architecture.md`). So the HTTP store lives in `packages/library/src/http-store.ts` with `fetch` passed in (no `fetch` global, which the library boundary regex would catch), and `readServerTag(content: string | null)` parses the meta tag's content string while the one `document.querySelector` stays in `apps/web/src/store/open-store.ts`. The server's tests import the HTTP store by package name. The editor's browser harness starts the server as a process (`bun apps/api/src/main.ts local …` from Vitest's node-side global setup), never by importing `createApp`. The workspace boundary test gains `apps/api` in its scan so an `apps/api` to `apps/web` import fails. Decided 2026-11-30 as the monorepo convention (RFC 16 Open decision 14).
- Bun types stay out of the editor's program: `apps/api/tsconfig.json` sets `"types": ["bun"]` and the root `typecheck` script runs `tsc -p apps/api` as its own program, so `@types/bun` globals never enter `apps/web`'s check.
- Misnamed files reach the editor in the list response: `GET /_studio/v1/charts` returns `{ charts: ChartMeta[], misnamed: string[] }`; the HTTP store's `list` returns the charts and keeps the names for `folderProblems()`. Decided 2026-11-30 (RFC 16 Open decision 11).
- `GET /_studio/v1/health` needs no token and answers `{ version }`, because the phase 5 release test and `wait-for` fetch it with no page. Every other `/_studio` route needs `X-OpenStudio-Token`.
- The editor's built files come from `assetsDir`: `createApp({ assets: { dir } })` in production and tests, `{ devProxy: url }` for `dev:local`. `main.ts` resolves the folder in this order: `OPENSTUDIO_ASSETS`, a `dist/` beside the bundled `main.js` (phase 5), then `apps/web/dist` relative to the source file. Phases 1 to 4 run the server from source (`bun apps/api/src/main.ts`), so the Playwright fixture does too; phase 5 switches it to the bundle.
- Board proposals that the RFC does not state, recorded in the `LocalMode` note and taken as defaults: the stopped and misnamed sentences split into a notice title and body; the stopped notice has no buttons (saving resumes on reconnect); a linked file's damaged row has no Download raw file; the 1b reload shows no visible notice, only the Undo label "Change made outside the editor"; a linked file is listed with `status: 'damaged'` and the reason "Linked files are not opened.", so it counts as damaged; a save that fails while the server is stopped keeps Proceed as the one primary button (today `selectPrimaryAction` moves it to Download project after a failed save, and the stopped notice has no such button). Accepted 2026-11-30 (RFC 16 Open decision 13).
- `--host ::1` is not accepted: the Host guard redirects page requests to `127.0.0.1`, which a server bound only to `::1` does not answer. The listener is `127.0.0.1` (and `0.0.0.0` in Docker).
- Copy the plan adds, marked proposed: `--host` refusal "Local mode listens on this computer only. Use --host 127.0.0.1."; a folder that cannot be written "Cannot write to <folder>. Choose a folder you can write to."
- Lanes write their own tests from each phase's test-case list (Codex delegates, each watching every new test fail once), except where a phase lists scaffold tests; the orchestrator reads them against the list before merging.
Error model: as RFC 16 "Errors". Start-up failures (folder not writable, port in use, folder locked, non-loopback `--host`) print one stderr line with the path, port or pid and the fix, and exit 1. Store failures cross the wire as statuses mapped both ways by `@openstudio/library/wire`: 404 `ChartNotFoundError`, 409 and 412 `StaleWriteError` carrying current meta, 413 `ImportRefusedError` with the 20 MB sentence, 422 `ProjectFormatError`, 507 `StoreFullError`; a refused connection or a second 403 is `StoreUnavailableError`, which the editor shows as the standing stopped notice while it keeps the project in the tab. Guard failures (Host, Origin, token) are 421 or 403 with no body, logged once per remote address at warn. Anything else in a route is a 500 with a fixed sentence, logged once with its cause through pino. In the editor, existing notices keep their behavior and take the folder copy from `storeWords(location)`.

## Contracts (scaffold commit)

Layout after phase 3 (phase 1's scaffold adds `packages/library` registration, the `apps/api` stubs and the stack import; later scaffolds add the rest):

    apps/api/                        @opendata-ai/openstudio (published in phase 5); from the hono-api stack
      src/main.ts                    CLI: parses args, opens the folder, starts the server; with src/server.ts (the stack's Bun.serve adapter) the only files that touch Bun.*
      src/app.ts                     createApp(options): composes guards, routes and assets into one Hono app; wiring only
      src/guards.ts                  Host check and redirect, token, Origin, OPTIONS, security headers
      src/token.ts                   reads or creates .openstudio/token (0600)
      src/assets.ts                  serves the editor's files or proxies to Vite; injects the meta tag into index.html
      src/routes/charts.ts           /_studio/v1/charts, /purge: maps HTTP to a ChartStore through wire and deriveMeta
      src/routes/events.ts           phase 4: /_studio/v1/events stream
      src/file-store/file-store.ts   createFileStore(folder, { now }): ChartStore over charts/*.studio.json
      src/file-store/index-file.ts   reads, writes and rebuilds .openstudio/library.json
      src/file-store/folder-lock.ts  takes, checks and releases .openstudio/lock
      src/file-store/watch.ts        phase 4: fs.watch into { id, revision } events
      docs/                          the stack's guidance, re-scoped
    packages/library/                @openstudio/library, private; exports TypeScript source like core
      src/types.ts                   ChartStore, ChartMeta, ChartRecord, options (moved from apps/web/src/store)
      src/errors.ts                  store errors (moved)
      src/memory-store.ts            createMemoryStore (moved)
      src/chart-record.ts            recordFor, withThumbnail (moved from apps/web/src/charts)
      src/thumbnail.ts               thumbnailFor (moved)
      src/read-chart.ts              readChart (extracted from apps/web/src/charts/chart-session.ts)
      src/chart-id.ts                CHART_ID_PATTERN and isChartId: the one id rule routes, server and store share
      src/derive-meta.ts             phase 2: deriveMeta(id, text, previous, now): ChartMeta from project text
      src/wire.ts                    phase 2: status to error and error to status, both sides
      src/location.ts                phase 2: StoreLocation and readServerTag(content)
      src/http-store.ts              phase 2: createHttpStore(base, { fetch, token, reloadToken })
      test/describe-chart-store.ts   describeChartStore(api, make, variant): the shared contract suite
      test/chart-fixtures.ts         chartFixture (moved from apps/web/src/test)
    apps/web/src/charts/store-words.ts phase 3 scaffold: storeWords(location), the copy per location

Phase 1 contracts, in the scaffold (after the stack import commit):

    // apps/api/src/app.ts
    export interface AppOptions {
      mode: 'local';
      folder: string;               // realpath of the chart folder
      folderLabel?: string;         // shown instead of folder (Docker: OPENSTUDIO_FOLDER_LABEL)
      token: string;
      version: string;              // APP_VERSION
      assets: { dir: string } | { devProxy: string };
      store?: ChartStore;           // phase 2 makes it required; chartRoutes(store) is mounted when present
      now?: () => number;
      logger?: import('pino').Logger;
    }
    export function createApp(options: AppOptions): Hono;

    // apps/api/src/guards.ts
    export function hostGuard(): MiddlewareHandler;          // 421 unless the Host hostname is 127.0.0.1, localhost or [::1]; 308 page requests on localhost or [::1] to 127.0.0.1
    export function tokenGuard(token: string): MiddlewareHandler;   // /_studio/* except /_studio/v1/health: 403 without the header
    export function originGuard(): MiddlewareHandler;        // non-GET /_studio/*: 403 unless Origin is http://<Host>; OPTIONS 405
    export function securityHeaders(): MiddlewareHandler;

    // apps/api/src/token.ts
    export function readOrCreateToken(folder: string): Promise<string>;

    // apps/api/src/assets.ts
    export interface ServerTag { token: string; folder: string; version: string }
    export function serverTagHtml(tag: ServerTag): string;   // <meta name="openstudio-server" content="…"> with &, <, >, ", ' escaped
    export function assetRoutes(options: AppOptions['assets'], tag: ServerTag): Hono;

    // apps/api/src/main.ts
    export interface LocalArgs { folder: string; port: number; open: boolean; token: boolean; host: string; devProxy?: string }
    export function parseLocalArgs(argv: string[], env: Record<string, string | undefined>): LocalArgs;   // throws UsageError with the stderr line
    export function startLines(args: { version: string; folder: string; charts: number; port: number }): string[];

    // packages/library/src/chart-id.ts (implemented in the scaffold: it is the existing regex)
    export const CHART_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;
    export function isChartId(id: string | undefined): id is string;

Phase 1's scaffold does not stub `apps/api`: only lane b touches it in phase 1, so its contracts above go in lane b's brief, and stubs would only break the imported stack's passing tests. Phase 1 registration in the scaffold: `packages/library/package.json` (`@openstudio/library`, private, version equal to the root's, `exports` `"./*": "./src/*.ts"` and `"./test/*": "./test/*.ts"`, dependencies `@openstudio/core` `workspace:*` and `@opendata-ai/openchart-vanilla` from the catalog), `packages/library/tsconfig.json`, `packages/library/vitest.config.ts` (project `library`, node), the root `vitest.config.ts` project list, the root `package.json` scripts `test:server` (`bun test apps/api`) and `dev:local` (`bun apps/api/src/main.ts local --dev-proxy http://127.0.0.1:6007`), `apps/web/package.json` gaining `@openstudio/library` `workspace:*`, `.github/workflows/ci.yml` and `.rr.yaml` running `test:server`, `bun.lock`, and `docs/architecture.md` and `docs/testing.md` naming `packages/library`, `apps/api` and `bun test`.

The stack import, the scaffold's first commit, as RFC 16 "Scaffolding" says: `stacks new hono-api <tmp>/openstudio-server --preset lean --name openstudio-server --no-launch`, then `src/`, `tests/`, `package.json` (renamed `@opendata-ai/openstudio`, private until phase 5, dependencies onto the catalog), `tsconfig.json` (extending `tsconfig.base.json`), `biome-plugins/boundaries.grit` under a nested `apps/api/biome.json` with `"root": false` (boundaries plugin and stricter lint only; the root formatter wins) and `docs/guidance/hono-api/` as `apps/api/docs/`, moved into `apps/api/`. The harness merges into `.claude/`: `rules/hono-api/{api,testing,verification}.md` scoped to `apps/api/src/**` and `apps/api/tests/**` (the testing rule's "Never `bun test`" reversed), the `add-resource` skill as `server-route`, and `guard-hono-api-commands.sh` widened to the editor's Vite dev server and wired in a new `.claude/settings.json`. Its tests pass in place under `bun test` with the health route moved to `/_studio/v1/health`. `@types/bun` joins `apps/api` dev dependencies. That commit is reviewable on its own; nothing else changes in it.

## Phases

### Phase 1: the library package and a server that serves the editor (MVP)

Demo: `bun run build && bun apps/api/src/main.ts local /tmp/os-demo --no-open` prints the four start lines; `http://127.0.0.1:6170/` opens the editor (still on IndexedDB, since no HTTP store exists yet) and its HTML carries the `openstudio-server` meta tag; `curl -H 'Host: evil.example' http://127.0.0.1:6170/` gets 421; a second start on 6170 prints the port refusal; `bun run test:server` and the full gate pass.
Checkpoint: none (no timebox)
Scaffold: 3155df9
Tag: local-mode-phase-1
Test cases:
- The full gate passes with every existing test; none skipped, none deleted; the moved tests keep their assertions (only imports change).
- `describeChartStore` with the caller-meta variant passes for the memory store (Vitest, `packages/library`) and for IndexedDB (Vitest, `apps/web/src/store/contract.test.ts`), asserting everything today's `contract.test.ts` asserts.
- A library boundary test fails if `packages/library/src` imports anything but its own files, `@openstudio/core/*`, `@opendata-ai/openchart-core` (types) and `@opendata-ai/openchart-vanilla/static`, or uses a browser global by the core boundary test's regex. Seen failing once by adding an import of `apps/web`.
- The existing workspace test covers `packages/library` and `apps/api` versions (no new test; seen failing once by changing `apps/api`'s version).
- `routes.ts` accepts and refuses exactly the ids it did (the existing routes tests pass), now through `isChartId`.
- Host: `127.0.0.1`, `localhost` and `[::1]` with any port pass; `evil.example`, `192.168.1.10`, `127.0.0.1.evil.example` and a missing Host get 421 with no body.
- A page request (`GET /`, `GET /some/path`) to `localhost:<p>` or `[::1]:<p>` gets 308 to `http://127.0.0.1:<p>` with the same path and query; a `/_studio` request on those hosts is not redirected.
- Token: a `/_studio/v1/*` request other than health without `X-OpenStudio-Token`, or with a wrong one, gets 403 with no body; health answers `{ version }` with no token.
- Origin: a non-GET `/_studio` request with no `Origin`, a foreign `Origin`, or an `Origin` naming a different port than `Host`, gets 403; `OPTIONS` on any path gets 405; no response anywhere carries `Access-Control-Allow-Origin`.
- `index.html` (at `/` and any non-file path) is served with `Cache-Control: no-store` and one meta tag whose parsed content equals `{ token, folder, version }`, including for a folder path containing `"`, `'`, `<`, `>` and `&`; the tag appears exactly once.
- Every response carries `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy: same-origin` and `Content-Security-Policy: frame-ancestors 'none'`.
- Asset paths with `..%2F`, an encoded slash or a symlink inside the assets folder never serve a file outside it (a sentinel file outside is not returned; 404).
- The token file is created with mode 0600 on first start and a second `createApp` on the same folder reuses the token.
- `--dev-proxy`: non-`/_studio` requests reach the proxied server, and its `index.html` comes back with the tag injected.
- CLI: `parseLocalArgs` defaults the folder to `~/OpenStudio` (from `HOME`) and the port to 6170, accepts `--port`, `--no-open`, `--token` and `--host 127.0.0.1`, and refuses `--host ::1` and `--host 0.0.0.0` with the proposed line outside Docker (`OPENSTUDIO_DOCKER=1` allows it).
- CLI, spawned (`bun apps/api/src/main.ts local <tmp> --port <free> --no-open`, killed in `afterEach`): prints exactly the four start lines with the version, `<tmp>/charts`, the chart count and the URL; creates `<tmp>/charts` and `<tmp>/.openstudio/.gitignore` containing `*`; a taken port prints "Port <n> is in use. Stop the other program or pass --port." and exits 1; an unwritable folder prints the proposed line and exits 1; SIGINT exits 0 and the port is free afterwards.
- `parseProject` and `renderStaticSVG` (imported directly from `@opendata-ai/openchart-vanilla/static`, not through `thumbnailFor`, which lane a is moving) run under `bun test` with no DOM global.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/library/src/, packages/library/test/, apps/web/src/store/, apps/web/src/charts/, apps/web/src/library/, apps/web/src/editor/, apps/web/src/test/, apps/web/src/steps/, apps/web/src/app/routes.ts, apps/web/src/app/routes.test.ts, apps/web/src/app/RecoveryBoundary.tsx, apps/web/src/app/startup-failures.browser.test.tsx, apps/web/src/styles/design-rules.test.ts | plans/technical/16-local-mode.md (Modules and boundaries; The file-backed store, contract paragraph), packages/core/src/core-boundary.test.ts | | gpt-6.1-terra | merged | foreman/lm-1a | full gate green; describeChartStore passes for memory and IndexedDB; library boundary test seen failing once |
| b | M | apps/api/src/, apps/api/tests/, apps/api/biome-plugins/, apps/api/docs/, apps/api/package.json, bun.lock | plans/technical/16-local-mode.md (Router choice; Scaffolding; How the editor picks a store, first paragraph; Security; CLI), apps/api/docs/ | | gpt-6.1-sol | merged | foreman/lm-1b | `bun run test:server` passes with every phase 1 server case; lint and typecheck pass |

#### Lane a brief

- Goal: create `@openstudio/library` from the store contract and chart-record code the server will share, with no user-visible change, so the server can implement `ChartStore` without importing `apps/`. RFC 16 "Modules and boundaries" (the `packages/library` row) and the contract paragraph of "The file-backed store".
- Interface: after the lane, `@openstudio/library/types`, `/errors`, `/memory-store`, `/chart-record`, `/thumbnail`, `/read-chart` and `/chart-id` (the scaffold's) exist, and `@openstudio/library/test/describe-chart-store` exports `describeChartStore(api: { describe; it; expect }, make: () => Promise<ChartStore> | ChartStore, variant: 'caller-meta' | 'derived-meta')`. `@openstudio/library/test/chart-fixtures` exports `chartFixture`. Only the caller-meta cases are implemented now; `'derived-meta'` runs the shared core and, for now, throws "derived-meta cases land in phase 2" when selected (phase 2's scaffold fills them).
- Behavior:
  - Moves with `git mv` only, then the specifier fixes as a second change (the orchestrator stages the renames first): `apps/web/src/store/{types,errors,memory-store}.ts` to `packages/library/src/`; `apps/web/src/charts/{chart-record,thumbnail}.ts` and their tests to `packages/library/src/`; `apps/web/src/store/contract.test.ts` to `packages/library/test/describe-chart-store.ts` (turned into the function; its memory case becomes `packages/library/src/memory-store.test.ts`, and a new small `apps/web/src/store/contract.test.ts` runs it for IndexedDB with `fake-indexeddb/auto` as today and keeps the IndexedDB-only capacity block from today's file); `apps/web/src/test/chart-fixtures.ts` to `packages/library/test/`.
  - `readChart` (and the `damagedReason` and `UNREADABLE_CHART` it uses) moves out of `chart-session.ts` into `packages/library/src/read-chart.ts` unchanged; `chart-session.ts` imports it.
  - `routes.ts` uses `isChartId` in place of its inline regex; nothing else in `routes.ts` changes.
  - Every importer in `apps/web/src` (about 75 files across `charts/`, `library/`, `editor/`, `store/` (including RFC 10's `open-theme-store.ts`), `test/`, 16 browser tests in `steps/` (import specifiers only; nothing else in `steps/` changes) and two in `app/`; find them with grep, not this list) is rewritten to the package name; relative imports inside `packages/library` keep their text.
  - `indexeddb-store.ts`, `open-store.ts`, `persistence.ts`, `capacity.test.ts` and `store.regressions.test.ts` stay in `apps/web/src/store/` (they are browser-only).
  - A library boundary test, `packages/library/src/library-boundary.test.ts`, modeled on `core-boundary.test.ts`, with its own "catches each kind of violation" cases.
  - `design-rules.test.ts` keeps scanning what it scanned: add `packages/library/{src,test}` to its paths with the same test and fixture exclusions, since the moved files were in its scope.
- Decisions already made: the package exports TypeScript source and needs no build step; the IndexedDB contract run stays in `apps/web` because it needs the browser store; store copy ("in this browser") is unchanged until phase 3.
- Out of scope: `deriveMeta`, `wire.ts`, `location.ts`, any server code, any copy change, `ChartStore.kind` (unchanged until phase 2), `persistence.ts`.
- Done when: `bun run lint`, `bun run typecheck`, `bun run test` and `bun run test:e2e` pass from the root; the rename count and the specifier-rewrite count are in the handback; the boundary test was seen failing once (say what was added).

#### Lane b brief

- Goal: the local server's skeleton: one command that serves the built editor on 127.0.0.1 behind the RFC's guards, with the meta tag the editor will read in phase 3. RFC 16 "Router choice", "How the editor picks a store" (tag and token), "Security" (listener, DNS rebinding, Origin and CSRF, Headers), "CLI".
- Interface: implement the scaffold's `createApp`, `hostGuard`, `tokenGuard`, `originGuard`, `securityHeaders`, `readOrCreateToken`, `serverTagHtml`, `assetRoutes`, `parseLocalArgs` and `startLines`; `main.ts` wires them into `Bun.serve({ hostname, port, fetch: app.fetch, idleTimeout: 60 })`. The stack's error envelope, request-id and pino modules stay and are used; its notes example stays until phase 2 replaces it. Routes for charts are not mounted yet.
- Behavior: the phase 1 test cases from "Host" through "CLI, spawned", each one a test under `apps/api/tests/` run by `bun test`, plus the `parseProject` and `renderStaticSVG` case. Also: `main.ts` creates `charts/`, `.openstudio/` and `.openstudio/.gitignore` (`*`) when missing; counts charts as `charts/*.studio.json` names whose stem passes `isChartId` from `@openstudio/library/chart-id` (implemented in the scaffold, so it exists before lane a lands); `--no-open` skips opening the browser, and otherwise it opens `http://127.0.0.1:<port>/` with the platform opener (`open` on macOS, `xdg-open` on Linux) and ignores a failure to open; SIGINT and SIGTERM stop accepting, wait for in-flight requests up to 5 s and exit 0. Paths: assets are served only from the realpath of the assets folder after decoding, with `lstat` refusing links; the folder argument is resolved with `realpath` after creation.
- Decisions already made: Hono; `Bun.*` only in `main.ts`; `idleTimeout: 60`; port 6170 refuses when taken; tag JSON is `{ token, folder, version }` with `folder` the label when `OPENSTUDIO_FOLDER_LABEL` is set; health is exempt from the token; zod, `@hono/zod-openapi` and pino stay `apps/api` dependencies.
- Out of scope: the file store, the folder lock, chart routes, events, the HTTP store, `--token`'s cookie flow (Open decision 7, phase 5 with Docker), Docker and release files, MCP, any `apps/web` change.
- Done when: `bun run test:server`, `bun run lint` and `bun run typecheck` pass; the demo commands behave as written; each new test was seen failing once (remove the Host check, the Origin check, the attribute escaping, the `realpath` assertion) and the handback names what was broken.

### Phase 2: the file store and the HTTP surface

Demo: with the server from phase 1, `curl` (with the token from `.openstudio/token`) can `PUT` a project to `/_studio/v1/charts/<id>` and the file appears pretty-printed in `charts/`; a second `PUT` with a stale `If-Match` gets 412 and the current meta; editing the file by hand and `GET`-ting `/charts` shows the new title and a higher revision; `bun run test:server` passes the derived-meta contract for the file store and for the HTTP store over `createApp`.
Depends on: phase 1
Checkpoint: none

Scaffold: `deriveMeta` implemented (it composes `parseProject`, `recordFor` with `previous` and `thumbnailFor`, measuring the given text; text that fails to parse gives `status: 'damaged'` with the reason, a newer version `status: 'newer'`); stubs for `createFileStore`, `chartRoutes`, `createHttpStore`, `wire` and `location`; `AppOptions.store` made required; `ChartStore.kind` widened to `'indexeddb' | 'memory' | 'file' | 'http'`; the derived-meta cases of `describeChartStore` written (each case passes its own settable clock to `make({ now })`, compares bodies through `parseProject` and asserts `bytes` against the pretty text); `apps/api/src/app.ts` mounting `chartRoutes(store)`. From the phase 1 boundary review: one error envelope on the wire, so `errorTable` in `apps/api/src/errors.ts` gains `conflict` 409, `precondition_failed` 412, `unprocessable` 422 and `insufficient_storage` 507, `ErrorEnvelope` gains an optional `current: ChartMeta | null` and an optional `id`, `wire.statusFor(error, { conditional })` (implemented in the scaffold, since `app.onError` needs it from the first commit: `StaleWriteError` is 412 when the request carried `If-Match` or `If-None-Match`, else 409) and lane b's `errorFor` produce and read that envelope (a 404 carries the code and id and `errorFor` rebuilds `ChartNotFoundError(id)`, never the server's message), and `app.onError` calls `statusFor` before `toAppError` so routes throw store errors instead of catching each one; the `bodyLimit` refusal throws `ImportRefusedError('Choose a Studio project smaller than 20 MB.')` (the `parseProject` sentence), so both 413 paths send one body; `ServerTag` is declared once in `packages/library/src/location.ts` and `apps/api/src/assets.ts` imports the type from `@openstudio/library/location` (`serverTagHtml` stays in `assets.ts`).

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/file-store/file-store.ts, apps/api/src/file-store/index-file.ts, apps/api/src/file-store/folder-lock.ts, apps/api/src/main.ts, apps/api/src/token.ts, apps/api/tests/file-store/, apps/api/tests/cli/ | RFC 16 The file-backed store; Errors | | gpt-6.1-sol | pending | | derived-meta contract and every RFC file-store case pass under bun test |
| b | M | apps/api/src/routes/charts.ts, packages/library/src/wire.ts, packages/library/src/location.ts, packages/library/src/http-store.ts, apps/api/tests/routes/, apps/api/tests/http-store/ | RFC 16 HTTP surface; How the editor picks a store | | gpt-6.1-sol | pending | | HTTP store passes the derived-meta contract over createApp with the memory store; status mapping round-trips |

Test cases (scaffold writes the derived-meta contract cases; lanes write the rest, each seen failing once):
- `describeChartStore` derived-meta variant: title, type label, `bytes` (of the pretty text written), status, thumbnail and `themeId` equal what `deriveMeta` gives for the body; `updatedAt` is the injected clock; `createdAt` and `revision` carry over from the previous meta; the newest-first order test drives `updatedAt` through the clock. It passes for the file store on a temp folder (lane a) and for the HTTP store over `createApp` backed by the memory store (lane b), both under `bun test`. The caller-meta run for memory and IndexedDB still passes in Vitest.
- `deriveMeta` (scaffold, Vitest in `packages/library`): text that fails to parse gives `status: 'damaged'` with `parseProject`'s reason and no thumbnail; a version 3 project gives `status: 'newer'`; `themeId` comes from `chartTheme(project).ref?.id`.
- File store (lane a, `apps/api/tests/file-store/`): an external write advances the revision and recomputes title and thumbnail; the same bytes touched (mtime changed) do not; a same-size edit with the mtime restored still makes a conditional put throw `StaleWriteError`; a half-written file read again after 500 ms (fake clock or injected delay) is not marked damaged; a damaged file, a version 3 file and a linked file list with their exact reasons ("Linked files are not opened." for the link); `.DS_Store` and a `.tmp` leftover are ignored and `Jobs Report.studio.json` reaches the misnamed list; `get('Foo')` does not open `foo.studio.json`; restore onto a live id throws `StaleWriteError` with the live meta; delete moves into `.openstudio/trash/`, restore moves back, purge with `keep`; a missing and a corrupt `library.json` are rebuilt from the files with revision 1; a write into a read-only folder leaves the old bytes; files are `JSON.stringify(project, null, 2)`; a project whose compact text is under 20 MB but pretty text over it throws `ImportRefusedError` and leaves no file; `ENOSPC` maps to `StoreFullError` (injected fs error at the boundary).
- Folder lock (lane a): a lock with a dead pid, another hostname or our own pid is taken over; a live one refuses with "Another OpenStudio is using this folder (process <pid>). Stop it first." (CLI, spawned, exit 1); Ctrl+C removes the lock.
- CLI (lane a, spawned): an empty folder gets the revenue sample once and `seeded`; a second start does not re-seed after the sample is deleted; the start lines count the charts; purge of expired trash runs at start.
- Routes (lane b, `apps/api/tests/routes/`): every route in RFC 16 "HTTP surface" through `createApp` with the memory store; `PUT` with `If-None-Match: *` creates, with a stale `If-Match` gets 412 and the current meta, with no precondition on an existing chart gets 409; an unparseable `PUT` body gets 422 and the store is unchanged; a body over `MAX_PROJECT_BYTES` + 64 KB gets 413; `GET /charts` answers `{ charts, misnamed }`; `GET /charts/:id` sends the revision in `ETag`; a 65-character id or `..%2F` gets 404 with no store call; an unexpected store error gets 500 with the fixed sentence and one log line with the cause; the stack's notes example and its tests are deleted.
- Wire (lane b, Vitest in `packages/library`): each error maps to its status and back, `StaleWriteError.current` and the 413 sentence survive the round trip, a refused connection is `StoreUnavailableError`.
- HTTP store (lane b, `apps/api/tests/http-store/`, importing `@openstudio/library/http-store` by package name): on a 403 it fetches `./` once, re-reads the tag through `readServerTag` and retries with the new token; a second 403 is `StoreUnavailableError`; `list` returns the charts and `folderProblems()` the misnamed names; `readServerTag` parses an escaped tag and returns null for no tag or bad JSON.

#### Lane a brief (phase 2)

- Goal: `createFileStore(folder, { now })`, the `ChartStore` over `charts/*.studio.json` that RFC 16 "The file-backed store" specifies, and `main.ts` wired to it. Spec: RFC 16 "The file-backed store" (every bullet) and "Errors"; plan Assumptions ("Meta is derived", "Size limit").
- Interface: `createFileStore(folder: string, options: { now: () => number; fs?: FileStoreFs }): Promise<FileStore>` where `FileStore = ChartStore & { kind: 'file'; misnamed(): Promise<string[]>; close(): Promise<void> }` (the scaffold declares it); `readIndex`, `writeIndex`, `rebuildIndex` in `index-file.ts`; `takeFolderLock(folder, { pid, hostname, isRunning }): Promise<FolderLock>` throwing `FolderLockedError` with the pid, and `FolderLock.release()` in `folder-lock.ts`. Meta always from `deriveMeta`. Writes through `.openstudio/tmp/` and rename, one queue per id. `createFileStore` creates the whole folder layout (`charts/`, `.openstudio/` with its `.gitignore` of `*`, `trash/`, `tmp/`, `thumbs/`); `main.ts` keeps only the "Cannot write to…" mapping, counts charts for the start lines as `(await store.list()).length` instead of its own `readdir` rule, and `token.ts` stops creating `.openstudio/` (phase 1 boundary review).
- Behavior: the phase 2 file-store, folder-lock and CLI cases above. `main.ts`: take the lock before listening (refusal line, exit 1), create the store and pass it as `AppOptions.store`, purge trash older than 30 days at start and every 24 h (the editor's existing purge age; find it in `bootstrap.ts`), seed the revenue sample (`@openstudio/core/samples/...`, the same sample `bootstrapLibrary` seeds) into a folder with no `library.json`, flush and release the lock on SIGINT/SIGTERM.
- Decisions already made: random ids; ids resolve by exact match against `readdir` names; `lstat` refuses links; `updatedAt` is the server clock when OpenStudio writes or first sees a new hash; one re-read after 500 ms before marking damaged; the index stores `mtimeMs`, `ino`, `size`, `sha256` and the meta without the thumbnail; thumbnails in `.openstudio/thumbs/<id>.svg`, written only when changed.
- Out of scope: routes, the HTTP store, events and `fs.watch` (phase 4), any `apps/web` change.

#### Lane b brief (phase 2)

- Goal: the HTTP surface under `/_studio/v1` over any `ChartStore`, the status mapping both sides use, and the editor's HTTP store, so the derived-meta contract passes for the HTTP store against `createApp` with the memory store before the file store exists. Spec: RFC 16 "HTTP surface (internal)", "How the editor picks a store" (tag and token), "Errors"; plan Assumptions (misnamed envelope, health).
- Interface: `chartRoutes(store: ChartStore & { misnamed?(): Promise<string[]> }, options: { now; logger }): Hono` in `apps/api/src/routes/charts.ts`; `errorFor(status, body): Error` in `packages/library/src/wire.ts` beside the scaffold's `statusFor`, with the wire tests covering both; `StoreLocation` (`{ kind: 'browser' } | { kind: 'folder'; path: string } | { kind: 'server'; host: string }`) and `readServerTag(content: string | null): ServerTag | null` in `packages/library/src/location.ts`; `createHttpStore(base: string, options: { fetch: typeof fetch; token: string; reloadToken: () => Promise<string | null> }): ChartStore & { kind: 'http'; folderProblems(): string[] }` in `packages/library/src/http-store.ts`. The routes call `deriveMeta` for every `PUT` and `parseProject` first (422 before any write).
- Behavior: the phase 2 routes, wire and HTTP store cases above. Delete the stack's notes example (`routes/notes.ts`, `schemas/notes.ts`, `services/notes.ts` and their tests) and its OpenAPI references.
- Decisions already made: `PUT /charts/:id` reads the raw project text with `c.req.text()` (the boundaries plugin allows it in `src/routes/charts.ts` only) and declares the body in `createRoute` under a media type `@hono/zod-openapi` 1.6.3 attaches no validator to (it validates only JSON and form types; check `dist/index.mjs`), so `/openapi.json` still documents it and nothing parses the text before `parseProject`; errors go through the scaffold's one envelope; no `fetch` global in `packages/library` (the boundary test forbids it); `If-Match: "<revision>"`, `If-None-Match: *` for a new chart; body limit `MAX_PROJECT_BYTES` + 64 KB; guard failures keep their phase 1 behavior.
- Out of scope: the file store, `main.ts`, events, any `apps/web` change.

### Phase 3: the editor on files (RFC phase 1a, user-facing)

Demo: `bun run build && bun apps/api/src/main.ts local ~/Charts`; in the browser the library strip reads "Stored in /Users/…/Charts/charts.", a new chart is a pretty-printed file; a save after editing the file in another program gets the folder conflict notice; stopping the server shows the stopped notice and keeps the edit; after restarting it, the next edit in the same tab saves both and clears the notice (persisted token). Saving again with no new edit waits for phase 4's reconnect retry. `bunx playwright test --project local-desktop` passes.
Depends on: phase 2
Checkpoint: none

Scaffold: `storeWords(location)` implemented in `apps/web/src/charts/store-words.ts` (the RFC's Interface table plus the board's title and body splits); `openStore`'s return type gains `location: StoreLocation`; `EditorState` gains the `storeStopped` flag and its action types (declared, reducer in lane a; set by a `StoreUnavailableError`, cleared by the next store request that succeeds); `createChartSession` takes `location` so the session's own copy comes from `storeWords`; `local-mode.spec.ts` and the browser tests for this phase written; the `local-desktop` Playwright project with its fixture (`bun apps/api/src/main.ts local <fresh temp folder> --port <free-port> --no-open`, killed in a finalizer) and the parity `testMatch` list (`studio`, `shell`, `project-format`, `backup`, `xlsx-upload`, `two-tabs`, `table-export`; `library.spec.ts` and `embed.spec.ts` ignored, and why).

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/store/open-store.ts, apps/web/src/charts/bootstrap.ts, apps/web/src/charts/bootstrap.test.ts, apps/web/src/charts/chart-session.ts, apps/web/src/charts/chart-session.test.ts, apps/web/src/editor/state/, apps/web/src/editor/autosave.ts | RFC 16 How the editor picks a store; The file-backed store (Delete, restore, purge; Damaged and newer files) | | gpt-6.1-sol | pending | | store selection, bootstrap skip and session cases pass; the copy in `chart-session.ts` and `overlayReducers.ts` comes from `storeWords(location)`; the pagehide save uses `fetch` with `keepalive: true` |
| b | M | apps/web/src/library/BackupStrip.tsx, apps/web/src/library/LibraryScreen.tsx, apps/web/src/library/DamagedRow.tsx, apps/web/src/library/FolderProblemsNotice.tsx, apps/web/src/editor/EditorNotice.tsx, apps/web/src/charts/library-failure.ts, apps/web/src/editor/commands/start-chart.ts, apps/web/src/editor/open-chart.ts, apps/web/src/steps/data/ImportDialog.tsx | RFC 16 Interface; LocalMode board | | gpt-6.1-sol | pending | | every copy site shows the folder copy under a folder location and today's copy without one |
| c | M | apps/web/src/test/studio.tsx, apps/web/src/test/local-server.ts, apps/web/vitest.config.ts, e2e/support/tabs.ts, e2e/support/library.ts, e2e/support/local.ts | RFC 16 Testing (browser and Playwright paragraphs) | | gpt-6.1-sol | pending | | renderStudio({ store: 'local' }) gives each test a fresh folder and server process, started from the node-side global setup without importing apps/api; Playwright helpers read through /_studio when the tag is present |

(Lane a owns the copy sites inside `chart-session.ts` and `editor/state/overlayReducers.ts`, since it owns those files; lane b owns every other site. `keepalive` caps the body at 64 KB in browsers, so a larger unsaved project can still be lost when the tab closes on the HTTP store; the RFC accepts the tab-close window today for IndexedDB too, and the brief says so rather than promising more. Lane c's harness is needed by lanes a and b's browser tests, so lane c moves to the end of phase 2 if phase 2's lanes finish early, or phase 3's browser tests are listed in each lane's Tests only after lane c merges. Settle when briefing phase 3.)

### Phase 4: live outside changes (RFC phase 1b)

Demo: stopping and restarting the server while a tab holds an unsaved edit saves it within a few seconds with no further edit (reconnect retry), and the stopped notice clears; with an editor tab open on a saved chart, editing its file in another program changes the canvas title within a second and Undo ("Undo: change made outside the editor") restores the old one; with unsaved edits, the next save shows the folder conflict notice; a second tab gets library updates while only one events stream is open.
Depends on: phase 3
Checkpoint: none

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/routes/events.ts, apps/api/src/file-store/watch.ts, apps/api/tests/events/ | RFC 16 Live changes (phase 1b); Risks | | gpt-6.1-sol | pending | | one event per real write, own-revision filter, heartbeat within 25 s with a fake clock |
| b | M | apps/web/src/charts/library-events.ts, apps/web/src/charts/events-stream.ts, apps/web/src/charts/chart-session.ts, apps/web/src/editor/autosave.ts, apps/web/src/editor/EditorProvider.tsx, apps/web/src/editor/state/ | RFC 16 Live changes (phase 1b) | | gpt-6.1-sol | pending | | outside edit reloads as one undo step; own save produces no reload; one stream per origin |

### Phase 5: distribution (RFC phase 2)

Demo: `npm pack` in `apps/api`, install the tarball in a temp folder, `bunx openstudio local <tmp> --port <free>`, `wait-for` the health route, and fetch `/` for the meta tag; the same for each Linux binary; `docker run -p 127.0.0.1:6170:6170 -v <host folder>:/data` serves the editor and the strip shows the host path.
Depends on: phase 4
Checkpoint: none

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/scripts/, apps/api/package.json, .github/workflows/release.yml, install.sh, apps/api/tests/release/ | RFC 16 Phases (2), Scaffolding (bun-release); `stacks show bun-release` | | gpt-6.1-sol | pending | | release test passes for the npm tarball and each Linux binary |
| b | M | Dockerfile, .dockerignore, .github/workflows/docker.yml, docs/local-mode.md | RFC 16 Security (Docker); `stacks show docker-deploy` | | gpt-6.1-terra | pending | | CI builds the image and runs the reload case against it |

## Decisions

All decided 2026-11-30 and recorded in RFC 16 (Open decisions 11 to 15); none are open.

1. Phase 1 starts after `deliver/themes` merges.
2. Misnamed files ride in the list response, `{ charts, misnamed }`.
3. The board's six proposals beyond the RFC are accepted as drawn.
4. MCP (RFC phase 3) moves to its own execution plan, written when RFC 19 and RFC 21 land; this plan ends at phase 5.
5. A save whose pretty file would pass 20 MB is refused with 413.
6. The HTTP store lives in `packages/library` with `fetch` injected, and the editor's tests start the server as a process; no app imports another app.

## Log

- 2026-11-30: plan written from the reviewed RFC and the `LocalMode` board (drawn the same day).
- 2026-11-30: opus devil's-advocate critique against main. Held and folded in: app-to-app imports from the HTTP store tests and the browser harness (HTTP store moved to `packages/library` with `fetch` injected, `readServerTag` takes a string, harness spawns the server, workspace test scans `apps/api`; open question 6); `deriveMeta` lacked `previous` and measured the wrong text, and a bad PUT must be 422 not damaged; pretty files can pass 20 MB and read back damaged (413 before writing; open question 5); phase 3 lane b's copy sites in `chart-session.ts` and `overlayReducers.ts` were in lane a's files (moved to lane a, `location` passed to the session in the scaffold); `AppOptions` had no `store` and `main.ts`, purge and sample seeding had no phase 2 owner (phase 2 lane a); phase 1 lane b's `thumbnailFor` case depended on lane a's move (calls `renderStaticSVG` directly); phase 3's "restart saves again" needed phase 4's reconnect retry and nothing cleared `storeStopped` (demo split, clear-on-success in the scaffold, `keepalive` pagehide with its 64 KB limit stated); `--host ::1` with the redirect to 127.0.0.1 made the editor unreachable (dropped). Also: `@types/bun` scoped to `apps/api`'s own tsc program; the IndexedDB capacity block stays with the IndexedDB contract run. None rejected.
- 2026-11-30: the six questions answered as recommended and recorded in RFC 16 Open decisions 11 to 15; phase 6 (MCP) removed to its own future plan. Not started: waits on `deliver/themes`.
- 2026-12-01: RFC 10 phase 1 merged to main (ada0d34); `deliver/local-mode` cut from it with the plan merged in. Refreshed against it (see Assumptions, Paths and RFC 10 overlap); RFC 16 gained "Themes in local mode" and Open decision 16; the user chose the recommendation (themes stay in the browser).
- 2026-12-01: stack import committed (0c46641, Codex gpt-6.1-sol; nested Biome config needs its own `files.includes`, accepted). Phase 1 scaffold 3155df9. Lane 1/a (gpt-6.1-terra) merged 02a3f31: 9 renames, 79 specifiers. Opus lane review, 7 findings, all fixed: boundary test scans `test/` and runs the real scanner; contract suite split into shared core and caller-meta; `ReadChartResult` shared with `OpenedChart`; web-only chart-record cases moved to `routes.test.ts` and `library-actions.test.ts`; workspace test always scans `apps/api`; design-rules comment. Accepted choice: the suite takes a minimal structural runner type so Vitest and Bun both satisfy it. Not done: watching the version test fail by editing `apps/api/package.json` (outside the lane's files; the test is unchanged and already covers every manifest). Lane 1/b answers: `AppOptions.store` deferred to phase 2's scaffold; boundaries plugin allows `node:*` in the I/O modules; `@opendata-ai/openchart-vanilla` added to `apps/api` dev dependencies (scaffold gap).
- 2026-12-01: lane 1/b (gpt-6.1-sol) merged a02d072. Opus lane review, 19 should-fix findings, all fixed: proxy strips token, cookies and hop-by-hop headers both ways and drops `content-encoding` on decompressed bodies; every `access-control-*` header removed; constant-time token compare; token validated (64 hex) and repaired via an exclusive temp file; start-up failures one stderr line; CLI logs at warn so stdout is the four start lines; bounded warned-address set; assets mount after the API routes in both modes; unused `config.ts` removed; docs updated; tests for proxied and error headers, traversal forms, exact refusal lines and signal draining. check-lane flags `apps/api/package.json` and `bun.lock` by rule; the one dev dependency was authorized (scaffold gap).
- 2026-12-01: phase 1 gate. First run failed one Playwright case with a 404: my own `bun run build` for the demo rebuilt `apps/web/dist` in this worktree while mbp (rr's `local: true` host) served it. Rerun 8/8 green. Base-path run (`STUDIO_TEST_BASE_PATH=/openstudio/`): 30 passed, the data-grid 50 fps case failed once under load from a concurrent reviewer and passed 3/3 alone; this branch does not touch the grid. Opus phase boundary review, 5 findings, all held: two error tables with different 413 bodies (scaffold 2 unifies the envelope); lint banned the raw PUT body (exempted `c.req.text()` in `src/routes/charts.ts` only, with a near-miss case for `c.req.json()`; the new allowed case seen failing before the plugin change); the contract suite's shared core assumed caller-supplied meta (`make` takes `{ now }`, the order test moved to the caller-meta block, shared bodies compare against what the store returned; seen failing by making delete and a refused put change the stored body); `ServerTag` defined on one side only (moved to `location.ts` in scaffold 2); folder layout and chart count in the CLI (moved to the file store in lane 2/a, which now owns `token.ts`). Variation from the review: wire rebuilds `ChartNotFoundError` from code and id instead of changing its message, since the UI maps the type to its own sentence.
