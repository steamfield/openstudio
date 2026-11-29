# 09. Tables

> **Status:** PLANNED (2026-11-28): execution plan `plans/sprint-tables.md`, critiqued; not started. Its open decisions wait for the user
> **Technical RFC:** none; the technical design is in the execution plan
> **Execution plan:** [sprint-tables.md](sprint-tables.md) (critiqued, not started)
> **Author:** Riley Hilliard
> **Date:** 2026-11-27
> **Phase:** 1 (core editor, no server)
> **Depends on:** 01, 02, 21 (table image export)
> **Size:** S
> **Design boards:** on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), each at `project/<Name>.dc.html` (local mirror `plans/design/mocks/<Name>.dc.html`): `TableColumn` (Refine, table column selected from its header); `TableShowAs` (Table column, Show as open); `TableList` (Refine, table settings and the column list).

## TL;DR

Tables are the closest OpenStudio is to parity today. Finish the job: expose the cell types OpenChart already renders (sparklines, images, flags), move column settings onto the column itself, and give tables an image export. This is the smallest RFC in the plan.

## Problem

### Who

An author publishing a ranking, a results table or a reference list, often with a small visual in each row.

### What

Authors can build a competent table but cannot reach several features they have in Datawrapper, and they configure columns in a side-panel list far from the column they are changing. A table also cannot be exported as an image, which blocks sharing it on social platforms or in a slide.

### Evidence

- Present today: column order, headings, formats, phone priority, inline bars, heatmaps, change chips, search, pagination, three phone layouts (`src/TableMapControls.tsx:8-170`, `docs/authoring.md`).
- OpenChart's column config also supports `sparkline`, `image`, `flag`, `categoryColors`, `total`, `align` and `width`. None have controls.
- `docs/authoring.md`: "Tables export CSV, not images." The export menu drops SVG and PNG for tables (`src/Workbench.tsx:411-417`).
- Datawrapper's tables page lists search, sort, pagination, sticky first column, mobile fallback, heatmap cells, sparklines, bar and column mini-charts, images, flags and conditional formatting.

### Why now

It is cheap, and tables are one of three pillars authors compare against Datawrapper.

## Solution

### Jobs to be done

When my story is a list of things with numbers, I want a table that readers can scan and search, with a visual cue in the columns that matter, so the pattern is visible without reading every cell.

- **Functional:** Choose columns, set how each displays, publish.
- **Emotional:** It looks edited, not dumped.

### Core experience

In Refine, a table shows its columns as a reorderable list. Selecting a column, either in the list or by clicking its header on the canvas, opens that column's settings: heading, alignment, width, number or date format, phone priority, and "Show as" with the options Text, Bar, Heatmap, Change, Sparkline, Image, Flag and Colored category. Options that the column's data cannot support are disabled with the reason ("Sparkline needs a column of number lists").

Table-wide settings sit above the list: search, rows per page, default sort, sticky first column, a totals row, and phone layout.

A table can be exported as PNG from Publish, at the current canvas width, showing the first page. This depends on table image export landing in OpenChart (RFC 21); until then Publish offers CSV and the embed for tables.

#### Entry point

The Table tile in the chart gallery. Any dataset can be shown as a table, so the tile is always available.

#### Happy path

1. The author picks Table in the gallery. All columns appear.
2. They click the `Change` header on the canvas and set Show as to Change. Cells gain up and down markers.
3. They set `Revenue` to Bar and drag it to second position.
4. They set the default sort to Revenue, descending, and export a PNG.

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| "Show as" does not fit the data | The option is disabled with the reason | Pick another, or fix the column type in Data |
| Image URLs fail to load | A broken-image placeholder in the cell and a check in Publish | Fix the URLs |
| The table is wider than the phone preview | The phone layout setting is highlighted with a suggestion to use priority columns | Change the layout or priorities |

### What this is not

