# MCP development

`createApp({ mcp, ... })` mounts a stateless MCP endpoint at `/mcp` before editor assets.
Each request gets a new server and tool context. The modern leg serves revision
`2026-07-28` without initialize; the legacy leg serves the 2025 handshake with JSON
responses and no session id. GET, DELETE, PUT and PATCH return 405. POST bodies are
limited to 4 MiB and parsed once. Malformed JSON returns a JSON-RPC parse error at 400.

`render_chart` returns PNG or SVG without a browser, and
writes add a PNG after a report measured with the bundled fonts (`image: false`
skips the picture). How the pieces fit, including presence and how the editor
follows an agent, is in [MCP architecture](../../../docs/mcp-architecture.md);
what an author sees is in [Working with an agent](../../../docs/agents.md).

## Modules and adding a tool

| File                               | Responsibility                                                                                        |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `src/mcp/server.ts`                | HTTP classification, per-request server and registration                                              |
| `src/mcp/tools.ts`                 | `MCP_TOOLS`, zod schemas and model-facing descriptions                                                |
| `src/mcp/run.ts`                   | `ToolContext`, `RenderDeps`, `McpTool`, `runTool` and `MCP_TOOL_EVENT`                                |
| `src/mcp/results.ts`               | Text, failures, editor links and write feedback                                                       |
| `src/mcp/chart-target.ts`          | Chart resolution, live reads and conditional saves                                                    |
| `src/mcp/client-name.ts`           | Calling client's display name from the envelope or User-Agent                                         |
| `src/mcp/publication-summary.ts`   | Read-only publication policy and projected row counts from the same revision as the prepared rows     |
| `src/mcp/operation-areas.ts`       | Operation areas and filtering from the assistant allowlist                                            |
| `src/mcp/theme-summary.ts`         | Saved theme reference and directions for switching themes in the editor                               |
| `src/mcp/chart-tools.ts`           | `list_chart_types`, `list_charts`, `read_chart`                                                       |
| `src/mcp/create-chart.ts`          | `create_chart`: builds the whole chart in memory, then saves, files and opens it                      |
| `src/mcp/chart-source.ts`          | Imports one of `csv`, `rows`, `columnar` or `spec` for `create_chart`                                 |
| `src/mcp/duplicate-chart.ts`       | `duplicate_chart` takes a pinned snapshot and writes only the new ID                                  |
| `src/mcp/change-tools.ts`          | `change_chart`, and `applyAndSave` and `saveBatch` (apply, check, save, one retry)                    |
| `src/mcp/replace-data.ts`          | `replace_data`, its review and its confirmation                                                       |
| `src/mcp/part-approval.ts`         | Whether a change may touch the parts a person set, and the wording of refusals                        |
| `src/mcp/query-input.ts`           | The `origin` input: the query saved with the rows                                                     |
| `src/mcp/inspect-tools.ts`         | `compute_rows`, `check_chart`, `render_chart`                                                         |
| `src/mcp/list-operations.ts`       | `list_operations`: the index, or full entries by area or name                                         |
| `src/mcp/project-tools.ts`         | `list_projects`, `create_project`, `update_project`, `delete_project`, `move_charts`                  |
| `src/mcp/project-filing.ts`        | Resolving a named destination before a save and filing the new chart after it                         |
| `src/mcp/render.ts`                | Font measurement, fallback reporting, PNG and SVG rendering                                           |
| `src/mcp/rows-csv.ts`              | Rows input to bounded CSV for the importer                                                            |
| `src/mcp/columnar.ts`              | The `columnar` input: checks an OpenData result whole, then imports it through core's typed converter |
| `packages/core/src/render-report/` | Pure report types, the report, formatting and sizes                                                   |

Add a descriptor to `MCP_TOOLS` with `z` from `@hono/zod-openapi`. Use a strict
object schema. In one to three sentences, tell the model what the tool does,
what it returns and when to use it. Keep behavior in the module that owns the tool. Registration must call `runTool`.

Project tools change only the store's project catalogue (`context.store.projects`), never a
chart body or revision. In accounts mode the store comes from `Attribution.storeFor`, so the
signed-in member is the actor and the creator-or-admin rule applies. `delete_project` keeps the
store's restore receipt on the server. `create_chart` and `duplicate_chart` take an exact project
name, refuse a missing or archived one before saving, and move the new chart after the save; a
move that fails then is reported with the saved chart's id instead of undoing the save.

