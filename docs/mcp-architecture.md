# MCP architecture

The MCP endpoint is a route inside local mode's Hono server, not a separate service. A tool call is one HTTP POST to `/mcp` that builds a fresh MCP server, runs one tool against the same file store the editor uses, and answers with text and usually a picture. The editor learns about the change through the events stream it already listens to, so an agent's write reaches the open tab the same way a write from another tab or an outside text editor does.

What an author sees is in [Working with an agent](agents.md). How to change the code and debug it is in [MCP development](../apps/api/docs/mcp.md). The decisions and their history are in [plans/archive/sprint-mcp.md](../plans/archive/sprint-mcp.md) and RFC 16 ([plans/archive/technical/16-local-mode.md](../plans/archive/technical/16-local-mode.md)), phase 3.

## A write, end to end

```text
agent ──POST /mcp──▶ guards ─▶ mcpRoutes ─▶ McpServer (per request) ─▶ runTool ─▶ handler
                                                                                    │
     core operations (applyOperation)  ◀──────────────────────────────────────────┤
     saveChart ─▶ file store (expected revision, origin { by, changes }) ──────────┤
     renderReport + formatReport, PNG (static-png, bundled fonts) ─────────────────┘
                         │
          file store emits a change ─▶ GET /_studio/v1/events ─▶ editor tab
                                                                   │
                       outsideChartChanged: one Undo step "<label> (<client>)",
                       inspector section revealed
```

