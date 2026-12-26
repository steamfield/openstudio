# 34. Charts that live in a site's repository

> **Status:** Draft, 25 December 2026. Reviewed once with the Labs plan, which records the findings
> **Author:** Riley Hilliard
> **Depends on:** 16 (local mode and MCP, shipped), 10 (themes, shipped), 11 (embed document, shipped)
> **Size:** M, in two phases
> **First user:** OpenData Labs. Its half, the workflows and the evidence are in `plans/2026-12-25-studio-charts-in-labs.md` in the opendata repository.

## TL;DR

Someone whose site is built from a repository keeps an OpenStudio folder in it. An agent or a person makes charts there, and the site draws them from the files with its own OpenChart. Local mode does most of this already. This plan adds what an agent needs to do it without friction, and a supported way for a site to read a chart file.

## Problem

A developer or agent writing in MDX has two ways to use an OpenStudio chart today: download an embed folder, or publish to a server. Both make a copy that goes stale at the next edit. The chart file is already in their repo, but nothing outside OpenStudio is meant to read it.

## Experience

```sh
openstudio local site/charts      # a person
openstudio mcp site/charts        # an agent, over stdio
```

```ts
import { readChart } from '@opendata-ai/openstudio-reader';
const { spec, alt, origin } = readChart(await readFile('site/charts/charts/budget--by-year.studio.json', 'utf8'));
```

## Phase 1

### Choose a chart's id

`create_chart` and `duplicate_chart` take an optional `id`, matching `CHART_ID_PATTERN`. An id in use, including one in the Trash, is refused: "The chart budget--by-year exists. Read it and use change_chart, or choose another id." Without `id`, nothing changes. `list_charts` matches `query` against ids as well as titles.

The archived RFC turned down ids made from titles, because titles start generic and change. This is different: the caller picks the id and it never changes.

### Create from a spec

`create_chart` takes `spec`, an OpenChart spec with its rows, as a fourth choice beside `csv`, `rows` and `columnar`. The `csv` input already accepts one by accident, through `newChartFromText`. It goes through `linkedChart`'s checks, so a layered or unsupported graphic gets the sentence a link gets. A spec without a theme takes the folder's.

### Read integer years as years

A `columnar` column typed INTEGER whose values are all plausible years is refused for a column chart and suggested as a scatter plot. Both were seen on 25 December with `[2020, 2021, 2022]`. Give such a column the reading pasted data gets. The link-friction plan's lane a does this for linked tables, so use its function once it lands. `docs/agents.md` promises today that integer years stay numbers, and changes with it.

### Folder settings

An optional `openstudio.json` at the folder root, committed with the charts:

```json
{ "theme": "themes/labs.theme.json", "width": 720, "height": 500 }
```

- `theme` is an existing `.theme.json` export. It is the default for charts created in this folder, by the editor and by MCP, and appears in the theme list as "from this folder". Local mode keeps themes in the browser today, so neither an agent nor a second browser can use a custom one.
- `width` is where the canvas and the agent's report and pictures start, in place of 768. The phone check stays.
- `height` is set on charts created in the folder.
- New charts in the folder follow the reader's dark mode setting, since a site usually has both.
- A file that can't be read is reported at start and in the library, and defaults apply. Unknown keys are ignored.

An agent still can't switch an existing chart's theme.

### A reader for sites

A new package, `packages/reader`, published as `@opendata-ai/openstudio-reader`. One function over `parseProject` and `embedDocument`:

```ts
readChart(text: string): {
  spec: ChartSpec | TableSpec | GeoMapSpec;  // published rows and columns only
  alt: string;
  theme?: { id: string; name: string };
  origin?: DataOrigin;
  sequence?: SequenceSpec;
}
```

- Runs in Node, Bun and Workers, with no DOM. It is for build time. A trial bundle was 0.95 MB.
- Throws the existing typed refusals with their messages: damaged, newer format, a published column list the chart outgrew, a map whose boundaries aren't in the file.
- Exports the OpenChart version it was built with, so a site can check it draws with the same one.
- Per-size social edits are ignored.
- `origin` includes the SQL, which embeds never carry. The docs say so, because a site that prints it makes it public.

A chart with a broken recipe is refused by `embedDocument`, so a site never shows stale rows.

### `openstudio mcp <folder>`

A stdio MCP server that forwards to the folder's local server, starting it when none is running.

- The server writes its address to `.openstudio/server.json` when it starts, beside the lock that already names its process. A second command for the folder joins it and never starts another.
- When it starts one, it uses 6170 or the next free port, and the server runs on its own so the editor outlives the agent's session. A server started this way stops after 30 minutes with no open tab and no call.
- `openstudio local <folder> --ensure --json` is the same start-or-join for scripts, printing the address. A site's dev server uses it for an edit link.

Local mode's HTTP endpoint stays as it is. This exists because one fixed address can't serve two checkouts, and a write that reaches the wrong one looks like it worked.

### `dataFile`

Over stdio, `create_chart` and `replace_data` take `dataFile`, an absolute path to a CSV or an OpenData result. The result can be the API's response as it came, or that response under `body` with its `sql` beside it, which is how Labs' `article-query.mjs` saves one. The command reads it, with the agent's own access, and forwards the contents. The server never opens a path it was sent.

The columnar input refuses any key it doesn't know, and OpenData's REST response has `execution_time_ms` where the list has only `executionTimeMs`. Accept both, and use a real saved response as the fixture.

Rows then don't pass through the model, which costs less and can't be mistyped. HTTP clients don't see the option.

### Install it

Everything above assumes an `openstudio` command. The docs only describe running from a clone. `apps/api` already builds a standalone binary, so phase 1 needs a script that builds and links it on a developer's machine. Publishing it can wait for the first release.

### Say where the file is

In a folder, replies that write a chart include the chart file's full path.

## Phase 2

### Save the query with the chart

`create_chart` and `replace_data` take `origin`: SQL, and optionally a title, parameters and the time it ran. Given a `dataFile` that has its SQL, the command fills it in. OpenStudio completes the rest of what `dataOrigin` requires: `kind`, the datasets read from the SQL, the chart's title when none is given, the current time when none is given, and the first dataset's page as `url`. `data.importOpenData` already writes this field from the editor's search, and it shows in the Data step. `replace_data` without it clears the old one, as `data.replaceData` does now. Check what editing cells by hand does to it: a chart whose rows were edited shouldn't still claim to be the query's result. The SQL stays out of embeds and the default log.

## Not in this plan

- Layered charts, and boundaries in the reader. Labs decides after two articles.
- Publishing, tokens and the public API ([16](16-api-and-automation.md)).
- Writing site code. OpenStudio doesn't know how a site embeds a chart.
- Subfolders per article. Ids carry the grouping. Projects can't: their list is in `.openstudio/`, which git ignores.

## Done when

- An agent with only a folder path makes a chart with a chosen id from a data file, over stdio, with no server running beforehand.
- Two checkouts with an agent each write only to their own folders.
- A chart made in a folder with a theme uses it, from the editor and from MCP, in a browser that has never seen it.
- `readChart` gives the same spec as the embed for every sample, and refuses what the embed refuses.
- An edit in the editor and a `readChart` of the file agree within a second.

## Order

The reader comes first, because Labs uses it to test whether the two can be made to look the same before anything else is built. The rest of phase 1 is independent, except that `dataFile` needs `openstudio mcp`. The folder's theme is the riskiest change here, because the editor's default theme is per browser today. `deliver/link-friction` is changing `packages/core/src/chart-link/` now, so start integer years and `spec` after it merges.