`list_charts` matches `query` against titles and ids, ignoring case. For a new chart,
`availableChartId` checks `getMeta` before import or copy, including Trash.
`saveNewChart` uses `expectedRevision: null` and reports a lost race as an id in use.
With `duplicate_chart`, `id` and `revision` pin the original and `newId` names the copy.

`create_chart` builds the chart in memory in a fixed order: the type with its
`assignment`, then `value`,
then `title`, then `operations`. It saves once, after all of them have worked, so a
refusal at any step leaves no chart behind. `valueColumnCalls` in
`packages/core/src/chart-types/value-column.ts` turns `value` into operation calls for
the chart's type. `operations` run through `applyCalls`, as in `change_chart`, which
loads any map boundaries they need and numbers the call that failed. The save carries
the changes those operations made. The type, `assignment`, `value` and `title` are not in that list.

`list_operations` with no arguments returns each name with the first sentence of its
description, so that sentence must say what the operation does. A test keeps the index
under 20,000 characters.

`create_chart` takes a single OpenChart object as `spec`. The link reader imports it
before any explicit type change. It keeps the spec's own theme and dimensions and
uses folder defaults for a missing theme or height. `replace_data` accepts only
`csv`, `rows` or `columnar`. Both tools recognize integer years from 1000 to 2999
under year headings, even in typed results with `execution_time_ms`.

`create_chart` and `replace_data` take `origin`, the query behind the rows. Core's
`queryOrigin` completes it, and a query it can't use becomes a note in the reply
instead of a refusal. This `origin` is saved in the project as `dataOrigin`. The
`origin` in the store's put options is something else: it names the agent that saved.
`saveNewChart` and `saveBatch` always send that one, with an empty list when no
operation ran, because the store tells a person's edits apart from the last save
that carried it.

A change to a part a person set is refused until `accept` names it. Any new tool
that saves over an existing chart goes through `saveBatch` and calls
`partApproval` in its build step, so the check repeats on the retry.

`savedChartLines` adds the absolute file path for folder writes. On a new chart or
copy it also expands `{id}` in the optional `place` setting. Accounts mode has no
folder and returns neither line.

Read charts with `readLiveChart`: trashed charts count as missing. Save with
`saveChart`, which matches the HTTP route's `deriveMeta` branch and requires an
expected revision. Changes use core operations, with all calls applied or none.
Use `operationFailure` for an unsuccessful operation and `thrownFailure` for a
thrown failure. Typed store/import refusals retain their messages; unexpected
failures log their cause once and return:

```text
OpenStudio could not finish that. The server log has the details.
```

`runTool` writes one `event: mcp.tool` record with request id, tool, client, era,
chart id, revisions before and after (null when unset), outcome, optional error, duration, result characters and image bytes.
`refusedParts` and `acceptedParts` are added when there are any: the names of a
person's parts that stopped the save, or that were saved over with leave. They are
names only, and don't depend on `logArgs`. A part nobody set never counts.
Calls rejected by the SDK before a handler runs record `outcome: rejected` through the same record builder. Arguments are absent by default. `logArgs` enables a UTF-8 argument preview cut
to 4 KiB; the CLI exposes it as `--log-mcp-args`.

## Maps

`create_chart` takes an optional `geography` (`world-countries`, `us-states`,
`us-counties` or `europe-countries`) for a map type (`choropleth` or `symbolMap`)
and ignores it for any other type; with no `type` it adds the note "geography was
ignored: set type to choropleth or symbolMap to make a map." A symbol map needs
one even when it places points by latitude and longitude, because it draws on
that set's base map; with none, `chartType.choose` refuses with "Choose a
geography for the map". The symbols are named by the first text column with a
different value in every row (the place column first on regions), so a point's
label is a name, not its row number. `list_chart_types` says what each map type
needs. A saved
bundled map holds no boundaries. `createServerGeography` in `src/geography.ts`
loads each set once per server and keeps it for that server only; `createApp`
takes one through its `geography` option (a test passes one built on its own
loader) and otherwise makes one with the real `loadGeography`. It reaches the
tools as `McpDeps.boundaries`.