The request passes the same guards as the rest of the server: Host (421 for a foreign one) and Origin checks, a JSON content type, and under `--token` a bearer token (403 without it, never the editor's cookie page). `mcpRoutes` in `apps/api/src/mcp/server.ts` then picks the protocol era, creates an `McpServer`, registers every tool in `MCP_TOOLS`, and hands the request to the SDK's transport.

Every handler runs through `runTool` in `run.ts`, which times the call, catches anything thrown, and writes the one `mcp.tool` log record. The handlers themselves live in modules grouped by what they do to a chart: `chart-tools.ts` (list, read, create), `duplicate-chart.ts` (copy a revision), `change-tools.ts` (change, and the save loop), `replace-data.ts` (replace data), `inspect-tools.ts` (operations list, compute, check, render) and `project-tools.ts` (list, create, change and delete projects, move charts).

## Stateless, on purpose

There are no MCP sessions. Each POST stands alone, and GET, DELETE, PUT and PATCH answer 405. The server keeps no per-client state, so restarting local mode doesn't break a connected agent. Until an editor tab reports again, a call without a chart id has no open chart to work on. The modern leg (protocol 2026-07-28) needs no `initialize` at all, and the legacy leg answers the 2025 handshake with plain JSON and no `Mcp-Session-Id`. Both legs share one set of tool registrations.

The transport handling was ported from opendata's MCP server along with its transport tests, because those tests encode fixes found under real traffic: JSON (not SSE) responses on the legacy leg, parse errors before anything else, and the protocol-version matrix. The rest of that server (its own service, auth and UI) didn't fit, since local mode's tools have to write through the file store's folder lock and change events on port 6170. The plan's log records why the official SDK won over Effect's MCP server.

A normal `read_chart` reports the resolved chart ID even if the caller used the visible tab. A client can pin later previews and writes to that ID and revision. The shared assistant context excludes raw theme settings, which can include a private logo. The MCP read and creation receipt use `chartTheme` to identify the saved reference without consulting a theme store.

## One writer

Agents change charts only through core operations, the same ones the editor's controls and the in-app assistant call. `change_chart` takes a list of operation calls and applies them with `applyOperation`; if any call is refused, nothing is written. `change_chart` accepts only operations the assistant may use (`assistantTools()`). `replace_data` is the one tool that calls an operation outside that list, `data.replaceData`, with its own input checks.

Saves go through `saveChart` in `chart-target.ts`, which mirrors the HTTP chart routes: a store that derives its own metadata gets the body only, and the others get `deriveMeta`. Every save names the revision it was based on. When the editor saved in between, the store refuses with `StaleWriteError`, and `applyAndSave` reads the chart again and applies the same calls once more. A second collision goes back to the agent as a refusal. If the agent passed an explicit `revision` that is already stale, it is refused at once, because the agent asked for that exact base.

A change to a part a person set needs the agent's say-so. On each attempt of that loop, `partApproval` asks the store's `personParts` what a person set since the last agent save and compares core's `changedParts` for the live project and the result. `approveParts` in `part-approval.ts` is the pure decision: a person's part that `accept` doesn't name stops the save, and so does an accepted name the change leaves alone. The check runs inside the loop, after the read and before the guarded save, so an edit that lands in between makes the save stale and is checked on the retry. It uses full part names. `partGroups` only widens `accept` and words the reply. A store without `personParts` protects nothing. Previews report the same parts and never refuse over them. It refuses rather than warns until the log shows how often a refusal is then accepted.

`create_chart` imports one of `csv`, `rows`, `columnar` or `spec`. The first three start as tables. The last goes through `linkedChart`, which preserves an authored theme. The folder supplies a missing theme and height. An explicit `type` is applied after import. When creating or replacing data, keyed rows use CSV detection and typed OpenData results use the same year headings and range.

`create_chart` and `duplicate_chart` check the requested or generated destination ID with `getMeta` before importing or copying. A live ID points the agent to `read_chart` and `change_chart`. A deleted ID points the author to Trash. A competing insert still fails the conditional save. `list_charts` matches the query against IDs and titles.

`duplicate_chart` pins a single source read. `id` names the source. `newId` names the copy, which otherwise gets a generated ID. It applies the same allowed calls to that detached project and passes only the project body to the destination save, with `expectedRevision: null`. This is a snapshot. The store has no two-ID transaction, so later source edits can finish before the copy saves. There is no retry or request to open a tab.

`applyReplacement` runs inside this retry loop. On each attempt it validates mapping targets against the live project, applies `data.replaceData` once in memory, and calls core's `reviewReplacement` on the actual result. A prepared map gets its bundled boundaries on a temporary copy for review. A broken recipe gets a diagnosis without inspecting stale rows. The agent sees redacted review notices in place of the editor's operation notice.

`replace_data` checks a person's parts on the same result. Its `accept` holds codes and part names, split before the codes are matched, and one review lists everything still to confirm.

A `replace_data` preview or a `replace_data` call supplying `accept` must name both the chart and its revision. Previews and unconfirmed consequences return the review as text and as `structuredContent` with the base ID, revision, lines and codes, plus `parts` when a person's work is in the way. Neither path reaches `saveChart` or emits a change event. A write needs exactly the recomputed codes, in any order without duplicates. No codes are needed for a routine update. Only the consequences are acknowledged, so the client must resend the reviewed data and choices. The server stores no preview or token. A confirmation error can contain a sample of the submitted rows, so the default tool log records a generic refusal in place of that review.

Project tools write only the store's project catalogue, so filing never goes through `saveChart`, changes a revision or emits a chart change. `create_chart` and `duplicate_chart` resolve a named destination before saving and move the new chart after it; the store has no transaction across a chart and the catalogue, so a move that fails after the save is reported with the chart's id rather than undone.

`readLiveChart` treats a trashed chart as missing, so an agent can't revive a chart the author threw away.

Errors split the same way as everywhere else in OpenStudio. Typed refusals (a missing chart, a stale write, a full disk, a refused import, a malformed project) reach the agent with their message, through `statusFor` from `packages/library/src/wire.ts` so the MCP and HTTP surfaces agree. A `SyntaxError` from parsing the agent's own CSV or JSON also returns its message. Anything else returns a fixed sentence and logs its cause once, so an internal message never leaks to the model.

## Feedback: a report and a picture

A successful write returns the change labels and revision. In a folder it also names the absolute file path. A new chart or copy includes the folder's `place` line when configured, with every `{id}` replaced by the saved ID. A prepared chart also gets a render report and, when drawing succeeds and the agent allows it, a PNG. `check_chart` returns the report alone and `render_chart` the picture with any font or playback warnings.

Plain checks return the resolved ID and revision. Checks and renders compare any requested revision against one live read of the named chart before loading boundaries. A proposed batch requires both fields and its preview names the base revision. It goes through the same operation checks as a write and returns a report without calling `saveChart`. The same revision is mandatory for a `change_chart` batch containing a sequence operation.

For a chart with a sequence, `sequenceReport` adds timing, visible series, domains and annotation IDs from OpenChart at both sizes. Ordinary pictures show the base. Before inspecting predicates the server checks for hidden and identity columns. A playback failure at either size labels the static base and blocks all settled sequence renders. A preparation failure takes precedence, suppressing the report and all pictures while preserving the save receipt. A `render_chart` request with an ID, revision and stepId renders a settled SVG through OpenChart. Proposed operations pass through the same read-only path as `check_chart`. A named step read returns its framing and referenced temporary notes.

The report comes from `renderReport` in `packages/core/src/render-report/`. It compiles the chart at the sizes that matter (the chart's authored size, or the folder's width, else 768, by 480 when it has none, then Phone at 320 by 400) and lists what the engine drew: title lines, axis labels, marks and labels drawn or hidden per series, the legend, annotations and where they landed, table overflow, map warnings, the checks with any fix, and palette colors that collide under colorblind simulation. `formatReport` turns that into text, listing at most 12 items of a kind and cutting quoted strings at 120 characters. Tests hold every sample's report under 6,000 characters and a whole write result under 8,000.

Text came first because the defects agents miss are the ones a picture shows poorly: a label the engine dropped, a title that wraps only on phones, two colors too similar to tell apart. The picture is for overall balance and clutter. Both are measured with the same fonts, so the report's wrap and overlap facts match the image.

Pictures come from OpenChart's `static-png` (9.10.0), which rasterizes without a browser. `render.ts` lays the chart out at the requested width, takes the height from the compiled SVG (the same grow layout as the editor's Download image), and caps the long edge at 1,568 px. Published output still comes from `imageSpec`, the function image export and embeds use, so the agent sees what a reader would.

