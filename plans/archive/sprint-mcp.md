# Plan: mcp

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.0.12/shared/scripts/plan_graph.py
Started: 2026-12-02, from main at 62b35b1 while `deliver/opendata-discovery` is still in flight (see Assumptions). Timebox: none. Landing branch: deliver/mcp (worktree /Users/riley/Projects/openstudio-mcp).
Gate: `bun run lint && bun run typecheck && bun run test && bun run test:server && bun run test:e2e` (about 300s; time it once before phase 1). Filtered tests: `bunx vitest run <path or pattern>`; server suites `bun test <path>`; one Playwright spec: `bunx playwright test e2e/<name>.spec.ts`. Typecheck: `bun run typecheck`.
Runner: `rr gate` for the full gate; plain commands inside lanes.
Worktree setup: `bun install --frozen-lockfile && bunx playwright install chromium`.
Suppressions: biome-ignore, @ts-expect-error, test.fixme
Manifests: bun.lock
Progress: done 2026-12-02. Phases 1 to 6 tagged (`mcp-phase-1` to `mcp-phase-6`), final review fixed, merged to main locally; not pushed or deployed (nowhere to deploy yet). Open items are under "Next steps" below.

> **Product plan:** [16 API, CLI and MCP](../16-api-and-automation.md) (local MCP, the phase 1 part)
> **Technical RFC:** [technical/16-local-mode.md](technical/16-local-mode.md), phase 3 "MCP endpoint" and Open decisions 7 and 15; this plan revises the transport and tool list and adds the agent feedback design and the editor's handling of agent changes, which the RFC does not cover (see Spec)
> **Execution plan:** this file
> **Design boards:** `LocalMode` on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z) (`project/LocalMode.dc.html`); phase 5 adds no screen, only an Undo label and the existing change reveal, so the board note gains the label copy and no new board is drawn

Lanes run as Codex delegates through foreman, as in [sprint-local-mode.md](sprint-local-mode.md): `gpt-6.1-sol` for lanes that need judgment, `gpt-6.1-terra` for settled or mechanical ones (test writing from a settled list included), never a 6.2 model. Each contract carries the lane brief, `.claude/rules/testing.md`, `.claude/rules/hono-api/` for `apps/api/` work, and the `ce:writing-tests` binding section, and keeps foreman's in-run Codex review on `gpt-6.1-sol` as the lane review, with `ce:code-reviewer`'s body as the reviewer (the user asked on 2026-12-02 to spend Claude usage sparingly and Codex freely; this replaces the opus lane reviews). Opus runs only the phase 1 boundary review and the final review. Each delegate's report starts with a "Read" line per defining document (this plan, the RFC sections its brief names, `.claude/rules/testing.md`, `docs/architecture.md`). Lanes run filtered tests only. The OpenChart lane (phase 3) runs in `~/Projects/openchart` under that repo's rules and releases without a separate ask.

## Spec

An author runs `openstudio local`, connects Claude Code (or any MCP client) to `http://127.0.0.1:6170/mcp`, and works with Claude on one side of the screen and the editor on the other. Claude creates and changes charts through the same operations the editor's controls and the in-app assistant use. Every change shows up in the open editor tab without a reload, with an Undo step named for what changed and the inspector section it touched revealed, the way the in-app assistant's replies do today. Claude sees what it made: every write returns a text report of what was drawn and what the checks found, and from phase 4 a picture of the chart.

### What the agent sees (decided 2026-12-02)

Agents get three kinds of feedback, each matched to what it is good for:

1. A render report, as text, on every write and from `check_chart`. It comes from the engine's compiled layout (`compileChart` gives a `ChartLayout`: resolved chrome, axes with their tick labels, marks, labels drawn or moved to tooltips, legends, annotations with their pixel boxes, `unplacedAnnotations`, and `a11y.altText`, the engine's own one-line description), `diagnoseChart`'s `DesignDiagnostic` list, the theme's `paletteFlags`, and the core checks the editor already runs (`unplacedAnnotationIds`, `overflowsPhone` for tables, `GeoMapLayout.warnings` for unmatched map keys). It is computed at two sizes, the chart's size and Phone, because responsiveness is where charts break. This is the main loop. It states exact facts (a label was dropped, an annotation was not placed, a title wraps to three lines at 320, two series fail the colorblind check), ties each to a spec path, and costs a few hundred tokens.
2. A PNG, from `render_chart` and attached to write results from phase 4. Multimodal models judge overall balance, clutter and whether the chart reads as its story far better from a picture than from coordinates. A 1280 × 800 PNG costs Claude about 1,400 input tokens, less than the SVG of the same chart.
3. The SVG, only on request (`render_chart` with `format: 'svg'`). Measured 2026-12-02 with `renderStaticSVG` at 640 × 400 on `packages/core/samples/patterns.ts`: the line, ranking, composition, distribution and change samples are 12.7 to 20.1 KB (about 4,000 to 6,300 tokens) and the US map sample is 319 KB (about 100,000 tokens, 85% path data). Models do not reliably work out overlap, clipping or collisions from absolute coordinates, and path data gives them nothing to act on. What the SVG holds that an agent can use (text, colors, which labels were drawn) is already in the report, tied to spec paths. The SVG stays for exact inspection, such as a hex value or a text run.

A check's `fix` is a `SpecPatch` only `publish.applyFix` applies, and that operation is not exposed (`WONT_EXPOSE`). The report shows each fix's label and its changes (path and value) as advice; the agent makes the change with the matching operation. Exposing fixes directly is a follow-up (Log).

### Working on it: tooling for agents and developers (decided 2026-12-02)

An agent building or debugging this integration has to see what the server did without a browser or a person relaying it. Tool versions and flags were checked on 2026-12-02 against npm and the projects' docs (Log). The pieces, and the phase that lands each:

1. Log files, phase 1. The server writes JSON lines to `<folder>/.openstudio/logs/` (already gitignored by `.openstudio/.gitignore`) as well as to stderr:
   - `server.log` holds info and above: every request record, and for `/mcp` also the `MCP-Protocol-Version`, `Mcp-Method` and `Mcp-Name` headers.
   - `errors.log` holds warn and above, with stacks.
   - `mcp.log` holds one record per tool call: request id, client name, protocol era, tool, chart id, revision before and after, outcome, error message, duration, result characters and image bytes. Arguments are logged only with `--log-mcp-args`, cut to 4 KB, because they can hold the author's rows.

   On every start each file shifts to `<name>.1.log` and five generations are kept. A file over 20 MB during a run shifts the same way. The start lines gain `Logs     <folder>/.openstudio/logs`, and `--log-level` sets the file level (default `info`); stderr keeps today's `warn`. Implemented with pino's `multistream` and a small rotation function in `apps/api/src/log-files.ts`. Rotation is renames at start, so no new dependency.
2. A scriptable client, phase 1: `bun run mcp <command>` (`apps/api/scripts/mcp.ts`, on `@modelcontextprotocol/client` 2.4.0).
   - `tools` lists the tools; `call <tool> '<json>'` calls one; `check <id>` and `render <id> [--size phone]` are shortcuts.
   - Text blocks print to stdout. Image blocks are written to `<folder>/.openstudio/logs/renders/<time>-<tool>.png` and their paths printed, so an agent can open the picture with its file reader.
   - `--json` prints the raw result. `--era modern|legacy` pins the protocol leg (default `auto`, through `versionNegotiation`). `--folder` finds the URL's token in `.openstudio/token`.
   - Exit codes: 0 for a result, 1 for a tool error (`isError`), 2 for a connection or protocol error.
3. A dev instance, phase 1: `bun run dev:mcp` starts the server from source with `--watch` on port 6171 and a dev folder `.openstudio-dev/` at the repo root (gitignored), seeded with the samples. It leaves port 6170 to the author's own local mode. `.claude/launch.json` gains a `local-mcp` entry for the same command with `--dev-proxy` to the `web` entry's Vite port, so the preview tools can drive the editor beside it. Connect with `claude mcp add --transport http openstudio-dev http://127.0.0.1:6171/mcp`; `claude mcp get openstudio-dev` connects and reports status.
4. MCP Inspector, documented in phase 1. `@modelcontextprotocol/inspector` 2.17.0 is pinned as a dev dependency of `apps/api`. Its CLI calls the server non-interactively:
   - `bunx mcp-inspector --cli --transport http --server-url http://127.0.0.1:6171/mcp --protocol-era modern --method tools/list --format json`
   - `--method tools/call --tool-name <tool> --tool-args-json '<json>'`
   - `--protocol-era legacy` checks the 2025 leg; the CLI's default is legacy.