- Before applying a call, `change_chart` and `create_chart` ask core's
  `geographyNeededBy` whether the call needs a set (`chartType.choose` building a
  map, `map.setGeography`, `map.setMatchColumns`, `map.assignRegion`). If it does,
  the set loads first and a map waiting for that set is attached in memory for the
  call. Other calls, such as `map.setColorScale`, never load anything. Calls apply
  in order and nothing is saved until all of them have, so a later call can use the
  set an earlier one chose. Two calls needing the same set at once share one load.
- `saveChart`, the file store's `put` and the PUT chart route write the saved form
  (`withoutBundledGeometry`): the placeholder topology and no `Region id` values.
  The route keeps a body that is already in saved form byte for byte, and otherwise
  changes only its `spec`.
- Attaching always starts from the saved form, so a file that names a bundled set
  but carries other geometry is drawn and matched on the set it names.
- `replace_data` attaches a copy of a prepared map before reviewing the new rows,
  on both preview and save. A failed boundary load stops the write. A stale
  recipe returns its diagnosis first, without matching places from older rows.
- `check_chart`, `render_chart` and the write report and picture attach a copy and
  never save it. The report uses `mapDataOf` on the attached copy to share
  map checks with the editor. A choropleth counts rows before the recipe, names
  after it and regions with values, e.g. `5 source rows. 2 of 4 names matched.
  1 region with values.` The report names likely matches (`“Texs” (maybe Texas (48))`)
  and candidate ids. It distinguishes repeated rows that a summary can combine
  from alternate spellings that need review in Match. Region symbols can share
  a location. Places left off with `map.ignorePlace` raise no missing-key warning.
- `map.assignRegion` takes a region id, or a name or code only that region has;
  a shared name is refused with each candidate's id.
- A write leaves out its picture when the map has more than 4,000 shapes or 4 MB
  of boundaries, and says so; `render_chart` refuses a map past 10,000 shapes or
  10 MB, the largest upload the editor accepts (`src/mcp/map-weight.ts`).
- `map.uploadGeography` and `map.setRegionNames` have no tool spec, so
  `list_operations` leaves them out and `change_chart` refuses them.
- A set that fails to load is the tool error "The US states boundaries could not
  be loaded on the server. Retry the call; the chart was not changed.", with the
  `Call N (name): ` prefix when a `change_chart` call needed it. The next call
  tries again. When the load fails, or the attached copy no longer prepares, after
  a write has saved, the write result says the chart was saved in a note and leaves
  out the report and picture.
- `read_chart` adds a geography line from `project.geography` (the set, match
  columns, places assigned by hand and places left off). It, `compute_rows`,
  `list_charts` and `deriveMeta` read the saved form and load nothing.

## Social sizes

The `social.*` calls (`packages/core/src/assistant/tool-specs/social.ts`) reach agents like any
other operation: `list_operations` lists them under `social` and `change_chart` and
`duplicate_chart` apply them, with the usual revisions, all-or-nothing batches and labels. Each
call names its size; the editor's open size is never consulted. The editor assistant offers size adjustments only for selected sizes during a social review with image sharing enabled.

- `read_chart` lists the chart's adjusted sizes through core's `socialContext`
  (`packages/core/src/assistant/social-context.ts`), capped at 8 sizes and 12 note offsets per
  size with counts of the rest. The settings JSON stays the shared spec.
- `render_chart` draws the shared chart only. `socialSize` is refused with
  `SOCIAL_PICTURE_UNSUPPORTED` before any read, so no picture without the size's choices is
  returned. The refusal names no size, so the log carries none.
- A write's picture and report draw the shared chart; its labels name the size.

## Dev loop

Run from the worktree root:

```sh
bun run dev:mcp
claude mcp add --transport http openstudio-dev http://127.0.0.1:6171/mcp
claude mcp get openstudio-dev
bun run mcp tools
bun run mcp call list_charts '{}'
bun run mcp check <id>
bun run mcp render <id> --size phone
```

The dev instance watches source, seeds `.openstudio-dev/` with samples and uses
port 6171, leaving port 6170 for an author's local server. The editor proxies
to Vite at `http://127.0.0.1:6007`; run `bun run dev` for the editor, or pass
`--dev-proxy <origin>` to choose another Vite port. MCP works without Vite.

The client accepts
`--json`, `--era modern|legacy` (default auto), and `--folder` to read the token
from `.openstudio/token`. The default dev token is used only for the default
endpoint; pass `--folder` to authenticate a different `--url`. Text prints to stdout; images go to
`<folder>/.openstudio/logs/renders/<time>-<tool>.png`. Exit codes are 0 for a
result, 1 for a tool error and 2 for a connection or protocol error.

