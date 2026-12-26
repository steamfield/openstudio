# RFC 35 technical design: charts in a site's repository

> **Status:** DRAFT, 26 December 2026, revised after review
> **Product plan:** [35 Charts in a site's repository](../35-charts-in-a-repo.md)
> **Design boards:** none yet. The Copy line in Publish and the settings notice need boards before M2's interface work
> **Depends on:** nothing outside this repository. npm publishing isn't set up yet, so a site commits the packed reader until it is
> **Written against:** main at `a8edf4cc`, OpenChart 10.0.0

## Summary

Four additions around the existing file store and MCP tools: a published reader package, a settings file in the chart folder, a stdio command that starts or joins the folder's server, and a record of what a person set. The project format doesn't change and no operation is added.

## Shape

The steps under the drawing play one chart from query to page. Open it with `relay open`, or read it as an ordinary Mermaid diagram.

```mermaid
flowchart LR
  agent[Agent] --> command[Command]
  data[(Data file)] --> command
  command --> server[Server]
  person@{ shape: person, label: "Author" } --> editor[Editor tab]
  editor --> server
  server --> chart@{ shape: doc, label: "Chart file" }
  server --> parts[(Author's edits)]
  chart --> site[Site page]

  %%@relay 1
  %%@view handoff "Phase 1: one file, two hands"
  %%@kind agent external
  %%@subtitle command "openstudio mcp"
  %%@subtitle server "Local mode, 127.0.0.1"
  %%@subtitle chart "In git"
  %%@subtitle parts "Not in git"
  %%@subtitle site "Uses readChart"
  %%@step ask "The agent asks for a chart from a data file"
  %%@send agent -> command "create_chart"
  %%@step load "The command reads the rows, so the model never sees them"
  %%@send data -> command "Rows"
  %%@then
  %%@send command -> server "Chart and rows"
  %%@step save "The server saves the chart and answers with a picture and the line for the page"
  %%@send server -> chart "Revision 1"
  %%@state agent done
  %%@step tune "The author moves a note and rewrites the title"
  %%@send person -> editor
  %%@then
  %%@send editor -> server "Save"
  %%@then
  %%@send server -> chart "Revision 2"
  %%@send server -> parts "Title, note"
  %%@step draw "The page draws the new revision"
  %%@send chart -> site "Published columns"
  %%@step guard "The agent tries to change the title and is told a person set it"
  %%@send agent -> command "change_chart"
  %%@then
  %%@send command -> server "New title" blocked
  %%@state agent waiting "For the author's word"
```

## Current state

- Local mode serves one folder (`apps/api/src/main.ts`, `cli/args.ts`). `file-store/folder-lock.ts` allows one server per folder and records its pid, not its address.
- `/mcp` is stateless HTTP (`mcp/server.ts`). `create_chart` takes `csv`, `rows` or `columnar` and calls `context.newId()` for the id (`mcp/chart-tools.ts`, `createChart`).
- The file store watches its folder and treats an outside edit as a new revision (`file-store/watch.ts`).
- An agent's save carries `origin: { by, changes }` (`PutOptions` in `packages/library/src/types.ts`). A person's save from the editor doesn't, and neither do `create_chart` (`mcp/chart-tools.ts:318`) and an exact `duplicate_chart` (`mcp/duplicate-chart.ts:72`), so the store can't yet tell the two apart in every case. `file-store/agent-edits.ts` keeps a summary of the last agent batch in memory.
- `embedDocument` (`packages/core/src/embed-document.ts`) already projects a project to its published rows and columns, with alt text, and refuses a broken recipe or an unattached map.
- Themes in local mode live in the browser (`docs/local-mode.md`, "Files, tabs and themes"). Accounts mode has a file theme store with a workspace default (`theme-store/file-theme-store.ts`).
- Reports and pictures start at 768 px (`packages/core/src/render-report/sizes.ts:10`).
- `withLinkedYears` (`packages/core/src/chart-link/linked-years.ts`) reads integer years in linked tables. The MCP `columnar` input doesn't use it.

## Design

### Modules and boundaries

| Module | Holds | May import |
| --- | --- | --- |
| `packages/reader` (new, published as `@opendata-ai/openstudio-reader`) | `readChart`, and `OPENCHART_VERSION` | `core` |
| `packages/core/src/changed-parts.ts` (new) | `changedParts(before, after)`, pure | `core` |
| `packages/library/src/folder-settings.ts` (new) | The type, parser and defaults of `openstudio.json` | `core` |
| `apps/api/src/folder-settings/` (new) | Reads and watches the file, resolves the theme | `library`, `core` |
| `apps/api/src/file-store/person-parts.ts` (new) | Persists which parts a person set | `core`, `io.ts` |
| `apps/api/src/stdio/` (new) | The stdio server, start-or-join, `dataFile` | Node built-ins, the MCP SDK's client and server, the tool list in `mcp/tools.ts`. Not the stores |
| `apps/api/src/cli/` | `mcp`, `init`, `read` beside `local`, and `local --ensure --json` | as today |

`apps/api/src/mcp/` keeps its rule of no runtime access. Everything that touches a path or a process is in `stdio/`. Update `docs/architecture.md`, `biome-plugins/boundaries.grit` and `docs/test-map.md` with the new package and folders.

### M1: the reader and the look

```ts
export function readChart(text: string): ReadChart;
export interface ReadChart {
  spec: SupportedSpec;            // published rows and columns only
  alt: string;
  altWritten: boolean;            // false when OpenStudio composed it
  darkMode: 'off' | 'force' | 'auto';
  theme?: { id: string; name: string };
  origin?: DataOrigin;
  sequence?: SequenceSpec;
}
export const OPENCHART_VERSION: string;
```

`readChart` is `parseProject`, then `embedDocument` with the saved width, minus the fields only an embed page needs. It throws the existing typed errors: `ProjectFormatError`, `NewerProjectError` and `EmbedRefusedError`. A map on a bundled set is refused with a sentence written for a site, because `UNATTACHED_EXPORT_REFUSAL` tells the reader to press a button. `origin` includes the SQL, which embeds never carry, and the README says that printing it makes it public.

It is one ESM file with type declarations and no DOM access. A trial bundle was 0.95 MB, ran in Node and took 1 to 6 ms a chart. It is for builds. The release workflow publishes it with the same version as everything else.

`openstudio.json` is parsed by a strict type with every field optional. Unknown keys are ignored so an older build can open a newer folder, with one exception: a folder that has `server` is refused with "This folder's charts live on a server. Update OpenStudio." Phase 2 adds that key, and a phase 1 build that ignored it would start a second set of charts beside the real ones. A `version` above 1 is reported and defaults apply. Paths must stay inside the folder after resolving links.

The folder's theme works in the browser, over HTTP and in MCP:

- `GET /_studio/v1/folder-settings` returns the parsed settings, the theme body and any problem. A change event tells open tabs.
- In local mode `defaultTheme()` (`apps/web/src/themes/theme-library.ts:85`) prefers the folder's theme over the browser's default. The theme list shows it as "From this folder", read-only.
- `tableProject(imported, theme)` already takes a theme. `create_chart` passes the folder's for `csv`, `rows` and `columnar`. `linkedChart` takes no theme today, so it gains one: a `spec` without a theme gets the folder's, and one with its own keeps it.
- The folder's width is where `reportSizes`, the editor's canvas and the canvas's reset start, in place of 768 (`editor/state/state.ts:274`, `canvas/ResizeHandles.tsx:210`). A chart with its own width keeps it.
- The folder's height is set when a new chart first becomes something other than a table, in the editor and in `create_chart`. Imported data starts as a table with no height (`new-chart.ts:50`), so it can't be set at import.
- New charts get `darkMode: 'auto'` when the folder has a theme with dark colors.
- A theme that needs an uploaded font names the file under `themes/fonts/`. M1 supports bundled families only and says so when another is named.

**What decides whether the two places match.** Tried on 26 December with the 324 Labs charts OpenStudio can open, laid out as OpenStudio and as Labs would, at 720 and 320 px. All 648 layouts agreed on wrapped lines, ticks, labels, legends and which notes are drawn once three things were the same:

- The font file, not only its name. OpenStudio's Inter has an optical-size axis and the copy Labs serves doesn't, so a 30 px headline was 5% wider in the article. A site draws these charts with the file OpenStudio measures with.
- The line at the right of the footer. A site's own brand is longer than the attribution, so a source line wrapped in one place only. A theme's footer gains an optional `brand`, applied and removed with the theme like its logo, and new charts carry it.
- Font sizes a site changes at phone width. Labs shrinks titles there. That stays, and is the one accepted difference.

The fidelity test belongs to the site, since only the site knows how it draws. Labs lays out ten charts from the reader through its own component and compares them with OpenStudio's report at the same width: title lines, ticks, and labels drawn or dropped, in light and dark.

### M2: the agent's path

**`openstudio mcp <folder>`** speaks MCP on stdio and forwards to the folder's HTTP endpoint.

The command answers `tools/list` itself, from the same list the server registers, with `dataFile` added. It starts or joins a server on the first tool call. Clients list tools whenever a session opens, so starting then would run a server for every session in the repository and count its start against the client's timeout.

A relative folder is resolved from the git root of the checkout the session is in, so the committed entry works from the root and from a subfolder such as `blog/`. On each tool call the command asks a client that supports it for its roots, and takes the checkout from the first one. It uses its own working directory when the client has none. Tried on 26 December: Claude Code and Codex both start the server in the session's directory and list tools as soon as it opens. After Claude Code enters a worktree it keeps the same server, whose working directory is still the main checkout, but its roots name the worktree. Without the roots an agent in a worktree would write into the main checkout. A folder without `openstudio.json` is refused, never created: "No openstudio.json in <path>. Run openstudio init there."

On the first tool call:

1. Read `.openstudio/server.json` (`{ url, pid, version, startedBy }`). If the pid runs, the health route answers, and it names this folder's real path, join it. The health route returns only a version today. It gains the folder path in local mode, never in accounts mode.
2. Otherwise take the start guard, start `openstudio local <folder> --no-open --port auto` detached, and wait up to 10 seconds for `server.json`. The server picks the port itself, trying the folder's last one, then 6170, then any free one, so two starts can't race for a port the command chose. Links use the real port.
3. Two commands starting together: the folder lock lets one server win. The loser exits, and both commands join the winner.
4. Forward each call. If the connection drops, go back to 1 once and retry reads only. A write whose answer was lost returns "The connection dropped. Read the chart before trying again."

The server writes `server.json` after it listens and deletes it on shutdown. One started this way stops after 30 minutes with no open editor event stream, no call and no attached command. Counting streams matters because presence forgets a tab after 60 seconds, and a sleeping laptop would look closed. A command attaches at its first tool call and sends a heartbeat every minute. A server a person started never stops by itself. Shutdown is inside the signal handlers today (`main.ts:418`) and becomes a function both can call. `openstudio stop <folder>` ends a background server, since it has no terminal.

`openstudio local --ensure --json` does steps 1 to 3 for a site's own tools. It prints `{ "url", "pid", "folder", "version", "started" }` on one line. Its server is a background one and stops when idle.

A mismatch between the command and the running server is refused, naming both and `openstudio stop`. A server from before this plan writes no `server.json`. When the folder lock is held by a live process and no file appears in two seconds, the refusal says "This folder is open in an older OpenStudio (process 4121)", and `stop` uses the lock's pid. It compares the version and a build hash, because local builds share a version. Stderr carries logs, stdout only protocol. Under `--token` the command reads the folder's token file.

**`dataFile`** exists only on stdio. The command adds it to the schemas of `create_chart` and `replace_data` and removes it before forwarding. It accepts:

- CSV or TSV, sent as `csv`.
- An OpenData result, as the API returned it or under `body` with `sql` beside it, sent as `columnar`. `COLUMNAR_KEYS` gains `execution_time_ms`, because the REST response uses that spelling. A real saved response is the fixture. A saved result with `ok: false` is refused as a failed query.
- A JSON array of objects, sent as `rows`.

The path must be absolute and a regular file. The limits are the existing ones: 5 MB for an imported table, 20,000 rows and 4 MiB for a request. Errors name the path and never quote its contents.

**`create_chart`** gains three things.

- `id`, matching `CHART_ID_PATTERN` (letters, digits, hyphens, up to 64). It is refused if the store has it. A chart in Trash gets its own sentence, because `read_chart` can't see it: "budget--by-year is in Trash. The author can restore it in the editor, or choose another id." `expectedRevision: null` settles a race. `duplicate_chart` takes `id` too.
- `spec`, a fourth source beside `csv`, `rows` and `columnar`. It goes through `linkedChart` (`chart-link/linked-chart.ts`), so an unsupported graphic gets the sentence a link gets. `suppliesOneSource` and `DATA_SOURCE_MESSAGE` name all four.
- Integer columns of plausible years are read as years, with a new rule beside `linked-years.ts`. That one skips columns that already have a type, and columnar input always sets one. `docs/agents.md` says today that integer years stay numbers, and changes with it.

**Replies.** `ToolContext` gains `folder?: { path, place }`. When set, `writeResult` adds the file's path, and `create_chart` adds the `place` line with `{id}` filled in. Ids are safe in any markup because of their pattern. `list_charts` matches `query` against ids as well as titles.

**`openstudio init <folder>`** writes `openstudio.json` if there is none, and adds the server to the nearest `.mcp.json` at or above the folder and inside the git root, creating one at the git root if there is none. It edits by parsing JSON, keeps other servers, and refuses a file it can't parse. The entry uses a path relative to the repository.

**The reader without npm.** `bun run pack:reader` builds `opendata-ai-openstudio-reader-<version>.tgz`. A site commits it and depends on it by path, so its host needs no registry and no copy of this repository. The package name and imports are the final ones, so moving to npm changes one line. The file name carries the version and the commit, since package managers cache by name.

**Install.** Until npm is set up, `bun run install:local` builds the binary and links it into `~/.local/bin`. After that it is `npm install -g @opendata-ai/openstudio`, which needs Bun 1.4.2 (`apps/api/package.json`), or the compiled binary from the GitHub release, which needs nothing. `init` checks that the command it writes can be found on the PATH.

### M3: what a person set

`changedParts(before, after)` compares two projects and returns names from a closed list:

`title`, `subtitle`, `source`, `byline`, `notes`, `alt`, `type`, `columns`, `data`, `recipe`, `colors`, `highlight`, `axis:x`, `axis:y`, `legend`, `labels`, `note:<id>`, `size`, `motion`, `theme`, `map`, `table`, `sequence`, `publish`, `social`, `other`.

Every key of the saved project maps to one name. A test walks `StudioProject` and the spec types and fails on an unmapped key, so a new setting can't slip into `other` unnoticed. `writtenBy`, `version` and changes that only normalize are ignored.

Two snapshots don't say what caused a change, so for display one name stands for what it usually drags along in the same comparison:

| If this changed | It stands for |
| --- | --- |
| `type` | `columns`, both axes, `labels`, `legend`, `highlight`, sorting, and notes that disappeared |
| `columns` | The recipe steps `operations/columns.ts` owns |
| `data`, `recipe` | Prepared rows and derived fields |
| `theme` | `colors` that equal the theme's |

The record and the check use the full names. Only the wording is grouped: "chart type (with its columns and legend)", and accepting `type` accepts that group. If the check used the groups, a person's legend would vanish under an agent's type change with no refusal, and so would an axis they set after changing the type themselves. Both are tests.

A test per operation asserts the exact set. False names matter too: an agent refused over something nobody set learns to send `accept` every time.

The file store keeps `.openstudio/person-parts/<chart id>.json`:

```ts
{ agentSave: string;               // the project as the last agent save left it
  held: { [part]: { at: number; revision: number } } }
```

A person's parts are `held`, plus `changedParts(agentSave, current)`. That needs no knowledge of who made each save. An edit in a text editor, a git checkout and an edit while the server was off are all covered, and a change the person undid is not reported.

- The record starts at the first agent save, creation and duplication included. Both gain an `origin`, with an empty change list. A chart a person made alone has no record, so an agent asked to polish it isn't stopped at every step.
- After an accepted agent change, `held` becomes the person's parts minus those the agent changed, and `agentSave` is replaced.
- The time of a part is when the store first saw it differ.
- Deleting keeps the record, because Trash can restore the chart. So does a file that vanishes, because switching branches brings it back. Only purging removes it.
- A damaged record is logged and replaced at the next agent save. Until then the reply says OpenStudio can't tell what a person changed, and changes are allowed.

`read_chart` lists the parts with times. `change_chart` computes the parts its result would change. If any is a person's and isn't in `accept`, it saves nothing and names them. `accept` lists part names, and one that wouldn't change is refused, so an agent can't send the whole list by habit. `replace_data` runs the same check on its result, since new rows can also change columns, the recipe, the type or notes. It already has an `accept` that must match its consequence codes exactly (`mcp/change-tools.ts:357`), so the list is split into codes and part names before that match.

Refused and accepted part names are logged as fields on the tool call's record, whatever the log settings, because the choice between refusing and warning rests on that count.

The check runs on the live project inside the save retry loop (`applyAndSave`), so an edit that lands between the agent's read and write is covered.

In accounts mode the same record works through the file store, with the reader added to the methods `memberStore` forwards (`attribution/attribution.ts:110`).

The in-app assistant saves through the editor's route, so its edits count as the person's. That is right: the person was there and kept them.

The record doesn't travel. `.openstudio/` is separate in each clone and each git worktree, so edits made in a worktree are unprotected in later work on main. A site's own sign-off should happen in the checkout where the edits were made.

**The query.** `create_chart` and `replace_data` take `origin: { sql, title?, params?, retrievedAt? }`. The stdio command fills it from a data file that has SQL. `retrievedAt` is the saved result's own time, or the file's modified time for one without. The server completes `DataOrigin`: `kind`, datasets parsed from the SQL's `FROM` and `JOIN`, title, time and the first dataset's page as `url`. If no dataset can be read from the SQL, the origin is left out and the reply says so. `data.importOpenData` already stores this field, and `data.replaceData` clears it. Editing a cell by hand must clear it too, which `editSource` doesn't do today (`operations/data.ts:192`). `mcp/columnar.ts:13` and `docs/agents.md` tell agents to leave the SQL out, and change with this.

### Errors

| Failure | Kind | Where it shows |
| --- | --- | --- |
| Id in use, person's part, bad `dataFile`, unsupported `spec` | Expected refusal | The tool's text, `isError` |
| `openstudio.json` or its theme unreadable | Standing condition | Start line, a notice in the library, a note in create replies |
| Server didn't start in 10 seconds | Unexpected | The tool's text with the log's path |
| Wrong folder behind `server.json` | Unexpected | Ignored and replaced. Logged |
| `readChart` can't use a file | Expected refusal | Thrown to the site's build with the chart's name added by the site |

## Testing

- **Core:** `changedParts` for every operation in the registry, with the exact parts. The unmapped-key test.
- **A person's edits:** create then retitle then an agent change, undo, delete and restore, a branch switch, an edit with the server off, and an edit between an agent's read and write.
- **Reader:** for every sample, `readChart` equals the embed document's spec. It refuses what the embed refuses. The packed package runs in plain Node.
- **Server (`bun test`):** Folder settings with a missing, damaged and escaping theme path. `create_chart` with each source, a duplicate id and a trashed id.
- **Process tests:** listing tools starts nothing, no server, a running one, a stale `server.json`, two commands at once, two folders at once, a killed server mid-session, and idle stop with a fake clock. Every child is killed in a finalizer.
- **Browser:** the folder's theme on a new chart in a clean profile. The Copy line.
- **Agents:** one script starts Claude Code and Codex with only the repository, from its root and from a subfolder, and checks that one prompt makes one chart.

## Phases

| Milestone | At its end | Lanes that can run together |
| --- | --- | --- |
| M1 | Ten Labs charts lay out the same in both places, or the plan stops | reader package · folder settings and theme |
| M2 | A fresh session makes a chart from a file and places it | stdio command and `init` · `create_chart` inputs and replies · install script |
| M3 | A person's title survives an agent's next change | `changedParts` · person-parts store and tool checks · `origin` |
| M4 | Two Labs articles published this way | In opendata |

M1's fidelity test runs from a local tarball of the reader, so it doesn't wait for npm. A site can deploy with the committed tarball once its OpenChart version matches. M1 blocks everything. M2 and M3 touch `chart-tools.ts` and `change-tools.ts` and land in order.

## Alternatives considered

- **Publish and embed from the start.** Phase 2. It needs a public server, an agent publish path and drafts before the first chart appears.
- **The site reads `spec` out of the file.** It would ship columns the author withheld, and break when the format changes.
- **HTTP only, at a fixed port.** Whichever checkout started first gets every chart, and a write to the wrong branch looks like it worked.
- **A copy of "what the agent left" for the agent to compare.** This was the first design. It leaves the comparison to each site's instructions, and an agent that skips it overwrites work. The server can refuse.
- **Record a person's parts in the chart file.** It would survive a clone, but puts working state in every diff and needs a format version.
- **A "done" button.** The author is already talking to the agent. Add it if M4 shows agents waiting.

## Risks

- `changedParts` mislabels a change, and an agent is stopped for something nobody set. The registry test covers known operations. The log of accepted refusals shows the rest.
- Agent clients start stdio servers with different working directories and environments. `init` writes a relative path, tested in both clients.

## Open decisions

None block M1. Refusing or warning on a person's part is settled after M4 by the count of refusals later accepted.