5. Conformance, phase 1 script and phase 6 CI job. `@modelcontextprotocol/conformance` 0.1.16 is pinned as a dev dependency. `bun run test:mcp-conformance` starts the server on a temp folder and a free port, runs `conformance server --url … --requirements 2026-07-28` and again with `--requirements 2025-11-25`, and checks failures against `apps/api/tests/mcp/conformance-baseline.yml`, which starts empty. It sits outside the gate like `test:release`. Phase 6 adds it to CI.
6. Output budgets, phase 1 tests:
   - Claude Code warns at 10,000 tokens of tool output and stores results over `MAX_MCP_OUTPUT_TOKENS` (default 25,000) or 50,000 characters in a file instead of passing them on. So `formatReport` stays under 6,000 characters for every fixture, and a write result under 8,000 characters plus at most one image.
   - Pictures default to a long edge of at most 1,568 px, the size Claude reads without downscaling; `render_chart` can ask for more.
   - Error text stays under 2,000 characters (Claude Code cuts errors over about 11,000).
   - Tests assert these on the fixture set.
7. Agent guidance, in the phase 1 scaffold, so lanes follow it:
   - `apps/api/docs/mcp.md` covers the module layout, adding a tool, the dev loop (dev instance, `bun run mcp`, Inspector, logs, `claude --debug=mcp`, whose log is at `~/.claude/debug/<session>.txt`), the budgets and conformance.
   - `.claude/rules/mcp.md` is scoped to `apps/api/src/mcp/**` and `apps/api/tests/mcp/**`. Tool descriptions are read by a model. Refusals go through `results.ts`. Arguments are never logged by default. The budgets hold. Tests use the in-process client: the SDK's own testing guide calls passing the app's `fetch` to `StreamableHTTPClientTransport` the in-process way to cover 2026-07-28, and `InMemoryTransport` covers only the 2025 era.
   - The skill `.claude/skills/mcp-tool/SKILL.md` is modeled on `server-route`.

The report lives in `packages/core`: it maps engine facts onto OpenStudio's terms (operations, theme flags, publish checks) and reads only public OpenChart types. A general layout summary is a candidate RFC 21 item later.

In scope: RFC 16 phase 3's endpoint and tools, revised below; the render report; browser-free PNG and font measurement in OpenChart (RFC 21's "Browser-free PNG rendering" item) and `render_chart`; agent changes that carry their labels and targets to the editor (named Undo step, change reveal); the editor telling the server which chart it shows; `create_chart` opening the new chart in that tab; MCP behind `--token` (always in Docker); the start lines, docs and an end-to-end spec.