Inspect either era without a browser:

```sh
export PATH="$PWD/apps/api/node_modules/.bin:$PATH"
bunx mcp-inspector --cli --transport http --server-url http://127.0.0.1:6171/mcp --protocol-era modern --method tools/list --format json
bunx mcp-inspector --cli --transport http --server-url http://127.0.0.1:6171/mcp --protocol-era legacy --method tools/list --format json
bunx mcp-inspector --cli --transport http --server-url http://127.0.0.1:6171/mcp --protocol-era modern --method tools/call --tool-name list_charts --tool-args-json '{}'
```

The Inspector CLI defaults to legacy.

To watch the editor follow the agent, run the editor's Vite server next to the
dev instance and open the editor through the dev instance's port, so presence
and the events stream go to the same server the agent writes to:

```sh
bun run dev
bun run dev:mcp
```

Open the Editor URL the dev instance prints (port 6171, not Vite's 6007).

Then `bun run mcp call create_chart '{"csv":"year,value\n2024,1\n2025,2"}'`
opens the new chart in that tab, and a `change_chart` call adds an Undo step
named for the change and `OpenStudio dev client`, the dev client's title. For client-side connection details, run
`claude --debug=mcp`; its log is `~/.claude/debug/<session>.txt`.

The server writes JSON lines to `<folder>/.openstudio/logs/server.log`
(info and above), `errors.log` (warn and above, with stacks), and `mcp.log`
(one tool-call record). Logs also go to stderr, at warn by default. `--log-level`
sets the file level. Files rotate on start and over 20 MB, retaining five
generations such as `server.1.log`. Request records include the MCP version,
method and name headers. Inspect `mcp.log` to find a tool call, then correlate
its request id with `errors.log` and `server.log`.

## Tests and budgets

Use `tests/helpers/mcp-client.ts`: an SDK `Client` over
`StreamableHTTPClientTransport` with fetch routed to `app.request`. Pin either
era. This exercises the modern HTTP envelope; `InMemoryTransport` covers only
the legacy era. Use the raw `post` helper for malformed wire requests.

```sh
bun test apps/api/tests/mcp
bunx vitest run packages/core/src/render-report packages/library apps/web/src/app
bun run lint
bun run typecheck
bun run test:server
bun run test:mcp-conformance
```

Outside `bun test`, three suites cover the built server: `bun run test:release`
lists the tools from the packed binary and checks that the release builds
render with the bundled fonts,
`bun run test:docker` checks that the image mounts `/mcp` only under `--token`
and then requires the bearer token, and the
in-process SDK client tests in `apps/api/tests/mcp/`, with
`apps/web/src/editor/outside-change-agent-writes.browser.test.tsx`, cover a
client's writes reaching an open editor tab.

Conformance (`@modelcontextprotocol/conformance` 0.2.0-alpha.12) is outside the
gate. The script starts a temporary server on a free port, runs `conformance server --url <url> --requirements 2026-07-28`
and then `--requirements 2025-11-25`, and checks failures against
`tests/mcp/conformance-baseline.yml`. On the first run it records every failed
check by requirement revision in JSON syntax (valid YAML); subsequent runs refuse
new failures and resolved entries. The suite includes fixture tools and optional
capabilities this application does not implement, so a matched baseline means no
change from the recorded failures. It does not mean full protocol conformance.

The December 2026 review classified all 70 checks on 2026-07-28 and 26 on
2025-11-25. Some require fixture tools such as `test_simple_text` or
`slow_compute`. Others exercise optional features such as prompts, resources,
logging or tasks, or report that a fixture was missing. None exercised a
real OpenStudio tool. For evidence that a client can list and call tools,
run [the transport cases](../tests/mcp/stateless-transport.test.ts) and
[the chart read cases](../tests/mcp/chart-tools-read.test.ts) alongside
conformance. Investigate changes to either list before updating the baseline.

Keep formatted reports under 6,000 characters, writes under 8,000 characters
plus at most one image, and errors under 2,000 characters on the fixture set.
PNG pictures always have a long edge of at most 1,568 px, including when
`render_chart` receives explicit dimensions. SVG is not downscaled; a table's
height follows its content. Report sizes are authored chart dimensions or
768 by 480, then Phone at 320 by 400. Fixes are advice with operation paths and values;
`publish.applyFix` remains unexposed.
