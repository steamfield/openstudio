# 27 Phases 5 to 7: product docs

> **Status:** Built 6–7 December 2026. See the [data](../archive/sprint-docs-setup-and-data/README.md) and [chart, style and sharing](../archive/sprint-docs-chart-style-share/README.md) sprints.
> **Product plan:** [README.md](README.md). **Platform:** [03-docs-platform.md](03-docs-platform.md). **Walkthroughs:** [walkthrough-catalog.md](walkthrough-catalog.md). **Writing:** [writing-guide.md](writing-guide.md). **URLs:** [content-inventory.md](content-inventory.md). **Experience:** [experience.md](experience.md).

These are the "Use OpenStudio" pages, written in ce:writer's Educator voice for a reporter who makes a chart a few times a week and doesn't write code. Every page has a walkthrough or a capture sequence. Data comes first because it's the first thing a new author does and the place they get stuck.

## Page shape

From [experience.md](experience.md):

1. **Title as a task**, then a lede saying what the reader will have.
2. **The walkthrough or captures.**
3. **The why, and the edge cases** as a symptom, cause, fix table.
4. **Next.**
5. **Last updated.**

Pages are classified by Diátaxis ([discovery.md](discovery.md)). There is one tutorial (W1). The rest are how-tos, plus three explanation pages.

## Walkthrough or captures

Each page is decided here, before it's built. Captures come from the real editor (`e2e/support/docs-captures.ts`, phase 3). Use them when a lookalike would have to reimplement behavior the reader learns from:

- keyboard editing in the virtualized grid
- the theme editor's live preview
- color pickers
- dialogs with many fields

A page whose lookalike grows past size M switches to captures.

### Phase 5

| Page | Kind | Walkthrough | New `editor-look/` pieces (size) | New player steps |
| --- | --- | --- | --- | --- |
| What OpenStudio is | Explanation | none; one still of a finished chart | none | none |
| Make your first chart | Tutorial | W1 (built in phase 3) | `ExportPanel` (S) | none |
| Where your charts are saved | Explanation | Captures (phase 3 built them) | none | none |
| Paste a table | How-to | W2 | `ImportDialog` lookalike: textarea, Import action select, column matching (M) | none |
| Upload a file | How-to | W3 | `Dropzone`, `SheetPicker` (S) | none |
| Find public data | How-to | W4, plus a transcript for chapters 5 and 6 | `SearchPanel` and `DatasetDetail` (M), from the landing's `SearchPanel.tsx` | none |
| Check how columns were read | How-to | W5 | `ColumnHeader` with type icon and hover card, `ColumnNotice` (M) | `hover` |
| Fix cells and columns | How-to | Captures | none | none |
| Shape your data | How-to | W6 (filter) and W6b (transcript: summarize by period, calculated column) | `FilterDialog`, `RecipeList` (M) | none |
| Prepare your data before importing | Explanation | One before-and-after table, no demo | none | none |

### Phase 6

| Page | Kind | Walkthrough | New `editor-look/` pieces (size) | New player steps |
| --- | --- | --- | --- | --- |
| Choose a chart type | How-to | W7 | `TypeGrid` of static thumbnails, `SuggestionRow` (M) | `scrollWithin` |
| Highlight and color | How-to | W8 (lines), captures (bars) | `SegmentedRow` variant, `SelectRow` (S) | none |
| Axes, labels and sorting | How-to | W9 | `SelectRow`, `SwitchRow` (S) | none |
| Add notes and text | How-to | W10, reusing the annotate island | `ToolButtons` lookalike (S) | none |
| Tables | How-to | W11, reusing the tables island | `ShowAsRow` (S) | none |
| Use a theme | How-to | W12 | `ThemeList` (S) | none |
| Make your house theme | How-to | Captures | none | none |
| Export an image | How-to | W13, reusing the publish island's controls | `ExportPanel` (from phase 5) | none |
| Embed it on your site | How-to | W14, plus captures of the zip | `EmbedPanel` (S) | none |

### Phase 7

| Page | Kind | Walkthrough | Notes |
| --- | --- | --- | --- |
| Ask the assistant | How-to | W15 (transcript on the agents engine), plus setup captures | Connecting a provider is captures; nothing is sent from the docs page |
| What is sent where | Explanation | One diagram (an SVG drawn for the page, not a chart) | From `editor/assistant.mdx` and RFC 19's data rules |

Sizes: S is under about 80 lines, M under about 200.

## Page outlines

Every page follows the shape above. These outlines fix the "why" and edge-case content, which is where pages go thin.

### Make your first chart (tutorial)

- Lede: "You'll make a line chart of park visits from a pasted table, give it a title, highlight one park, and save it as a PNG."
- W1.
- What happened: the editor read your columns, picked a chart, and every change became a step you can undo.
- Next: Paste a table; Choose a chart type.

### Paste a table

- W2.
- What a paste turns into: one row per line, the first row as headings (with the **First row is header** switch to change it).
- **Start a new chart** vs **Replace data · keep this design**.
- Edge cases:

  | Symptom | Cause | Fix |
  | --- | --- | --- |
  | `Give every column a unique, nonempty heading.` | Repeated or empty headings | Rename the headings in your spreadsheet before pasting |
  | `Row N has X values and the header has Y columns.` | A cell holds a separator, or a row is short | Fix that row in your spreadsheet |
  | `Studio accepts up to 20,000 rows.` | Too many rows | Trim the table first (see Prepare your data) |

### Upload a file

