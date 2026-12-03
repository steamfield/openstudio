# 25. Derived data: reshape rows for the chart without touching the source

> **Status:** REVIEWED (2026-12-03, devil's-advocate on the technical RFC). Awaiting sign-off on the RFC's open decisions
> **Author:** Riley Hilliard
> **Date:** 2026-12-03
> **Phase:** 2 (a desk can run on it)
> **Depends on:** 04 (the recipe), 19 (the assistant), 20 (operations), 21 (OpenChart engine work)
> **Technical RFC:** [technical/25-derived-data.md](technical/25-derived-data.md)
> **Execution plan:** not written
> **Design boards:** none yet; phase 4 of the RFC needs `DataDerive` before it starts

## TL;DR

Authors and agents need to turn the rows they imported into the rows a chart should draw: monthly data shown by quarter, a 5,000-point series thinned to a few hundred, a 12-month rolling average, a ratio column. Today none of that can be kept. The assistant can compute it with `compute_rows` but cannot save it, and the editor has no control for it. This plan adds two things to the recipe: a time period on the summary step ("mean of Rate by quarter"), and "derive" steps, each a single row-preserving OpenChart transform (calculated column, running total, rolling average, thinning) at the end of the recipe. Both show in the Data step's recipe list and can be removed or undone. The source rows never change.

## The problem

Two requests from the same session on 2026-12-03 show the gap. "Reduce the data resolution. We only need about 250 points" got "I don't have a tool to downsample". "Make the line bend between points" worked, but the chart still drew 945 monthly points from 1948. Newsroom series are routinely too fine for the chart they feed: daily prices for a ten-year line, monthly rates for a seventy-year one, hourly readings for a week. The author's fix today is to leave OpenStudio, reshape in a spreadsheet, and import again, which loses the link to the source and has to be repeated when the data updates (RFC 14).

## Who needs it

The author who imports a CSV or OpenData result and wants a coarser or smoother view of it. The in-app assistant and outside agents over MCP, which already reason about the data with `compute_rows` and need a way to keep a result. RFC 14's live data, which replays the recipe on new rows and so needs every reshaping step to be part of it.

## What changes for the author

| Job | Today | After |
| --- | --- | --- |
| Show monthly data by quarter or year | Re-import | "Summarized: mean of Rate by Date (quarter)" |
| Thin a long series to N points | Not possible | "Derived: thinned to 250 points per Company", keeping peaks |
| Rolling average | Not possible | "Derived: 12-row rolling mean of Rate" |
| Ratio or difference column | Not possible (RFC 04 formula column deferred) | "Derived: Margin = Revenue − Cost" |
| Undo any of it | n/a | Remove the step; source rows unchanged |

## Scope

Must: the four jobs above through the assistant and MCP, all four at the end of RFC phase 3; each kept as a removable, labelled recipe step; deterministic on the same rows (RFC 14); refusals that say what to fix; dates grouped the same in every timezone.

Side effects the author should know: thinning and grouping also shrink what ships (CSV download, "Get the data", embeds), since those follow the prepared rows; "Restore all source rows" in the Data step removes derive steps along with the other Data steps; a rolling window counts rows, so a 12-row mean over monthly data with gaps is not a 12-month mean.

Should: Data step controls for the same four jobs (RFC phase 4, after boards).

Won't: joins, cleaning (dedup, text normalization, splitting columns), free-form expressions, a query engine in the editor. The "Data Studio" decision in `plans/README.md` ("Not planned") stands: OpenStudio never bundles DuckDB. Raising the 20,000-row import ceiling is out of scope.

This plan changes one recorded decision: `plans/README.md` "What OpenStudio does with data" limits the Data step to "light non-destructive shaping (filter, summarize, read as, hide)". Derive steps extend that to grouping by period, thinning, rolling windows and calculated columns, still non-destructive and still with no cleaning, joining or pipeline features. RFC 25's open decision 1 records it for sign-off.

## Success

The two 2026-12-03 requests succeed on the default model in the evaluation runner, and four new evaluation cases (quarterly mean, thin to N points, rolling mean, ratio column) pass at the rate the other cases do. A 20,000-row project with a summary period and four derive steps prepares in under 100 ms on an m4-class laptop, measured by the RFC's performance script.
