---
title: Working with an agent
description: Connect Claude Code or any MCP client to local mode, and watch its chart changes arrive in your editor as Undo steps.
section: agents
slug: connect-an-agent
order: 1
updated: 2026-12-28
---

# Working with an agent

Run local mode, connect Claude Code (or any MCP client) to `http://127.0.0.1:6170/mcp`, and keep the editor open beside it. The agent makes and changes charts with the same operations the editor's controls use, and its changes show up in your editor tab as Undo steps named for what changed and who changed it.

Setup for local mode itself (install, Docker, flags) is in [Local mode](local-mode.md). How the endpoint works inside is in [MCP architecture](mcp-architecture.md).

## Connect

Start local mode in a chart folder, from a clone set up as in [Local mode](local-mode.md). The start lines include the command to connect Claude Code:

```sh
bun apps/api/dist/main.js local ./charts
claude mcp add --transport http openstudio http://127.0.0.1:6170/mcp
```

Use the printed line rather than typing it, since it carries the port you chose. Under `--token` it also carries `--header "Authorization: Bearer <token>"`; the token comes from `OPENSTUDIO_TOKEN` when set, or `.openstudio/token` inside the chart folder otherwise. In Docker, `/mcp` answers when the container uses accounts mode, a public URL, `OPENSTUDIO_TOKEN` or `--token`.

For a public URL, connect with a shared token or a member's agent token in accounts mode:

```sh
claude mcp add --transport http openstudio https://charts.example.org/mcp --header "Authorization: Bearer <token>"
```

In accounts mode, create a token under **Agent tokens** in the account menu. It starts with `os_` and is shown once. For example:

```sh
claude mcp add --transport http openstudio https://charts.example.org/mcp --header "Authorization: Bearer os_…"
```