- W3.
- Formats: CSV, TSV, XLSX, JSON. Limits: 5 MB and 20,000 rows for data, 20 MB for a project.
- Workbooks with several sheets.
- Edge cases: the exact messages from `packages/core/src/import/limits.ts`, `packages/core/src/import/table.ts` and `apps/web/src/charts/xlsx.ts`, listed in [walkthrough-catalog.md](walkthrough-catalog.md) W3.

### Find public data

- W4.
- What OpenData is, in one clause.
- What is sent: your search text only, until you send a request to the assistant.
- Free searches per hour, and the account.
- Datasets over 20,000 rows: the assistant's data plan trims them.
- Needs the assistant connected: link to Ask the assistant.

### Check how columns were read

- W5.
- The three readings (text, number, date) and why a chart needs numbers or dates for values.
- Mixed values.
- Dates that could be read two ways: **Day first** and **Month first**.
- Formats.

### Fix cells and columns

- Captures.
- Editing a cell: double-click or Enter, then Enter to commit, Escape to cancel.
- Clearing a range.
- Row menu.
- Column menu: **Rename**, **Hide**, **Delete**, sort.
- Undo labels for each.

### Shape your data

- W6, then W6b.
- The recipe: steps that change what the chart sees without changing your rows.
- Filter rows: comparisons, and matching all or any conditions.
- Summaries: the Data step's **Summary** select covers sum, mean, minimum, maximum and count by groups. Summaries by month or year, running totals and calculated columns are done today through the assistant or an agent (`recipe.derive`, `data.setSummary` with a period). The page says so plainly.
- Removing a step.

### Prepare your data before importing (the owed best-practices page)

- One row per observation, with a before-and-after table.
- Trim to what the chart needs.
- Clean and join before importing: OpenStudio reads your data, fixes the odd cell, and applies light shaping, but it doesn't clean or join.
- The 20,000-row ceiling and why it exists.
- OpenRefine for cleanup.

When it lands, `plans/README.md` Decisions ("What OpenStudio does with data") points here.

### Choose a chart type

- W7.
- **What do you want to show?**; suggestions; why a type is grayed out (its reason is in the tile's description).
- Columns roles.
- Notes removed on switching, and Undo.

### Highlight and color

- W8, and captures for bars.
- Highlight vs color by series vs color by value.
- Palettes.
- The "Colors repeat after 12" note.
- Contrast warnings.

### Axes, labels and sorting

- W9.
- Zero baseline: when to include zero.
- Ticks, grid, formats, prefixes.
- Data labels.
- Sorting, including **By hand**.
- **Swap axes**.

### Add notes and text

- W10.
- Title, **Description**, **Notes**, **Source name**, **Source link**, **Byline**, **Alt text** (written for screen readers).
- Text, range and line notes.
- **On phones**.
- Tooltips.

### Tables

- W11.
- **Show as** options and when each is disabled.
- Search, rows per page, phone layout, sticky first column, totals.

### Use a theme

- W12.
- Built-in themes.
- **Dark mode**: light, dark, or the reader's device.
- Locale, logo, attribution.

### Make your house theme

- Captures.
- Duplicating a built-in.
- Fonts (WOFF2), logo, colors, footer.
- **Save theme**, **Apply to all charts**.
- Sharing a `.theme.json`.

### Export an image

- W13.
- Formats and when to use each.
- Sizes, scale, background.
- **Chart only**.

### Embed it on your site

- W14 and captures.
- What's in the folder.
- Responsive vs iframe.
- **Test locally**.
- **Get the data**.
- Republishing means uploading the folder again. Hosted publishing isn't built yet (RFC 13), and the page says so once.

### Ask the assistant

- W15 and captures.
- Connecting: OpenRouter sign-in, a key, an endpoint.
- Spend limits.
- What it can change.
- One Undo per reply.
- **Suggest charts**.

### What is sent where

- The diagram.
- What goes to the model by default (no rows) and when rows are sent (**Send rows for this chart**).
- Where the key is kept.
- Links to RFC 19's privacy rules as a GitHub link.

## Every page, before it lands

1. Its walkthroughs are registered and pass `describeDemo` and D6. Its captures regenerate from the support script.
2. Its Markdown export lists the steps. `USE_PAGES` includes it.
3. ce:writer Educator pass, then an ai-slop-writing pass, then a read by someone who didn't write it, as someone new to the subject. Every term is defined or obvious where it first appears, and no step is skipped.
4. Its D6 side-by-side captures are looked at. Drift is fixed, or recorded against D1's revisit trigger.
5. Its old page (per [content-inventory.md](content-inventory.md)) is removed, with a redirect.
6. No unbuilt feature is described.

## Measuring it

- **Play rate per walkthrough:** `play` events over page views.
- **Completion:** `done` over `play`.
- **Takeover rate:** `takeover` over `play`.
- **Seeks per play.**
- **Clicks from docs pages to `/app/`.**

All are `demoInteracted` events or autocapture, under `site: "openstudio"`. A PostHog insight is set up after phase 5 ships, with the query saved in this file.

Vendor benchmarks put median completion around 54 to 58% ([discovery.md](discovery.md)). Treat those as direction only.

**The five-tester session.** Run after phase 6. Each tester makes a chart from their own spreadsheet using only the docs, and we record where each one stopped. Findings go into a revision pass before phase 7. Testers are design partners, once recruited (`plans/README.md` phase 0 note). If none are recruited by then, use five non-technical colleagues and say so in the results.