Tools (ten, under the RFC's dozen):

| Tool | Does | Phase |
| --- | --- | --- |
| `list_chart_types` | The gallery's types from `CHART_TYPE_METADATA` in `GALLERY_GROUPS` order, with what each is for | 2 |
| `list_charts` | Charts in the folder (trashed ones left out), optional title search; from phase 5 marks the one open in the editor | 2 |
| `read_chart` | The chart's context as the in-app assistant sees it (`buildAssistantContext` with `sendRows: true`, rendered by `renderContext`: columns, settings without rows, prepared rows up to `ROW_LIMITS`, recipe), its revision and editor link; `id` falls back to the open chart from phase 5 | 2 |
| `create_chart` | A chart from CSV text or rows through `newChartFromText`, then `chartType.applyFirstSuggestion` (or `chartType.choose` for a named type), optional title; with nothing suggested it stays a table, as in the editor; returns the id, link and report; from phase 5 opens it in the editor tab | 2 |
| `change_chart` | Operation calls applied in order, all or nothing, onto the current file; only operations `assistantTools()` lists; returns each change's label, any notice, the new revision and the report | 2 |
| `replace_data` | `data.replaceData` with CSV text or rows and an optional column `mapping` (default: same names) | 2 |
| `list_operations` | `assistantTools()`'s operation names, descriptions and input schemas, optional area filter | 2 |
| `compute_rows` | The assistant's read-only computations (`computeRows`, `sendRows: true`) over the chart's rows | 2 |
| `check_chart` | The render report alone | 2 |
| `render_chart` | PNG (default) or SVG at a size preset or width and height, light or dark | 4 |

Changes from the RFC's list: `compute_rows` added (agents analyse before they change); `read_chart` and `list_charts` cover "the chart the author is looking at" instead of an extra tool; results carry the render report in place of "the open checks".

Out of scope: the multi-user API, per-user tokens and remote MCP (RFC 16's later RFC, after 12 and 13); an MCP-specific eval (MCP has no model of its own; the client's agent calls the same `TOOL_SPECS` schemas RFC 19's eval set exercises); publishing and applying check fixes (`WONT_EXPOSE` unchanged); raw source cell edits; a "Claude is editing" banner (Open decision 13 chose no notice for outside reloads); the author's default theme for server-made charts (themes live in the browser, Open decision 16; `create_chart` charts start in Clarity, as `newChartFromText` makes them, and the result says so in one line); stdio transport.

Assumptions:
- Start point. `deliver/opendata-discovery` is in flight. It leaves `ReplyChange`, `newChartFromText` and `assistantTools` as they are, adds `data.importOpenData` to `WONT_EXPOSE`, and adds a case to `describe-chart-store.ts`; it also edits `apps/web/src/editor/state/state.ts` and `apps/api/src/schemas/charts.ts`. The user asked to start on 2026-12-02 before it merged. Phases 1 to 4 touch none of its files; main is merged into the landing branch once it lands, and before phase 5's scaffold at the latest, with the paths phase 5 names rechecked then.
- Transport, ported from opendata (`~/Projects/opendata/mcp/src/app.ts:426-664`, decided 2026-12-02, see Log): stateless, one `McpServer` and transport per request, no session map. The modern leg is `createMcpHandler` with `legacy: 'reject'` for MCP revision 2026-07-28 (no `initialize`, no `Mcp-Session-Id`); requests `isLegacyRequest` classifies go to `WebStandardStreamableHTTPServerTransport` with `sessionIdGenerator: undefined` and `enableJsonResponse: true`, for clients still on the 2025 handshake. One factory registers the tools for both. The body is parsed once before either leg (a malformed body is a JSON-RPC parse error, 400, logged at warn), and GET, DELETE, PUT and PATCH on `/mcp` answer 405 with `Allow: POST, OPTIONS` before the SDK sees them (the SDK would open an idle event stream on GET and report a fake session close on DELETE). SDK packages at opendata's pins: `@modelcontextprotocol/server` and `@modelcontextprotocol/client` 2.4.0. opendata removed its session map after 769 stale-session recoveries in 30 days; a local server restarts more often than that.
- Tool runs follow the `typescript-mcp` stack's `runTool` (`stacks show typescript-mcp`, `files/src/tools/run.ts`): one `mcp.log` record per call (fields in "Working on it"), never its arguments or result unless `--log-mcp-args` is on. The scaffold implements it in `tools.ts`'s registration, so every tool gets it.
- The SDK also ships `@modelcontextprotocol/hono` 2.0.2, a first-party Hono adapter. The scaffold checks whether it can host the two-leg composition with JSON responses on the legacy leg; if it can, it replaces the hand-written mounting and the ported tests stay as they are; if not, the opendata port stands.
- Client name, for the Undo label and `mcp.log`: on the modern leg, `_meta["io.modelcontextprotocol/clientInfo"].title` (else `.name`), which every 2026-07-28 request carries; on the legacy leg, whose stateless calls after `initialize` carry no client info, a `User-Agent` starting `claude-code/` is "Claude Code"; else "An agent". Captured from Claude Code 2.1.332 on 2026-12-02: it sends `server/discover` with `MCP-Protocol-Version: 2026-07-28` and client info `{ name: "claude-code", title: "Claude Code" }`, falling back to `initialize` at 2025-11-25 when discovery fails, and its `User-Agent` is `claude-code/<version> (…)`.
- Security. The guards are global middleware (`apps/api/src/app.ts:52-54`); today `originGuard` checks only `/_studio` and `tokenGuard` sends every other path to the editor-cookie check. `/mcp` gets its own branch in both: an `Origin` header, when present, must be the server's own (403 otherwise; non-browser clients send none); POST needs `Content-Type: application/json`; with `--token` (`requireEditorToken`), `/mcp` needs `Authorization: Bearer <token>` (403 without, never the cookie page). `main.ts` refuses to serve MCP in Docker (`OPENSTUDIO_DOCKER=1`) without `--token` (phase 1). `/mcp` is mounted before the asset routes. No CORS headers.
- Writes. `change_chart` and `replace_data` read the current file, apply, and `put` with `expectedRevision` equal to the revision read; on `StaleWriteError` they read and apply once more, then refuse. Operations are semantic, so applying onto the newest version matches how the in-app assistant applies onto the present. An optional `revision` input makes the call refuse when the chart moved past it. Calls apply one at a time through `applyOperation` (the one writer), keeping the starting project on any failure, so each change keeps its label and `callRef` target and a failure names its index. A trashed chart (`deletedAt` set) is `ChartNotFoundError` for every tool. Meta comes from the same branch the routes use (`deriveMeta` for stores that do not derive their own, `apps/api/src/routes/charts.ts:261-264`), in one save helper.
- An author's unsaved edit and an agent write: autosave runs 350 ms after an edit; when the agent's write lands first, the editor's next save gets the existing folder conflict notice (RFC 16 1b, unchanged).
- Rows. `read_chart` and `compute_rows` use `sendRows: true`: a local agent can read the `.studio.json` file anyway. Identity and hidden columns stay withheld, because `buildAssistantContext` withholds them (`context.ts:251-254`) and the agent should see what the in-app assistant sees. Rows are wrapped as untrusted data by `renderContext`.
- Sizes, for the report and pictures (proposed): the chart size is the spec's `width` and `height` when set, else 768 × 480 (the preview's default width, `state.ts:211`); Phone is 320 × 400. The report can differ from the live preview, whose height comes from the page; the tool description says so. `render_chart` takes any `SIZE_PRESETS` id (with these defaults filling missing dimensions) or a width and height.
- Fonts. The editor ships 16 WOFF2 files in `apps/web/src/assets/fonts`. `apps/api` may not import `apps/web`, and `src/mcp/` may not touch `node:` or `Bun.*` (`apps/api/biome-plugins/boundaries.grit`). So the phase 4 scaffold moves the font files into a package (`packages/fonts`, `git mv`, the editor's imports rewritten), `main.ts` reads the bytes and passes them in through the app's deps, and the release build embeds them (RFC 16 phase 2's `with { type: 'file' }`). Phase 3's brief covers WOFF2 decoding and the variable fonts among them. A theme font the server lacks is measured and drawn with the theme's fallback, and the result says "Drawn with <fallback> in place of <font>." (proposed).
- Text measurement before phase 4: the report compiles without `measureText`, which falls back to the heuristic, and starts with "Text widths are estimated." Phase 4 passes the font measurer and drops the line.
- Proposed copy. Undo label for an agent change: the change's label, or "<n> changes" for a batch, then " (<client>)", for example "Undo: Set y axis title (Claude Code)", following the casing `OUTSIDE_EDIT_UNDO` and the operation labels use; without change info it stays `OUTSIDE_EDIT_UNDO` ("change made outside the editor"). `create_chart` with no editor tab open: "Open it in the editor: <url>". `read_chart` with no id and no open chart: "No chart is open in the editor. Name one with id."
Error model: `applyOperation` never throws; its `{ ok: false, reason, message }` maps to a tool result with `isError: true` and the message as is for `input`, `refused` and `invalid` (which cover `OperationInputError`, `OperationRefusedError`, `CompositionError` and validation), prefixed in a batch with "Call <n> (<operation>): ". `unexpected` maps to "OpenStudio could not finish that. The server log has the details." with one pino error line carrying `cause`. Thrown typed refusals from the store and import (`ChartNotFoundError`, `StaleWriteError` after the retry, `NewerProjectError`, `ProjectFormatError`, `CellReadError`, `ImportRefusedError`, and `SyntaxError` from `newChartFromText` reading JSON) pass their message as is; anything else is the fixed sentence and one log line. A refused call writes nothing. Protocol errors (bad JSON-RPC, unknown tool, input failing the tool's schema) are the SDK's. Guard failures are 421 or 403 with no body. The report never fails a write: when compiling throws, the write stands and the report says "Could not draw this chart: <message>" with `validateSpec`'s messages.

## Contracts (scaffold commit)

Layout after phase 5:

    apps/api/src/
      app.ts                      wiring: mounts mcpRoutes(deps) at /mcp before the asset routes
      guards.ts                   gains the /mcp branches of the Origin and token guards (phase 1 lane a)
      mcp/server.ts               mcpRoutes(deps): the modern and legacy legs, one server per request; wiring only
      mcp/client-name.ts          the display name of the calling client, from the request
      mcp/run.ts                  ToolContext, McpTool, RenderDeps, runTool (one mcp.log record per call)
      mcp/tools.ts                the tool list: name, description, input schema, handler; registration only
      mcp/results.ts              tool results: text, error and image blocks, editor links, writeResult
      mcp/chart-target.ts         resolveChartId, readLiveChart and saveChart: the shared read and save path
      mcp/chart-tools.ts          list_chart_types, list_charts, read_chart, create_chart
      mcp/change-tools.ts         change_chart, replace_data, and applyAndSave (apply one call at a time, put, retry once)
      mcp/inspect-tools.ts        check_chart, compute_rows, list_operations, render_chart
      mcp/render.ts               phase 4: the measurer, PNG and SVG from font bytes passed in deps
      routes/presence.ts          phase 5: PUT /_studio/v1/presence from editor tabs
      presence.ts                 phase 5: which tab shows which chart; open requests as events
      routes/events.ts            phase 5: merges store events and presence events into one stream
    packages/core/src/render-report/
      report.ts                   renderReport(project, sizes, measure?): RenderReport; pure
      chart.ts                    the chart part, from compileChart and diagnoseChart
      table-map.ts                the table and map parts
      format.ts                   formatReport(report): the text an agent reads
      sizes.ts                    reportSizes(project): chart size, then phone
    packages/library/src/
      chart-link.ts               chartPath(id); apps/web's chartHash builds on it
      events.ts                   phase 5: ChartEvent gains change; an open event kind
      types.ts                    phase 5: PutOptions gains origin
    packages/fonts/               phase 4: the 16 WOFF2 files, moved from apps/web/src/assets/fonts
    apps/web/src/charts/presence.ts  phase 5: reports this tab's chart; follows open requests

Phase 1 contracts:

    // packages/core/src/render-report/report.ts
    export type MeasureText = NonNullable<import('@opendata-ai/openchart-core').CompileOptions['measureText']>;
    export interface ReportSize { id: 'chart' | 'phone'; width: number; height: number }
    export interface RenderReport {
      kind: 'chart' | 'table' | 'map';
      estimated: boolean;                // no measurer was passed
      fallbackFonts: { wanted: string; drawn: string }[];
      altText?: string;                  // layout.a11y.altText at the chart size
      sizes: SizeReport[];
      paletteFlags: PaletteFlag[];
      failure?: { message: string; problems: string[] };
    }
    export interface SizeReport {
      size: ReportSize;
      chrome: { part: 'eyebrow' | 'title' | 'subtitle' | 'source' | 'byline' | 'footer'; text: string; lines: number; truncated: boolean }[];   // lines from core's wrapText at the element's maxWidth; truncated when lines > maxLines
      axes: { axis: 'x' | 'y' | 'y2'; title?: string; tickLabels: string[]; angle?: number }[];
      series: { name: string; color: string; marks: number; labelsDrawn: number; labelsHidden: number }[];
      legend: { entries: string[] } | null;
      annotations: { index: number; text: string; drawn: { x: number; y: number; width: number; height: number } | null; reason?: string }[];
      checks: { code: string; severity: 'info' | 'warning' | 'error'; message: string; path: string; fix?: { label: string; changes: string[] } }[];
      table?: { columns: { name: string; format?: string }[]; rowsShown: number; rows: number; overflowsPhone: boolean };
      map?: { regions: number; warnings: string[] };
    }
    export function renderReport(project: StudioProject, sizes: readonly ReportSize[], measure?: MeasureText): RenderReport;

    // packages/core/src/render-report/sizes.ts
    export function reportSizes(project: StudioProject): ReportSize[];

    // packages/core/src/render-report/format.ts
    export function formatReport(report: RenderReport): string;   // lists over 12 items end "and <n> more"

    // packages/library/src/chart-link.ts (implemented)
    export function chartPath(id: string): string;   // `#/chart/${encodeURIComponent(id)}`

    // apps/api/src/mcp/run.ts: the tool context, the runTool logging boundary, MCP_TOOL_EVENT = 'mcp.tool'
    export interface RenderDeps { measure: MeasureText; png(spec, size, dark): Uint8Array; svg(spec, size, dark): string }   // phase 4 supplies it
    export interface ToolContext {
      store: RouteStore;
      clientName: string;
      origin: string;                    // http://127.0.0.1:<port>, for links
      now(): number;
      newId(): string;
      logger: Logger;
      openChart(): string | null;        // null until phase 5
      requestOpen(id: string): boolean;  // false until phase 5: no tab took the request
      render: RenderDeps | null;         // null until phase 4
      call: { chartId?: string; revisionBefore?: number; revisionAfter?: number };   // filled by readLiveChart and saveChart, logged by runTool
    }
    export interface McpTool { name: string; description: string; inputSchema: z.ZodObject; handler(input: unknown, context: ToolContext): Promise<CallToolResult> }
    // apps/api/src/mcp/tools.ts (registration only; z from @hono/zod-openapi, as the boundaries plugin requires)
    export const MCP_TOOLS: readonly McpTool[];   // all ten, with their final input schemas (id optional, image, format, dark, open); handlers stubbed

    // apps/api/src/mcp/results.ts (implemented)
    export function textResult(...parts: string[]): CallToolResult;
    export function operationFailure(result: Extract<OperationResult, { ok: false }>, logger: Logger, call?: { index: number; name: string }): CallToolResult;
    export function thrownFailure(error: unknown, logger: Logger): CallToolResult;   // typed refusals and SyntaxError as is; else the fixed sentence and one log line
    export function chartLinkLine(origin: string, id: string): string;   // "Editor: http://127.0.0.1:6170/#/chart/<id>"
    export function writeResult(context: ToolContext, written: { id: string; revision: number; labels: string[]; notes?: string[]; project: StudioProject; image?: boolean }): CallToolResult;   // labels, notes, Chart: <id>, Revision: <n>, link, report; phase 4 adds the image

    // apps/api/src/mcp/chart-target.ts (implemented)
    export function resolveChartId(input: { id?: string }, context: ToolContext): string;   // throws ChartNotFoundError for a bad id; phase 5 adds the open chart
    export function readLiveChart(context: ToolContext, id: string): Promise<{ project: StudioProject; revision: number; record: ChartRecord }>;   // trashed is ChartNotFoundError
    export function saveChart(context: ToolContext, id: string, project: StudioProject, options: { expectedRevision: number | null; origin?: unknown }): Promise<ChartMeta>;   // meta as the routes derive it; origin ignored until phase 5

    // apps/api/src/mcp/server.ts
    export interface McpDeps { store: RouteStore; token: string | null; logger: Logger; now(): number; newId(): string; origin: string; openChart(): string | null; requestOpen(id: string): boolean; render: RenderDeps | null }
    export function mcpRoutes(deps: McpDeps): Hono;

Phase 1 scaffold, in two commits (lane-dag "Scaffold", over 30 cases), starting from code that already works. Copy from opendata, not the whole `mcp/` folder: `src/app.ts`'s transport block (the two legs, parse-first, the 405 handler, the body limit; about 240 lines) into `apps/api/src/mcp/server.ts` with its OAuth, telemetry and validation-reporting calls removed, and its transport tests (`tests/stateless-transport.test.ts`, `protocol-versions.test.ts`, `origin-validation.test.ts`, `http-hardening.test.ts`, `cancel-propagation.test.ts`, about 1,200 lines) into `apps/api/tests/mcp/`, moved from Vitest to `bun test` and pointed at `createApp` with a one-tool server. Those tests pass in the scaffold, so lane a starts from a green transport and adds the guards, client name and CLI. Then the contracts and stubs above; the agent guidance from "Working on it" item 7 (`apps/api/docs/mcp.md`, `.claude/rules/mcp.md`, `.claude/skills/mcp-tool/SKILL.md`); `runTool` with its `mcp.log` record; `.openstudio-dev/` in `.gitignore`; the `local-mcp` entry in `.claude/launch.json`; root scripts `mcp`, `dev:mcp` and `test:mcp-conformance` (stubs that print "not implemented" until lane a); `@modelcontextprotocol/server` and `@modelcontextprotocol/client` 2.4.0, `@modelcontextprotocol/inspector` 2.17.0 and `@modelcontextprotocol/conformance` 0.1.16 in `apps/api` and `bun.lock`, `AppOptions.mcp` and the mount in `app.ts`, `routes.ts`'s `chartHash` on `chartPath`, the implemented helpers marked above, a `renderReport` stub returning `{ kind, estimated: true, sizes: [], paletteFlags: [], fallbackFonts: [] }` and a `formatReport` stub returning its first line, and the MCP test client (`apps/api/tests/helpers/mcp-client.ts`: the SDK's `Client` over a `fetch` that calls `app.request`, both legs). Then two test-writing lanes on `gpt-6.1-terra` with phase 1's case list (one for the `apps/api` tests, one for `packages/core/src/render-report/`), read against the list before the phase's `Scaffold:` line is recorded. The tool handlers' tests are phase 2's scaffold, written the same way by one `gpt-6.1-terra` lane once phase 1 tags.

How it ran (2026-12-02): opendata's `mcp/src/app.ts` and the five transport test files (with `tests/helpers.ts`) were `cp`'d into `apps/api/src/mcp/server.ts` and `apps/api/tests/mcp/` unchanged as the first scaffold commit, so the port's diff shows exactly what was stripped; one `gpt-6.1-sol` delegate then did the port and the rest of the scaffold above.

## Phases

### Phase 1: the endpoint, and the tooling to see it work (DX foundation)

Split out on 2026-12-02 so the agent-facing tooling is solid, reviewed and tagged before any tool handler is built (the user's ask): phase 2's lanes develop against `bun run dev:mcp`, `bun run mcp`, the log files and the report.

Scaffold: c44238d (lane b started from 4f4c79a, before the apps/api tests landed; lane b owns no apps/api file)
Tag: mcp-phase-1

Demo: `bun run dev:mcp` starts on port 6171 with the seeded `.openstudio-dev/` folder and prints the `MCP`, `claude mcp add` and `Logs` lines; `bun run mcp tools` and the Inspector CLI list the ten tools on both protocol eras; calling a tool gives its "not implemented" refusal (exit 1) and an `mcp.log` record; a restart rotates the logs; `bun run test:mcp-conformance` runs against both requirement sets with the baseline recorded; `renderReport` and `formatReport` describe every sample (core tests).
Checkpoint: none

Test cases (server cases under `bun test` through the MCP test client against `createApp` with the memory store; each seen failing once):
- Transport: on the modern leg, `tools/list` with no `initialize` returns exactly the ten tool names and their schemas; on the legacy leg, `initialize` then `tools/list` returns the same; neither returns an `Mcp-Session-Id`; a server restart between two calls (a new `createApp`) does not fail the second call. A tool whose handler throws becomes a tool error with the fixed sentence and one `mcp.log` record, never a protocol error.
- Client name: a request carrying Claude Code's identifiers (modern `_meta` client info, or the legacy `User-Agent`) is recorded as "Claude Code" in its `mcp.log` record; an unknown client is "An agent".
- Guards: a POST to `/mcp` with a foreign `Origin` gets 403 and runs no tool; with no `Origin` it passes; without `Content-Type: application/json` it is refused; with a token required, no `Authorization` gets 403 (not the 401 cookie page), a wrong bearer 403, the right bearer passes; `Host: evil.example` gets 421; the editor's cookie flow on `/` is unchanged.
- CLI: the start lines gain `MCP      http://127.0.0.1:<port>/mcp` and `claude mcp add --transport http openstudio http://127.0.0.1:<port>/mcp` (with `--header "Authorization: Bearer <token>"` under `--token`), asserted as the whole list; `OPENSTUDIO_DOCKER=1` without `--token` starts the editor, leaves `/mcp` answering 404, and prints "MCP needs --token in Docker." (proposed).
- Log files: after a start, a request, a tool call and a refused tool call, `server.log`, `errors.log` and `mcp.log` hold exactly the expected records (the refusal in `errors.log` only at warn or above, the tool call in `mcp.log` with every listed field and no `arguments` key); with `--log-mcp-args` the record has `arguments` cut to 4 KB; a second start shifts each file to `.1.log` and a sixth start leaves five generations; a file passing 20 MB shifts during the run (size injected); a token value in a header or argument never appears in any file.
- Dev client: `bun run mcp tools` against a spawned server prints the ten tools and exits 0; `call` on a stubbed tool prints its refusal and exits 1; an unreachable URL exits 2; an image block is written under `logs/renders/` and its path printed (tested with a stub image result until phase 4); `--era legacy` and `--era modern` both list the tools.
- `renderReport` (core, Vitest) on fixtures: a label the engine hid counts in `labelsHidden`; a title that wraps at 320 has `lines > 1` only at the phone size, matching `wrapText`; `paletteFlags` equal the theme editor's for the same theme; a check with a fix lists the fix label and its changes; `formatReport` cuts 30 series to 12 and "and 18 more"; the input project is unchanged (deep equal before and after).
- Budgets (core): on every sample in `packages/core/samples/patterns.ts` and the table and map fixtures, `formatReport` is under 6,000 characters.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/mcp/server.ts, apps/api/src/mcp/client-name.ts, apps/api/src/guards.ts, apps/api/src/main.ts, apps/api/src/logging.ts, apps/api/src/log-files.ts, apps/api/scripts/mcp.ts, apps/api/scripts/dev-mcp.ts, apps/api/scripts/mcp-conformance.ts, apps/api/tests/mcp/transport-regressions.test.ts, apps/api/biome-plugins/boundaries.grit, apps/api/docs/mcp.md, apps/api/package.json, apps/api/tests/boundaries.test.ts, apps/api/tests/mcp/conformance-baseline.yml, apps/api/tests/mcp/stateless-transport.test.ts, bun.lock | contracts, ~/Projects/opendata/mcp/src/app.ts | apps/api/tests/mcp/transport.test.ts, apps/api/tests/mcp/guards.test.ts, apps/api/tests/cli.test.ts, apps/api/tests/log-files.test.ts, apps/api/tests/mcp/dev-client.test.ts | gpt-6.1-sol | merged | foreman/mcp-p1a | transport, client name, guard, CLI, log file and dev client cases pass; `bun run test:mcp-conformance` runs and its baseline is recorded |
| b | M | packages/core/src/render-report/report.ts, packages/core/src/render-report/chart.ts, packages/core/src/render-report/table-map.ts, packages/core/src/render-report/format.ts, packages/core/src/render-report/sizes.ts, packages/core/src/render-report/report-regressions.test.ts | contracts, apps/web/src/editor/canvas/design-review.ts | packages/core/src/render-report/report.test.ts, packages/core/src/render-report/format.test.ts | gpt-6.1-sol | merged | foreman/mcp-p1b | renderReport and formatReport cases pass; core boundary test passes |

#### Lane a brief

- Goal: the `/mcp` endpoint, its guards and the CLI lines, so a client of either protocol era can connect safely, plus the tooling an agent uses to see the server work: log files, the dev client, the dev instance and the conformance run. Spec "Working on it" items 1 to 5; Assumptions (Transport, Client name, Security); RFC 16 "Security" (MCP bullet) and "CLI".
- Interface: `server.ts` arrives from the scaffold as opendata's ported transport with its tests green; the lane wires the factory to register `MCP_TOOLS` with a `ToolContext` per request and the `runTool` policy, and keeps the ported tests passing; `clientName(request)` in `client-name.ts`; the `/mcp` branches in `originGuard` and `tokenGuard`; in `main.ts`, the two start lines, `mcp` deps and the Docker refusal.
- Behavior: the Transport, Client name, Guards, CLI, Log files and Dev client cases. `log-files.ts` exports `openLogFiles(folder, { level, now, fs })` returning pino destinations and `rotateOnStart(dir, names, keep)`; `main.ts` builds the logger from them; `logging.ts`'s request record gains the three MCP headers for `/mcp` routes. The conformance script records whatever the suite reports into the baseline file on its first run, and the lane names each entry in its handback.
- Entry points: `createApp` (the mount, before `app.route('/', assets)`); `main.ts`'s two loggers (the run logger and `logFailure`), both of which must reach `errors.log`; `main.ts` start, SIGINT and SIGTERM (no session state to close); the guards apply to every request, so the editor's `/` cookie flow and `/_studio` token checks must keep their current results (their existing tests stay green).
- Invalid inputs: an `Authorization` header that is not `Bearer <token>`; an `Origin` of `null`; a GET to `/mcp` on the legacy leg (the SDK's answer); a body over the app's body limit (the existing 413).
- Mutations: the Origin check skipped for `/mcp` because it is outside `/_studio`; the bearer accepted from the cookie name or a query string; a session map kept "for client names"; the Docker refusal checked before `--token` is parsed.
- Decisions already made: stateless both legs; client name per request; Bearer token on `/mcp`, the cookie only for the editor.
- Out of scope: tool handlers, presence, any `apps/web` change.
- Done when: `bun test apps/api/tests/mcp/transport.test.ts apps/api/tests/mcp/guards.test.ts apps/api/tests/cli.test.ts`, `bun run lint` and `bun run typecheck` pass; each case seen failing once with what was broken named.

#### Lane b brief

- Goal: `renderReport`, `reportSizes` and `formatReport`, the text an agent reads to see what it drew. Spec "What the agent sees"; Assumptions (Sizes, Text measurement).
- Interface: as the contracts. Charts: `compileChart(structuredClone(chart), { width, height, measureText })` per size (omit `measureText` when none is passed), `diagnoseChart(chart, layout)` per size, `wrapText` for chrome line counts against each element's `maxWidth` and `maxLines`, `layout.a11y.altText` at the chart size, `unplacedAnnotationIds`; series names and colors from the marks and legend; labels drawn and hidden from the marks' resolved labels. Tables: `compileTable` and `overflowsPhone`. Maps: the geo map compile and `GeoMapLayout.warnings`. `paletteFlags` once from the chart's theme colors. Kind chosen with `spec-kind.ts`.
- Behavior: the `renderReport` cases; `formatReport` writes the estimate line, the alt text, then per size: chrome, axes, series, legend, annotations, checks (with path and fix advice), then palette flags once, pixels rounded.
- Entry points: one function per spec kind; a spec `validateSpec` refuses never reaches a compile and gives `failure`.
- Invalid inputs: a spec that throws in compile (`failure` with the message); zero rows (empty series, no failure); an annotation with no text (reported by index and kind).
- Mutations: diagnostics at one size only; hidden labels counted as drawn; chrome lines counted by newline instead of `wrapText`; the input spec mutated by compile.
- Decisions already made: two sizes; core and engine imports only; the heuristic when no measurer is passed.
- Out of scope: images, fonts, anything in `apps/`.
- Done when: `bunx vitest run packages/core/src/render-report`, lint and typecheck pass; the core boundary test passes; each case seen failing once.

### Phase 2: an agent makes and changes charts, and reads what it drew (MVP)

Demo: `bun run build && bun apps/api/src/main.ts local /tmp/os-mcp --no-open` prints an `MCP` line and the `claude mcp add` line; in Claude Code, "make a line chart from this CSV" creates a chart file, and the editor tab on that chart shows each later "change the title / make the line red / add a note at the peak" as it lands (labelled `change made outside the editor` until phase 5); every result carries the render report; `bun run test:server` passes.
Depends on: phase 1
Checkpoint: none

Test cases (server cases under `bun test` through the MCP test client against `createApp` with the memory store unless the file store is named; each seen failing once):
- `list_chart_types` lists every `GalleryTypeId` once, in gallery order, with its name and roles (no metadata field says what a type answers; formats settled 2026-12-02 in the lane briefs).
- `list_charts` returns each live chart's id, title, type label and revision, newest first (no per-chart link: `read_chart` gives it); `query` matches titles case-insensitively; a damaged chart is listed with its reason; a trashed chart is left out.
- `read_chart`: the text equals `renderContext(buildAssistantContext(project, { sendRows: true, … }))` plus the revision and link; an identity column's values do not appear; an unknown or trashed id is `ChartNotFoundError`'s message with `isError`; a version 3 file is `NewerProjectError`'s; no `id` in phase 2 is "No chart is open in the editor. Name one with id."
- `create_chart` with CSV text stores a project equal to `newChartFromText(text)` with `chartType.applyFirstSuggestion` and the title operation applied, and returns the id, link, the Clarity line and the report; with `rows` the same through CSV serialization; with `type` it uses `chartType.choose` and a type that cannot build is that operation's refusal; text with no suggestion stays a table; unreadable text is `CellReadError`'s or `ImportRefusedError`'s message and nothing is written; bad JSON is the `SyntaxError` message; over 20,000 rows is the import refusal.
- `change_chart` applies three calls and the stored project equals applying them through `applyOperation` in order; the result lists the three labels in order, any notice and revision + 1; a batch whose second call is refused writes nothing and says "Call 2 (<operation>): <message>"; an operation not in `assistantTools()` (unknown, `WONT_EXPOSE`, or registered without a tool spec) is refused by name; an empty batch is an input error; an `unexpected` result gives the fixed sentence and one log line with the cause.
- `change_chart` race: a write injected between the tool's read and put makes it reapply onto the newer project once and succeed with both changes present; a second race refuses with `StaleWriteError`'s message; `revision` given and passed refuses without applying; a trashed chart is `ChartNotFoundError`.
- `replace_data` with same-named columns replaces the rows and returns the operation's notice when a column was dropped; with an explicit `mapping` it maps as given; a field with no mapped column is refused listing the unmapped fields; `csv` and `rows` together, or neither, is an input error.
- `list_operations` returns exactly `assistantTools()`'s operation names, descriptions and inputs, filtered by `area`.
- `compute_rows` equals `computeRows` on the chart's prepared rows with `sendRows: true`; an invalid transform is an input error naming the field.
- `check_chart` and every write's report, on the revenue sample: the text starts with "Text widths are estimated.", gives the alt text, names the title and its line count at both sizes, both axes with their tick labels, each series with its color and mark count; an annotation whose anchor is off the scale is "not placed" with the reason; a spec that fails to compile still saves on a write and the report says "Could not draw this chart:" with the problems; a table reports its columns, row counts and phone overflow; a map reports its warnings.
- File store run: `create_chart` then `change_chart` on `createFileStore` in a temp folder leave a pretty-printed `charts/<id>.studio.json` whose parsed project equals the memory-store run, and the store emits one event per write.
- Budgets (tools): on every chart in the fixture set, every write result's text is under 8,000 characters and every refusal under 2,000.

Scaffold: bb92708 (104 handler cases, red against the stubs).
Tag: mcp-phase-2

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/mcp/chart-tools.ts, apps/api/tests/mcp/chart-tools-regressions.test.ts, apps/api/src/mcp/tools.ts (wiring only, authorized 2026-12-02) | contracts, packages/core/src/assistant/context.ts | apps/api/tests/mcp/chart-tools.test.ts | gpt-6.1-sol | merged | foreman/mcp-p2a | list, read and create cases pass |
| b | M | apps/api/src/mcp/change-tools.ts, apps/api/src/mcp/inspect-tools.ts, apps/api/tests/mcp/change-regressions.test.ts, apps/api/src/mcp/tools.ts (wiring only, authorized 2026-12-02) | contracts, packages/core/src/operations/apply.ts | apps/api/tests/mcp/change-tools.test.ts, apps/api/tests/mcp/inspect-tools.test.ts, apps/api/tests/mcp/file-store-run.test.ts | gpt-6.1-sol | merged | foreman/mcp-p2b | change, race, replace, list_operations, compute and file-store cases pass |

The report cases asserted through the tools (`check_chart` and write results on the revenue sample) live in `apps/api/tests/mcp/report-through-tools.test.ts`, which no lane owns and which passes against phase 1's report; the phase gate runs it.

#### Lane a brief

- Goal: the tools that list, read and create charts. Spec tool table; Assumptions (Writes, Rows); Error model.
- Interface: the `list_chart_types`, `list_charts`, `read_chart` and `create_chart` handlers in `chart-tools.ts`, using the scaffold's `resolveChartId`, `readLiveChart`, `saveChart`, `writeResult` and `thrownFailure`. Calls `CHART_TYPE_METADATA`, `GALLERY_GROUPS`, `buildAssistantContext` (`sendRows: true`), `renderContext`, `newChartFromText`, `applyOperation` with `chartType.applyFirstSuggestion`, `chartType.choose` and the title operation, `isChartId` and the library's id rule for new ids.
- Behavior: the `list_chart_types`, `list_charts`, `read_chart` and `create_chart` cases. `create_chart` calls `context.requestOpen(id)` and, when it returns false, adds "Open it in the editor: <url>"; in phase 2 it always returns false.
- Entry points: every read goes through `readLiveChart`, every write through `saveChart`; `create_chart` is the only new-chart path and puts with no existing id.
- Invalid inputs: an `id` failing `isChartId`; CSV text over `MAX_PROJECT_BYTES`; `rows` that is not an array of plain objects, or over 20,000 entries; `type` not a `GalleryTypeId`; `query` over 200 characters (cut).
- Mutations: `chartType.choose` with the first suggestion in place of `applyFirstSuggestion`; writing before the import refusal is checked; listing trashed charts; dropping `sendRows` so the context has no rows.
- Decisions already made: the assistant's context renderer unchanged; Clarity for new charts; text results.
- Out of scope: change and inspect tools, presence, the open request itself, any `apps/web` change.
- Done when: `bun test apps/api/tests/mcp/chart-tools.test.ts`, lint and typecheck pass; each case seen failing once.

#### Lane b brief

- Goal: the tools that change and inspect a chart, so an agent can iterate and analyse. Spec tool table and "What the agent sees"; Assumptions (Writes, Rows); Error model.
- Interface: `change_chart`, `replace_data` and `applyAndSave(context, id, calls, { revision? })` in `change-tools.ts` (`readLiveChart`, `applyOperation` per call with an `OperationContext` from `context.now` and `context.newId`, `callRef` per applied call, `saveChart` with the read revision, one retry on `StaleWriteError`); `check_chart`, `compute_rows` and `list_operations` in `inspect-tools.ts` (`render_chart` stays stubbed). Results through `writeResult` and `operationFailure`. The exposure check is membership in `assistantTools()` and lives in `change_chart`, not in `applyAndSave`, because `replace_data` calls `data.replaceData`, which is in `WONT_EXPOSE`.
- Behavior: the `change_chart`, race, `replace_data`, `list_operations`, `compute_rows` and file-store cases. `replace_data` builds `{ imported, mapping }` for `data.replaceData` with same-name defaults, as `ReplacementColumns.tsx` does.
- Entry points: every tool write goes through `applyAndSave`; the chart's assistant record is untouched (`putAssistant` is never called).
- Invalid inputs: `operations` not an array, or an item without a string `name`; `revision` not a positive safe integer; `compute_rows` input failing `compute-parse.ts`; `mapping` naming a column the import lacks.
- Mutations: the batch applied through `applyOperations` (loses per-call labels and the failing index); the partial project written when a later call fails; the retry saving the first attempt's project over the newer file; the exposure check done against `WONT_EXPOSE` only.
- Decisions already made: apply onto the current file with one retry; `WONT_EXPOSE` unchanged; a report on every write.
- Out of scope: `render_chart`, the event payload (phase 5), any `apps/web` or `packages/core` change.
- Done when: `bun test apps/api/tests/mcp/change-tools.test.ts apps/api/tests/mcp/inspect-tools.test.ts apps/api/tests/mcp/file-store-run.test.ts`, lint and typecheck pass; each case seen failing once.

### Phase 3: browser-free PNG and font measurement in OpenChart

Tag: mcp-phase-3
Demo: in `~/Projects/openchart`, a script renders the theme fixtures to PNG under Bun with no DOM, from WOFF2 font bytes including a variable font, and the comparison against the browser's PNG export of the same specs passes its threshold; the release is on npm.
Depends on: phase 1
Checkpoint: none

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | ~/Projects/openchart/packages/vanilla/src/static-png.ts, ~/Projects/openchart/packages/vanilla/src/static-measure.ts, ~/Projects/openchart/packages/vanilla/src/static.ts, ~/Projects/openchart/packages/vanilla/src/__tests__/static-png.test.ts | RFC 21 Browser-free PNG rendering; packages/vanilla/src/static-render.ts | | gpt-6.1-sol | merged | foreman/oc-static-png | PNG parity test passes; released |

Intent, briefed while phase 1 runs; runs alongside phase 2, in another repo: `renderStaticPNG(spec, { width, height, scale, darkMode, fonts })` and `createFontMeasure(fonts)` (returning core's `MeasureTextFn`, `fontFamily` honored) exported from `@opendata-ai/openchart-vanilla/static`, with fonts as bytes, so any host gets the picture the browser exports. The brief decides the rasterizer against OpenChart's dependency rules, and covers WOFF2 decoding (SVG rasterizers in the resvg family take TTF and OTF) and variable fonts. It covers charts, tables (checking off RFC 21's table item if 9.3.0's `static-table.ts` already covers it) and maps. Released before phase 4's scaffold bumps the catalog.

### Phase 4: Claude sees the picture

Tag: mcp-phase-4
Demo: `render_chart` returns a PNG that matches Download image for the same chart and size; `change_chart` and `create_chart` results carry the PNG at the chart size after the report; the report no longer says "Text widths are estimated."
Depends on: phase 2, phase 3

Scaffold (committed to the landing branch together with phase 5's, before either phase starts, since both add deps to `McpDeps`, `app.ts` and `main.ts`): the OpenChart catalog bump; `packages/fonts` from `apps/web/src/assets/fonts` by `git mv`, the editor's font imports rewritten; `main.ts` reading the font bytes and passing `render` deps; the release build embedding the fonts.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/mcp/render.ts, apps/api/src/mcp/results.ts, apps/api/src/mcp/inspect-tools.ts, apps/api/tests/mcp/render.test.ts, apps/api/tests/mcp/render-regressions.test.ts, apps/api/tests/release/fonts.test.ts | contracts, packages/core/src/export-options.ts | | gpt-6.1-sol | merged | foreman/mcp-p4 | render cases pass; report uses font metrics; the packed binary renders with fonts |

Intent: `render.ts` builds `RenderDeps` from the font bytes; `render_chart` takes a size preset or width and height, `format` (`png` default, `svg`) and `dark`; `writeResult` attaches one PNG at the chart size unless `image: false`, so `create_chart` (phase 5's file) gets it without an edit; pictures derive from `imageSpec` (the published-output invariant); a font fallback is stated once.

### Phase 5: the editor follows the agent

Demo: with Claude on the right and the editor on the left, "make the y axis start at zero" moves the canvas, opens and flashes the Axes section on the Refine tab, and the Undo tooltip names the change and "(Claude Code)"; "this chart" means the chart in the tab, with no id; `create_chart` opens the new chart in the tab; two quick changes are two Undo steps, each with its own label.
Depends on: phase 2

Scaffold (committed with phase 4's): `PutOptions.origin?: { by: string; changes: ReplyChange[] }` (stores that do not emit ignore it); `ChartEvent` gains `change?` and the `{ type: 'open', id, tab }` kind, both parsed by `readChartEvents`; `routes/events.ts` subscribes to a merged source (store events and presence's open events) wired in `app.ts`; `McpDeps.openChart` and `requestOpen` wired to `presence.ts` stubs; the `LibraryMessage` kinds for `change` and `open` declared.

Scaffold: fe844f4 (contracts, fonts package) and 08006cb (22 server and 7 editor acceptance cases, red against the stubs).
Tag: mcp-phase-5

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/file-store/file-store.ts, apps/api/src/routes/presence.ts, apps/api/src/presence.ts, apps/api/src/mcp/chart-target.ts, apps/api/src/mcp/change-tools.ts, apps/api/src/mcp/chart-tools.ts, apps/api/tests/presence.test.ts, apps/api/tests/file-store/origin.test.ts, apps/api/tests/mcp/open-chart.test.ts | contracts, packages/library/src/events.ts | | gpt-6.1-sol | merged | foreman/mcp-p5a | events carry the change; presence, open chart and open requests pass under bun test |
| b | M | apps/web/src/charts/library-events.ts, apps/web/src/charts/events-stream.ts, apps/web/src/charts/chart-session.ts, apps/web/src/charts/presence.ts, apps/web/src/charts/store-words.ts, apps/web/src/app/StoreProvider.tsx, apps/web/src/app/App.tsx, apps/web/src/editor/autosave.ts, apps/web/src/editor/state/state.ts, apps/web/src/editor/Shell.tsx, apps/web/src/editor/outside-change.browser.test.tsx, apps/web/src/editor/outside-change-regressions.browser.test.tsx | contracts, apps/web/src/assistant/useRevealChanges.ts | apps/web/src/assistant/change-reveal.browser.test.tsx | gpt-6.1-sol | merged | foreman/mcp-p5b | outside-change browser cases pass; change-reveal tests green and unedited |

Intent, briefed while phase 2 runs. Lane a: the file store passes `origin` to its emit; `applyAndSave` passes `{ by: clientName, changes }` (so phase 4's `results.ts` and `inspect-tools.ts` are untouched); `resolveChartId` falls back to the open chart; `list_charts` marks it; presence records `{ tab, chart, visible }` from `PUT /_studio/v1/presence`, answers the open chart as the most recently visible tab's, expires an entry 60 s after its last report, and `requestOpen` emits an open event for that tab (false when none). Lane b: `events-stream.ts` and `library-events.ts` carry `change` and `open`; `chart-session.ts`'s `refreshOutside` labels a reload with the agent's changes only when the reloaded revision is exactly the next one and matches an event with change info, joins contiguous agent batches into one label when several arrived during a held save, and otherwise uses `OUTSIDE_EDIT_UNDO` (so a git or text-editor edit after an agent write is never labelled as the agent's); `reload` takes the change info, and once `outsideChartChanged` commits (it clears `changeReveal`), the editor dispatches `changeRevealed` for the batch's last change that `changeSection` places, under `useRevealChanges`' rules (one tab switch, nothing while focus is in the inspector, nothing off the Visualize tabs), run from `Shell.tsx` so it works with the assistant panel closed; `useRevealChanges.ts` is not edited. No new `EditorState` field: the label goes into history and the reveal uses the existing `changeReveal`, so `chartOpened`, `imported`, undo and redo keep their current handling. The tab reports presence on route change, `visibilitychange` and every 20 s while visible, and `pagehide` sends `chart: null` with `keepalive`; an open event naming this tab navigates to the chart as the library's open does (the leave-save runs first).

Test cases to write in the briefs, at least: an agent change while saved moves the canvas, flashes the placed section and labels Undo with the client name, and Undo restores the earlier title (correct before the write); two quick agent writes are two Undo steps with their own labels; an agent write followed by a file edit reloads under `OUTSIDE_EDIT_UNDO`; focus inside the inspector reveals nothing; an edit with no change info keeps today's label; a second tab on another chart ignores an open event for the first; the more recently visible of two tabs is the open chart; an expired entry answers no open chart.

### Phase 6: documented, shipped and tested end to end

Tag: mcp-phase-6
Demo: `docs/local-mode.md` has an "Agents" section a newcomer can follow to connect Claude Code; the release tests list the MCP tools from the packed binary; the Playwright `local-desktop` project's `mcp.spec.ts` passes.
Depends on: phase 4, phase 5

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | S | docs/local-mode.md, apps/api/tests/release/mcp.test.ts, apps/api/tests/docker/mcp.test.ts, e2e/mcp.spec.ts, e2e/support/mcp.ts, playwright.config.ts | contracts, e2e/local-mode.spec.ts | | gpt-6.1-terra | merged | foreman/mcp-p6 | docs written; release, Docker and Playwright cases pass |

Also: a CI job runs `bun run test:mcp-conformance` against both protocol requirement sets with the recorded baseline, and `docs/local-mode.md` points agents and developers at `apps/api/docs/mcp.md`. Owns gains `.github/workflows/ci.yml`.

Intent: the Playwright spec names its boundary (the built app and a real server process, with an SDK client in the test process): a client creates a chart that opens in the page, changes it, and the page shows the new title, the revealed section and the labelled Undo step. The release test calls `tools/list` against the packed binary; the Docker test checks that `/mcp` answers only with `--token` (the root `Dockerfile` keeps its CMD; the rule is `main.ts`'s from phase 1). Docs: connecting Claude Code and other clients, the side-by-side workflow, what the agent sees (report, picture, SVG on request), the token in Docker, and that themes and uploaded fonts stay in the browser.

## Next steps

- OpenChart tryopendata/openchart#167: `static-png` draws Inter hyphens with gaps on both sides. Pictures are readable; bump the catalog when it ships.
- A wide CSV given to `create_chart` charts only its first value column, because it takes the same first chart-type suggestion as the editor. Decide whether agents should get every value column as a series, and change it in the shared suggestion if the editor should too.
- Expose a check's fix to agents (a `change_chart` path for `publish.applyFix`), once the logs show how often agents act on the advice.
- MCP Apps (`ui://` chart resources) for hosts that draw them inline.
- The conformance baseline in CI records the scenarios this server does not support (prompts, resources, tasks); revisit when the spec's stateless requirements settle.
- Deploy target: none yet. When RFC 12's server exists, the same endpoint runs there with accounts.

## Log

2026-12-02: plan written from RFC 16 phase 3 and the user's two asks that day: the in-app assistant's experience driven by an outside Claude client, and the best feedback for an agent to see its work. Measurements behind "What the agent sees" are in that section.

2026-12-02, devil's-advocate critique against main (opus). Applied: stateless two-leg transport in place of in-memory sessions, client name per request (opendata `mcp/src/app.ts:426-498`); `/mcp` branches in `guards.ts`, owned by phase 1 lane a, since today's token guard answers any non-`/_studio` path with the cookie page; agent change info carried through `events-stream.ts`, `library-events.ts` and `refreshOutside` with exact-revision labelling, since `chart-session.ts` coalesces held events; the open event fed through a merged event source in `routes/events.ts`; `MeasureText` is `CompileOptions['measureText']`, not the annotation measurer; `wrapText` for chrome lines; `read_chart` uses `sendRows: true` and keeps the assistant's withholding, with no second spec copy; explicit report sizes in place of a sizing function that does not exist; fonts moved into `packages/fonts` and passed in deps (16 WOFF2 files, `apps/api` may not import `apps/web`, `src/mcp` may not touch `node:`); phase 3 and 4 scaffolds committed together and `writeResult` owned by phase 3 so `create_chart` gets pictures; reveal run from `Shell.tsx` through `changeSection` with `useRevealChanges.ts` unedited; no new `EditorState` field; check fixes shown as advice since `publish.applyFix` is not exposed; result-based failure mapping (`applyOperation` never throws) with `CompositionError` and `SyntaxError`; exposure checked against `assistantTools()` in `change_chart`; `replace_data` mapping; `chartType.applyFirstSuggestion` and the table fallback; Clarity stated; one save helper with the routes' `deriveMeta` branch; trashed charts refused; phase 5 paths corrected and the Docker rule moved to phase 1's `main.ts`; scaffold split with test-writing lanes; four phase 1 lanes; zod from `@hono/zod-openapi`; the report reuses `altText`, `unplacedAnnotationIds`, `overflowsPhone` and map warnings. Rejected: none.

2026-12-02, foundation: port pieces of opendata's MCP server, not the folder and not the stack. Copying `~/Projects/opendata/mcp` whole and stripping it was rejected. It is a separate service (its own `package.json`, Vitest, Node adapter, Clerk OAuth, OpenTelemetry, PostHog, the opendata API client and a Vite and React MCP App UI), and about 13,000 of its 14,700 source lines are app logic to delete. It would also run as a second process on its own port. Local mode's MCP has to live inside `apps/api`'s Hono app, because the tools write through the same file store (its folder lock, its change events, phase 4's presence), behind the same guards and token, on port 6170. The `typescript-mcp` stack was rejected as a base too: it is a standalone stdio server on Node with its own repo-level Biome, hooks and settings, and its own decisions put Streamable HTTP out of its scope. What carries over: opendata's transport block and its five transport test files, which encode fixes that took production traffic to find (JSON responses on the legacy leg, 405 on GET and DELETE, parse-first errors, the protocol-version matrix), and the stack's `runTool` logging policy. Phase 5 can also borrow the stack's `scripts/smoke.ts` (MCP Inspector's CLI listing tools and checking their schemas) for the release test.

2026-12-02, library: the official SDK (`@modelcontextprotocol/server`), not Effect's MCP server. The user asked whether to use Effect v4's. It exists, as `effect/ai/McpServer` (there is no `@effect/ai` package in v4); checked in `effect` 4.1.2 (`~/Projects/claude-codex/node_modules/effect/dist/ai/`). It covers protocol revisions 2024-11-05 through 2026-07-28, has a stateless request-scoped HTTP layer (`layerHttpRequestScoped`, with `allowedOrigins`), tools from an Effect `Toolkit`, and test helpers (`McpTest`). It is capable, and it would be the choice for a server already on Effect. Not here, for four reasons. Its MCP modules are marked `@stability unstable`, and Effect 4 moved from 4.0.0-rc.117 to 4.1.2 in the months these repos span. Nothing in OpenStudio uses Effect: `apps/api` is Hono, zod and pino from the `hono-api` stack, and RFC 16 rejected Effect's HttpApi to match the OpenData stack. Adopting it for one route would bring a second error model, a second schema library (Effect Schema beside zod and the JSON Schemas in `TOOL_SPECS`) and an Effect `HttpRouter` mounted inside Hono. And the transport this plan ports from opendata, with its 1,200 lines of transport tests and its production fixes, is written against the official SDK, which is also the reference implementation and tracks the spec first. The tools themselves wrap pure core functions and one store, so Effect's layers and typed errors would add little. Revisit if `apps/api` moves to Effect as a whole.

Follow-up, not in this plan: MCP Apps. opendata serves `ui://` resources through `@modelcontextprotocol/ext-apps`, so hosts that support them (claude.ai, Claude Desktop) draw its charts inline in the chat. An OpenStudio chart resource would give those hosts the picture inline for the person, alongside the editor. Claude Code in a terminal does not render them, and the side-by-side editor already covers this plan's workflow.

Follow-up, not in this plan: expose a check's fix to agents (a tool or a `change_chart` path for `publish.applyFix` with a patch taken from `check_chart`), once the report shows how often agents act on fixes.

2026-12-02, run started. The DX foundation became its own phase 1 (endpoint, guards, log files, dev client, dev instance, conformance, render report) at the user's ask that it be solid before later work; the tool handlers moved to phase 2 and later phases shifted by one. Lane reviews run as foreman's in-run Codex review on `gpt-6.1-sol` with `ce:code-reviewer`'s body, since the user asked to spend Claude usage sparingly; opus runs only the phase 1 boundary review and the final review. The scaffold copied opendata's `app.ts` and five transport tests with `cp` (`ced721a`), then one `gpt-6.1-sol` run stripped and ported them (`5aff45c`); `@modelcontextprotocol/hono` 2.0.2 was not used because its parser answers malformed JSON with plain text and offers no warn hook. Two `gpt-6.1-terra` runs wrote phase 1's tests; lane b started from `4f4c79a` before the apps/api tests landed, since it owns no apps/api file.

2026-12-02, phase 1 decisions taken during lanes: a scaffold test option to inject tools was refused (a test-only seam), so end-to-end cancellation waits for a handler that does long work; existing whole-output CLI and lifecycle assertions were updated to the new start lines and logs folder; `log-files.ts` joined the boundary plugin's `node:` allowlist with a probe case; `@modelcontextprotocol/conformance` moved from 0.1.16 to 0.2.0-alpha.12, the first release with the 2026-07-28 requirements and `--requirements`; the baseline records 70 modern and 26 legacy failures, mostly scenarios for features this server does not offer (prompts, resources, tasks, the suite's own fixture tools), with four `server-stateless` entries for the final review to read; report sizes print "768 x 480 px" because the design rules ban the multiplication sign.

2026-12-02, phase 1 boundary review (opus). Applied all five: schema-rejected calls now log a `rejected` record (the SDK validates before `runTool`); `context.call` carries chart id and revisions filled by `readLiveChart` and `saveChart`; `writeResult` takes `notes` and prints the chart id; `run.ts` holds `ToolContext`, `McpTool`, `RenderDeps`, `runTool` and `MCP_TOOL_EVENT` so `tools.ts` is registration only; the test client takes a store, clock and id source. Found while running the gate and fixed in the same run: line series reported one mark and no labels, so marks now count data points, end labels count as drawn, and a legend absent because of direct labels says so. Rejected: none.

- 2026-12-02, phase 2. Tests by a terra lane (bb92708, 104 cases); handlers by two sol lanes, each wiring its own handlers in `tools.ts` (authorized, Owns widened). Settled during the run: list formats (no per-chart link in `list_charts`; types described by roles, since no metadata field says what a type answers), compact JSON for `compute_rows` and `list_operations` (as the in-app loop sends), `create_chart` accepts a project file and keeps its theme. Locked tests corrected where they assumed `randomUUID` call counts or compared unsaved projects; both now compare persisted projects with row identities renamed by position. Integration fixes: phase 1 tests that asserted the stub now assert real results, one rows-to-CSV serializer with a 5 MB cap, an agent-facing stale-revision message. Exercising the tools by hand found four rough edges, all fixed: a duplicate editor link, palette flags for colors the chart never draws, an unknown operation not pointing at `list_operations`, and an unknown area returning `[]`. Gate before those fixes: vitest 7409, server 619, e2e 82; after: server 639, core report 54.

- 2026-12-02, phase 3 (OpenChart). `static-png` shipped in OpenChart 9.10.0 (all six packages on npm): `renderStaticPNG` is async, bundles its rasterizer peers and needs `--conditions=browser` under Bun. Released from `~/Projects/openchart` with `scripts/release.mjs minor` after a 9.10.0 changelog entry. Tag `mcp-phase-3`.
- 2026-12-02, phase 5 (the editor follows the agent), landed before phase 4 since it did not depend on pictures. `presence.ts` reports the open chart (20 s heartbeat, withdrawn on pagehide or stop, sequence-ordered, token refresh on 403); agent writes carry `AgentChange` through the events stream into `outsideChartChanged`, labelled with the client name, and `useOutsideReveal` opens the touched section. A flaky "two agent writes" case (3 failures in 6 runs) was a product bug: a reload that skipped past two batches labelled them with the first agent's name. The reload now labels a skipped run only when one client wrote all of it. Gate 7789 / 659 / 85. Tag `mcp-phase-5`.
- 2026-12-02, phase 4 (pictures). `write` results and `render_chart` attach a PNG sized from the compiled chart's own height (grow layout, as the editor's Download image does; a fixed 768 x 480 frame clipped charts), explicit sizes use `chromeLayout: 'subtract'`, and the long edge is capped at 1,568 px. Fonts reach every build through static `with { type: 'file' }` imports in `apps/api/src/fonts.ts`: a runtime `import.meta.resolve` broke every bundle but the release one (all 23 `local-desktop` e2e cases), so the npm bundle now uses `--outdir` and ships `fonts/`, the Dockerfile copies them, and binaries embed them. Inter was missing from `packages/fonts`, so Clarity charts fell back to Roboto; it moved there, and a regression test checks that every built-in theme's fonts are bundled. Upstream: tryopendata/openchart#167 (Inter hyphens drawn with gaps in `static-png`). Gate 7790 / 679 / 85. Tag `mcp-phase-4`.
- 2026-12-02, phase 6 (docs and end to end). The Agents section in `docs/local-mode.md`, release and Docker MCP tests, `e2e/mcp.spec.ts` in the `local-desktop` project, and an `mcp-conformance` CI job. The e2e client import moved to a root devDependency after the workspace-boundary test refused a path into `apps/api/node_modules`. Gate with release and Docker: 7790 / 683 / 86 / 30 / 6.
- 2026-12-02, exercised by hand against `bun run dev:mcp`: `create_chart` from CSV, `change_chart` with `columns.set` and `text.set` (two series, picture in Inter), and the refusals for an unknown operation and no open chart all read clearly. Found: a wide CSV charts only its first value column, the same as the editor's first suggestion; left as a follow-up.
- 2026-12-02, final gate on `b6f723e` with release and Docker: 7796 / 695 / 86 / 30 / 6.
- 2026-12-02, final review (opus), 18 findings, all held. Fixed in one `gpt-6.1-sol` run (`537b33f`): presence chose whichever visible tab sent the last heartbeat, so two visible tabs flipped the open chart every 20 s (now the tab that became visible or changed chart last); pagehide withdrew presence as visible, and bfcache restores never reported; a full disk gave the fixed sentence (every store refusal now goes through `statusFor`); agent input in refusals, `list_charts` (200 lines), quoted report strings (120 characters) and client names (60) were unbounded; `render_chart` sizes were unbounded (1e8 overflowed the stack; now 16,384, shared with the editor as `MAX_IMAGE_DIMENSION`), never stated a font fallback, and its docs promised more than the 1,568 px cap; SVG and PNG shared one spec copy; the leave guard held every navigation out of a chart until its save settled, so it now applies only to an agent's open request; `rotateOnStart` was a test-only export; `AppOptions.mcp` took fields `createApp` overwrote; the static-png peers were runtime dependencies of a bundled server; the local-mode docs missed the logging flags and the bearer header. The run exposed `createApp`'s MCP deps for its test helper, a test-only export; the helper now injects `presence` instead. The SVG-and-PNG copy fix has no failing-first test, since OpenChart does not mutate these specs; it rests on the real-render tests and the diff. `AGENTS.md` gained the MCP write, draw and refusal paths (finding 1). One `gpt-6.1-sol` fix review found one defect, fixed in `b6f723e` with a regression seen failing: two agent open requests waiting on one save dropped the newer one.