- Not a spreadsheet. Readers sort and search; they do not edit.
- Not merged cells, nested headers or pivot tables.
- Not conditional formatting rules beyond heatmap and colored categories.

## Research

### Competitive patterns

| Product | Approach | Strength | Weakness |
| --- | --- | --- | --- |
| Datawrapper | Select a column in the editor, then set its options; heatmaps, sparklines, bars, images, flags; sticky column; mobile fallback | Column-first editing matches how people think about tables | Sparklines need columns selected in a particular way that confuses new users |
| Flourish | A Table template with column types set in settings | Adequate | Less polished than its charts |
| Notion, Airtable | Click a column header for its menu | The familiar model for column settings | Not publishing tools |

### User expectations

Authors expect to act on a column by clicking it. Bring settings to the column, as every modern table tool does.

## Scope

### Must have (v1)

- [ ] Column list with drag reorder and show or hide
- [ ] Column settings opened from the list or from the header on the canvas
- [ ] "Show as": text, bar, heatmap, change, sparkline, image, flag, colored category
- [ ] Alignment, width, format, heading, phone priority per column
- [ ] Default sort, sticky first column, totals row
- [ ] PNG export of the visible table

### Should have

- [ ] Links and bold in text cells
- [ ] Row highlight for chosen rows
- [ ] Build a sparkline from several numeric columns, so authors do not need a list-valued column

### Won't have (this version)

- [ ] SVG and PDF export for tables. Tables render as HTML; PNG covers the image case.
- [ ] Column groups with spanning headers. Rare in published tables; revisit on request.

## Success criteria

| Metric | Target | Measurement |
| --- | --- | --- |
| Feature parity | Every table feature on Datawrapper's tables page except conditional formatting has a control | Checklist |
| Column editing | 5 of 5 test users turn a numeric column into bars by clicking its header | Moderated test |
| Image export | A table exports to PNG at phone and article widths with fonts intact | e2e test comparing dimensions and a non-blank render |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
| --- | --- | --- |
| OpenChart's table can be rendered to an image without a new dependency | Low | Check whether `renderStaticSVG` covers `TableSpec`; if not, decide between an upstream change and a DOM-to-image library |
| Sticky first column and totals are supported by the renderer | Medium | Verify against the 9.2.2 `TableSpec` type during implementation |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Clicking headers on the canvas conflicts with reader sorting | Medium | Low | In the editor, a header click selects the column and a second control in the header sorts |
| Sparklines need reshaped data | Medium | Medium | The Should item builds them from chosen columns via a recipe step (RFC 04) |

## Open questions

- [x] Decided 2026-11-29: the PNG shows the reader's first view; "all rows" can follow as one Publish control (`sprint-tables.md`, open decision 1). Is a PNG of only the first page acceptable, or should export offer "all rows" as a tall image?

## Handoff

### For technical planning

**Problem:** several table features have no controls, column settings are far from the column, no image export.
**Goal:** column-first table editing with every supported cell type and a PNG export.
**Scope:** the Must have list above; the Won't have list is the boundary.
**Success criteria:** feature parity, column editing, image export (targets in the table above).

Where to start:

1. Rework `TableControls` (`src/TableMapControls.tsx:8-170`) into a column list plus a column settings panel. The existing per-column handlers carry over.
2. Add the missing "Show as" options by writing the `sparkline`, `image`, `flag` and `categoryColors` fields on the column config.
3. Wire header clicks on the canvas to column selection through `createTable`'s mount options (`src/Preview.tsx:125-129` shows where the table is mounted).
4. Investigate table image export first, since its answer may be an OpenChart change. Then remove the table special case in `download()` at `src/Workbench.tsx:290`.

Technical constraints: Table settings stay within OpenChart's table column configuration.

Dependencies: possibly one image rendering library, pending the investigation.

### For design (ce:design)

Experience qualities: obvious, fast.
Reference products: Datawrapper tables, Airtable's column menu.
Key interactions: header click to select, the "Show as" picker with a preview of each option.
