# 27 Walkthrough catalog

> **Status:** PLANNED (2026-12-05). Labels traced from `apps/web/src` and `packages/core/src` on 2026-12-05; re-check each walkthrough against the editor when its phase starts (D6 does this mechanically once it exists).
> **Product plan:** [README.md](README.md). **Pages:** [05-product-docs.md](05-product-docs.md). **Experience:** [experience.md](experience.md).

Every docs walkthrough, chapter by chapter. For each chapter this file lists:

- the caption
- the targets the pointer uses, written `role "name"`, with the editor's exact accessible name
- the operation each change runs, and the Undo label core returns for it
- `proxy` targets: buttons the site lays over the chart SVG where the editor takes a click on the chart itself (OpenChart selection or a placement tool). D6 skips them by rule

These come from the same core functions the editor uses: `operations[name].label` in `packages/core/src/operations/`. A lookalike shows exactly the editor's Undo text, as the landing does today through `demo-history.ts`. The tooltip form the editor shows is `Undo: <label with first letter lowercased>` (`apps/web/src/editor/HistoryButtons.tsx:13-46`).

`W` is `apps/web/src`, `C` is `packages/core/src`.

## Editor facts every walkthrough relies on

- **Steps.** `Data`, `Visualize`, `Publish` are links in `nav "Steps"`, with `aria-current="step"` (`W/editor/TopBar.tsx`). Visualize has four tabs in `tablist "Visualize"`: `Chart type`, `Refine`, `Annotate`, `Layout` (`W/app/routes.ts:147-152`). The footer has `Back` and `Proceed`.
- **Opening a chart.** A chart opened from the library lands on Visualize › Refine. A new chart made from a paste lands on Data, and the editor applies its first suggestion as one Undo step: `Change chart type to <Name>` (`W/editor/first-suggestion.ts:24`, `C/operations/chart-type.ts:102`).
- **Undo and Redo.** In the editor these are icon buttons with `aria-label="Undo"` and `"Redo"` (`W/editor/HistoryButtons.tsx:28`). With nothing to undo, the tooltip reads `Nothing to undo` and the button is disabled. The site's `UndoButton` is named by its visible text instead ("Undo: Highlight Amazon", "Nothing to undo yet"; `apps/site/src/demo/editor-look/UndoButton.tsx`), and the landing's tests assert that text. Targets therefore use `button /^Undo\b/`, which matches both, and `editor-look/UndoButton` keeps its text name.
- **Selects.** A React Aria Select's trigger is named "<current value> <label>", for example `Include zero Zero baseline` or `25 Rows per page` (`W/steps/visualize/refine/hand-editable-refine-checks.ts:57`, `W/steps/hand-editable-checks.ts:76`). The catalog writes these as `select "Label"`. That means a button whose name matches `/(^|\s)Label$/`, the pattern `select()` in `W/test/data-step.ts:20-22` already uses. `describeDemo`, D6 and the lookalike Select all follow the same rule: the lookalike computes its trigger's name the same way.
- **Notices.** Info and warning notices use `role=status`; danger uses `role=alert` (`W/ui/Notice.tsx`).
- **Sections.** A Section is a disclosure whose trigger is named by its title plus meta text, for example `Colors 3 categories` (`W/ui/Section.tsx:81-92`). Targets use a pattern for these (`/^Colors/`).

## Phase 5

### W1 Make your first chart (tutorial; `get-started/make-your-first-chart`)

Starts on New chart with an empty box. Uses real data: Austin MetroBike trips per month in 2023 by pass type (Monthly, Annual, Student pass; City of Austin open data, public domain, via OpenData `austin/metrobike-trips`). The story series is Student pass. Seven chapters.

