# Plan: Find public data with the assistant (OpenData)

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.0.12/shared/scripts/plan_graph.py
Started: 2026-12-02. Timebox: none. Landing branch: deliver/opendata-discovery (worktree /Users/riley/Projects/openstudio-opendata-discovery).
Gate: `bun run lint && bun run typecheck && bun run test && bun run test:server && bun run test:e2e` (~240s locally). Filtered tests: `bun run test -- <path>` (add `--project <name>` for one project). Typecheck: `bun run typecheck`.
Runner: plain commands.
Worktree setup: `bun install --frozen-lockfile`.

Product spec: the approved plan at /Users/riley/.claude/plans/use-the-opendata-mcp-jolly-hennessy-of-d57a9fbc-623a-4955-b05f-0f7ab74243b2.md. It becomes `plans/archive/24-opendata-data-discovery.md` in phase 3.

## Spec

An author on `#/new` searches OpenData's public datasets without an account (strictly capped, then pointed to a free OpenData account). Picking a dataset opens a new chart whose assistant finds and shapes the data with SQL against OpenData, shows a data plan, and on acceptance fills the chart and suggests three charts. Rows go from OpenData to the app directly; the model sees at most 50 preview rows.

In scope:
- Anonymous dataset search on `#/new` with result cards, a last-free-search caption, and a sign-up prompt when OpenData answers 429 `signup_required`.
- A card's "Build a chart with the assistant" creates an empty table chart named for the dataset and opens it on Data with the find-data request queued.
- An OpenData key kept in its own vault slot (paste in phase 2, connect handoff in phase 3).
- A `find-data` reply mode with four host tools (`find_datasets`, `describe_dataset`, `preview_query`, `propose_data`), async, executed by the web app against OpenData's REST API.
- A data plan card (title, description, source, query outline from the app, limitations, first 8 rows, row and column counts), "Use this data", then three candidates.
- `dataOrigin` provenance on the project and an agency credit.

Out of scope: any non-AI import of OpenData data; OpenData as a model provider; MCP; joining uploads with OpenData; scheduled refresh; a self-hosted admin toggle (RFC 12's server mode doesn't exist yet; local mode and the static build have OpenData on).

Assumptions:
- Picking a card creates the chart immediately (as Datawrapper does). An author who abandons setup leaves an empty "Untitled" table chart in the library, deletable like any chart.
- OpenData API base is `import.meta.env.VITE_OPENDATA_API_URL`, default `https://api.tryopendata.ai`; site base `https://tryopendata.ai`; dataset page `https://tryopendata.ai/datasets/<provider>/<slug>`.
- Requests use `Authorization: Bearer <od_live_ key>`. SQL goes to `POST /v1/query` with `{sql, params, row_limit, response_format: 'columnar'}`.
- The OpenData-side contract (anonymous capped discover, CORS, connect handoff, read-only expiring keys) is built in `~/Projects/opendata` on branch `feat/openstudio-connect` in parallel; OpenStudio tests fake OpenData's network.