Replace the host and token with your own. Anyone with the token can read and change every chart. [Docker](https://studio.steamfield.io/docs/self-hosting/docker/) covers public setup and token rotation.

### Codex

Add this to `~/.codex/config.toml` for a server started with `--token`:

```toml
[mcp_servers.openstudio]
url = "http://127.0.0.1:6170/mcp"
bearer_token_env_var = "OPENSTUDIO_MCP_TOKEN"
```

Set `OPENSTUDIO_MCP_TOKEN` to the contents of your chart folder's
`.openstudio/token` in the environment that launches Codex. Change the URL's
port if needed. The variable holds the token itself, without the `Bearer `
prefix. See [Codex's HTTP MCP configuration](https://github.com/openai/codex/blob/main/codex-rs/config/src/mcp_types.rs).

### Cursor

Add this to your project's `.cursor/mcp.json`, replacing `PASTE_TOKEN_HERE` with
the same token. Keep that file out of version control when it contains a secret.

```json
{
  "mcpServers": {
    "openstudio": {
      "url": "http://127.0.0.1:6170/mcp",
      "headers": {
        "Authorization": "Bearer PASTE_TOKEN_HERE"
      }
    }
  }
}
```

See [Cursor's MCP configuration](https://cursor.com/docs/mcp) for the `url` and
`headers` format. Both snippets use Streamable HTTP. For native local mode
without `--token`, omit the bearer setting or Authorization header. Docker
enables MCP with a public URL, `OPENSTUDIO_TOKEN` or `--token`.

Other MCP clients connect to the same URL with the HTTP transport. Clients built for both the current and the 2025 versions of the protocol work.

## What the agent can do

| Tool | What it does |
| --- | --- |
| `list_chart_types` | Lists chart types in gallery order, with what each is for. A map's line says what it needs and which geographies it takes. |
| `list_charts` | Lists up to 200 charts, optionally filtered by title, chart ID or project, names the project each filed chart is in, and marks the default visible target. |
| `read_chart` | Chart ID, revision, editor link, theme, columns, settings, prepared rows, recipe, publication details and what a person set since an agent last saved. Values in identity and hidden columns are withheld; their names and types are not. |
| `create_chart` | Makes a chart from `csv`, `rows`, an OpenData `columnar` result or an [OpenChart](https://openchart.steamfield.io) `spec`. `value` picks the number column it plots, `assignment` [plots several](#finish-a-new-chart-in-one-call), and `operations` sets its text and style [before it is saved](#finish-a-new-chart-in-one-call). Pass `id` to name it and `open: false` to leave the visible tab where it is. A map type also takes `geography`. `project` files it in an existing project by name. |
| `duplicate_chart` | Copies the chart `id` at a specific revision. Pass `newId` to name the copy and `operations` to change it. Returns links to both charts. `project` files the copy by name. Otherwise the copy stays in the source's active project. Copies of examples and charts in archived projects start unfiled. The receipt names the archived project. |
| `change_chart` | Applies a list of operation calls as one all-or-nothing change. A change to a [part a person set](#keep-what-a-person-set) is refused unless `accept` names it. |
| `replace_data` | Previews or [replaces source data](#replace-source-data). A risky replacement requires confirmation against the chart ID and revision. |
| `list_operations` | The operations `create_chart`, `change_chart`, `duplicate_chart` and `check_chart` accept. With no arguments it is a short index of names by area. `names` or `area` returns full descriptions and input schemas. |
| `compute_rows` | Summaries and derived values from the chart's rows, without changing the chart. At most 50 rows back. |
| `check_chart` | The inspected chart ID, revision and report at chart size and Phone (320 px wide with automatic or authored height). Supply both `id` and `revision` to require that snapshot. Add `operations` to preview a change without saving. For the settled SVG dimensions of one step, supply `stepId`, `id` and `revision`. |
| `render_chart` | A PNG (default) or SVG of the shared chart at a size preset or explicit size, light or dark. |
| `list_projects` | Lists projects with IDs, names, notes, archive status and live chart counts. Pass the returned `offset` to continue on the next page. |
| `create_project` | Makes an empty project with a unique name and an optional note. |
| `update_project` | Renames a project, changes its note, or archives or unarchives it. |
| `delete_project` | Deletes a project. Its charts stay in the library, unfiled. |
| `move_charts` | Files live charts in a project, or takes them out of every project, and names each chart it could not move. |

Agents change charts with the same operations as the in-app assistant, and `change_chart` accepts only the ones the assistant may use. Anything the agent makes can be opened and edited by hand, and anything you make can be changed by the agent.

### What a new chart starts with

Give `create_chart` one source. For `csv`, `rows` or `columnar`, Studio suggests
a type unless you name one from `list_chart_types`. If Studio cannot build its first suggestion, the data stays
in a table. The receipt names grouped types when both can draw the data.

For `spec`, pass a single [OpenChart](https://openchart.steamfield.io) object with its rows inline. Studio keeps
the drawing unless you supply `type`, which it applies after import. A chart
or map uses the folder's height if it has none. A spec with its own theme
keeps it. Otherwise it takes the folder's theme when available.

Choose an `id` of 1 to 64 letters, digits or hyphens, or omit it for a generated
ID. An existing chart keeps its ID even in Trash. For a live chart, use
`read_chart` and `change_chart`. For one in Trash, ask the author to restore it
or choose another ID.

In a folder, every chart write returns the absolute path to
`charts/<id>.studio.json`. When the folder defines `place`, creation and
duplication also return the line to paste into the page, with each `{id}`
filled in.

### Finish a new chart in one call

`value` names the number column to plot, exactly as the data spells it. Studio plots
it as the chart's value: a scatter plot's Y, a choropleth's color or a symbol map's
size. It fills the other columns itself. `value` works with or without `type`. If you
leave it out and the data has several number columns, Studio picks one, and the reply
names the others.

`operations` takes the same calls as `change_chart`. Studio applies the type first,
then `value`, then `title`, then the operations in order, and saves the result as
revision 1:

```json
{"csv":"state,price_2019,price_2025,pct_change\nTexas,10,14,40\nOhio,8,9,12.5\nUtah,20,31,55",
 "type":"choropleth","geography":"us-states","value":"pct_change",
 "operations":[
  {"name":"document.rename","input":{"title":"Prices rose most in Utah"}},
  {"name":"map.setPalette","input":{"scheme":"blue"}}]}
```

```text
Created Choropleth map "Prices rose most in Utah"

Rename to “Prices rose most in Utah”

Set the map palette to Blues
...
Showing pct_change by state. price_2019, price_2025 are available.
```

If the value or any operation is refused, nothing is saved. The refusal names the call
that failed, such as `Call 2 (data.setColumnHidden)`, or lists the number columns when
`value` is not one of them. Fix it and send the whole call again.

To plot several columns, send `type` with an `assignment` that names the columns for each
of its roles, and leave out `value`:

```json
{"csv":"State,2023,2024\nTexas,10,14\nOhio,8,9",
 "type":"grouped-bar","assignment":{"labels":["State"],"values":["2023","2024"]}}
```

`list_chart_types` gives each type's roles. Tables and maps have none, so they refuse an
`assignment`. A type that needs Group by, sent without one, is refused with the number
columns that could be its Values.

A `spec` sent without a `type` keeps its own drawing, so `value` is refused there. Use
`operations` to change what it plots.

In local or shared-token mode, `create_chart` uses the [folder settings](local-mode.md#folder-settings)
for CSV, rows and columnar results. New charts start in the folder's theme or
Clarity if there is no usable folder theme. With dark colors in the theme, the
chart follows the reader's device. An imported JSON document keeps its own
theme. The creation reply names any problem with the settings or theme file.

The folder's height applies when a table becomes a chart or map, including in
a later edit. Reports, previews and pictures use the folder's width unless
the chart has a saved width or you request a specific size.

## Keep what a person set

Once an agent has saved a chart in a folder, OpenStudio remembers which parts a person sets after that, whether in the editor or in the file itself. `read_chart` lists them with the times they were first seen. A part without a time was set in the same minute as the one before it:

```text
A person set: title (26 Dec, 14:05 UTC), legend. Ask before changing these.
```

If a change would alter one of those parts, nothing is saved. The refusal holds the whole list to send, so one more call is enough:

```text
A person set the title and the legend. Nothing was saved. If they asked for this, send the same call with accept: ["title","legend"].
```

Send `accept` to `change_chart` only when the author asked for the change:

```json
{"id":"budget","operations":[{"name":"document.rename","input":{"title":"Spending doubled"}}],"accept":["title"]}
```

The names are `title`, `subtitle`, `source`, `byline`, `notes`, `alt`, `type`, `columns`, `data`, `recipe`, `colors`, `highlight`, `axis:x`, `axis:y`, `legend`, `labels`, `size`, `motion`, `theme`, `map`, `table`, `sequence`, `publish`, `social`, `other`, and `note:<id>` for one note. Accepting `type` also accepts what a new type changes with it, such as the columns, axes and legend. Accepting `theme` also accepts its colors. A name the change doesn't touch is refused, so send only what the refusal listed.

`check_chart` and `render_chart` with `operations` say which parts a save would refuse and still show the preview. `replace_data` makes the same check, and its `accept` carries part names beside the [consequence codes](#replace-source-data).

A part stops being the person's once an agent changes it with leave, or once the person puts it back. A chart no agent has saved protects nothing. The record is kept in `.openstudio/person-parts/` and doesn't travel with a clone or another worktree. If it is damaged, `read_chart` says "OpenStudio can't tell what a person changed on this chart." and changes are allowed.

## Organize charts into projects

Projects group charts in the library without changing them. Filing a chart, moving it or deleting its project never edits the chart, its revision or its history, and editing a chart keeps it where it is filed. Call `list_projects` for names and IDs, then `move_charts` with chart IDs from `list_charts` and a project ID, or `null` to unfile them. A move reports each chart it could not move, such as one in the Trash, and moves the rest. Charts can't be moved into an archived project; unarchive it with `update_project` first.

To file a new chart as you make it, pass an existing project's exact name as `project` to `create_chart` or `duplicate_chart`. A name no project has, or an archived project, is refused before anything is saved. The server never makes a project from that name. If the project is archived or deleted while the chart is saving, the receipt says the chart was saved but not filed, with its ID, so you can file it with `move_charts`.

In accounts mode, only a project's creator or an admin can rename, archive or delete it. Deleting a project from an agent can't be undone from the agent; the author can make a new project and move the charts back.

## Bring an OpenData result into Studio

Pass a complete OpenData `query_sql` result directly as `columnar` to `create_chart` or `replace_data`. The data travels as column names and arrays in column order. Include `types` if available. Studio ignores transport metadata such as `resultRef` and `sources`, and the `sql` inside the result. Send the query as `origin` to keep it with the chart. Set the chart’s source credit separately.

```json
{
  "type": "table",
  "columnar": {
    "columns": ["state", "year", "median_income"],
    "types": ["VARCHAR", "INTEGER", "DOUBLE"],
    "rows": [["MD", 2019, 86738], ["UT", 2019, 75780]],
    "rowCount": 2,
    "truncated": false
  }
}
```

Studio reads DATE and TIMESTAMP columns as dates, including DuckDB's `2024-01-05 10:30:00` form. It accepts `row_count`, `warnings` and `execution_time_ms` as sent by OpenData.

On creation and replacement, a column of integers under a heading such as `year`, `fiscal_year` or `School Year` becomes a date column when every present value is from 1000 through 2999. This works even with `INTEGER` in `types`. A `year` column holding 1 through 12 stays numeric.

Studio refuses the whole result, and writes nothing, when it is truncated, has no rows or more than 20,000, when `rowCount` or `row_count` differs from the rows sent, when a row is not an array with one value per column, when a value is not text, a finite number, a boolean or null, when `types` does not name one type per column, or when a heading is blank, repeated or reserved. Each refusal says what to change in the query. Rename columns with `AS` and cast nested values to text.

Don't cut a large result with `LIMIT`, which drops whatever follows. Reduce it in the query: group by the categories the chart shows, or for a long time series bucket time per series (for example `date_trunc` by week or month) and keep each bucket's minimum and maximum beside its value so peaks survive. Tell the author how the rows were reduced.

Show the author the dataset, row count and a few rows. If `truncated` is absent, completeness is unknown. Ask the author to verify the selection. Pass `type: 'table'` to `create_chart` to inspect every column first. The whole MCP request must fit in 4 MiB, and the imported table in 5 MB. Narrow the query if necessary.

With the author's approval, use the returned ID and revision for this `change_chart` batch. Put the source text first so the link has a label. This example describes the [ACS income dataset](https://tryopendata.ai/datasets/census/median-household-income) and the observations selected for the chart.

```json
{
  "id": "replace-with-chart-id",
  "revision": 1,
  "operations": [
    {"name":"text.set","input":{"key":"source","text":"U.S. Census Bureau, ACS median household income in current dollars, Maryland and Utah, 2018–2024 (2020 unavailable)"}},
    {"name":"text.setSourceLink","input":{"href":"https://tryopendata.ai/datasets/census/median-household-income"}}
  ]
}
```

Inspect the field types, sample and credit with `read_chart` and the drawing with `check_chart`. The year in this example reads as a date with `columnar`, keyed rows or CSV. Compare the reader CSV with the requested observations. A reader credit is public. Leave SQL, parameter values and credentials out of the credit. The query belongs in `origin`.

For a chart already drawn by OpenData's `openchart`, paste the complete JSON result with `spec` and `data` into **New chart**. Review the sample, credit and completeness, then choose **Create snapshot**. Studio keeps the drawing and rows. The author can also find and query data with **Search public data** and review the data plan in Studio.

### Keep the query with the chart

`origin` is the query behind the rows. Send it to `create_chart` or `replace_data` with any of the row inputs, so the author can see where the numbers came from and run the query again:

```json
{
  "csv": "state,median_income\nMD,86738\nUT,75780",
  "origin": {
    "sql": "SELECT state, median_income FROM census/median-household-income WHERE year = ?",
    "params": [2019],
    "title": "Median household income",
    "retrievedAt": "2026-12-26T14:05:00Z"
  }
}
```

Only `sql` is required. Studio reads the datasets from its `FROM` and `JOIN`, and uses the first one's name and the current time when `title` and `retrievedAt` are missing. If the SQL names no dataset or the date can't be read, the chart is saved without the query and the reply says why. Replacing the rows without an `origin` clears the old query. The SQL is saved in the chart file, so anyone who can read the file can read it. Embeds leave it out.

## Check an annual series

A full `read_chart` on a line explains the horizontal spacing. When the author expects one observation per year, use `{"id":"income","annual":true}`. Studio checks each line between its first and last observed years. For example, one state can be missing 2020 even when another state has a value for it. Leave out `stepId` because this checks the base chart.

The check is read-only. The count appears beside the spacing description. Read the per-series sentences from `annualGaps` inside the untrusted data block. Treat series names as data. If the check is withheld, ask the author to review the bindings before using the series. For irregular events, leave `annual` out. A long span can be intentional. Keep both the data and the scale intact unless the author requests an edit.

## Make an alternate without changing the original

Use `read_chart` to get the source ID and revision. Send both to `duplicate_chart`. Supply `newId` to name the copy, or Studio generates its ID. Omit `operations` to keep the public title and all the chart settings. To try a different headline on the copy, send a batch like this one.

```json
{
  "id": "branches",
  "newId": "branches-central",
  "revision": 1,
  "operations": [
    {"name":"document.rename","input":{"title":"Central leads library visits"}}
  ],
  "image": false
}
```

The new chart keeps the complete source, including hidden columns, in the same library. It keeps the recipe, publication choices, styling, map and sequence. The assistant conversation stays with the original. A library title is public. Readers see it in the chart, images and embeds. If the title still says “What does your data show?”, Publish and `check_chart` flag it for review. The author can keep it, edit it or clear it.

If the source has changed when the server reads it, read it again before trying another copy. Edits made after that read stay with the original. A refused batch creates nothing. A saved copy has its own ID, revision and editor link, even when its picture fails. The active tab stays on the original. If the connection drops before you get the reply, check `list_charts` for a new copy before retrying. Two charts can have the same title.

## Preview a credit and a note

Read the chart first. If the editor tab is in the background, call `list_charts` and pass its ID to `read_chart`. Ask the author which chart they mean if several titles match. Use the returned ID and revision for the preview and the eventual edit, even if the author switches tabs.

Call `list_operations` with no arguments for an index of every operation by area. Then ask for the inputs you need by name, such as `{"names":["text.set"]}`, or for a whole area: `{"area":"text"}` covers a source credit and `{"area":"annotation"}` a note. Send `names` or `area`, not both.

Suppose a horizontal bar chart shows 8,700 visits to Central and 6,700 to Valley. Send this to `check_chart`, substituting the ID and revision from your read.

```json
{
  "id": "branches",
  "revision": 1,
  "operations": [
    {"name":"text.set","input":{"key":"source","text":"Library attendance records"}},
    {"name":"annotation.add","input":{"draft":{"kind":"text","x":"8700","y":"Central","text":"2,000 ahead of Valley"}}}
  ]
}
```

A text note uses both coordinates. Older calls can still supply `axis` as `"x"` or `"y"`. A reference line or range requires it. Check the preview, then send the same request to `change_chart` to save both edits together. If the revision changed, read the chart again before deciding whether the note still fits.

## Fill a chart that is waiting for data

Choosing a public dataset creates a draft. `list_charts` marks it as waiting for data. Older listings can lack the marker, so use `read_chart` to check the draft and get its ID and revision. The placeholder has no observations. Checks, renders and calculations pause until the first import.

If the author provides a table, call `replace_data` with the ID, revision and CSV. The first import takes every column. Omit mapping and column choices. The author can also finish setup in the Data step. The listing does not include their private search question.

## Replace source data

Send `replace_data` CSV with headings, a `rows` array or an OpenData `columnar` result. Without a mapping, matching headings update in place. A routine refresh still saves in one call. The receipt names ignored incoming fields and removed unused columns. To keep selected incoming fields in Data without adding them to the chart or publishing them, list them in `keepExtra`.

For a review without a save, use the ID and revision from `read_chart` and set `preview` to `true`. For example, this request previews renaming the 2024 series to 2025 and keeping a note in Data.

```json
{
  "id": "income",
  "revision": 4,
  "preview": true,
  "csv": "State,2025,Note\nMaryland,109500,Estimate\nUtah,99000,Final",
  "mapping": {"2024": "2025"},
  "renameMapped": ["2024"],
  "keepExtra": ["Note"]
}
```

Each mapping key names an existing source field or a missing recipe input. Its value names the incoming column. By default the chart keeps its old heading, so mapping 2025 to 2024 would display the new figures under 2024. Include the **existing** heading in `renameMapped` to change it throughout the chart. Check the title and other written text yourself.

Read the review for field choices, preparation, playback, map matches and what readers will receive. A preview returns `structuredContent` with `id`, `revision`, `lines` and `codes`. The same review accompanies a refused write that needs confirmation. If you decide to proceed, resend the reviewed rows and choices with that ID and revision, omit `preview`, and supply the full set of returned codes in `accept`. For the example above, if only the period changes, include `"accept":["rename-period:2024<-2025"]`. Omit `accept` when no codes are returned.

If the replacement also changes a part a person set, such as a value they corrected by hand, the review names it in `parts` and adds it to the fields to resend. For example, `"accept":["rename-period:2024<-2025","data"]` confirms both. Ask the author before accepting a part.

**Existing scripts** must now confirm changes to a period or unit, the loss of a field used elsewhere, or broken preparation or playback. A changed revision or mismatched code list stops the write. Read the chart again and review any differences. Confirmation covers the listed consequences only. The server does not store the proposed rows. Unknown mapping keys, row identifiers, duplicate mappings, missing plotted fields and nonnumeric data on a numeric axis still need correction.

## Author a timed sequence

Start with `read_chart` and `list_operations` with `{"area":"sequence"}`. A timed sequence needs one line chart panel without layers. Bind dates to the horizontal axis, numbers to the vertical axis and a series field to color. Check the available series and dates before choosing the target.

For an entrance effect on a Bar or another chart, use `layout.setMotion` with a choice such as `{"choice":"subtle"}`. Authors can choose **Visualize → Layout → Motion**. Keep a branch comparison as a Bar unless the author asks to change it.

If the chart has a sequence, preserve its IDs and use `sequence.edit` for timing. Replacing it with `sequence.set` needs `replace: true`. Use `sequence.remove` only to discard the whole sequence and its temporary notes.

For a new sequence, pass the [version 1 example](../plans/archive/29-timed-chart-sequences.md#the-proposed-spec) as `input.sequence` to `sequence.set`. Each step starts from the base chart. Repeat the filter and fitted Y domain when zooming to keep the same line isolated. An empty step spec restores the base. Times are absolute milliseconds from playback start.

In a full `read_chart` response, `inChart` means the column is present in prepared data. Use **Publication** to review the ordered fields and row count for the Publish CSV, embed and optional **Get the data** CSV. Only the author can change these settings. A configured download with no current columns gives readers no link. If a list says “incomplete”, check Publish before confirming the full set of fields. The summary omits protected names and limits each list to 20 names of up to 100 characters each.

For maps, the embed can carry separate point rows. A CSV can include unmatched places that have no symbol on the map. When a saved map needs bundled boundaries, `read_chart` reports the CSV policy and skips the embed check. Open **Publish** in the editor to check the embed with the boundaries loaded.

An unpinned check reads the latest saved draft. A revision by itself could match another tab’s chart, so always pair it with the ID. If the revision changed, call `read_chart` again and compare edits before proceeding. Both check and render previews identify the base revision.

Before switching type, preview `chartType.choose` through `check_chart` or `render_chart` with the chart ID, revision and proposed operations. Both previews name any notes, highlights or sorting the change would remove. Switching between Bar and Column keeps compatible edits on the same fields. If the result is right, send the same operations and revision to `change_chart`.

If `read_chart` says “Showing previous data”, the editor is displaying an older picture for reference. The saved revision is current, but its recipe cannot prepare the new rows. The response identifies the first broken recipe step, for example `Broken step: {"id":"west","kind":"filter"}`. It omits rows, values and filter conditions. If the filter is no longer needed, send `{"name":"recipe.removeStep","input":{"id":"west"}}` in `change_chart` with the chart ID and revision from that read. Calculations, sequence step details, checks and pictures are unavailable until the recipe runs. A saved edit still returns its revision. You can preview a repair with `check_chart` and `operations`, or send the replacement data again. For example, if the filter needs Region and the new heading is Area, pass `"mapping":{"Region":"Area"}` to `replace_data`. Check the new revision before reporting figures.

To move an existing Zoom to 7.5 seconds and keep the next start fixed, substitute the chart ID and revision you read and send this to `check_chart`.

```json
{
  "id": "rates",
  "revision": 12,
  "operations": [
    {"name": "sequence.edit", "input": {"stepId": "zoom", "atMs": 7500}}
  ]
}
```

Check the settled series, bounds and times at chart and phone sizes. Send the same request to `change_chart` to save. A stale revision means you must reread the chart and compare the user's intervening edits. The PNG shows the base chart. To verify a proposed picture before saving, send the same request to `render_chart` with `"stepId":"zoom","format":"svg","size":"phone"` added. Omit `operations` to see the saved view at the inspected revision. Open **Steps** in the editor to inspect motion.

If playback fails, `check_chart` identifies the confirmed failure and any other steps that may reference a missing series. A static image can still show the base chart when preparation is current. A step render remains unavailable until the whole story plays. Check each affected step and its notes. If the fixes need to land together, send the complete repaired sequence with `sequence.set` and `replace: true`, preserving the original IDs and times.

For a repair, read `{"id":"rates","stepId":"zoom"}` through `read_chart`. The result includes the saved step and its referenced temporary notes. Check `sequence.valid` separately from chart support. In `sequence.edit`, omit unchanged fields. A supplied `spec` replaces the target's framing. A supplied `annotations` list writes just those IDs. Copy a shared note to a new ID and update its reference when only this step should change.

| Intent | Input to `sequence.edit` |
| --- | --- |
| Duplicate a step and its preceding hold | `{"stepId":"zoom","duplicateAs":"detail"}` |
| Move it before another step | `{"stepId":"detail","before":"focus"}` |
| Move it to the end | `{"stepId":"detail","before":null}` |
| Delete it and keep later starts fixed | `{"stepId":"detail","delete":true}` |
| Insert a cut back to the base | `{"stepId":"overview","insert":true,"atMs":9000,"durationMs":0,"spec":{}}` |
| Edit the entrance | `{"stepId":"intro","style":"fade","durationMs":1000}` |

## Save derived data

Preview a transform with `compute_rows`, then save it with `change_chart`. For example, thin a line to 250 points per series:

```json
{"operations":[{"name":"recipe.derive","input":{"transform":{"downsample":{"points":250,"x":"Date","y":"Rate"}}}}]}
```

To group a date column by quarter and calculate the mean:

```json
{"operations":[{"name":"data.setSummary","input":{"groupby":["Date"],"field":"Rate","op":"mean","period":{"field":"Date","unit":"quarter"}}}]}
```

Hidden columns cannot be used in a derive step until shown. For example, the refusal says: "Salary is hidden. Show it before deriving from it."

Thinning and grouping also reduce the rows in CSV downloads, "Get the data" and embeds. Source rows remain intact.

## Adjust one social size

A chart can keep a few choices for one social size, such as Instagram portrait, without changing the shared chart. Only two kinds exist: a text note's offset and the legend's position. Every other edit, and every ordinary picture, embed and export, uses the shared chart.

`read_chart` lists the sizes this chart adjusts under "Social sizes with size-specific choices", each with its full definition and the fields it changes. It lists at most 8 sizes and 12 note offsets per size, and counts the rest. A saved legend position is marked `"legendStatus":"hidden globally"` while the shared chart hides its legend. Sizes that are not listed follow the shared chart.

Every call names its size. Nothing is taken from the open editor tab. `social.setNoteOffset` and `social.setLegendPosition` take the size's complete definition as `target`: copy it from `read_chart`, or from the built-in list in the `list_operations` schema with `{"area":"social"}`. A definition with changed pixels or recipe is refused. To move the note `peak` on Instagram portrait:

```json
{"operations":[{"name":"social.setNoteOffset","input":{"target":{"id":"builtin:instagram-portrait","name":"Instagram portrait","width":1080,"height":1350,"recipe":"instagram-portrait-v1"},"annotationId":"peak","dx":8,"dy":-16}}]}
```

`dx` and `dy` are logical pixels from where the chart would place the label, and `0, 0` pins it there. The write's label is "Move note on Instagram portrait". `social.reset` takes the size's ID and one field: `{"targetId":"builtin:instagram-portrait","field":"note","annotationId":"peak"}`, `"field":"legend"` or `"field":"all"`. Send the revision from `read_chart` with these calls like any other change. `duplicate_chart` copies the adjusted sizes, and calls sent with it change the copy only.

`render_chart` draws the shared chart. It cannot draw one social size yet, so a request with `socialSize` is refused rather than answered with a picture that lacks the size's choices. Check a size in the editor's Publish step.

## Make a map

A choropleth map colors regions by a value; a symbol map draws sized symbols on a base map. Both are chart types (`choropleth` and `symbolMap` in `list_chart_types`) and both need a `geography`, the boundary set the places match or the symbols sit on:

| `geography` | Draws | Matches places by |
| --- | --- | --- |
| `world-countries` | Countries (Natural Earth, with its de facto borders) | Name, ISO 3166 alpha-2, alpha-3 or numeric code, common aliases |
| `us-states` | States, DC and territories | Name, postal code, FIPS, AP abbreviation |
| `us-counties` | Counties | Five-digit FIPS in one column, or a county column and a state column |
| `europe-countries` | European countries | Name, ISO code, common aliases |

`create_chart` takes `type` and `geography` together with the data. A map type with no `geography` is refused with the list of ids, because a wrong guess would put a city map on the world. Add `value` to choose the column that colors the regions or sizes the symbols. The matcher picks the place column from the data, and for counties the County and State pair when the table has both. Read the geography line in `read_chart` to see what it picked, and change it with `map.setMatchColumns` (`{"columns":["County","State"]}`, or one column of FIPS codes). `list_operations` with `area` set to `map` gives every map operation and its input.

Rows are matched when the chart is prepared, so a data change or a new summary re-matches at once. The chart file stores the geography's id and the match settings, not the boundaries. `read_chart` shows `"features":"bundled: us-states"` for that reason. Pictures and reports draw the boundaries on a copy.

### The match line

Every write and `check_chart` reports how the places matched. A choropleth counts source rows before the recipe, distinct names after the recipe and regions with a usable value. The counts can differ even when every place matches. For example, two rows for Ohio match one name but leave the state uncolored.

```text
5 source rows. 2 of 4 names matched. 1 region with values.
2 not matched (“Texs” (maybe Texas (48)), “Atlantis”). Fix them with map.assignRegion, or leave them off with map.ignorePlace.
1 region with more than one row (Ohio: 2 rows). Give each region one value with a summary step (data.setSummary).
```

| Part | Meaning |
| --- | --- |
| `N of M names matched` | Distinct names that found exactly one region. M excludes places left off the map. |
| `N regions with values` | Regions with one matching row and a usable color value. Regions outside the dataset raise no warning. |
| `N not matched (...)` | Places no region answers to. The first 20 are named, each with the regions it likely meant as `name (id)` (“Texs” (maybe Texas (48))), then a count. |
| `N matching more than one region (...)` | Places that fit several regions, each with its candidate ids. A bare “Fairfax” is one, a county and a city. They are keyed to no region until you assign one. |
| `N left off the map` | Places an earlier `map.ignorePlace` removed. Shown only when there are some. |
| `N rows with no place` | Rows whose place cell is empty. Shown only when there are some. |
| `N regions with more than one row (...)` | Several rows point at one region, so it is drawn with a neutral fill. The first five are named with their row counts. |

The measured report for each size counts rows that have no key (`Map warning: 2 data row(s) have no map key`). It excludes rows left off the map on purpose. The match report names duplicate regions once across all sizes. If the place column is hidden, ask the author to review Match in the editor.

### Fix what did not match

Each fix is an operation sent through `change_chart`, and a batch lands as one undo step:

- `map.assignRegion` with `place` written exactly as the line shows it and `featureId`, the region's id or a name or code only that region has (`"Texas"`, `"TX"`, `"Washington County, OR"`). A name several regions share is refused with each candidate's id. The ids are the FIPS code for a state or county and the ISO numeric code for a country (Kosovo, Somaliland, Northern Cyprus, the Indian Ocean Territories and the Siachen Glacier have no numeric code and take Natural Earth's three-letter one: `KOS`, `SOL`, `CYN`, `IOA`, `KAS`). An assignment wins over automatic matching.
- `map.ignorePlace` with `places` and `ignored: true` leaves them off the map. `ignored: false` puts them back.
- `data.setSummary` gives a region one row when all the rows use the same spelling. Group by the place column, as in "Save derived data".
- `map.setGeography` moves the map to another set and clears the assignments and left-off places, because they named the old set's regions.

“Texas” and “TX” match the same state but form separate summary groups. Ask the author to open Visualize → Refine → Match → Several rows, choose Sum or Average, review the spelling changes and values, then Apply. If edits are unavailable, choose Review rows in Data. Check again after `replace_data`, since a refresh can bring the two spellings back.

A table whose shape cannot make a map, such as places across the column headers, is not fixed by an operation. The chart still saves; change the data with `replace_data`.

### Color

`map.setMeasure` picks the column that colors the regions, `map.setPalette` the palette, and `map.setColorScale` the scale: `{"mode":"continuous"}` or `{"mode":"stepped","method":"quantile","classes":4}` (also `equal`, and `custom` with `breaks`; 2 to 9 classes, or 2 to 8 breaks). The undo label says what was drawn, such as "Color the map in 4 steps with equal counts". A midpoint needs a diverging palette (`redBlue` or `brownTeal`) and a continuous or quantile scale.

### Symbol maps

A symbol map is placed one of two ways. `create_chart` takes the way the data suggests: columns named Latitude and Longitude (or Lat and Lon, Lng, Long) place symbols by coordinates, and a place column puts them at the center of the matched regions. `map.setSymbols` with `{"place":"coordinates"}` or `{"place":"regions"}` changes it, and the same call sets `sizeField`, `radius`, `color`, `opacity` and `shape`. The `geography` is still required with coordinates, since it is the base map.

Sizes are proportional by default: a sized map's size scale runs from 0 to the largest value among the symbols drawn, at radii 0 to 20 px, so twice the value draws twice the area. `radius` is `[smallest, largest]` in px, the smallest 0 to 59 and the largest 1 to 60 (“Set symbol radius to 3 to 20 px”); a smallest above 0 keeps small values visible and areas are no longer proportional. A size column with negative values runs from its smallest value (drawn at the smallest radius) to its largest. `{"radius":[-1,20]}` is refused with `The smallest radius must be below the largest. Both are 0 to 60 px.`

By coordinates, `latitude` and `longitude` name the number columns the symbols read. Naming one places the symbols by coordinates with it (“Read latitude from Y”, “Read longitude from X”), and naming both the other way round swaps them (“Swap latitude and longitude”). A table whose coordinate columns have other names, such as Y and X, gets them through `chartType.choose`: `{"type":"symbolMap","geography":"us-states","coordinates":{"latitude":"Y","longitude":"X"}}`. `create_chart` has no `coordinates` input, so leave out its `type` and send that call in `operations`.

Coordinates need no matching, so a map placed by coordinates has no match line. Moving it onto regions picks the place column from the table, and is refused when no column's places match half the rows, as with the City column of a coordinate map of two cities:

```text
No column’s places match half the rows. Choose the column that holds each row’s place.
```

Naming the column with `placeColumn` overrides that. Naming City anyway puts the symbols on regions, and the match line counts distinct places. Several symbols can share a region. Here neither city matches a state.

```text
Place symbols on regions
...
Map warning: 2 places match no region and are not drawn: Houston, Columbus.
Matched 0 of 2 places; 2 not matched (“Houston”, “Columbus”); 0 matching more than one region. Fix them with map.assignRegion, or leave them off with map.ignorePlace.
```

Name a column of regions with `placeColumn`, or put the symbols back with `{"place":"coordinates"}`.

### Readers

`map.setTooltip` lists the columns a reader sees on hover, in order; an empty list restores the default, `Region id` is refused, and a listed column is published with the data. `map.setKeys` shows or hides the size and color keys, and on a choropleth its undo label is “Show the legend” or “Hide the legend”. `map.setZoom` lets readers zoom and pan (“Let readers zoom the map”, “Stop readers zooming the map”). Symbols with no label column are named “Symbol 1 of 3” in pictures and tooltips, and a sized symbol map draws its size key at the bottom right unless the legend has been placed.

### Not offered to agents

Agents cannot upload boundaries. `map.uploadGeography` and `map.setRegionNames`, which store an uploaded GeoJSON or TopoJSON file in the chart, are not in `list_operations`, and a call to one is refused: “map.uploadGeography” is not an operation agents can use. list_operations lists them. A map an author made from an uploaded file can still be read and changed with every other map operation. If none of the four sets fits, ask the author to upload the file in the editor (Chart type, Choropleth map, then Upload boundaries). No tool lists a set's regions, so take a region from the match line's near matches and candidates, or name it. A region the set does not have is refused with an example: `US states has no region “Pennsylvana”. Use a region id or name from this geography, for example "Pennsylvania" or "42".`

### Worked example

Run against the in-process server with the real boundaries, `open: false` and `image: false`, and trimmed to the lines that matter. A table of states with one repeated, one misspelled and one that is not a state:

```json
{"csv":"State,Rate\nCalifornia,9.1\nOhio,7.3\nOhio,6.1\nTexs,12.5\nAtlantis,3","type":"choropleth","geography":"us-states","image":false,"open":false}
```

```text
Created Choropleth map "What does your data show?"
...
Chart: chart-1
Revision: 1
...
chart · Layout input 768 x 500 px (fixed). SVG 768 x 500 px. Browser PNG at 1x 768 x 500 px. MCP PNG 1536 x 1000 px.
Map: 51 regions
Map warning: 2 data row(s) have no map key.
...
5 source rows. 2 of 4 names matched. 1 region with values.
2 not matched (“Texs” (maybe Texas (48)), “Atlantis”). Fix them with map.assignRegion, or leave them off with map.ignorePlace.
1 region with more than one row (Ohio: 2 rows). Give each region one value with a summary step (data.setSummary).
```

The report suggests Texas, id 48, for “Texs”. One `change_chart` assigns the misspelling, leaves Atlantis off and gives Ohio one row. This example gives the two Ohio rates equal weight.

```json
{"id":"chart-1","image":false,"operations":[
  {"name":"map.assignRegion","input":{"place":"Texs","featureId":"48"}},
  {"name":"map.ignorePlace","input":{"places":["Atlantis"],"ignored":true}},
  {"name":"data.setSummary","input":{"groupby":["State"],"field":"Rate","op":"mean"}}]}
```

```text
Match “Texs” to Texas

Leave “Atlantis” off the map

Summarize: mean of Rate by State

Chart: chart-1
Revision: 2
...
5 source rows. 3 of 3 names matched. 3 regions with values.
1 left off the map.
```

The Atlantis row is left off on purpose, so it raises no warning and does not ship. Then a stepped scale:

```json
{"id":"chart-1","image":false,"operations":[{"name":"map.setColorScale","input":{"mode":"stepped","method":"quantile","classes":4}}]}
```

```text
Color the map in 4 steps with equal counts
...
Map showing 51 regions. 3 have quantitative data. Color ranges: Less than 7.90; 7.90 inclusive to 9.10 exclusive; 9.10 inclusive to 10.80 exclusive; 10.80 or greater.
```

`read_chart` now carries the geography line, after the rows and before the revision:

```text
Geography: us-states (bundled boundaries, not stored in the file). Match columns: State. Assigned by hand: “Texs” to 48. Left off the map: “Atlantis”.
```

## What the agent sees after a write

Each of `create_chart`, `duplicate_chart`, `change_chart` and `replace_data` answers with the change labels, a text report of what was drawn, and usually a PNG of the chart. The picture is left out when the agent passes `image: false`, when the chart can't be drawn, or when a map has more than 4,000 shapes or 4 MB of boundaries, which take the server too long to draw with every write (the report then ends with a sentence saying so; call `render_chart` to draw it). The change is saved either way. `render_chart` refuses a map past 10,000 shapes or 10 MB, the largest upload the editor accepts. The report is measured with the same fonts the picture uses, so its facts about wrapped titles and hidden labels match what's in the image. For the thinning example above, the write returns the label "Add the step “Derived: thinned to 250 points”" and the note "945 → 250 prepared rows". A trimmed example, with an illustrative chart id and colors:

```text
Set the title to “Revenue grew in every region”
Chart: 7f3c…
Revision: 4
Editor: http://127.0.0.1:6170/#/chart/7f3c…

chart · Layout input 768 x 480 px (fixed). SVG 768 x 515.2 px. Browser PNG at 1x 768 x 515 px. MCP PNG 1536 x 1030 px.
title: "Revenue grew in every region"; 1 line
Series "West" #2f6fdf: 12 marks; labels 1 drawn, 0 hidden
Series "East" #e0663a: 12 marks; labels 0 drawn, 1 hidden
Checks: none

phone · Layout input 320 x 511.9 px (automatic height). SVG 320 x 547.1 px. Browser PNG at 1x 320 x 547 px. MCP PNG 640 x 1094 px.
title: "Revenue grew in every region"; 2 lines
...
```

When rendering is available, the check draws an SVG at each size and calculates PNG dimensions from it. For a map over the automatic drawing limit, use `render_chart` on the same revision. For example, a CSS variable without a fallback can work on a page and fail in a standalone file.

Read the SVG line for the complete picture, including any space added for the title, notes and footer. The input is the layout budget. The chart-size line uses the saved dimensions. Without them it uses the folder width or 768 px, with a height of 480 px for charts and 500 px for maps. The editor’s Chart size follows its live preview width. Use a named width for comparisons. Phone, Tablet and Desktop let the content set the height unless you saved one. A table always follows its rows. To request a fixed frame for a chart, send `"size":{"width":320,"height":400}` to `render_chart`. Browser PNG dimensions at 1x drop fractional pixels. The MCP image uses up to 2x and caps the longest side at 1,568 px. If the renderer or fonts are unavailable, check the estimate or substitution notice before comparing with a browser download.

For example, send `{"id":"rates","revision":4,"stepId":"zoom"}` to `check_chart` for the two SVG sizes, then add `"format":"svg","size":"phone"` to the same request in `render_chart`. Omit the step ID for the base picture. The playback checks still validate every destination in their own viewports.

The report exists because a picture alone hides the things agents get wrong most: a label the engine dropped, a title that wraps on phones, two series colors too close to tell apart. The picture is there for what text can't describe, like balance and clutter. Pass `image: false` to a write to skip the picture when the agent is making many small changes.

A check that has a fix prints it as `Advice:` with the changes it would make. The agent applies them itself with `change_chart`; there is no tool that applies a fix directly.

## What you see in the editor

By default, `create_chart` opens the chart in your visible editor tab, and the tab follows later changes without a reload. Each agent write becomes an Undo step labelled with the change and the client, such as "Set the title to “Revenue grew in every region” (Claude Code)" or "3 changes (Claude Code)". When the tab catches up on several writes at once, they become one step, labelled with the client only when one client made all of them. On the Visualize step, the inspector section the change touched opens so you can see the setting it moved, unless you're typing in the inspector.

To check an edit after reopening the chart, choose **Last agent edit** from the chart title menu. The server remembers the revision and a short description of each change in the most recent agent batch. The client supplies its own name. A later manual edit leaves the summary available. Anyone with access to that chart can read it. It expires when the server restarts, the entry is evicted or the chart is deleted. Opening it makes no edits.

When the agent omits the ID, the server looks for a chart in a visible editor tab. With two tabs visible, that is the one you most recently brought to the front or switched to another chart. Hidden tabs don't count, and a tab that stops reporting (closed, crashed, or asleep) drops out after a minute.

If the agent changes the row or column while you’re typing in a cell, OpenStudio closes the cell and keeps your text in a warning. Copy the value, find the right observation in the updated table and enter it there. If you switch charts first, the library lists the unsaved text under the chart it came from. Copy it before you dismiss the warning, close the tab or refresh the page. The text is held only in this tab.

If an agent saves while your tab has unsaved edits, OpenStudio keeps your work in the tab. The next save shows the revision that conflicts with your edits. **Load the newer version** discards your unsaved edits. **Keep this tab's version** replaces the entire chart at the revision shown, including changes to other fields. If someone saves again before you confirm, check the new revision before choosing again.

If your save lands first, an agent working without a pinned revision can retry once on top of your changes. A second collision asks the agent to read the chart again.

## Limits

**Arrange panels** moves the inspector or assistant in this browser. To switch themes, open **Visualize**, choose the **Layout** tab in the inspector and select a theme such as **Broadsheet**. The agent can read back the saved theme name and ID. If OpenStudio cannot identify the theme, the result says it has a saved snapshot. MCP cannot apply a theme or read the theme library or uploaded font files. When a picture uses a substitute font, the report names it.

For a wide CSV, check the “Showing” line from `create_chart` for the selected measure and other available numeric columns, and pass `value` to plot a different one. Automatic selection favors measures over likely identifiers such as a route number. Bar takes one value. To compare two years in separate columns, pass `create_chart` a `type` and `assignment`, or preview `chartType.choose` on an existing chart, with `{"type":"grouped-bar","assignment":{"labels":["State"],"values":["2023","2024"]}}`. For one observation per row, use `{"type":"grouped-bar","assignment":{"labels":["State"],"values":["Income"],"groupBy":["Period"]}}` with a text Period column.

PNG pictures have a long edge of at most 1,568 px, whatever size is asked for, because that's the largest image Claude reads without downscaling. Ask for SVG when the agent needs exact geometry.

## When something goes wrong

| What you see | Why, and what to do |
| --- | --- |
| "No visible editor tab. Bring the chart forward or use list_charts and supply its ID." | Bring the intended chart forward or pass its ID. After `create_chart`, the chart is already saved. Use the Editor link in the receipt to open it. |
| "The US states boundaries could not be loaded on the server. Retry the call; the chart was not changed." | A map's boundary set did not load on the server, so the call did nothing. Call it again. |
| "The chart was saved, but the US states boundaries could not be loaded on the server to report on it or draw it. Call check_chart to try again." | The write landed and only its report or picture is missing. Call `check_chart`. |
| "A person set the title. Nothing was saved. …" | The change would undo a person's work. Ask the author, then send the same call with the `accept` list from the refusal. |
| 403 on `/mcp` | Token mode is enabled and the client sent no bearer token, or the wrong one. Re-add the server with the printed command. |
| 404 on `/mcp` in Docker | The container started without a public URL, `OPENSTUDIO_TOKEN` or `--token`. |
| "OpenStudio could not finish that. The server log has the details." | An unexpected failure. Look in `.openstudio/logs/errors.log` in the chart folder. |

Every tool call writes one line to `.openstudio/logs/mcp.log` with the tool, client, chart, revisions, outcome and timing, and the names of any parts a person set that the call was refused over or accepted. Arguments aren't logged unless the server starts with `--log-mcp-args`, which keeps up to 4 KB of them per call. Developing or debugging the endpoint itself is covered in [MCP development](../apps/api/docs/mcp.md).

## Next

- [Security model](https://studio.steamfield.io/docs/local-mode/security-model/)
- [Troubleshooting](https://studio.steamfield.io/docs/configuration/troubleshooting/)

### Table totals and static images

Use `read_chart` to check the field keys and the zero-based positions in the table's columns. To sum only Trips, send `{"name":"table.setTotalRow","input":{"show":true,"columns":[{"ref":"column:Trips","columnIndex":2}]}}` in the operations list. The index is optional for a field shown once. Use `{"show":false}` to turn totals off. Omitting `columns` keeps the existing choice. Older tables can sum every eligible number, including route IDs and rates.

The interactive total includes every matching row, even across pages. The static picture includes all prepared rows in the saved sort and ignores search. Check the rendering response for columns and sums omitted at Phone width. A refusal to draw an oversized picture after a write leaves the reported revision saved.