| # | Caption | Targets | Operation, Undo label |
| --- | --- | --- | --- |
| 1 | Open **New chart** from your charts. | `link "New chart"` | none |
| 2 | Paste your table into the box. | `textbox "Your data"` (`paste` step) | none |
| 3 | Press **Create chart**. The editor reads your columns and picks a chart, here a line chart. | `button "Create chart"` | `chartType.applyFirstSuggestion`: `Change chart type to Line` |
| 4 | Go to **Visualize**, then **Annotate**, and give the chart a title that says what it shows. | `link "Visualize"`, `tab "Annotate"`, `textbox "Title"` | `text.set`: `Set the title to “…”` |
| 5 | Open **Refine** and choose **Highlight** under **Colors**. It starts on **Monthly pass**, so tick **Student pass** and untick **Monthly pass**. | `tab "Refine"`, `button /^Colors/`, radio `Highlight` in `radiogroup "Color mode"`, `checkbox "Highlight Student pass"`, `checkbox "Highlight Monthly pass"` | `colors.setHighlight` three times: choosing Highlight mode highlights the first series (`Highlight Monthly pass`, `W/steps/visualize/refine/HighlightRows.tsx`, `ColorModeControls`); the checkboxes appear only after that. Ticking Student pass gives `Highlight 2 series`; unticking Monthly pass gives `Highlight Student pass`, so the chart highlights the series its title names |
| 6 | Press **Undo** to take back the last change, then **Redo** to put it back. Point at either to see the change. | `button "Undo"`, `button "Redo"` (`W/editor/HistoryButtons.tsx`; tooltips `Undo: highlight Student pass`, then `Redo: highlight Student pass`) | none net: Undo takes back `Highlight Student pass` (Undo then names `Highlight 2 series`), Redo puts it back; the chart ends highlighting Student pass only |
| 7 | Go to **Publish** and press **Export image** to save a PNG. | `link "Publish"`, `button "Export image"` | none (image export is editor state; the click is cancelled before any download, per the landing's rule) |

### W2 Paste a table (`add-data/paste-a-table`)

Starts in the editor's Data step on an existing chart. The paste replaces the data and keeps the design. Six chapters.

| # | Caption | Targets | Operation, Undo label |
| --- | --- | --- | --- |
| 1 | In the **Data** step, press **Import data**. | `button "Import data"` | none |
| 2 | Paste your table into **Or paste data**. | `textbox "Or paste data"` (`paste`) | none |
| 3 | Choose **Replace data · keep this design** to keep your colors, notes and title. | `button "Start a new chart Import action"`, `option "Replace data · keep this design"` | none |
| 4 | Match each column the chart uses to a column in the new table. | `button "Month Month"`, `button "Pass Pass"`, `button "Choose replacement column Trips"`; options `Month`, `Pass`, `Rides` (after matching, the last button is `Rides Trips`) | none |
| 5 | Press **Preview your data**. The grid shows the new rows. | `button "Preview your data"` | `data.replaceData`: `Replace data` |
| 6 | Check the chart in **Visualize**. Undo brings back the old data in one step. | `link "Visualize"` | none |

### W3 Upload a file (`add-data/upload-a-file`)

Starts on New chart. XLSX rows come from a fixture parsed in advance (the real reader is editor-only). Five chapters.

| # | Caption | Targets | Operation, Undo label |
| --- | --- | --- | --- |
| 1 | Drag a CSV, TSV, XLSX or JSON file onto the box, or press **Choose a file**. | `group "Paste a table or drop a file"` (`dropFile`) | none |
| 2 | If the workbook has several sheets, choose one and press **Import sheet**. | `radio "<sheet>"` in `radiogroup "Sheet"`, `button "Import sheet"` | none |
| 3 | The editor opens the chart on **Data** with your rows in the grid. | none (a `wait`) | `chartType.applyFirstSuggestion`: `Change chart type to <Name>` |
| 4 | Check the row and column count above the grid. Files up to 5 MB and 20,000 rows are accepted. | none | none |
| 5 | Go to **Visualize** to see the chart. | `link "Visualize"` | none |

Also on the page: the refusal table, with the exact messages from `C/import/limits.ts`, `C/import/table.ts` and `W/charts/xlsx.ts`, listed in the [05-product-docs.md](05-product-docs.md) outline.

### W4 Find public data (`add-data/find-public-data`)

Search results come from a recorded OpenData response, stored as a fixture. Nothing is sent from the docs page. Six chapters. The transcript part (chapter 6) uses the agents island's engine.

| # | Caption | Targets | Operation, Undo label |
| --- | --- | --- | --- |
| 1 | On **New chart**, type what you're looking for into **Search public data**. | `textbox "Search public data"` | none |
| 2 | Press **Search**. Your search is sent to OpenData; nothing else is. | `button "Search"` | none |
| 3 | Pick a result. The bar shows the years it covers. | `option "<dataset>"` in `listbox "Search results"` | none |
| 4 | Read the columns and limitations, then press **Use this dataset**. | `button "Use this dataset"` | none |
| 5 | Describe the chart you want in the assistant. Nothing goes to a model until you send it. | `textbox "Request"` | none |
| 6 | Press **Use this data** on the plan to bring the rows in. | `button "Use this data"` | `data.importOpenData`: `Use OpenData data` |

The page says the assistant needs a provider connection, and links "Ask the assistant".

### W5 Check how columns were read (`add-data/check-columns`)

Starts on Data with Year (2023, 2024, 2025, read as dates) and Visitors (120, 150, "unknown"). Visitors is text because row 3 holds "unknown". Six chapters.

| # | Caption | Targets | Operation, Undo label |
| --- | --- | --- | --- |
| 1 | Point at **Year** to check how your column was read: text, number or date. | `hover` on `button "Year column, Date, as YYYY. Open column menu"` | none |
| 2 | Rest your pointer on **Visitors** to see its values, missing count and first values. | `hover` on `button "Visitors column, Text, 2 of 3 look like numbers. Open column menu"` | none |
| 3 | Read the mixed-values notice to find the row holding the odd value. | none | none |
| 4 | Press **Read as number, leave row 3 empty** to use the visitor counts as numbers. | `button "Read as number, leave row 3 empty"` | `data.setColumnType`: `Read Visitors as number and leave 1 value empty` |
| 5 | Open the **Year** column menu and choose **Number** under **Read as** to use the years as numbers. | `button "Year column, Date, as YYYY. Open column menu"`, `menuitem "Number"` | `data.setColumnType`: `Read Year as number` |
| 6 | Press **Undo** to take back the number reading and return **Year** to dates. | `button "Undo"` | Undo takes back `Read Year as number`; its next description is `Read Visitors as number and leave 1 value empty` |

Needs the `hover` player step (added in phase 5).

### W6 Filter rows (`add-data/shape-your-data`)

Six chapters. Summaries by period and calculated columns have no Data-step control today: `recipe.derive` and `data.setSummary` with `period` are assistant and MCP only. Those parts of the page are W6b.

| # | Caption | Targets | Operation, Undo label |
| --- | --- | --- | --- |
| 1 | In the **Data** step, press **Filter rows**. | `button "Filter rows"` | none |
| 2 | Choose a column. | `button "Choose a column Column"`, `option "Trips"` (the chosen trigger is `Trips Column`) | none |
| 3 | Choose a comparison, such as **is at least**. | `button "is Comparison"`, `option "is at least"` (the chosen trigger is `is at least Comparison`) | none |
| 4 | Type the value. | `textbox "Value"` | none |
| 5 | Press **Apply filter**. The source rows aren't changed; the filter is a step in the recipe. | `button "Apply filter"` | `recipe.setFilter`: `Filter rows: <Col> ≥ <value>` |
| 6 | Remove the step from **Recipe** to get every row back. | `button /^Recipe/`, `button "Remove “<step>”"` | `recipe.removeStep`: `Remove the step “<step>”` |

**W6b Summarize by month, add a calculated column (transcript).** A transcript demo on the agents engine. The reader asks "Show the monthly total" and then "Add a column with the share of the total". The reply's "What changed" list shows `Summarize: sum of Trips by Date (month)` and `Add the step “<step>”`. Undo names `Assistant: <first change's label>` (`C/assistant/labels.ts`). The page says plainly that these two are done through the assistant or an agent today.

## Phase 6

### W7 Choose a chart type (`make-the-chart/choose-a-chart-type`)

Six chapters.

| # | Caption | Targets | Operation, Undo label |
| --- | --- | --- | --- |
| 1 | Open **Visualize** › **Chart type**. | `tab "Chart type"` | none |
| 2 | Pick what you want to show, such as **Change over time**. The suggestions follow. | `select "What do you want to show?"`, `option "Change over time"` | none (editor state only) |
| 3 | Pick one of the three suggestions. | `gridcell` or `row "<Name>"` in `grid "Suggested for your data"` | `chartType.choose`: `Change chart type to <Name>` |
| 4 | Or scroll the gallery and pick any type that fits your data. Types that don't fit are grayed out and say why. | `scrollWithin` the gallery, `row "Grouped column"` | `chartType.choose`: `Change chart type to Grouped column` |
| 5 | Choose which columns the chart uses in **Columns**. | `select "Values"`, `option "<col>"` | `columns.set`: `Show <col> as values` |
| 6 | Notes that no longer fit are removed; Undo brings them back. | `button /^Undo\b/` | none |

Needs `scrollWithin` (added in phase 6). The gallery lookalike is static thumbnails (`charts/thumbnail.ts` renders them statically).

### W8 Highlight and color (`make-the-chart/highlight-and-color`)

Reuses the refine island's chart. Five chapters.

| # | Caption | Targets | Operation, Undo label |
| --- | --- | --- | --- |
| 1 | Open **Refine** › **Colors**. | `tab "Refine"`, `button /^Colors/` | none |
| 2 | Choose **Highlight** in **Color mode**. | radio `Highlight` in `radiogroup "Color mode"` | `colors.setHighlight`: `Highlight <first>` |
| 3 | Tick the series that carry the story. The rest turn gray. | `checkbox "Highlight <name>"` | `colors.setHighlight`: `Highlight 2 series` |
| 4 | Or click a line on the chart to select it. | `proxy` `button "Select the <name> line"` | none |
| 5 | Choose a palette when you color every series. | radio `Series`, `select "Palette"`, `option "Teals"` | `colors.setPalette`: `Use the Teals palette` |

Bar charts use a select (`Highlighted bar`) instead of checkboxes. The page shows both: a capture for bars, this walkthrough for lines.

### W9 Axes, labels and sorting (`make-the-chart/axes-labels-sorting`)

A bar chart. Seven chapters.

| # | Caption | Targets | Operation, Undo label |
| --- | --- | --- | --- |
| 1 | Click an axis on the chart, or open its section in **Refine**. | `proxy` `button "Select the horizontal axis"` | none |
| 2 | Give the axis a title. | `textbox "X axis title"` | `axis.setTitle`: `Set the horizontal axis title to “…”` |
| 3 | Choose where it starts in **Zero baseline**. | `select "Zero baseline"`, `option "Include zero"` | `axis.setZeroBaseline`: `Include zero on the horizontal axis` |
| 4 | Turn on **Show values** to label every bar. | `switch "Show values"` | `labels.setDataLabels`: `Show all data labels` |
| 5 | Sort the bars by value in **Bar order**. | radio `Value` in `radiogroup "Bar order"` | `sorting.setOrder`: `Sort the bars by value, largest first` |
| 6 | Or choose **By hand** and move bars yourself. | radio `By hand` | `sorting.setOrder`: `Put the bars in a hand-set order` |
| 7 | Open the vertical axis's section and press **Swap axes** to trade what runs along each axis. | `button "Swap axes"` (checkpoint `ui` opens the vertical-axis section, where the button lives) | `axis.swap`: `Swap the axes` |

### W10 Add notes and text (`make-the-chart/notes-and-text`)

Reuses the annotate island. Seven chapters. The title, description and source fields are in **Annotate** › **Text**. The editor labels the subtitle field **Description** and the footer field **Notes**.

| # | Caption | Targets | Operation, Undo label |
| --- | --- | --- | --- |
| 1 | Open **Annotate** and write the title, description and source. | `tab "Annotate"`, `textbox "Title"`, `textbox "Description"`, `textbox "Source name"` | `text.set`: `Set the title to “…”`, `Set the description to “…”`, `Set the source to “…”` |
| 2 | Under **Add**, press **Text** to add a note. | `button "Text"` in `group "Add a note"` | none |
| 3 | Click the chart where the note goes. | `proxy` `button "Add a note at <series>’s 2024 value"` | `canvas.edit`: `Add the note “…”` |
| 4 | Type the note. | `textbox "Text"` | (part of the add) |
| 5 | Drag the note into open space. The connector follows. | `proxy` `button "Move the note to open space"` (`drag`) | `canvas.edit`: `Move the note “…”` |
| 6 | Choose what happens on phones in **On phones**. A note moves to the numbered list by default; keep this one on the chart. | `select "On phones"`, `option "Keep on the chart"` | `annotation.update`: `Show the note “…” on phones` (the default's label is `Let the note “…” move below the chart on phones`; both at `C/operations/annotation-update.ts:148-163`) |
| 7 | Press **Range** or **Line** to mark a period or a value. | `button "Range"` | none |

### W11 Tables (`make-the-chart/tables`)

Five chapters.

| # | Caption | Targets | Operation, Undo label |
| --- | --- | --- | --- |
| 1 | Pick **Table** in **Chart type**. | `row "Table"` | `chartType.choose`: `Change chart type to Table` |
| 2 | Click a column header to open its settings. | `proxy` header button | none |
| 3 | Choose how its cells look in **Show as**, such as **Bar**. | `select "Show as"`, `option "Bar"` | `tableColumn.setCellVisualization`: `Show the <col> column as inline bars` |
| 4 | Turn on **Let readers search**. | `checkbox "Let readers search"` | `table.setSearch`: `Show table search` |
| 5 | Choose **Rows per page**. | `select "Rows per page"`, `option "10"` | `table.setRowsPerPage`: `Show 10 rows per page` |

### W12 Use a theme (`style/use-a-theme`)

Five chapters. Theme editing ("Make your house theme") is captures, because theme editor changes are not operations and have no Undo.

| # | Caption | Targets | Operation, Undo label |
| --- | --- | --- | --- |
| 1 | Open **Visualize** › **Layout**. | `tab "Layout"` | none |
| 2 | Pick a theme in **Theme**. The chart redraws in it. | `row "Broadsheet"` in `grid "Theme"` | `theme.apply`: `Apply theme “Broadsheet”` |
| 3 | Choose **Dark mode**: light, dark, or the reader's device. | radio `Reader’s device` in `radiogroup "Dark mode"` | `theme.setDarkMode`: `Set dark mode to Reader’s device` |
| 4 | Choose an **Output locale** so numbers and dates read the way your readers write them. | `select "Output locale"`, `option "<locale>"` | `theme.setLocale`: `Set output locale to <name>` |
| 5 | **Edit themes** opens the theme editor for your own. | `button "Edit themes"` (navigation cancelled) | none |

### W13 Export an image (`share/export-an-image`)

Reuses the publish island's width control. Five chapters. No operations: image settings are editor state.

| # | Caption | Targets |
| --- | --- | --- |
| 1 | Go to **Publish**. | `link "Publish"` |
| 2 | Choose a **Format**: PNG, SVG, JPG or WebP. | radio `SVG` in `radiogroup "Format"` |
| 3 | Choose a **Size**, such as **Social card** (1200 by 630 px). | `select "Size"`, `option /^Social card/` (the option's meta line reads "1200 by 630 px") |
| 4 | Turn on **Chart only, without title and footer** if your page has its own headline. | `checkbox "Chart only, without title and footer"` |
| 5 | Press **Export image**. | `button "Export image"` (download cancelled) |

### W14 Embed it on your site (`share/embed-on-your-site`)

Five chapters, then captures of the zip's contents.

| # | Caption | Targets | Operation, Undo label |
| --- | --- | --- | --- |
| 1 | In **Publish**, type your site's address. | `textbox "Site address"` | none |
| 2 | Press **Download embed** for a folder to upload. | `button "Download embed"` (cancelled) | none |
| 3 | Choose **Responsive** or **Iframe** in **Code**. | radio `Responsive` in `radiogroup "Code"` | none |
| 4 | Copy the embed code into your page. | `button "Copy"` | none |
| 5 | Turn on **Get the data** to let readers download the columns you choose. | `switch "Get the data"` | `published.setGetTheData`: `Offer <cols> in Get the data` |

## Phase 7

### W15 Ask the assistant (`assistant/ask-the-assistant`)

A transcript on the agents engine, as on the landing, with a connected provider already in place (the page explains connecting separately, with captures). Five turns, at most:

1. "Make this a bar chart sorted by value."
2. "Highlight Amazon." The reply's "What changed" list shows the real labels.
3. An Undo of one reply: `Assistant: Change chart type to Bar`.
4. "Suggest charts" with three candidates.
5. A refusal shown as it appears in the editor.

Labels come from `C/assistant/labels.ts`, which the landing agents demo already uses.

## Captures (no walkthrough)

These pages use numbered screenshots of the real editor, made by an e2e support script (`e2e/support/docs-captures.ts`) that drives the built app. They regenerate on demand and can't drift. Each capture has alt text naming the step.

| Page | Captures |
| --- | --- |
| Where your charts are saved | Library list, document menu with **Download project**, Back up all |
| Fix cells and columns | Grid cell editor (Enter, Escape), row menu, column menu with **Rename**, **Hide**, **Delete**; rename dialog |
| Highlight and color (bars) | **Highlighted bar** select and **Highlight color** |
| Make your house theme | Themes list, a built-in's read-only notice and **Duplicate to edit**, Typography, Colors, **Save theme**, **Apply to all charts** |
| Embed it on your site | The downloaded folder's file list, the Test locally page |
| Ask the assistant | Setup card: **Sign in with OpenRouter**, **Paste a key**, **Use an endpoint** |