Fonts are the 17 WOFF2 files in `packages/fonts`, imported by `apps/api/src/fonts.ts` with `with { type: 'file' }`. Bun copies them next to a bundle and embeds them in compiled binaries, so source runs, the npm package, the binaries, the Docker image and the e2e harness all find them the same way. A theme that names a font not in that set draws with a bundled one, and both the report and `render_chart` say so.

## The editor follows the agent

Two server pieces connect the agent to the editor tab: the change events and presence.

A reviewer who missed a live event can read `GET /_studio/v1/charts/{id}/last-agent-edit` with the usual chart credentials. The file store retains one bounded summary per recent chart in memory. Only the saved revision, the client’s self-reported name and safe descriptions reach this endpoint. It never serializes the operation arguments, undo labels or assistant record. An empty result is `{"edit":null}`.

Agent changes ride local mode's existing change events. `change_chart` and `replace_data` save with an `origin` carrying the client's name and each change's label and spec path; `create_chart` does the same for the calls in its `operations`. With no operations, `create_chart` and `duplicate_chart` save an empty list, which starts the record of a person's edits and leaves the tab nothing to label. The file store emits an origin that lists changes with the write. One tab per browser holds `GET /_studio/v1/events` and relays its events to the other tabs, and `apps/web/src/charts/events-stream.ts` hands each to the chart session. The session reloads the chart and calls `outsideChartChanged`, which records one Undo step labelled by `outsideEditLabel` (the change label, or "N changes", then the client name). `useOutsideReveal` in `Shell.tsx` opens the inspector section of the last change that names one, on the Visualize step and not while focus is in the inspector. A tab with unsaved edits skips the reload, and its own next save meets the newer revision. If the tab skipped past several writes in one reload, the step keeps the agent's label only when one client made all of them.

Presence tells the server which chart each editor tab has open. Each tab in a folder reports its chart and visibility to `PUT /_studio/v1/presence` (`apps/web/src/charts/presence.ts`) when it opens a chart, when it becomes visible or hidden, on `pageshow`, and every 20 s while visible. Leaving the page withdraws the report with a keepalive request. The server's `createPresence` keeps one entry per tab and picks the visible tab that most recently became visible or changed chart; heartbeats only keep an entry alive, and an entry with no report for 60 s is dropped. That tab's chart is what a tool call without an `id` works on.

`create_chart` asks presence to open the new chart. Presence puts an `open` event naming the chosen tab on the same events stream, and every tab but that one ignores it. `FolderPresence` in `apps/web/src/app/App.tsx` commits any focused grid cell, waits for the leave guard to save pending edits, and navigates. If the author navigates first, or a newer open request arrives, the older request is dropped.

## Boundaries

`apps/api/src/mcp/` holds no runtime access: no `node:` imports and no `Bun.*`. The store, clock, id source, origin, presence, the render functions and the bundled boundary sets (`boundaries`) arrive through `McpDeps`, which `createApp` fills in, so the tools run unchanged against the memory store in tests and the file store in local mode. `apps/api/biome-plugins/boundaries.grit` enforces this at lint time.

The report and its formatting are pure functions in `packages/core`, with no knowledge of MCP, so a future HTTP API or the in-app assistant can use the same report. The rendering itself stays in `apps/api`, because it needs the font bytes and the WASM rasterizer.

Logs live in `<folder>/.openstudio/logs/`: `server.log`, `errors.log` and `mcp.log`, rotated on start and past 20 MB, five generations kept. `log-files.ts` owns the files; the MCP code only writes records through the injected logger.