Error model:
- `apps/web/src/opendata/client.ts` throws `OpenDataError` with `kind`: `signupRequired` (429 with `reason: 'signup_required'`, carries `signupUrl`), `rateLimit` (other 429, carries `retryAfterSeconds`), `auth` (401/403), `refused` (400/422; message is OpenData's `detail` so the model can fix SQL), `unavailable` (5xx or unparseable JSON), `network` (fetch rejected, not an abort). Message is OpenData's `detail` string when present, else a fixed sentence per kind. Aborts rethrow the abort error untouched.
- Host tools turn `OpenDataError` into `{ ok: false, message }` for the model, except `auth` and `signupRequired`, which the session shows to the author (phase 2). Unexpected errors propagate.
- Tool input parsers throw `OperationInputError` naming the field; the loop returns it to the model.
- `checkDataOrigin` throws `ProjectFormatError` naming the field; `parseProject` refuses the project as it does other bad fields.
- Vault OpenData functions throw `KeyStorageError` with the setup card's sentence.
- UI shows `OpenDataError.message` for `refused`/`auth`/`rateLimit`, the fixed copies below for the rest, and logs nothing for expected kinds.

## Contracts (scaffold commit)

Layout:

    packages/core/src/
      assistant/find-data.ts        find-data tool descriptors, input types and parsers; pure
      opendata/query-outline.ts     outlines a DuckDB SELECT (sources, filters, grouping, order, limit) for display; pure
      project-format/data-origin.ts DataOrigin shape check for parseProject
      project-format/types.ts       + DataOrigin, StudioProjectV2.dataOrigin
      new-chart.ts                  + pendingTableProject
    packages/assistant/src/
      loop.ts                       + 'find-data' mode, HostTool, FIND_DATA_PROMPT, FIND_DATA_LIMITS
      tool-execution.ts             per-call executors split out of loop.ts (phase 1 boundary pass)
    apps/web/src/opendata/
      client.ts                     OpenData REST client and OpenDataError; the only module that calls OpenData (implemented in scaffold)
      copy.ts                       user-facing sentences for the OpenData UI (implemented in scaffold)
      tools.ts                      binds the client and a key into find-data HostTools
      rows.ts                       turns a columnar query result into ImportedData
      FindDataSection.tsx           #/new search field, examples, results, cap and error states
      DatasetCard.tsx               one search result card
      pending-chart.ts              the empty chart a card starts
      request.ts                    FindDataRequest and FIND_DATA_STATE_KEY, the handoff to the editor
      use-dataset-search.ts         the #/new search and the vault reads (phase 1 boundary pass)
      use-card-build.ts             the card's chart build state (phase 1 boundary pass)
    apps/web/src/assistant/keys/vault.ts  + keepOpenDataKey, getOpenDataKey, forgetOpenDataKey

Shared signatures (exact, stubbed in the scaffold unless marked implemented):

```ts
// packages/core/src/assistant/find-data.ts
export interface FindDatasetsInput { queries: string[] }            // 1..5, each 1..200 chars after trim
export interface DescribeDatasetInput { dataset: string }           // "provider/slug", optional ":view" not allowed
export type QueryParam = string | number | boolean | null;
export interface PreviewQueryInput { sql: string; params: QueryParam[]; description: string } // sql 1..20000, description 1..300
export interface DataProposal { sql: string; params: QueryParam[]; title: string; description: string; dataset: string } // title 1..120, dataset "provider/slug" = main source
export const FIND_DATASETS_TOOL, DESCRIBE_DATASET_TOOL, PREVIEW_QUERY_TOOL, PROPOSE_DATA_TOOL: { name; description; input: JsonSchema }  // implemented
export function parseFindDatasetsInput(input: unknown): FindDatasetsInput
export function parseDescribeDatasetInput(input: unknown): DescribeDatasetInput
export function parsePreviewQueryInput(input: unknown): PreviewQueryInput
export function parseProposeDataInput(input: unknown): DataProposal
export function isDatasetRef(text: string): boolean   // /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-_.]*$/i

// packages/core/src/opendata/query-outline.ts
export interface QueryOutline { sources: string[]; filters: string[]; grouping: string[]; ordering: string[]; limit?: number }
export function outlineQuery(sql: string): QueryOutline

// packages/core/src/project-format/types.ts
export interface DataOrigin { kind: 'opendata'; title: string; datasets: string[]; sql: string; params: QueryParam[]; retrievedAt: string; url: string }
// StudioProjectV2.dataOrigin?: DataOrigin
// packages/core/src/new-chart.ts
export function pendingTableProject(title: string, theme?: ThemeInput): StudioProject  // table, one row holding only IDENTITY_KEY (import/table.ts), spec.chrome.title = title

// packages/core/src/project-format/data-origin.ts
export function checkDataOrigin(value: unknown): void   // @throws ProjectFormatError

// packages/assistant/src/loop.ts
export type HostToolOutcome =
  | { ok: true; content: string }
  | { ok: false; message: string }
  | { ok: false; message: string; end: true; cause: unknown };   // ends the reply as hostEnded
export interface HostTool { definition: ToolDefinition; run(input: unknown, signal: AbortSignal): Promise<HostToolOutcome> }
// ReplyOptions.mode?: 'edit' | 'candidates' | 'find-data'; ReplyOptions.hostTools?: readonly HostTool[]
export const FIND_DATA_LIMITS: { toolCalls: 16; turns: 12; maxTokens: 4096 };
export const FIND_DATA_PROMPT: string;  // implemented

// apps/web/src/opendata/client.ts  (implemented)
export class OpenDataError extends Error { kind; status?; retryAfterSeconds?; signupUrl? }
export interface DatasetSummary { ref; provider; slug; name; description?; descriptionLayman?; rows?; limitations: string[]; temporalGranularity?; geographicScope?; agency?; period?; lastUpdated?; columns: {name; type; description?; sampleValues: unknown[]}[]; views: string[]; pageUrl }
export interface DiscoverResult { datasets: DatasetSummary[]; joinHints: {datasets: string[]; joinKey: string; joinSql?: string}[]; remaining?: number }
export interface QueryResult { columns: string[]; types: string[]; rows: unknown[][]; rowCount: number; truncated: boolean; warnings: string[] }
export interface OpenDataClient { discover(queries, {key?, limitPerQuery?, signal?}); datasetMeta(ref, {key, signal?}): Promise<Record<string, unknown>>; query(sql, params, {key, rowLimit, signal?}): Promise<QueryResult> }
export function createOpenDataClient(options?: { baseUrl?: string; fetch?: typeof fetch }): OpenDataClient

// apps/web/src/opendata/tools.ts
export interface ProposedData { proposal: DataProposal; result: QueryResult; imported: ImportedData; dataset?: DatasetSummary }  // dataset: the summary for proposal.dataset when known
export interface OpenDataToolHooks { onStep?(text: string): void; onProposal(proposed: ProposedData): void }
export function openDataTools(client: OpenDataClient, key: string, hooks: OpenDataToolHooks, options?: { known?: readonly DatasetSummary[] }): HostTool[]  // remembers every find_datasets summary by ref, seeded from known
export const PREVIEW_ROW_LIMIT = 50; export const IMPORT_ROW_LIMIT = 10_000;

// apps/web/src/opendata/rows.ts
export function importedFromResult(result: QueryResult): ImportedData   // @throws ImportRefusedError

// apps/web/src/opendata/request.ts
export interface FindDataRequest { question: string; dataset: string; summary: DatasetSummary }   // plain JSON, structured-cloneable
export const FIND_DATA_STATE_KEY = 'findData';   // history.state key carrying a FindDataRequest

// apps/web/src/opendata/pending-chart.ts
export function pendingChartProject(dataset: DatasetSummary, theme?: ThemeInput): StudioProject   // pendingTableProject(dataset.name, theme)

// apps/web/src/opendata/copy.ts
export const OPENDATA_EXPIRED_COPY = 'Your OpenData connection expired.';

// apps/web/src/assistant/keys/vault.ts
export interface OpenDataKeyLine { label: string; remembered: boolean }
export function keepOpenDataKey(key: string, options: { remember: boolean; hostname?: string }): Promise<OpenDataKeyLine>
export function getOpenDataKey(): Promise<(OpenDataKeyLine & { key: string }) | null>
export function forgetOpenDataKey(): Promise<void>
```

## Phases

### Phase 1: search on #/new, the find-data engine (MVP)

Scaffold: 88d60b5
Tag: opendata-discovery-phase-1

Demo: `bun run dev`, open `#/new`, search "rent by state" with `VITE_OPENDATA_API_URL` pointed at a local OpenData backend (or watch `bun run test -- apps/web/src/opendata`): cards appear, the cap caption and sign-up prompt show on the faked 429, and a card opens an empty chart on Data. The loop and tools are exercised by their tests.

Test cases:
- find-data parsers (scaffold-implemented, tests in the scaffold): each field's min/max boundary accepted and one past it refused with the field named; whitespace-only refused; queries trimmed; params accept string/number/boolean/null and refuse objects; dataset ref `hud/fair-market-rents` accepted, `hud`, `hud/`, `../x`, `hud/a:latest` refused.
- outlineQuery: single SELECT with WHERE a AND b → two filters; GROUP BY list; ORDER BY and LIMIT read from the outermost query; WITH cte → sources from inside the CTE and the main query, deduped in order; `FROM "bls/cpi-u:enriched"` and unquoted `FROM fred/gdp` both sources; JOIN sources; strings and `--`/`/* */` comments containing keywords ignored; nested parentheses in WHERE kept whole; lowercase keywords; no WHERE → empty filters; non-SELECT text → all empty.
- checkDataOrigin through `checkProjectExtensions` (so both v2 parsing and the v1 migration check it): a project with a valid dataOrigin round-trips unchanged; each wrong field (kind, empty datasets, non-string sql, bad params item, non-ISO retrievedAt, non-http(s) url, missing title) refused naming `dataOrigin.<field>`; a project without dataOrigin unchanged.
- loop find-data mode: request tools are exactly the host tools' definitions (no operation, compute, suggest or candidate tools); system is exactly FIND_DATA_PROMPT (options.system ignored); FIND_DATA_LIMITS applied (17th tool call ends with limit); a host tool's `{ok:true}` content goes back to the model; `{ok:false}` goes back as an error and the third failure in a row ends `failed`; host `run` receives the reply's signal; abort during a host tool's await ends `stopped` with input history unchanged; a host tool that throws a non-abort error rejects runReply; unknown tool name refused; an ending outcome `{ok:false, end:true}` ends the reply `hostEnded` with the tool name, message and cause, returning the input history unchanged; edit and candidates modes ignore `hostTools`.
- client (scaffold-implemented, its own tests in scaffold): discover sends one POST to `/v1/discover/batch` with `{queries, limit_per_query}` and the bearer header only when a key is given; maps results to DatasetSummary (pageUrl, limitations from known_limitations, views from available_views); `remaining` from `X-RateLimit-Remaining`; 429 signup_required → signupRequired with signupUrl; 429 other → rateLimit with Retry-After; 401 → auth with detail; 400 → refused with detail; 500 → unavailable; fetch TypeError → network; abort rethrown; query posts columnar body with row_limit and maps the response.
- tools: find_datasets result content is JSON listing ref, name, descriptionLayman, rows, limitations, columns (≤5 sample values), views and join hints, and calls onStep; describe_dataset returns meta JSON capped at 8,000 characters; preview_query runs with row_limit 50 and returns columns, types, rows, truncated and warnings; a `refused` error comes back `{ok:false}` with OpenData's message; propose_data runs with row_limit 10,000, refuses a truncated result telling the model to aggregate further, otherwise calls onProposal with the parsed proposal and the full result and returns a sentence without rows; propose_data whose result the importer refuses (e.g. a duplicate column name) comes back `{ok:false}` with the importer's message; invalid input refused naming the field; `auth` and `signupRequired` errors come back as ending outcomes (`end: true`, cause = the OpenDataError).
- rows: columns and rows become ImportedData through `tableFromCells`: numeric columns stay numbers, DATE/TIMESTAMP columns become dates, a VARCHAR column of digit strings (FIPS codes like "01") stays text with its leading zero, nulls are empty cells, column order kept; zero rows refused with ImportRefusedError "OpenData returned no rows."; over 20,000 rows refused.
- vault OpenData slot: keep then get returns the key; `keyLines()` never lists it; forget removes it; remember refused on `*.github.io`; a key not matching `od_live_` + 32 alphanumerics refused with "That doesn’t look like an OpenData key. It starts with od_live_."; session-only by default when remember is false.
- key-present: an OpenData key alone does not count as a model key (the setup card still shows); a provider key still does.
- #/new (browser): searching shows up to three cards with name, source line, rows ("203,795 rows · too large to chart directly"), layman description, first limitation, and "View on OpenData" link; the search caption "Your search is sent to OpenData." is visible before searching; `X-RateLimit-Remaining: 1` without a key shows "1 free search left this hour. A free OpenData account removes the limit."; a 429 signup_required shows the sign-up prompt with a "Sign up free" link to signupUrl and keeps the earlier cards; no datasets shows "OpenData has nothing on this yet." with a "Request this dataset" link; a network failure shows the unreachable copy and paste/drop still work; an example prompt fills the field and searches; a stored OpenData key is sent as bearer; the search field is not focused on load and a page paste of a TSV table still creates a chart; a TSV paste into the search field creates a chart instead of filling the field; "Build a chart with the assistant" creates an empty table chart whose title (and so its library name) is the dataset name, opens it on Data, and history.state carries `{findData: {question, dataset}}`.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/assistant/src/loop.ts, packages/assistant/src/loop-find-data-regressions.test.ts | contracts, packages/assistant/src/loop-candidates.test.ts | packages/assistant/src/loop-find-data.test.ts | opus | merged | deliver/opendata-discovery-1a | loop tests pass |
| b | M | packages/core/src/opendata/query-outline.ts, packages/core/src/opendata/sql-tokens.ts, packages/core/src/project-format/data-origin.ts, packages/core/src/project-format/fields.ts, packages/core/src/opendata/core-opendata-regressions.test.ts | contracts, packages/core/src/project-format/column-meta.ts | packages/core/src/opendata/query-outline.test.ts, packages/core/src/project-format/data-origin.test.ts | sonnet | merged | deliver/opendata-discovery-1b | core tests pass |
| c | M | apps/web/src/opendata/FindDataSection.tsx, apps/web/src/opendata/DatasetCard.tsx, apps/web/src/opendata/pending-chart.ts, apps/web/src/library/NewChartScreen.tsx, apps/web/src/opendata/find-data-section-regressions.browser.test.tsx | contracts, apps/web/src/library/NewChartScreen.tsx, DESIGN.md | apps/web/src/opendata/find-data-section.browser.test.tsx | opus | merged | deliver/opendata-discovery-1c | #/new tests pass |
| d | M | apps/web/src/opendata/tools.ts, apps/web/src/opendata/rows.ts, apps/web/src/assistant/keys/vault.ts, apps/web/src/assistant/key-present.ts, apps/web/src/opendata/tools-regressions.test.ts | contracts, apps/web/src/opendata/client.ts, packages/core/src/import/table.ts | apps/web/src/opendata/tools.test.ts, apps/web/src/opendata/rows.test.ts, apps/web/src/assistant/keys/opendata-key.browser.test.tsx | opus | merged | deliver/opendata-discovery-1d | tools, rows and key tests pass |

#### Lane a brief

- Goal: add the `find-data` reply mode to `runReply`, with async host tools executed by the caller.
- Interface: `HostTool`, `HostToolOutcome`, `ReplyOptions.mode: 'find-data'`, `ReplyOptions.hostTools`, `FIND_DATA_LIMITS`, `FIND_DATA_PROMPT` in `packages/assistant/src/loop.ts` (types and the prompt are in the scaffold; you implement behavior).
- Behavior: in find-data mode the turn's tools are exactly `hostTools.map(t => t.definition)`; `options.tools` and the compute, suggest and candidate tools are not offered or dispatched (a call to them is "Unknown tool"). System is `FIND_DATA_PROMPT` alone; `options.system`, `options.tools`, `apply` and `sendRows` are unused in this mode. Limits are FIND_DATA_LIMITS. Tool execution becomes async for every mode (operation tools stay synchronous inside); host tools are awaited in call order, one at a time. A host outcome feeds the same success/failure path as other tools, including MAX_FAILURES_PER_TOOL, except `{ok:false, end:true}`, which ends the reply at once as `{kind:'hostEnded', tool, message, cause}` returning the input history unchanged, as the other early endings do (the session writes its own ending note). `run` gets `options.signal`. If the signal aborts while awaiting, the reply ends `stopped` and returns the input history. A rejection that is the abort error is treated as stopped; any other rejection propagates out of `runReply` (it is unexpected). `onToolSettled` fires for host tools too. Edit and candidates behave exactly as before and ignore `hostTools`.
- Entry points: `buildToolDefinitions`, `buildTurnRequest`, `replyLimits`, `executeToolCall`, `runTurnToolCalls`, `runReply`, `createLoopState`. `buildTurnRequest` is also used by the eval runner and adapters' tests; keep its signature.
- Invalid inputs: `hostTools` missing in find-data mode means no tools offered (a model tool call is "Unknown tool"); a host tool whose input arrived as a raw string gets the invalid-JSON failure without calling `run`.
- Mutations: find-data still offers `compute_rows`; abort during an awaited host tool returns `done`; a failed host call doesn't count toward the failure limit; edit mode starts offering host tools.
- Decisions already made: no new ReplyEvent; the `hostEnded` ending and the ending outcome are in the scaffold; the session observes steps through the host tools' own hooks.
- Out of scope: any OpenData knowledge in this package; prompt wording changes; adapters.
- Done when: `bun run test -- packages/assistant` passes, typecheck passes, check-lane clean.

#### Lane b brief

- Goal: implement the SQL outline and `dataOrigin` checking for saved projects. (The find-data parsers are implemented and tested in the scaffold.)
- Interface: the `query-outline.ts` and `data-origin.ts` signatures in Contracts.
- Behavior: `outlineQuery` tokenizes respecting single-quoted strings (with `''` escapes), double-quoted identifiers, `--` and `/* */` comments, and parentheses depth; finds clause keywords (SELECT, FROM, JOIN variants, WHERE, GROUP BY, HAVING, ORDER BY, LIMIT, WITH) at depth 0 of each SELECT, and recurses into parenthesized subqueries and CTE bodies for sources only. `sources`: every table reference after FROM/JOIN anywhere that looks like `provider/dataset` or `"provider/dataset:view"`, unquoted, deduped in order. `filters`: the outermost query's WHERE and HAVING, split on depth-0 AND, each trimmed with whitespace collapsed. `grouping`, `ordering`: the outermost query's lists split on depth-0 commas. `limit`: the outermost numeric LIMIT. Input that isn't a SELECT or WITH returns empty lists. `checkDataOrigin` is called from `checkProjectExtensions` in `fields.ts` (which both `parseProject` and the v1 migration run) when `dataOrigin` is present, the way `checkSourceReading` is used, and refuses with `ProjectFormatError` naming `dataOrigin.<field>`; `retrievedAt` must parse with `Date.parse` and be ISO-shaped (`YYYY-MM-DDTHH:MM`...); `url` must be http(s).
- Entry points: `checkProjectExtensions` in `fields.ts`; reached from `parse.ts` and `migrate-v1.ts`, which you don't edit.
- Invalid inputs: `dataOrigin` as array or null; `params` with nested arrays or objects; `datasets` with a non-string item.
- Mutations: AND inside parentheses split into two filters; a keyword inside a string literal starts a clause; dataOrigin with a bad `url` accepted; dataOrigin unchecked on a v1 file.
- Decisions already made: outline is display-only; it never validates SQL.
- Out of scope: SQL validation, executing SQL, any UI.
- Done when: `bun run test -- packages/core/src/opendata packages/core/src/project-format` passes, typecheck, check-lane.

#### Lane c brief

- Goal: the "Find public data" section on `#/new`, result cards, and the card action that starts a chart for the assistant.
- Interface: `FindDataSection` (props: `client: OpenDataClient`, `onBuild(request: FindDataRequest, dataset: DatasetSummary): void`, `onTablePaste(text: string): void`, `disabled: boolean`), `DatasetCard`, `pendingChartProject`, `FIND_DATA_STATE_KEY`; copy constants from `apps/web/src/opendata/copy.ts`; `getOpenDataKey` from the vault, loaded with a dynamic `import('../assistant/keys/vault')` so the vault stays out of the `#/new` bundle (the scaffold stub returns null; the one test that seeds a key passes once lane d merges, and you report it if it can't before).
- Behavior: section sits above the dropzone with heading "Find public data", a `TextField` labelled "Search public data" (placeholder "How has rent changed in each state since 2015?"), a secondary "Search" button, the caption `SEARCH_SENT_COPY`, and three example buttons (`EXAMPLE_SEARCHES`) that fill the field and search. Search calls `client.discover([text], { key, limitPerQuery: 3 })`; results render as a list labelled "Search results" of up to three `DatasetCard`s. Card: name as heading, source line (`agency ?? provider` uppercased provider fallback), rows with `toLocaleString('en-US')` and `TOO_LARGE_COPY` when rows > 20,000, period and last-updated when present, layman description (else description), first limitation prefixed "Limitation: ", a "View on OpenData" link (new tab, rel noopener), and a "Build a chart with the assistant" button. States: pending ("Searching", aria-busy on the results region), `remaining === 1` and no key → `LAST_FREE_SEARCH_COPY`; `signupRequired` → `Notice` with `SIGNUP_REQUIRED_TITLE`/`SIGNUP_REQUIRED_BODY` and a "Sign up free" link to `signupUrl ?? SIGN_UP_URL`, earlier cards stay; zero datasets → `NO_MATCH_COPY` and a "Request this dataset" link to `REQUEST_DATASET_URL`; `network`/`unavailable` → `UNREACHABLE_COPY`; other kinds → the error message. The field is never auto-focused. A paste into the field whose text contains both a tab and a newline is prevented and passed to `onTablePaste`. `NewChartScreen`: h1 becomes "New chart"; renders the section above the Dropzone with `createOpenDataClient()`; `onTablePaste` uses the existing page-paste start path; `onBuild` calls `start(() => pendingChartProject(dataset, theme), { firstSuggestion: false })` and, once the chart is created, sets `history.state[FIND_DATA_STATE_KEY] = { question, dataset: dataset.ref }` the way `firstSuggestion` is set (extend `useStartChart`'s options with `historyState?: Record<string, unknown>`). `pendingChartProject` is `tableProject({ rows: [], fields: {}, key: '_rowId' }, theme)` with `spec.chrome.title` set to the dataset name; the library title comes from `chartTitle(spec.chrome.title)`, so the chart is listed under the dataset name.
- Entry points: `NewChartScreen` page paste, Dropzone, "Or paste data", samples all keep working; `useStartChart.start`'s `isCurrent` guard applies to the new history state.
- Invalid inputs: empty or whitespace search does nothing (button disabled); a search fired while one is pending aborts the earlier one (AbortController) and only the latest result renders.
- Mutations: cards from a failed search cleared on signupRequired; caption shown when a key is present; the search field auto-focused; history state set before the hash change (lost).
- Decisions already made: one primary action on the page stays "Create chart"; no agent runs on `#/new`.
- Out of scope: running the assistant, setup cards, the connect handoff.
- Done when: `bun run test -- apps/web/src/opendata/find-data-section.browser.test.tsx apps/web/src/library` passes, typecheck, check-lane.

#### Lane d brief

- Goal: the OpenData host tools, the result-to-rows conversion, and the OpenData key slot in the vault.
- Interface: `openDataTools`, `ProposedData`, `OpenDataToolHooks`, `PREVIEW_ROW_LIMIT`, `IMPORT_ROW_LIMIT` in `tools.ts`; `importedFromResult` in `rows.ts`; `keepOpenDataKey`, `getOpenDataKey`, `forgetOpenDataKey`, `OpenDataKeyLine` in `vault.ts`. Uses `OpenDataClient` and the core find-data descriptors and parsers, all implemented in the scaffold.
- Behavior: `openDataTools` returns four HostTools whose definitions are the core descriptors. `find_datasets`: parse input, `onStep('Searching OpenData for “<queries joined by ", ">”')`, discover with the key and limitPerQuery 5, content = JSON `{ datasets: [{ ref, name, description: descriptionLayman ?? description, rows, limitations, granularity, geography, columns: [{name, type, description, sample_values (≤5)}], views }], join_hints }`. `describe_dataset`: parse, `datasetMeta`, content = JSON string truncated to 8,000 characters with `…(truncated)` appended when cut. `preview_query`: parse, `onStep(description)`, query with `PREVIEW_ROW_LIMIT`, content = JSON `{columns, types, rows, truncated, warnings}`. `propose_data`: parse, `onStep(description)`, query with `IMPORT_ROW_LIMIT`; when `truncated` return `{ok:false, message: 'This query returns more than 10,000 rows. Aggregate it further (fewer categories, a coarser time grain) and propose again.'}`; when zero rows return `{ok:false, message: 'This query returns no rows. Check the filters against the data and propose again.'}`; otherwise `onProposal({ proposal, result })` and return `{ok:true, content: 'Shown to the author as a data plan with N rows and M columns. Reply with one short sentence.'}`. `OperationInputError` → `{ok:false, message}`. `propose_data` runs `importedFromResult` on the result before `onProposal`; an `ImportRefusedError` or `ProjectFormatError` comes back `{ok:false, message}` so the model can fix the query. `OpenDataError` kinds `refused`, `rateLimit`, `unavailable`, `network` → `{ok:false, message}`; `auth` and `signupRequired` → `{ok:false, message, end: true, cause: error}`. Aborts rethrown. `importedFromResult`: build typed cells for core's `tableFromCells` with the header row from `columns`: DATE/TIMESTAMP-typed columns → `Date` (null stays null), numbers stay numbers, booleans stay booleans, strings stay strings (so a VARCHAR "01" keeps its zero only if `tableFromCells` keeps text typed; check `import/table.ts` and report if it re-reads text as numbers), objects as JSON text, null/undefined → null, a short row padded with null; zero rows → `ImportRefusedError('OpenData returned no rows.')`; the importer's own limits apply. `key-present.ts`: count only `PROVIDER_IDS` records so an OpenData key never satisfies the model-key check; add a test case for it in `opendata-key.browser.test.tsx`. Vault: store under the record id `'opendata'` in the existing store (it's excluded from `keyLines()` because that filters by `PROVIDER_IDS`; keep it that way and widen internal types to `ProviderId | 'opendata'`), same encryption, same `rememberAllowed` refusal, a separate session-memory entry; format check `/^od_live_[A-Za-z0-9]{32}$/` after trim, refusal message `'That doesn’t look like an OpenData key. It starts with od_live_.'`; `label` via `keyLabel`.
- Entry points: every existing vault function keeps its behavior for providers (`getKey('opendata' as never)` still refused by `validateProvider`).
- Invalid inputs: tool inputs as raw strings never reach `run` (loop handles); malformed JSON from `datasetMeta` is the client's problem; `importedFromResult` with a column list longer than a row's values → missing cells empty.
- Mutations: propose_data passes rows back to the model; truncated result proposed anyway; OpenData key appears in `keyLines()`; auth error returned without `end`; a DATE column imported as text; an OpenData key alone counts as a model key.
- Decisions already made: the model never sees more than 50 rows from any tool.
- Out of scope: UI, the session, the connect handoff.
- Done when: `bun run test -- apps/web/src/opendata/tools.test.ts apps/web/src/opendata/rows.test.ts apps/web/src/assistant/keys` passes, typecheck, check-lane.

### Phase 2: the assistant finds and imports the data

Demo: create a chart from a card (phase 1), paste an OpenData key and connect a model in the panel, watch the steps, accept the data plan, land on three candidates with the agency credit set.
Depends on: phase 1

Scaffold: 39d8ae1
Tag: opendata-discovery-phase-2

Scaffold (committed when phase 1 tags): `ProposedData` already carries `dataset?: DatasetSummary` (the summary `find_datasets` returned for `proposal.dataset`, or one passed in `openDataTools`' `known` option, such as `FindDataRequest.summary`) and `imported: ImportedData` (the importer's result for the proposal), both from the phase 1 boundary pass; `OPENDATA_EXPIRED_COPY` lives in `opendata/copy.ts`; the core `data.importOpenData` test starts from `pendingTableProject`; `AssistantView.findData?: FindDataView` with `FindDataView { request: FindDataRequest; steps: string[]; running: boolean; proposal?: ProposedData; error?: string; needs?: 'opendata' | 'model' }`; session methods `findData(request: FindDataRequest): void`, `useProposal(): Promise<boolean>`, `reviseProposal(text: string): void`, `connectOpenData(key: string, remember: boolean): Promise<void>`; a core operation `data.importOpenData` stub (input `{ imported, mapping, origin: DataOrigin, credit: { text: string; href: string } }`), registered, added to `WONT_EXPOSE`; `DataPlanCard` props `{ proposed: ProposedData; outline: QueryOutline; onUse(): void; onRevise(text: string): void; busy: boolean }`; copy constants in `assistant-copy.ts` for the setup steps and the plan card.

Test cases:
- data.importOpenData (core): replaces the rows exactly as `data.replaceData` does with the same input, sets `dataOrigin` to the input origin and `spec.chrome.source` to the credit text and link, as one result with undo label "Use OpenData data"; refuses an origin that fails `checkDataOrigin` with its message; `data.replaceData` on a project with `dataOrigin` clears it; `WONT_EXPOSE` includes it and the one-path test lists its test.
- session (browser, real editor and store, fake OpenData and model network): with `history.state.findData` set, opening the chart opens the assistant panel; with no OpenData key the view's `needs` is `'opendata'` and no model request is sent; after `connectOpenData`, with no model `needs` is `'model'`; once both are present the find-data reply starts by itself with the original question and the dataset ref in the request, and `history.state.findData` is consumed (reloading the chart doesn't rerun it); each tool step appears in `steps` in order; a proposal shows on the view with the dataset summary; `useProposal` runs the full query once, imports through `data.importOpenData` as one undo step, keeps the panel open, and starts `suggestCharts` with the original question in a fresh conversation whose request carries no preview rows; Undo after import restores the empty chart and clears `dataOrigin`; `reviseProposal` sends the author's text in the same find-data conversation and replaces the proposal; an OpenData 401 during the reply ends it with "Your OpenData connection expired." and `needs: 'opendata'`, and the key is forgotten; a signup_required 429 shows its message and `needs: 'opendata'`; Stop during a tool aborts the request and leaves the chart empty; a viewer tab never starts the reply.
- panel (browser): setup shows two numbered steps, OpenData first ("Sign up for OpenData (free) to use this data" with a paste-key form and a link to `https://tryopendata.ai/settings/api-keys?name=OpenStudio`), the model step second, a done step marked done; the privacy sentence names what goes to OpenData and to the model provider; steps render as sentences with "Show query" revealing the SQL; the data plan card shows title, description, "N rows · M columns", the first 8 rows as a table, source (agency, dataset name, period, last updated, "View on OpenData" link), the app-made steps from the outline (filters, grouping, ordering, limit), the first known limitation verbatim, a primary "Use this data" button and a "Change something" field; "Use this data" lands on the candidates; an OpenData key pasted in the panel never appears in the transcript or the sent model request.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | L | apps/web/src/assistant/assistant-session.ts, apps/web/src/assistant/find-data-run.ts, apps/web/src/editor/find-data-request.ts, apps/web/src/editor/Shell.tsx, apps/web/src/editor/state/state.ts, apps/web/src/opendata/tools.ts, packages/core/src/operations/data.ts, packages/core/src/operations/import-open-data.ts, apps/web/src/editor/commands/one-path.test.ts | contracts, apps/web/src/editor/first-suggestion.ts, apps/web/src/editor/commands/importing.ts | packages/core/src/operations/import-open-data.test.ts, apps/web/src/assistant/find-data-session.browser.test.tsx | gpt-6.1-sol | pending | | session and operation tests pass |
| b | M | apps/web/src/assistant/DataPlanCard.tsx, apps/web/src/assistant/FindDataSteps.tsx, apps/web/src/assistant/AssistantPanel.tsx, apps/web/src/assistant/SetupCard.tsx, apps/web/src/assistant/SetupForms.tsx, apps/web/src/assistant/assistant-copy.ts | contracts, DESIGN.md, apps/web/src/assistant/Conversation.tsx | apps/web/src/assistant/find-data-panel.browser.test.tsx | gpt-6.1-terra | pending | | panel tests pass |

#### Lane a brief

- Goal: run find-data replies from the editor's assistant session and turn an accepted proposal into the chart's data, then candidates.
- Behavior: a hook in `editor/find-data-request.ts`, mounted from `Shell.tsx` like `useFirstSuggestion`, consumes `history.state.findData` once the chart session is ready (removing it with `replaceState`), opens the assistant panel, and calls `session.findData(request)`. `findData` stores the request on the view; if `getOpenDataKey()` is null it sets `needs: 'opendata'`; else if no model connection, `needs: 'model'`; else it runs `runReply({ mode: 'find-data', hostTools: openDataTools(client, key, hooks), messages: [], request: <question, the chosen dataset ref and its name> , ... })` in its own conversation (kept in `find-data-run.ts`, not in the chart's edit transcript). It resumes by itself when `connectOpenData` or a model connect completes while a request is pending. Steps come from `onStep`; the proposal from `onProposal`. A `hostEnded` ending whose cause is an `OpenDataError` of kind `auth` forgets the OpenData key, sets `needs: 'opendata'` and the error "Your OpenData connection expired."; kind `signupRequired` keeps the key state and shows the cause's message. `useProposal` reruns nothing (the result is already in the proposal), takes `proposal.imported`, maps it with the same default mapping `importTable` uses, and applies `data.importOpenData` with `origin` (`kind:'opendata'`, title from the proposal, `datasets` from `outlineQuery(sql).sources` or the proposal's dataset when empty, sql, params, `retrievedAt` now in ISO, `url` the dataset page) and `credit` (`text`: the summary's agency, else the provider uppercased; `href`: the dataset page) through `applyOperationResult`; then it dispatches what `importTable` dispatches after import except that the panel stays open, and calls `suggestCharts(request.question)` with an empty history. `reviseProposal` continues the find-data conversation with the author's text. `data.importOpenData` composes `data.replaceData`'s run, sets `dataOrigin` and the source credit, and validates the origin with `checkDataOrigin`; `data.replaceData` drops `dataOrigin`.
- Entry points: chart opened with the flag from `#/new`; chart opened later without it (nothing runs); panel closed and reopened during a run; chart switched during a run (the run stops, nothing is applied); a lost chart lock (viewer) stops it like `suggestCharts` does.
- Invalid inputs: an OpenData key that is rejected (401) mid-run; a proposal whose import the editor refuses (the refusal message shows on the view, nothing applied).
- Mutations: the flag left in history state (reruns on reload); import as two undo steps; candidates request includes preview rows; the panel closed by the import's `imported` dispatch; a 401 that keeps the key.
- Out of scope: the panel UI and copy (lane b), the connect handoff (phase 3).
- Done when: `bun run test -- packages/core/src/operations/import-open-data.test.ts apps/web/src/assistant/find-data-session.browser.test.tsx apps/web/src/editor/commands/one-path.test.ts packages/core/src/operations/data.test.ts` passes, typecheck, check-lane.

#### Lane b brief

- Goal: show the find-data run in the assistant panel: the two-step setup, the steps, and the data plan card.
- Behavior: when `view.findData` is set the panel shows it above the conversation. With `needs: 'opendata'` it shows the setup checklist with OpenData first: the step "Sign up for OpenData (free) to use this data" with a sign-up link (`https://tryopendata.ai/sign-up`) and "Paste an OpenData key" (a password field labelled "OpenData key", "Remember on this device" when the origin allows it, checked by default, and a link "Get a key" to `https://tryopendata.ai/settings/api-keys?name=OpenStudio`), calling `session.connectOpenData`; the model step reuses the existing SetupCard forms; finished steps show as done. The privacy sentence: "Your question and the dataset names go to OpenData. Your question, the dataset's columns and up to 50 preview rows go to <provider>." While running, `FindDataSteps` lists each step sentence; a "Show query" disclosure per preview shows its SQL in a code block. `DataPlanCard` renders the proposal: title, description, "N rows · M columns", a table of the first 8 rows with the column names as headers, the source block (agency or provider, dataset name, period, last updated, "View on OpenData"), "How it was shaped" listing the outline (each filter, "Grouped by …", "Sorted by …", "First N rows" for a limit), the first limitation verbatim under "Known limitation", a primary "Use this data" button (busy while importing) and a "Change something" text field with a "Send" button calling `onRevise`. Copy lives in `assistant-copy.ts`.
- Entry points: panel opened from the toolbar while a run is pending; the run ending with an error (shown in the panel with a retry that calls `findData` again).
- Mutations: the plan card shows the model's SQL text instead of the outline; the OpenData step listed after the model step; "Use this data" not primary; the key echoed in the transcript.
- Out of scope: session behavior (lane a), the connect popup (phase 3).
- Done when: `bun run test -- apps/web/src/assistant/find-data-panel.browser.test.tsx apps/web/src/assistant` passes, typecheck, check-lane.

### Phase 3: connect handoff, setup order, docs

Tag: opendata-discovery-phase-3
Demo: from a card with nothing set up, sign up for OpenData through the connect popup, connect a model, and the request resumes.
Depends on: phase 2

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/opendata/connect.ts, apps/web/src/opendata/useConnectOpenData.ts, apps/web/src/opendata/opendata-callback.ts, apps/web/opendata-callback.html, FindDataPanel.tsx step 1, FindDataSection.tsx sign-up prompt, one e2e spec | vault.ts, assistant-session.ts | connect from step 1 resumes; denied; exchange 400; state mismatch; popup blocked to same tab; Disconnect; Sign up free at the cap reruns with the key; key never leaks; same-tab redirect (Playwright) | gpt-6.1-sol | pending | | |
| b | S | plans/archive/24-opendata-data-discovery.md, plans/archive/19-ai-assistant.md, plans/README.md, README.md | the built code | lint | gpt-6.1-terra | pending | | |

Lane a brief: one-click connect through OpenData's `/connect` page and `POST /v1/auth/app-keys` (`{code, code_verifier}` → `{key, expires_at, email}`), mirroring the OpenRouter PKCE popup and same-tab fallback; the key labelled with the account email; step 1's primary becomes "Connect OpenData" with the paste form behind "Paste a key instead"; the `#/new` sign-up prompt starts the same handoff and reruns the last search; Disconnect. Lane b brief: the product spec as `plans/24`, the RFC 19 entry amendment, the plans README entry and a README line, each checked against the built code.

## Log

- OpenData side (`~/Projects/opendata`, branch `feat/openstudio-connect`) dispatched to a background opus agent at plan time; reviewed and deployed separately; the user approved pushing OpenData main to deploy once production-ready.
- Plan critique (opus devils-advocate), accepted: rows via `tableFromCells` with typed cells instead of TSV re-reading; `propose_data` validates the import and returns refusals to the model; `dataOrigin` checked in `checkProjectExtensions` (covers v1) and set by a phase 2 core operation, `replaceData` clears it; chart named through `spec.chrome.title`; `key-present.ts` counts provider keys only; `opendata/` folder rule added to `docs/architecture.md`, vault loaded dynamically from `#/new`; find-data uses `FIND_DATA_PROMPT` as the whole system prompt and auth/sign-up failures end the reply as `hostEnded` instead of throwing; parsers implemented in the scaffold so lanes c and d don't wait on b.
- 1/a merged. Accepted choices: `onToolSettled` doesn't fire for a host call that ends `stopped`; the unknown-tool check runs before the invalid-JSON check. Lane review: sound. Deferred to the phase 1 boundary pass: split the per-call executors out of `loop.ts` (602 lines) into `packages/assistant/src/tool-execution.ts`.
- 1/b choices: accepted the `fields.ts`/`data-origin.ts` import cycle (calls happen at runtime only); rejected an empty `sql` and non-finite `params` passing `checkDataOrigin`.
- 1/b lane review: accepted all five (trailing semicolon, AND inside CASE, comma-joined FROM sources, filters misread under OR and UNION, vague dataOrigin refusals). Decided: a depth-0 OR keeps the WHERE as one filter; a depth-0 UNION/INTERSECT/EXCEPT lists no filters or grouping. Fixes on opus with the two rejected choices.
- 1/d choices accepted: an unparseable DATE/TIMESTAMP value refuses the import (the model sees the message); TIMESTAMPTZ and other DATE*/TIMESTAMP* types count as dates; a ragged row is refused by the importer. Date timezone construction under review.
- 1/b merged after review fixes (4be7935); tokenizer split into sql-tokens.ts. Accepted: an OR inside CASE ... END isn't top-level.
- Core boundary guard (`core-boundary.test.ts`) read `isWord(token, 'from')` in the SQL tokenizer as an import; its specifier regex now skips a quoted `from`, with a near-miss case. The library and assistant guards share the regex but nothing trips them.
- 1/d lane review: accepted all three (naive TIMESTAMP read in local time instead of UTC like the importer; preview rows not capped app-side; vault log names the wrong key). Sent back to the lane. After merge, tighten the scaffold's `rows.test.ts` timestamp assertion, which accepts a shifted value.
- 1/d merged after review fixes; scaffold `rows.test.ts` now pins exact UTC timestamps.
- 1/c merged before its lane review (an ordering slip; the review runs on its diff and fixes land on the landing branch). Brief mismatch accepted: an empty table project is refused by OpenChart ("data must be a non-empty array"), so `pendingChartProject` holds one placeholder row with no columns. Accepted choices: a failed search keeps earlier cards and a successful one replaces them; a card carries the question that found it; non-OpenData errors log and show the unreachable copy; an unreadable vault counts as no key; the caption hides while the key loads; last updated reads "Updated Oct 1, 2025" in UTC; the sr-only "Paste a table or drop a file" h2 stays. Scaffold test fix: the card test used `toHaveTextContent` as a substring check, which Vitest 5 treats as whole text; it now pins each card line exactly.
- 1/c review: accepted all five (card build failure hidden below the fold, live region reading every card, vault import failure shown as unreachable, a redeclared row limit, no aria-busy test); fixed in f69f4ea. Deferred to the boundary pass: `FindDataSection.tsx` (324 lines) splits its search and card-build hooks out. Full gate green at ab74c72 (7526 Vitest, server, 82 Playwright).
- Phase 1 boundary review (opus): accepted all five, with one change: on a rejected stored key `#/new` forgets the key and shows `OPENDATA_EXPIRED_COPY` but doesn't retry without it, since a silent retry spends the anonymous budget. Fixes: `FindDataRequest` in `opendata/request.ts` carries the `DatasetSummary`; `openDataTools` keeps a ref-to-summary map seeded from `known`; folder rules for `assistant/`, `editor/` and `opendata/`; `pendingTableProject` in core; `ProposedData` carries `imported` and `dataset`; Contracts and the phase 2 scaffold paragraph updated. Deferred splits done: `tool-execution.ts` out of `loop.ts`; `use-dataset-search.ts` and `use-card-build.ts` out of `FindDataSection.tsx`. Phase 2 lane a's brief still lists the `dataset`/`imported` work, now done; trim before dispatch.
- OpenData shipped `provider_name`, `temporal_coverage_start`/`_end` and `last_synced_at`; the client now reads those (period shown as a year range) instead of the guessed names (2a66c99). Full gate green after the boundary fixes (7532 Vitest, 372 server, 82 Playwright, 1 existing skip). From phase 2 on, the user moved execution to Codex through foreman (gpt-6.1-sol and gpt-6.1-terra); reviews stay opus.
- 2026-12-02, user's end-of-run instructions: after phase 3, manually QA the OpenData integration in the running app and fix UX friction; then one final review of the whole feature diff by agy `gemini-4-neon` through foreman (read-only, handed `~/.claude/plugins/cache/claude-essentials/ce/6.0.12/agents/code-reviewer.md` as its reference; opus `ce:code-reviewer` only if neon's quota runs out); address findings; when production-ready, merge to main, clean up worktrees and branches, and push main to deploy (the user approved the push for this run).
- Phase 2 lane reviews (opus): lane a 14 items (find-data ending copy, vault-read race, rejected-key delete failure, revision keeps the plan, viewer-tab resume, outside writes keep the request, pending-table import keeps authored chrome, among others) and lane b 23 items (FindDataPanel extracted, step 1 Done only on a positive signal, Connect primary with field errors, focus moves, DataTable, Source line, parameter values bound in core `outlineQuery`); all accepted and fixed on Codex (ff3f022, f8daa88). Phase 1's history-state assertions changed because lane a now consumes the flag. Full gate green: 7601 Vitest, 372 server, 82 Playwright, 1 existing skip.
- Phase 3: lane b (docs, terra) merged after my check against the code; lane a (connect handoff, sol) asked to add the OpenData callback to Shell's assistant-open initializer (approved). Lane a review (opus): 15 findings, all accepted and fixed (Pages build check missing the new entry, COOP-severed popup cancelling, raw key in React state, unreadable resume wasting the code, failed Disconnect restarting the run, no finishing state, among others). The gate then caught three regressions, each fixed with a test seen failing: the hook read sessionStorage unguarded on mount (crash when storage is denied); the composer pulled focus after a find-data run ended; the vault's names reached the chart-load chunks (moved to connect-names.ts and an on-demand connect-keys.ts). OpenData 2.190.0 deployed by release after a GitHub Actions outage stalled the CI-triggered deploy. Full gate green: 7651 Vitest, 372 server, 85 Playwright, 1 existing skip.
- Manual QA against the live OpenData API: search, cards, the blocked-popup fallback and the same-tab redirect to OpenData's consent page work. Fixed: long card descriptions pushed the dropzone below the fold (two-line clamp); the pending chart's Data step showed an empty "1 rows, 0 columns" grid (now says the assistant is finding the data); pasting own data into a pending chart dropped every column, because `data.replaceData` fed only existing columns (now `replacedData`, shared with `data.importOpenData`; two phase 2 tests had locked in the empty result) (7ba657c). Not yet run live: the signed-in connect exchange and a model-driven data plan, which need the author's OpenData sign-in and model key.
- Final review (agy gemini-4-neon, read-only): 19 findings, all checked and fixed in Codex lane od-final-fix (sol). Fix review (opus): 13 confirmed, 6 left partly unfixed or new (two primaries after an expired revision, no way to rephrase after a no-match reply, OpenRouter same-tab resume lost on a failed sign-in, connect success pinned after a paste, a Retry flash on start, wrong storage-refusal copy); all fixed with tests seen failing (778fb54). Full gate green: 7716 Vitest, 372 server, 85 Playwright, 1 existing skip.
