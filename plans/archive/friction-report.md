# OpenStudio friction report

This audit describes the original behavior at `25141ca1`. See the [implementation tracker](friction-improvements/README.md#progress-and-next-work) for fixes, remaining work and the next task.

**Make design changes easier to try safely.** Trying a column chart removed a reporter’s highlight and note. The agent’s preview gave no warning about either loss. See [10 ranked product findings](#product-experience-in-openstudio) for this walkthrough, or [the original 26 findings](#how-to-read-the-ranking) for the broader QA review.

**Fix data refresh first.** A chart with updated source values of 120 and 180 still exported 20 and 80. On that saved revision, `compute_rows` returned a sum of 100 instead of 300. Publish showed “Checks 0 open.” A second refresh case put 2025 figures under a 2024 heading. Both can survive a handoff to someone who never saw the import.

The next priority is to make the exported artifact predictable. In one table PNG the five visible rows added to 4,154 trips and the total read 6,307. On a map, seven source rows produced four colored states. These are easy mistakes to miss when the picture looks finished.

The [independent product and design review](#product-and-design-review) evaluates all 36 findings. Each entry includes separate verdicts on the friction and the expected behavior.

## How to read the ranking

OpenStudio gives a newsroom an editable visualization it can keep in a browser or run on its own infrastructure. A reporter can paste a spreadsheet, a graphics editor can refine the result, and an agent can update the same local document. For this review, success means a colleague can explain and reproduce the published numbers. That framing comes from the [product plan](../README.md), [editor guide](../../README.md) and [agent workflow](../../docs/agents.md).

This is a task-based QA review of revision `25141ca1` on 16 December 2026. There was no usage telemetry or user study. I inferred likely tasks from the product's own entry points, examples and authoring guides. I gave recurring updates, spreadsheet intake and publishing more weight than specialized authoring. Within each level, harder-to-detect mistakes and mistakes that survive a handoff rank higher. The ordering is a product judgment. The observations below are reproducible unless specifically qualified.

- **1–8** can put a wrong number, label or subset in front of readers.
- **9–17** affect what people share, what an agent can verify, or whether an author can finish the job.
- **18–26** cost time, create ambiguity or make recovery harder. Some block a particular screen size or client.

UX means the author or reader experienced the issue. AX means an agent using OpenStudio's MCP interface encountered it. Each entry includes a way to tell when the improvement works. The linked code identifies where the observed behavior comes from.

| Rank | Friction | Surface | Why it matters |
| --- | --- | --- | --- |
| 1 | [A broken filter leaves old results publishable](#1-a-failed-refresh-leaves-old-figures-in-exports-and-calculations) | UX + AX | Files and calculations can use superseded data |
| 2 | [Mapping a new period can put new figures under the old heading](#2-a-mapped-replacement-can-label-2025-observations-as-2024) | UX + AX | Even the source grid can tell the wrong story |
| 3 | [Table images silently export the first page with a whole-table total](#3-the-table-image-shows-one-page-and-totals-every-page) | UX | The numbers in the image cannot be reconciled |
| 4 | [Totals add IDs, percentages and averages](#4-totals-treat-every-number-as-additive) | UX + AX | One switch creates several misleading statistics |
| 5 | [Map repair recommends averaging rates without asking about sample sizes](#5-map-repair-recommends-an-unweighted-mean-for-percentages) | UX | A pooled 18% can become 50% |
| 6 | [Publish misses supplied places that never get colored](#6-a-map-can-match-every-place-name-and-still-omit-a-state) | UX + AX | A missing state looks like a gap in reporting |
| 7 | [The first chart can choose an ID or only one of two years](#7-the-suggested-chart-can-answer-the-wrong-question) | UX + AX | A plausible default obscures what was plotted |
| 8 | [Imported units disappear on the way to the reader](#8-data-recognizes-units-that-the-visualization-loses) | UX | Even the percentage preset can lose the percent sign |
| 9 | [Source download includes hidden notes without a reminder](#9-a-source-csv-can-send-hidden-notes-to-the-wrong-audience) | UX | Two CSV actions have different audiences |
| 10 | [A stale MCP check reports on a newer revision](#10-a-stale-revision-passes-a-plain-mcp-check) | AX | An agent can sign off on the wrong draft |
| 11 | [“Preview your data” saves immediately and omits new columns](#11-preview-your-data-commits-a-replacement-and-drops-incoming-fields) | UX + AX | Authors lose the chance to inspect the proposed replacement |
| 12 | [The suggested map repair cannot combine aliases](#12-the-duplicate-place-fix-fails-when-two-spellings-name-one-region) | UX + AX | The region stays empty after the edit |
| 13 | [OpenData setup can leave an empty but exportable chart](#13-public-data-setup-saves-a-chart-before-it-has-data-then-loses-the-task) | UX + AX | The saved table loses the original task |
| 14 | [A refresh can invalidate a timed story after saving](#14-refreshing-a-timed-chart-can-leave-its-saved-steps-unusable) | AX | A good base picture conceals broken steps |
| 15 | [Two intake paths tell time differently across missing years](#15-the-same-public-series-can-imply-two-different-time-intervals) | UX + AX | Equal spacing and elapsed time imply different slopes |
| 16 | [OpenData results need manual repacking and credit](#16-the-opendata-handoff-loses-the-recipe-for-reproducing-a-chart) | UX + AX | The editable chart loses the query that made it |
| 17 | [The Values picker promises a comparison it cannot make](#17-the-starter-chart-recommends-a-multi-select-that-is-actually-single-select) | UX + AX | The obvious fix for the starter chart fails |
| 18 | [MCP cannot directly confirm the published data](#18-an-agent-cannot-tell-the-author-exactly-what-will-leave-the-project) | AX | Prepared columns look like plotted or shipped columns |
| 19 | [Phone checks and Phone renders use different heights](#19-phone-is-a-different-proof-depending-on-the-tool) | AX | The proof and the deliverable can differ |
| 20 | [Library names double as public headlines](#20-renaming-a-working-copy-changes-the-public-headline) | UX + AX | An internal working title can ship |
| 21 | [Narrow windows put key actions outside the visible editor](#21-at-a-narrow-width-the-next-step-can-be-off-screen) | UX | A reader following a link cannot easily review the work |
| 22 | [Operation discovery is expensive unless the agent guesses an area](#22-operation-discovery-makes-a-simple-edit-expensive) | AX | A small edit can require a large lookup |
| 23 | [Restoring a backup creates indistinguishable copies](#23-a-successful-backup-restore-leaves-duplicate-titles-with-no-visible-origin) | UX | The restored version is hard to identify |
| 24 | [The table alignment control clips its last choice](#24-right-alignment-is-clipped-at-the-default-inspector-width) | UX | A supported action looks unavailable |
| 25 | [A background editor is reported as absent](#25-a-background-editor-is-described-as-absent) | AX | A client can lose its target when the author switches tabs |
| 26 | [The local command rejects help requests](#26-the-command-to-start-an-agent-session-has-no-built-in-help) | AX | Starting a first session depends on separate documentation |

## Findings in priority order

### 1. A failed refresh leaves old figures in exports and calculations

**UX + AX.** Create a Bar with the loans data in [the replay inputs](#replay-inputs). Add a `recipe.setFilter` condition for Region equal to East. Replace the CSV with the version that calls Region “Area” and raises each figure by 100. Omit the mapping. The agent received a useful warning that Region was missing and a step was broken. The replacement also saved as revision 3.

Data showed 120, 140 and 180 and marked the recipe broken. Reopening directly in Publish showed A at 20 and C at 80, with zero open checks. Both the downloaded CSV and the JSON inside the embed's HTML contained those old values. On a fresh read, `read_chart` reported a source range of 120–180 alongside prepared rows of 20 and 80. `compute_rows` returned 100 for their sum. `check_chart` reported no issues at either width.

**Recovery also fails after the first save.** Repeating the replacement with `mapping: {"Region":"Area"}` saved revision 4 with the same warning and old data. Region had already left the set of source fields available to map. On a fresh copy, providing that mapping on the first attempt gave the expected 300.

**Expected behavior.** Until the author resolves the missing Region field, the saved chart stays on its last working revision. The editor and MCP identify the blocked refresh. Once Area replaces Region, the chart and downloads show A at 120 and C at 180, and the agent calculates 300.

**Design review** · Friction **Agree** · Expected behavior **Partly agree**

Keeping a broken draft lets the author repair it. The [recipe design](technical/25-derived-data.md) deliberately retains the [last good rows](../../packages/core/src/last-good-rows.ts). Keep that recovery path. Name the broken filter and mark the figures as stale in Publish, `check_chart`, `read_chart` and `compute_rows`. Keep Region available for mapping to Area after reopening.

**Change the experience.** Before saving, show which filters will break and retain the incoming headings for repair. Offer “Use Area for Region” or cancel. If an author saves unfinished work, keep the previous picture available for reference with a persistent “Showing previous data” label. A later editor or agent must be able to discover this state independently. Pause normal publication and calculations until repaired, or require a deliberate choice to use an identified older snapshot. Never silently remove a filter.

**Pass when** the unmapped refresh leaves no unqualified CSV, embed, chart check or sum using the old values. Repair works after reopening, returns A 120 and C 180, and Undo restores the previous coherent project. See [column resolution](../../packages/core/src/replace-source.ts), [broken recipe notices](../../packages/core/src/replace-notice.ts), [Publish checks](../../apps/web/src/steps/publish/ChecksSection.tsx) and [MCP inspection](../../apps/api/src/mcp/inspect-tools.ts).

### 2. A mapped replacement can label 2025 observations as 2024

**UX + AX.** Start with the two-state example below, plot 2024 and set the headline to “Household income in 2024.” Replace with `State,2025` and the synthetic figures 109500 and 96000. With no mapping MCP correctly refused and named 2024. With `{"2024":"2025"}` it saved successfully. Source data, `read_chart`, the headline and the downloaded CSV still said 2024. The CSV contained `109500,Maryland` and `96000,Utah` under `2024,State`. One editor Undo restored the prior values.

Retaining established headings helps when a supplier renames the same measure. The [mapping dialog](../../apps/web/src/steps/data/ReplacementColumns.tsx) explains that convention in general terms. A year or unit in a heading can change the meaning of the column. The MCP description only describes the direction of the mapping.

**Expected behavior.** Mapping 2025 into the old 2024 field shows the proposed heading before the change takes effect. The default uses 2025 in the grid, chart and CSV. The author reviews the old year in the headline before publishing.

**Design review** · Friction **Agree** · Expected behavior **Partly agree**

Authors often map a new heading to preserve an existing name used by the chart and its filters. Keep that default. Before saving, show “Values from 2025 will appear under 2024” alongside a sample value. Offer to update the displayed heading when the period or unit changes.

**Change the experience.** Show the incoming name, the resulting heading and a sample value together. When periods or units differ, ask whether to keep the existing label or update the field and dependent bindings. Point out matching dates in authored text for review. Preserve editorial control over the headline. Return the same consequence to an agent before it commits.

**Pass when** the author can complete the update with a 2025 heading throughout, and retaining “2024” requires an informed choice. An ordinary alias such as “District name” to “District” should remain fast. See [`replacedProject`](../../packages/core/src/replace-source.ts) and [`replaceData`](../../apps/api/src/mcp/change-tools.ts).

### 3. The table image shows one page and totals every page

**UX.** Use the [routes table](#replay-inputs), hide Dispatcher, choose Table, set five rows per page and enable Totals row. Set On time’s mobile priority to Essential. In Publish, move to page two, showing routes 62, 71 and 83. Export at Chart size and 2× scale with the Desktop and Phone previews in turn. The Desktop image showed routes 7 through 44 on page one. It contained no pagination or omission notice. The visible Trips sum was 4,154. The bold total was 6,307, which counts all eight routes. The Phone image also omitted fields such as Trips that a reader could expand in the interactive table. An image has no working “More” control.

**Expected behavior.** The image preview shows exactly which rows and columns will appear in the file. Choosing the current page on page two shows routes 62, 71 and 83 with 2,153 trips. Choosing all eight routes shows 6,307 trips.

**Design review** · Friction **Agree** · Expected behavior **Partly agree**

The PNG needs enough information to reconcile the total. Export all rows or print “5 of 8 routes shown · Total for all 8 routes” on the image. A page selector can wait until authors demonstrate a need for page-specific images. The reviewer relied on the original PNG walkthrough here.

**Change the experience.** Show a static proof beside the image controls. Say “5 of 8 rows, 3 columns omitted” when applicable. Offer all rows at a readable width, a labeled excerpt, or a return to interactive output. Explain whether totals cover displayed or all filtered rows. Leave the live table's pagination alone. Today, use All rows and check the width before exporting.

**Pass when** exporting from page two either depicts the chosen page and scope or visibly offers a complete table. A reader can reconcile 6,307 without access to the editor. Confirm both Phone and Desktop against the actual file. See [Image controls](../../apps/web/src/steps/publish/ImageSection.tsx) and [the separate export render](../../apps/web/src/editor/commands/image-export.ts).

### 4. Totals treat every number as additive

**UX + AX.** Even with all rows included, the routes table's Totals row added route identifiers to 343, on-time percentages to 718.0 and average delays to 29.30. Only Trips had an obvious meaningful sum. The downloaded PNG put the totals on an unlabeled bold line. Searching for Downtown reduced the display to one record and a near duplicate. The agent operation [`table.setTotalRow`](../../packages/core/src/operations/table-settings.ts) also offers only a show flag.

**Expected behavior.** Selecting Trips for the total leaves Route, On time and Average delay blank in that row. A Downtown search updates the total to 800 trips and identifies it as the total for the matching route.

**Design review** · Friction **Agree** · Expected behavior **Agree**

A single switch cannot distinguish Trips from a route number or a percentage. Let authors choose the columns to total. OpenChart should support that choice wherever it draws a table. Recalculate for search results in the interactive table and make the scope of each static total explicit.

**Change the experience.** Let the author select which measures to total and preview the resulting row. Label the scope, including the effect of search. Leave identifiers, rates and existing averages blank unless the author supplies a meaningful calculation. Do not infer a denominator from another numeric column.

**Pass when** the routes table can show “Total trips, all 8 routes” with 6,307 and no other sums. Searching Downtown makes the scope clear. A saved table and an agent-created equivalent behave the same. Start with [Table settings](../../apps/web/src/steps/visualize/refine/TableSettings.tsx).

### 5. Map repair recommends an unweighted mean for percentages

**UX.** Give a US states choropleth two disjoint Ohio samples, 10% of 900 and 90% of 100. Refine offers Average first and says “Average suits rates and percentages.” Following that advice produced 50 on the map, in `read_chart` and in the published CSV. That is the mean of two rates. For a reporter asking about all respondents, 90 plus 90 approvals among 1,000 respondents gives **18%**.

**Expected behavior.** A reporter combining disjoint samples can choose whether each respondent or each sample counts equally. Using Surveyed as the weight yields 18% for Ohio. Giving each sample equal weight yields 50%, labeled as the unweighted mean.

**Design review** · Friction **Agree** · Expected behavior **Partly agree**

Following the advice gives the sample of 100 as much influence as the sample of 900. Say “Average gives each row equal weight” and preview the 50% result before applying it. Treat weighting by Surveyed as a separate calculation with its own input checks.

**Change the experience.** Label the action “Unweighted average” and explain that each row gets the same weight. Show the proposed value before applying. For pooled rates, guide the author to sum counts and denominators first, or let them identify an appropriate weight. An explanation is worth shipping even before weighted calculations exist. Never guess whether samples overlap.

**Pass when** the reporter can see why 50% and 18% answer different questions before choosing. Preserve the simple mean for equal-weight comparisons. See [`combineOrder`](../../apps/web/src/steps/visualize/refine/map/match/issue-fixes.ts) and [the guidance under Several rows](../../apps/web/src/steps/visualize/refine/map/match/DuplicatesGroup.tsx).

### 6. A map can match every place name and still omit a state

**UX + AX.** Use the seven Applications rows below. Select Choropleth map and US states. The picker reported “5 of 6 match.” Go straight to Publish. Checks showed zero open issues and a general geometry caveat. Seven rows left in the CSV. The PNG colored only California, New York, Nevada and Florida. “Texs” failed to match and two Ohio rows could not produce a single fill.

Refine offered useful repairs. “Use Texas” led to “All 6 places matched” while Ohio remained hatched. Sum then gave Ohio 100 and Texas 85. After both repairs the agent report said six of six places matched and also reported 50 geographic features with no matching data. The accessible image summary referred to 51 regions with quantitative data. These counts use different populations and do not explain the six visible values. Background regions may include shapes outside the displayed view.

**Expected behavior.** Publish and MCP report four colored states and identify both unresolved cases. After assigning Texas, Ohio remains flagged until the author combines or otherwise resolves its two rows. The exported legend and accessible summary reflect what the map actually draws.

**Design review** · Friction **Agree** · Expected behavior **Agree**

Warn about supplied rows that failed to produce a value. Reuse `mapDataChecks` so Publish and MCP identify the same unresolved places as Refine. Regions outside the reporter’s dataset can legitimately remain empty.

**Change the experience.** Carry the existing Match findings into selection, Publish and MCP. Lead with “4 states colored. Texas needs a match. Ohio has two values.” Distinguish deliberate lack of coverage elsewhere in the country. Link each issue to the exact repair. Explain that assigning Texas leaves the original “Texs” in the CSV, as it did here, and offer a separate spelling correction.

**Pass when** all three surfaces progress through four, five and six colored states. An intentionally partial map should be publishable without dozens of irrelevant warnings. Preserve original labels unless explicitly edited and keep internal region keys private. See [map data checks](../../packages/core/src/geography/data-checks.ts), [geometry review](../../apps/web/src/editor/canvas/design-review.ts) and [MCP report formatting](../../packages/core/src/render-report/format.ts).

### 7. The suggested chart can answer the wrong question

**UX + AX.** Paste the [New chart placeholder](../../apps/web/src/library/ImportBox.tsx) verbatim. The editor chose a Bar of 2023 values. The bars had state names and rounded values but no visible year. Publish correctly said that 2024 stayed in the project. The CSV confirmed it. `create_chart` made the same choice and reported “Series” with no indication of which year it used. With the routes data, the suggestion compared **route numbers** by neighborhood instead of Trips or On time. In both cases the author arrived at Refine without seeing the assignment first.

**Expected behavior.** The first preview names the measure it chose and makes omitted years visible. For the routes sheet, Route identifies each service and the author can choose Trips or On time as the measure. The agent receives the same field assignments.

**Design review** · Friction **Partly agree** · Expected behavior **Partly agree**

A route ID makes a poor measure. Choosing one year for a single-value Bar is defensible. Name the selected measure in the first preview and the agent’s creation response. Test whether people with adjacent year columns actually want a comparison before automatically suggesting one.

**Change the experience.** Put a short, editable description beside the first preview, such as “Showing 2023 by State. Compare with 2024.” Distinguish likely IDs from measurements and offer a quick reassignment. Adjacent years should suggest a comparison. Give the agent the same field names and omitted alternatives in its creation receipt. Keep a one-click path for an unambiguous table.

**Pass when** someone can identify the metric and period before opening Chart type or Publish, and can switch to Trips or both years without rebuilding the chart. Preserve intentional numeric labels. See [suggestions](../../packages/core/src/chart-types/suggest.ts), [automatic assignment](../../packages/core/src/chart-types/assign.ts) and [MCP creation](../../apps/api/src/mcp/chart-tools.ts).

### 8. Data recognizes units that the visualization loses

**UX.** The routes grid identified On time as a percentage and displayed 92%. Table displayed 92. Choosing “Percentage values (0–100)” produced 92.0 without a percent sign in the Desktop PNG and Phone details. The [preset](../../apps/web/src/steps/visualize/refine/number-formats.ts) is a fixed-decimal format. The neighboring percent preset multiplies fractions by 100. On a separate monthly series, the grid recognized $1,200 while the suggested line chart had ticks such as 1.2k and no currency label.

**Expected behavior.** A cell imported as 92% still reads 92% in the table, phone detail and image. A reader can tell that the sales axis is in dollars even when the tick labels use compact numbers.

**Design review** · Friction **Agree** · Expected behavior **Agree**

The 0–100 percentage option promises a unit its decimal format omits. Append a literal percent sign so 92 reads as 92%. Then consider how imported units should set defaults across chart types.

**Change the experience.** Carry recognized units into presentation defaults and show a preview with a real cell. Explain the difference between 0.92 and 92 at the point of choice. Allow an author to specify the unit once in a heading instead. Keep prepared numbers numeric for calculations.

**Pass when** either input scale can show 92% exactly once across interactive and static table views, with no accidental 9,200%. A chart of dollar values identifies the currency without requiring the editor to inspect source cells.

### 9. A source CSV can send hidden notes to the wrong audience

**UX.** In the monthly data, hide Staff note and choose Data, Download, Source data as CSV. The file had all three notes and an extra `_rowId` column of generated identifiers. The menu said “Source data as CSV” but gave no specific reminder about hidden fields. Publish correctly named the columns staying private. Its CSV and the JSON inside the embed contained only Month and Sales.

**Expected behavior.** Before downloading, the author can see that the working CSV includes Staff note and generated row IDs. Choosing the reader CSV produces only Month and Sales, matching the embed.

**Design review** · Friction **Partly agree** · Expected behavior **Partly agree**

A working source file legitimately includes hidden columns. Warn “Includes hidden columns” at download, and omit or explain the generated `_rowId` observed in the walkthrough. Keep the reader file in Publish so authors have one place to check what they are sharing.

**Change the experience.** Preserve full working exports. When hidden fields exist, label the source option “Includes hidden columns” and offer the reader-safe CSV alongside it. Give the author a way to see exactly which fields are included. Explain generated identifiers or keep them out of ordinary spreadsheet round trips. This is a risk of choosing the wrong file. The tested published files respected the policy.

**Pass when** a colleague can tell which download is safe to send before opening it. Check the working and reader copies side by side with a hidden text column. See [the Data menu](../../apps/web/src/steps/data/DataToolbar.tsx) and [the Publish disclosure](../../apps/web/src/steps/data/PublishedData.tsx).

### 10. A stale revision passes a plain MCP check

**AX.** Create “Draft A” at revision 1, change its title to “Draft B” at revision 2, then call `check_chart({id, revision: 1})` without operations. The tool returned the report for Draft B with no stale warning, chart ID or revision. The [schema](../../apps/api/src/mcp/tools.ts) promises to refuse changed revisions. A stale SVG render and a check with proposed operations both refused correctly. The same mismatch occurred after using Undo in the editor.

**Expected behavior.** An agent checking revision 1 after revision 2 has been saved gets a stale-revision response. A check without a requested revision returns the latest report and identifies the chart and revision it inspected.

**Design review** · Friction **Agree** · Expected behavior **Agree**

The documented revision guard gives an agent reason to trust the result. The plain check reads the live chart without comparing revisions. Reject a stale request and name the revision actually inspected in every successful response.

**Change the experience.** Treat a supplied revision consistently on every inspection. Return the chart ID and inspected revision with a successful check. Give an agent that intentionally asked for the latest version a clear way to pin its next action. A stale refusal should ask for a fresh read and comparison before retrying.

**Pass when** the same stale reference cannot yield a current-looking approval through any checking path. Keep checking without a revision available for exploration. See [`checkChart` and `attachedChart`](../../apps/api/src/mcp/inspect-tools.ts).

### 11. “Preview your data” commits a replacement and drops incoming fields

**UX + AX.** Take a chart with State and 2024. Under Data, Import data, paste State, 2024 and 2025 and select “Replace data · keep this design.” The two old fields had selectors. There was no destination for an additional year. “Preview your data” closed the dialog, added a Replace data history step and saved revision 8 in the session. The source grid still had only two columns. In the MCP version, changing the pair of years from 2023/2024 to 2024/2025 warned about removing 2023 but never said 2025 was omitted.

**Expected behavior.** Previewing the replacement shows the new 2025 field and lets the author decide whether to keep it. Cancel leaves the project untouched. Only an explicit replacement saves the chosen fields, and an agent can review the same choices before writing.

**Design review** · Friction **Agree** · Expected behavior **Partly agree**

“Preview your data” saves the replacement. Call the action “Replace data,” list incoming columns that would be ignored and let the author keep them. A full comparison view can follow. Use the same assessment of affected fields for the agent preview in [QA 14](#14-refreshing-a-timed-chart-can-leave-its-saved-steps-unusable).

**Change the experience.** Show a comparison before the write, including extra incoming fields, renamed fields, removed inputs and dependent steps. Offer to retain new columns in the source without making them public. Use an explicit “Replace data” action for the commit. Give MCP a way to inspect the same proposed result before writing. If a preview cannot be provided immediately, correct the button wording and disclose ignored fields first.

**Pass when** preview and cancel leave the revision unchanged. Accepting the new year makes it available in Data without plotting it automatically. Intentionally ignoring it is visible in the receipt. See [`ImportDialog.submit`](../../apps/web/src/steps/data/ImportDialog.tsx), [`resolvedColumns`](../../packages/core/src/replace-source.ts) and [the replacement tool](../../apps/api/src/mcp/change-tools.ts).

### 12. The duplicate-place fix fails when two spellings name one region

**UX + AX.** Create a US states choropleth with Texas 21, TX 32, California 88 and New York 5. Match recognized four names and correctly grouped two rows under Texas. Sum created “Summarize: sum of Applications by State.” Texas still had no value. The same controls remained available and the agent report continued to recommend summarizing. A read confirmed that Texas and TX were still separate prepared rows. The identical-spelling Ohio control in finding 6 worked.

**Expected behavior.** Texas and TX appear together as contributions to one state. Choosing Sum produces a single Texas value of 53, clears the duplicate warning in the editor and MCP, and preserves both original rows for Undo.

**Design review** · Friction **Agree** · Expected behavior **Agree**

Match recognizes aliases while Sum groups raw spellings. Preview the normalization of TX to Texas, then sum to 53 in one reversible action. Keep the [internal region key](../../packages/core/src/shipped-data.ts) out of authored columns and reader downloads.

**Change the experience.** Show the two source spellings before suggesting an action. For aliases, offer to normalize the names or combine by the matched region, with a preview of the result. If no supported operation can resolve them, take the author to the two source cells. An agent needs the specific aliases and the reason a raw-column summary would fail.

**Pass when** the proposed repair yields Texas 53 and one Undo restores both contributions. Avoid storing or publishing an internal boundary key. Compare [`duplicatesOf`](../../packages/core/src/geography/match.ts) with [`combineAction`](../../apps/web/src/steps/visualize/refine/map/match/issue-fixes.ts).

### 13. Public-data setup saves a chart before it has data, then loses the task

**UX + AX.** Choose the suggested “Median household income by state” search. Anonymous search worked. The first result was a 728-row Census table. “Use this dataset” said it would open the assistant. Only after choosing it did the editor show the OpenData account step and a second model step, with the request disabled. The document already said Saved.

While still waiting, Publish reported “no columns, 1 row” and zero open checks. The grid caption read “0 columns, 1 rows.” Download data produced a one-byte CSV. Leaving and reopening from Charts opened an ordinary blank table in Refine. Data showed a blank row and no original request. `list_charts` listed it as a normal Table at revision 1. A colleague or agent looking at that listing could mistake it for an imported dataset.

**Expected behavior.** Before choosing the dataset, the author knows which accounts are needed. Returning during setup resumes the selected dataset and question privately. Until usable data arrives, neither the library nor MCP presents the draft as a finished table, and export stays unavailable.

**Design review** · Friction **Partly agree** · Expected behavior **Partly agree**

Creating a pending document is intentional. Disclose both connections up front, identify the draft as pending in Charts and MCP, and prevent empty exports. The walkthrough established lost context on reopening. It did not establish that a private question reached a shared folder.

**Change the experience.** Disclose both connections and the option to use one's own data before committing. Keep setup resumable with the selected dataset and question in an appropriate private session, or wait to create a library item until the data plan is accepted. A shared folder should never receive someone's private draft question by default. Offer resume or discard. Suppress ordinary export until there are usable columns.

**Pass when** leaving during setup gives a clear return path and cannot generate a publishable empty document. A manual paste should still work. See [the pending chart](../../apps/web/src/opendata/pending-chart.ts), [the one-time request](../../apps/web/src/editor/find-data-request.ts) and [the intended flow](24-opendata-data-discovery.md).

### 14. Refreshing a timed chart can leave its saved steps unusable

**AX.** In the [sequence replay](#sequence-replay), replace East with North. `replace_data` saved the new revision. Both size reports said “Checks: none” and also printed a separate warning that the East filter matched no visible series. `read_chart` returned `supported: true` and `valid: false`. With two steps referencing East, repairing the first exposed the second. The ordinary PNG showed the base chart. The agent could preview `sequence.edit`, but trying to preview `data.replaceData` through the operations interface was refused.

**Expected behavior.** Before the agent replaces East with North, it sees every step still pointing to East. It can cancel or confirm the intended remapping, then verify that the revised story plays with the original timings and notes.

**Design review** · Friction **Agree** · Expected behavior **Partly agree**

A chart can draw while its sequence cannot play. Have `replace_data` list affected steps before saving and report drawing and playback separately afterward. A way to remap every affected step at once is a separate feature.

**Change the experience.** Include a list of every affected step in the replacement preview from finding 11. Report separately whether the base chart draws and whether the story plays. Offer to remap the series across the selected steps and preserve authored timing, IDs and notes. Avoid a bulk rename until the author confirms that the groups really correspond.

**Pass when** both references are discoverable before saving and the repaired draft can be checked as a whole. Targeted step reads and checked edits worked and should remain available. See [the change path](../../apps/api/src/mcp/change-tools.ts), [write feedback](../../apps/api/src/mcp/results.ts) and [sequence instructions](../../docs/agents.md).

### 15. The same public series can imply two different time intervals

**UX + AX.** The [OpenData query](#opendata-replay) returned 2018, 2019 and 2021–2024 for each state. There was no 2020 row. OpenStudio MCP inferred a temporal axis, drew smooth continuous lines across 2020 and reported no checks. The OpenData `openchart` result used an ordinal year axis. When imported as a chart spec, the distance between 2019 and 2021 was the same as between 2021 and 2022. Both charts contained all 12 observations. Neither construction created a 2020 record.

**Expected behavior.** The editor and agent identify the missing 2020 observations for both states. On a time axis, 2019 to 2021 spans twice the distance of 2018 to 2019. If the author chooses equal category spacing, the preview makes that choice explicit.

**Design review** · Friction **Partly agree** · Expected behavior **Partly agree**

The temporal axis correctly gives two years twice the space. The equal spacing came from the OpenData spec. OpenStudio should identify the missing 2020 observation for each series and offer a line break. General support for detecting gaps belongs in OpenChart.

**Change the experience.** For a likely regular series, identify gaps by series and distinguish the interval from a measured value. Explain “2020 has no rows” and offer a break, a connecting line with a note, or an explicitly categorical axis. Preserve an imported author's chosen scale until they change it. Keep genuinely irregular events free of routine warnings.

**Pass when** the author and agent can identify the missing year, understand the spacing and make a deliberate choice that survives export. No synthetic zero or estimate should appear. See [line assignments](../../packages/core/src/chart-types/lines.ts) and [report output](../../packages/core/src/render-report/format.ts).

### 16. The OpenData handoff loses the recipe for reproducing a chart

**UX + AX.** The connected OpenData tool returned column names and arrays of values. Passing the arrays directly to `create_chart` produced the same “expected record, received array” error for every row. Its schema does request keyed objects. Pairing each row with the names worked. The result had a title and chart but no credit. Adding a source name and then a link with two operations worked. Reversing the order gave a helpful refusal.

A second route was to paste the OpenData `openchart` result into New chart. It rejected the wrapper with a missing-mark error even though the mark was under `spec`. Pasting `{...result.spec, data: result.data}` succeeded, preserving the headline, source text and all rows. Neither workaround preserved the originating SQL as structured project provenance. OpenStudio already has [a reviewed import that records origin](../../packages/core/src/operations/import-open-data.ts). [The external agent surface](../../packages/core/src/assistant/tools.ts) excludes it.

**Expected behavior.** The agent can bring the query result into an editable chart without retyping the rows. The author can verify all 12 observations, reopen the query and see its source. Readers see the approved credit while query details remain private.

**Design review** · Friction **Agree** · Expected behavior **Partly agree**

Document the keyed row format and recognize the OpenData `{spec, data}` result on paste. This removes the manual conversion. Before retaining external SQL, decide who can approve it, where it is saved and who can read it when a project changes hands.

**Change the experience.** Document a working handoff and offer a reviewed import of the known envelope. Show dataset, source link, query scope, row count and truncation status alongside a sample. Reject incomplete results clearly. Retain approved provenance privately in the project and show a source credit to readers. Never copy credentials or automatically publish query text. A single shape error with an example is enough for a malformed batch.

**Pass when** an agent can hand off these 12 rows with attribution, the author can identify how they were selected after reopening, and neither party has to retype observations. Support an ordinary CSV without requiring OpenData.

### 17. The starter chart recommends a multi-select that is actually single-select

**UX + AX.** In finding 7, go to Chart type. Values says “Choose several columns to draw one series for each.” Choosing 2024 replaced 2023. Clicking Grouped bar then left Bar active. “Grouped bar charts need Group by” appeared below the gallery, outside the visible inspector. MCP confirmed that Bar takes one Values column. Yet this exact proposed operation succeeded in `check_chart`, showing both series and all four marks.

```json
{"name":"chartType.choose","input":{"type":"grouped-bar","assignment":{"labels":["State"],"values":["2023","2024"]}}}
```

**Expected behavior.** The author can select both years together and see two bars per state. If the current chart supports only one value, it explains that limit where the choice is made and offers a direct switch to Grouped bar.

**Design review** · Friction **Agree** · Expected behavior **Agree**

The picker promises multiple values even on a single-value Bar. Describe the current type’s limit next to the choice and point to a compatible type. A dedicated year-comparison shortcut is optional.

**Change the experience.** Make help reflect the active control. Offer “Compare 2023 and 2024” where the columns are chosen, with a preview of the grouped result. Put a refusal at the selected tile and give the agent the two valid data shapes, separate value columns or a series field.

**Pass when** both years can be compared directly from the example and an unsuccessful choice gives visible feedback without scrolling. See [`ValuesPicker`](../../apps/web/src/steps/visualize/chart-type/ValuesPicker.tsx) and [the agent type descriptions](../../apps/api/src/mcp/chart-tools.ts).

### 18. An agent cannot tell the author exactly what will leave the project

**AX.** For the two-state Bar in finding 7, `read_chart` marked State, 2023 and 2024 as `inChart: true`. Only 2023 had the Values role. The actual published CSV contained 2023 and State. The flag means a column is available in prepared data. An agent can infer the encodings, but that is a poor basis for promising which fields an embed or reader download will contain. The available operations deliberately exclude published-data changes.

**Expected behavior.** For the starter Bar, the agent can report that the reader CSV contains State and 2023, that 2024 stays in the project, and whether readers can download the data. The answer updates when the author changes publication settings.

**Design review** · Friction **Agree** · Expected behavior **Agree**

A field can be present in prepared rows and absent from the download. Give the agent a read-only summary of the reader fields from `shippedData` and the download setting. Leave publication decisions with the author and omit hidden values.

**Change the experience.** Add a read-only publication summary to inspection. Distinguish prepared fields, visual roles and the names and count of fields that leave with each artifact. Include row count and whether reader download is enabled. Reuse [`shippedData`](../../packages/core/src/shipped-data.ts), keep hidden values withheld and leave publication decisions with the author.

**Pass when** an agent can answer “Will 2024 be in the download?” correctly before and after the author changes the selection, without downloading the private project. See [column membership](../../packages/core/src/assistant/context.ts) and [the operation exclusions](../../packages/core/src/assistant/tools.ts).

### 19. “Phone” is a different proof depending on the tool

**AX.** On the Census line chart, the MCP write report used the same Phone check as `check_chart` at 320 × 400, while `render_chart` with `size: "phone"` and SVG produced a 320 × 515.2 viewBox. A sequence run also produced different automatic heights for the base and a settled step. The check uses a fallback height. The render preset fixes the width and lets the content determine the height. Either behavior can be useful.

**Expected behavior.** An agent asking for the same Phone view in a check and a render gets the same dimensions for that revision and step. If the agent chooses automatic height, both results identify the actual height used.

**Design review** · Friction **Agree** · Expected behavior **Agree**

An agent needs to know which frame it approved. Without a specified height, the phone check defaults to 400 px and the render request can fall back to the chart’s 480 px. The observed 515.2 px is the final SVG height. Report the resolved dimensions of both outputs and let the agent reproduce the check.

**Change the experience.** Name the two modes “Phone, auto height” and “Fixed frame” and report the resolved dimensions. Let an agent render precisely the frame just checked. Explicit `size: {"width":320,"height":400}` worked as a workaround.

**Pass when** the agent can compare the checked dimensions and the resulting file directly, including a settled step. See [report sizes](../../packages/core/src/render-report/sizes.ts), [export presets](../../packages/core/src/export-options.ts) and [`imageAtSize`](../../apps/api/src/mcp/inspect-tools.ts).

### 20. Renaming a working copy changes the public headline

**UX + AX.** Duplicate the imported Census chart in Charts. “Copy of” appeared in the visualization and in the generated embed title and folder path. Rename the copy “Budget desk draft v2” in the library's Name field. On reopening, that internal note was the chart headline with nothing to undo. The original remained intact. The MCP description of `document.rename` does explain the coupling.

Plain imports have a related publication risk. “What does your data show?” was saved as a real headline, used in the PNG, alt description and embed snippet, and produced filenames such as `what-does-your-data-show.png`. Publish showed zero open checks.

**Expected behavior.** Naming a working copy “Budget desk draft v2” leaves the public headline and embed title intact. Changing reader-facing text is a deliberate edit. Publish flags an untouched starter prompt before it appears in a file.

**Design review** · Friction **Agree** · Expected behavior **Partly agree**

“Name” conceals the effect on the published headline. Start with “Chart title (readers see this)” and flag an unchanged starter prompt before export. A separate private name requires a decision about how the library and saved project identify a chart.

**Change the experience.** Call the current action “Edit chart title” and show that readers will see it. Offer a private working name if teams need version labels. Treat the untouched prompt as editorial work remaining, with a direct path to Annotate. Keep genuinely untitled graphics possible.

**Pass when** the author can recognize what readers will see at duplication, rename and export. No untouched prompt or copy prefix should reach a handoff unnoticed. See [`withTitle` and `duplicateChart`](../../apps/web/src/charts/library-actions.ts) and [the rename form](../../apps/web/src/library/RenameDialog.tsx).

### 21. At a narrow width, the next step can be off screen

**UX.** At a 390 × 844 CSS viewport the new-chart page kept import and public search side by side. Search began at x=513 while the document reported 390 pixels of scroll width. After pasting the monthly table, only the beginning of the grid was visible. Visualize began at x=548 and Proceed at x=939. The document reported 804 pixels of width. This was a resized desktop browser, not a physical phone or a test of the chart's own Phone preview.

**Expected behavior.** At 390 pixels wide, the author can reach Search, inspect the chart and return to the library without scrolling the whole page sideways. If a task needs a wider view, the editor explains that before the author begins.

**Design review** · Friction **Disagree** · Expected behavior **Disagree**

The [design guide](../../DESIGN.md) specifies a laptop editor with horizontal scrolling below 1024 px. The reviewer would exclude 390 px reflow from the current requirements. Explain the minimum width on entry.

**Open question.** Can authors reach each control by scrolling? The document widths recorded above suggest some controls may be unreachable even under the existing design. Check the scrollable panels and keyboard navigation separately.

**Change the experience.** Stack intake options and keep the active workflow controls reachable independently of grid scrolling. For a first release, prioritize opening a chart, checking a value and returning to the library. If editing needs a wider screen, explain that before someone starts entering data and offer a way to keep their work. Avoid promising cross-device sync for browser-only projects.

**Pass when** intake, search and a way back stay in reach at 390 pixels and at comparable desktop zoom. Verify touch and keyboard separately. See [New chart](../../apps/web/src/library/NewChartScreen.tsx) and [the editor shell](../../apps/web/src/editor/Shell.tsx).

### 22. Operation discovery makes a simple edit expensive

**AX.** `tools/list` gives `list_operations.area` as a free string. The unfiltered response contained 102 schemas across 22 areas and 74,890 characters of text. Asking for “style” or “title” returned an error containing the useful area directory. Asking for “text” returned just 995 characters. A separate rename preview without a revision instructed the agent to supply it “for sequence changes,” although the chart had no sequence.

**Expected behavior.** Starting with tool discovery, an agent can find the text operations for source credit in one targeted lookup. If a rename preview lacks a revision, the response explains how to preview that rename.

**Design review** · Friction **Partly agree** · Expected behavior **Agree**

The list of valid areas in the error lets an agent recover. The clearer failure is advice about sequence changes during a rename. Enumerate the areas in the tool schema and make revision guidance specific to the attempted edit.

**Change the experience.** Put valid area names and common examples into discovery. A compact index should distinguish chart styling, text and library actions, with full schemas still available on demand. Make the preview error describe the actual request and show how to use the ID and revision returned by a read.

**Pass when** a client starting with only tool descriptions can find the source-credit operation without an error or a full registry read. A rename refusal should mention previewing the rename. See [tool registration](../../apps/api/src/mcp/tools.ts), [`listOperations`](../../apps/api/src/mcp/inspect-tools.ts) and [the preview guard](../../apps/api/src/mcp/change-tools.ts).

### 23. A successful backup restore leaves duplicate titles with no visible origin

**UX.** In browser storage, back up a library with the sample and the imported Census chart. Duplicate and rename one, then import the original ZIP. The library went from three to five charts. “Imported 2 charts” was accurate. Two pairs had identical titles and types. The two Census entries both said “Edited just now.” Different links were the reliable way to distinguish them. Preserving existing work is a good default.

**Expected behavior.** After importing the ZIP, the author can open either restored chart directly from the import result and distinguish it from the existing project with the same title. The later draft keeps its edits and public title.

**Design review** · Friction **Partly agree** · Expected behavior **Partly agree**

Keeping both copies protects subsequent work. A timestamp or a “Just imported” filter would let the author locate the restored copy. Skipping identical projects introduces comparison rules that this case does not require.

**Change the experience.** Preview likely duplicates, default to keeping both, and offer a temporary “Just imported” view with the archive name or timestamp. Avoid changing public titles to disambiguate copies. Show how to skip an identical item without risking an overwrite.

**Pass when** a returning editor can reopen the restored version deliberately and confirm that their later draft is still intact. See [project import](../../apps/web/src/charts/import-projects.ts) and [library rows](../../apps/web/src/library/ChartRow.tsx).

### 24. Right alignment is clipped at the default inspector width

**UX.** On the routes table at 1536 × 960, inspect a column in Refine. Automatic, Left and Center were visible. The Right choice extended to x=1576 in a control clipped at x=1524. A wide overall browser window did not make that label readable.

**Expected behavior.** The author can read and select Automatic, Left, Center and Right at the default inspector width. The chosen option and keyboard focus remain visible when the panel narrows.

**Design review** · Friction **Agree** · Expected behavior **Agree**

All four choices should be readable and reachable in the standard panel. Try a full row or wrapping before replacing the control. The reviewer confirmed the choices in source and relied on the walkthrough for the clipping.

**Change the experience.** Give alignment a full row or use a compact selector at narrow inspector widths. Preserve the selected value and visible keyboard focus.

**Pass when** every option can be read and selected at default and minimum panel widths without resizing. Check other four-choice controls using the same layout. See [`ColumnAlignField`](../../apps/web/src/steps/visualize/refine/ColumnAlignField.tsx) and [`Segmented`](../../apps/web/src/ui/Segmented.tsx).

### 25. A background editor is described as absent

**AX.** In the review browser, a local document was loaded and its visibility state was hidden. Calling `read_chart` without an ID returned “No chart is open in the editor. Name one with id.” Creating the Census chart reported “No editor tab is open to show it” and supplied a working link. Listing and targeting a chart explicitly worked. This matches the [documented visibility rule](../../docs/agents.md). It is confusing when the author moves to another tab to ask an agent about “this chart.”

**Expected behavior.** When the editor is in the background, the agent learns that automatic targeting needs a visible tab. It can keep working by explicit chart ID. If the target is ambiguous, no chart changes until the agent identifies one.

**Design review** · Friction **Partly agree** · Expected behavior **Agree**

Requiring a visible tab protects against editing the wrong chart. Keep that rule and explain the recovery directly. “No visible editor tab. Supply a chart ID or use `list_charts`.”

**Change the experience.** Explain that automatic targeting needs a visible editor. Suggest bringing the chart forward or resolving its ID with `list_charts`. Put this distinction in the target description and tell agents to retain the ID after the first read. Keep hidden tabs ineligible for implicit writes.

**Pass when** a client can recover from a visibility change with no guess about which document to edit. See [presence selection](../../apps/api/src/presence.ts) and [target resolution](../../apps/api/src/mcp/chart-target.ts).

### 26. The command to start an agent session has no built-in help

**AX.** During setup, `bun apps/api/dist/main.js --help` said to choose the local command. Adding `local --help` produced “Unknown option --help” and a usage hint showing only folder and port. A headless agent needs to discover `--no-open` elsewhere. Once started, the process printed the correct MCP address and a client command, which made the connection straightforward.

**Expected behavior.** Both `openstudio --help` and `openstudio local --help` exit successfully after showing how to choose a folder and port and run without opening a browser. Asking for help leaves the filesystem and server state unchanged.

**Design review** · Friction **Agree** · Expected behavior **Agree**

Help is a reasonable first step for a person or agent starting a local session. Recognize both help forms, show the folder, port and browser options, and exit without starting a server.

**Change the experience.** Give both help forms a short usage page with an example for a temporary folder, the browser behavior and a pointer to the other [client instructions](../../docs/agents.md). Keep the existing startup output.

**Pass when** a new client can discover a local, non-interactive launch without reading the repository or starting a server just to learn the flags. See [`parseLocalArgs`](../../apps/api/src/cli/args.ts).

## Product and design review

The independent `ce:devils-advocate` reviewer judged two questions separately for each finding. Does the evidence support the reported friction at that scope? Is the proposed behavior what a person or agent should expect? **Partly agree** means the reviewer would narrow the claim or change the proposed outcome. Each review appears directly below the original expectation. The reviewer inspected source at `25141ca1` and relied on the original walkthroughs for visual and interactive results.

| Question | Agree | Partly agree | Disagree |
| --- | ---: | ---: | ---: |
| Is the friction supported? | 26 | 9 | 1 |
| Is the expected behavior right? | 17 | 18 | 1 |

These totals use the 36 individual verdicts. The reviewer’s opening summary counted 30 agreements on friction, but the itemized review gives 26. The original rankings and proposals remain available for comparison.

**How the review affects priorities**

1. **Stop an outdated result from passing review.** Keep an unfinished refresh repairable and identify stale values everywhere ([QA 1](#1-a-failed-refresh-leaves-old-figures-in-exports-and-calculations)). Enforce the revision an agent asked to check ([QA 10](#10-a-stale-revision-passes-a-plain-mcp-check)) and make a Phone check reproducible in the exported file ([QA 19](#19-phone-is-a-different-proof-depending-on-the-tool)). Evaluate replacement columns and affected sequence steps together before saving ([QA 11](#11-preview-your-data-commits-a-replacement-and-drops-incoming-fields) and [QA 14](#14-refreshing-a-timed-chart-can-leave-its-saved-steps-unusable)).
2. **Preserve the work a person already did.** Carry the Central note across an orientation change and identify any losses before the switch ([Product 1](#product-1)). Honor the bar the author clicked ([Product 2](#product-2)). Let an agent leave an editable alternate without touching the original headline ([Product 4](#product-4)).
3. **Validate the larger design proposals.** Test whether a recent edit summary is enough for a second editor ([Product 3](#product-3)) and whether samples actually divert first-time authors ([Product 5](#product-5)). The only outright disagreement was [QA 21](#21-at-a-narrow-width-the-next-step-can-be-off-screen). The editor targets laptops. Reaching controls by scrolling and supporting a full phone layout are separate questions.

## What to do first

1. **Make refresh safe to hand off** (1, 2, 10, 11, 14). Show the proposed result before changing the document. Identify broken filters and steps on every subsequent read. Start with the loan replay and a fresh editor tab. A user must be able to repair the incoming table without rebuilding the design.
2. **Make the file match the promise** (3–6, 8, 9, 12, 18, 19). Show what each format contains, with explicit exceptions for pagination, unsupported review and unresolved geography. Use the actual exported file as the acceptance check. Keep the working source private by default in sharing flows.
3. **Make it easier to start and resume work** (7, 13, 15–17, 20–26). Start with the built-in paste example and a public-data search. Make the first assignment visible, explain credentials early and let an author return to the work they started.

These groupings identify changes that can ship together. Rank still determines which failure to address first. Keep the [existing operation and rendering boundaries](../../docs/architecture.md). The editor, assistant and external agent should receive the same facts about a project. The browser and static renderer should each report what they actually drew. Avoid asking each client to reconstruct data validity from a picture or prose.

**Validation without tracking.** Give five authors the year comparison and route table with no hints. Ask them to name the plotted year, export a complete table and identify which file they would send. Record the first wrong artifact, help requests and whether they recover unaided. Separately, have a fresh MCP client take over after each refresh using only the chart ID. Compare its stated revision, totals and proposed reader fields with the downloaded artifacts. A wrong result presented as current should block release of a refresh fix. Use observed difficulty to revisit the ordering of the smaller issues.

## Replay inputs

All examples except the live OpenData query are fixtures. The two-state starter values come from the editor's placeholder and differ from the live dataset. The replacement figures are synthetic.

### Loans refresh

Create a Bar with the following source.

```csv
District,Region,Loans
A,East,20
B,West,40
C,East,80
```

Pass this operation in the `operations` array of `change_chart`. Supply the ID and current revision on each edit.

```json
{"name":"recipe.setFilter","input":{"match":"all","conditions":[{"column":"Region","op":"equals","value":"East"}]}}
```

Call `replace_data` with this CSV, first on one chart without a mapping and then on a fresh filtered copy with `mapping: {"Region":"Area"}`. Use the same input for the retry after a failed refresh.

```csv
District,Area,Loans
A,East,120
B,West,140
C,East,180
```

Call `compute_rows` with the chart ID and this transform. Compare the result with Publish, Download data and the embed's `index.html`.

```json
{"aggregate":[{"op":"sum","field":"Loans","as":"total"}],"groupby":[]}
```

### Two-state comparison

```csv
State,2023,2024
Maryland,98461,101652
Utah,91750,93421
```

For finding 2, select 2024 and replace with the following. For finding 11, start with State and 2024 alone, then supply all three columns State, 2024 and 2025.

```csv
State,2025
Maryland,109500
Utah,96000
```

### Routes table

```csv
Route,Neighborhood,Trips,On time,Average delay,Dispatcher
7,River Grove,1200,92%,3.1,Rosie
19,Downtown,800,94%,2.6,Kris
21,Westwood,120,78%,7.2,Alex
36,Meadow Park,700,90%,4.4,Blake
44,South Village,1334,95%,2.1,Drew
62,North Hills,754,88%,3.4,Pat
71,Oak Forest,899,97%,1.1,Frank
83,Highland Heights,500,84%,5.4,Robin
```

### US state maps

Use Choropleth map with US states. In MCP supply `type: "choropleth"` and `geography: "us-states"`. Use separate charts for the two inputs.

```csv
State,Applications
California,120
Texs,85
Ohio,40
Ohio,60
New York,80
Nevada,35
Florida,95
```

```csv
State,Approval rate,Surveyed
Ohio,10%,900
Ohio,90%,100
Texas,20%,50
Florida,45%,400
California,60%,300
```

### Monthly spreadsheet

Paste as tab-separated cells so commas remain part of the currency values.

```tsv
Month	Branch	Sales	Staff note
2025-01	North	$1,200	Follow up
2025-02	North	$1,400	Internal
2025-03	North	$1,550	Draft
```

### OpenData replay

Search for “Median household income by state.” Select [State Median Household Income (ACS)](https://tryopendata.ai/datasets/census/median-household-income). The connected OpenData service described current dollars and cautioned about inflation. Use the following query for the handoff and the same query for `openchart`, with a line, year on x, income on y and state as color.

```sql
SELECT year, state_name, median_household_income
FROM census/median-household-income
WHERE state_name IN ('Maryland', 'Utah')
  AND year BETWEEN 2018 AND 2024
ORDER BY year, state_name
```

The result was untruncated. For the direct OpenStudio path, pair each row with the returned column names, then pass those objects to `create_chart`. For the spec path, combine the OpenData chart's `spec` and `data` before pasting. Inspect the 2019–2021 interval in both.

### Sequence replay

Create a Line from these observations and pass the operation below to `check_chart`, then `change_chart`, with the current ID and revision. Replace East with North in the CSV using `replace_data`, then read the saved chart and inspect step `east`.

```csv
Month,Region,Rate
2025-01-01,East,10
2025-01-01,West,5
2025-02-01,East,20
2025-02-01,West,30
2025-03-01,East,50
2025-03-01,West,15
```

```json
{
  "name": "sequence.set",
  "input": {
    "sequence": {
      "version": 1,
      "start": "visible",
      "intro": {"style":"draw","durationMs":1000},
      "steps": [
        {
          "id":"east","atMs":1500,"durationMs":500,
          "spec":{
            "transform":[{"filter":{"field":"Region","equal":"East"}}],
            "encoding":{"y":{"scale":{"domain":"filtered"}}}
          }
        },
        {"id":"back","atMs":3500,"durationMs":500,"spec":{}}
      ]
    }
  }
}
```

## Coverage and limits

The review used a local production build, temporary chart folders and a separate browser-storage session. To repeat it after installing dependencies, run `bun run --cwd apps/api build`, then `bun apps/api/dist/main.js local "$(mktemp -d)" --no-open`. Use the editor and MCP addresses it prints. The standalone built editor served from `apps/web/dist` exercises browser storage. The main desktop widths were 1280 and 1536 pixels. The 390-pixel check measured layout only. Published output was downloaded locally. No chart was deployed publicly.

| Workflow exercised | What worked and should be preserved |
| --- | --- |
| Paste, change Values, edit title and source, check Phone, export | The chart and receipt updated, and Publish named the excluded year accurately |
| Hide notes, prepare a subset, inspect files | Reader CSV and embed excluded hidden notes. Working data remained available |
| Map matching and table reading | A direct typo assignment and identical-name sum worked. Table search narrowed to the requested route |
| Library backup, duplicate, rename and reimport | The ZIP restored both projects as new charts and left subsequent changes intact |
| External agent over the local Streamable HTTP MCP endpoint | All ten tools were exercised across the review. The editor named agent changes in Undo. A subsequent agent read reflected the undo |
| Public-data discovery and agent handoff | Anonymous in-app search and the separate connected OpenData search, SQL and chart tools returned usable results |

The in-app OpenData path stopped at account and model setup. No credentials were entered and no paid model request was made. The live query used the separate OpenData connector. The signed-in assistant's proposal, approval and automatic credit were not verified end to end. The review also leaves account administration, public hosting, physical devices and screen-reader testing open. Statements about likely frequency, editorial mistakes and what an author expects are hypotheses for the next usability sessions.

## Product experience in OpenStudio

**Make it easier to try a design and decide what to keep.** A chart editor should let a reporter explore two versions of the same work. It should also let a graphics editor see what an agent changed before signing off. In this walkthrough, choosing a different orientation lost a note and highlight, and the agent could show an alternative picture but could not leave a second editable version with the original styling intact.

This ranking asks which improvements would most help someone finish an ordinary chart. It prioritizes work an author risks losing, then common actions that interrupt editing, then narrower tasks. The [original 26 findings](#how-to-read-the-ranking) retain their order and cover publication risks as well as product issues. Start there for correctness. Start here for the editor and agent experience. The rankings answer different questions, and the numbers do not estimate frequency.

| Product rank | Task | Friction |
| --- | --- | --- |
| 1 | [Compare Bar with Column](#product-1) | Trying an alternative edits the saved original and loses work |
| 2 | [Highlight or label one bar](#product-2) | A click on Central can lead to highlighting Lake or exiting the note tool |
| 3 | [Review an agent's edits](#product-3) | The client gets the details and the editor gets “3 changes” |
| 4 | [Ask for a second editable draft](#product-4) | The agent can preview a variation but cannot duplicate the document |
| 5 | [Get to the first useful chart](#product-5) | The screen after Create chart competes with unrelated samples |
| 6 | [Use the desk's house style](#product-6) | The agent is told to change themes with tools that cannot select one |
| 7 | [Find chart settings while styling](#product-7) | The chart tabs scroll away, leaving a different Layout control |
| 8 | [Get a PNG for a story](#product-8) | Embed setup pushes image export out of view |
| 9 | [Ask an agent to attach a note](#product-9) | The operation requires an axis it ignores |
| 10 | [Animate a comparison](#product-10) | An ineligible chart offers a creation dialog the author cannot finish |

### The assignment

Prepare a library attendance graphic for a local story. Show which branch leads, emphasize Central and explain its lead over Valley. Give the desk a social card and a second design to compare. Use the same chart for a human and an external MCP client. This exercise used a fresh temporary local folder, a 1280 × 800 editor window and these invented counts. It used no OpenData services.

```csv
Branch,Visits
Lake,3200
Central,8700
Hill,4200
Valley,6700
West,3500
```

The reporter pasted the rows, opened a sample, returned to the original, highlighted Central and titled the chart “Central leads library visits.” An MCP client sorted by Visits descending, added “Visits by branch, November” and attached “2,000 ahead of Valley” to Central. The editor applied Broadsheet, exported an image and tried a column version. The ranking reflects the impact on completing the assignment.

### Product 1

**Trying another chart type can undo the editorial work that made the chart useful.** UX and AX.

In Chart type, pick the suggested Column tile on the finished Bar. The saved column chart kept the headline, subtitle and theme. It lost the callout and Central's distinct color, and the visible order went back to Lake first. A fresh MCP read confirmed that the note and highlight were gone. Clicking Bar again brought the descending order back but left the annotation and highlight missing. Two Undos restored the original, which I verified with another read.

The gallery has a general warning about notes below the tiles, outside the starting view. The agent's `check_chart` preview for `chartType.choose` with `type: "column"` showed a single blue series, no annotation and “Checks: none.” A careful agent could compare the before and after reports. Neither the tile nor the report identified the specific work at risk.

**Expected behavior.** Trying Column shows how the same ranked branches, Central highlight and callout would look vertically before changing the saved Bar. If the new chart cannot keep an edit, the author and agent see which one. Cancel returns to the intact Bar without using Undo.

**Design review** · Friction **Agree** · Expected behavior **Partly agree**

A switch in orientation can preserve the Central note by swapping its category and value anchors. Keep compatible edits and name any losses on the tile and in the MCP preview. Test whether that warning plus Undo and Duplicate is sufficient before building a second comparison flow.

**Product change.** When a switch drops authored work, preview the alternative and name the consequences beside the choice. For this case, say “Removes the Central note and highlight. Returns to source order.” Offer “Keep current,” “Use Column” and an option to keep both designs. Preserve the branch, its note and rank across orientation changes wherever the same data point is still identifiable. Keep ordinary lossless switches fast. Give an MCP preview the same list of changes.

**Acceptance check.** Compare both orientations without changing the original revision. Cancel and reopen it with Central still first, emphasized and annotated. If anything must be dropped, the author and agent can name it before saving. See [type gallery](../../apps/web/src/steps/visualize/chart-type/TypeGallery.tsx) and [settings carried between types](../../packages/core/src/chart-types/carry-over.ts).

### Product 2

**The editor loses track of the bar the author clicked.** UX.

The canvas said “Click any part of the chart to change it.” Clicking the 8.7k Central bar on the initial one-color chart outlined all five bars. The tooltip knew it was Central. The selection announced “Selected Series.” Refine still showed axis controls. After scrolling to Colors, choosing Highlight emphasized Lake, the first row. The Highlighted bar menu let me correct it to Central.

Later, I chose Annotate, Text. The instruction changed to “Click the chart where the note goes.” Clicking inside the colored Central bar returned me to Refine without a text box. This happened repeatedly. Clicking empty plot space with Text active opened the expected inline editor. Clicking the headline also worked well, selecting the existing title in its editing field.

**Expected behavior.** Clicking Central and choosing Highlight emphasizes Central on the first try. With Text active, clicking that same bar opens a note attached to Central. Sorting moves the note with the branch.

**Design review** · Friction **Agree** · Expected behavior **Agree**

The clicked branch should determine the target, even when another row appears first. Give an active placement tool priority over ordinary selection. The reviewer verified the first-row default and relied on the walkthrough for click routing.

**Product change.** Use the same directness for marks as for headlines. Offer “Highlight Central,” “Add note to Central” and a separate way to edit all bars. When a placement tool is active, honor it before switching inspectors. Default the anchor to the clicked branch and let the author adjust the note's position separately.

**Acceptance check.** Starting with Lake first, click Central and highlight it without reselecting its name. Place a note on Central, sort by visits and confirm the note stays with Central. Undo each action independently. See [selection routing](../../apps/web/src/editor/canvas/selection-route.ts), [the first-name default](../../apps/web/src/steps/visualize/refine/HighlightRows.tsx) and [placement instructions](../../apps/web/src/steps/visualize/annotate/PlacementTools.tsx).

### Product 3

**A colleague returning to the editor cannot readily review what the agent changed.** UX and AX.

The MCP preview left revision 5 intact. One `change_chart` then saved revision 6 and returned separate descriptions for the sort, subtitle and callout. The live editor showed the new design. The Undo description was “3 changes (An agent).” Opening Assistant in this unconfigured session offered provider setup. The reviewer had no equivalent list there. Applying Broadsheet then made that theme edit the next Undo.

This is easy to manage while watching the agent work. A reviewer arriving later has to find the external conversation, infer the changes visually or step backward through subsequent work. The single Undo is valuable for reverting the whole proposal.

**Expected behavior.** A reviewer opening the chart after the theme change can see that the agent sorted the branches, added the November subtitle and attached the Central note. The reviewer can inspect that batch separately from the later manual edit without undoing either.

**Design review** · Friction **Partly agree** · Expected behavior **Partly agree**

A compact summary of the last agent batch would help a returning editor. Test whether that alone lets a reviewer account for the work before offering a previous-picture comparison. The reviewer could not locate the exact Undo wording in source.

**Follow-up verification.** The Undo description is assembled dynamically. The [MCP client label](../../apps/api/src/mcp/client-name.ts) supplies “An agent,” [outsideEditLabel](../../apps/web/src/charts/store-words.ts) combines it with the count, and the [history controls](../../apps/web/src/editor/HistoryButtons.tsx) expose “3 changes (An agent)” in the tooltip and accessible description. That confirms the wording. Whether a reviewer needs a persistent comparison remains open.

**Product change.** Give the editor a compact, reopenable summary of the last agent write. List the same edit labels the agent received, who made the change when known, and the affected chart revision. Let a reviewer inspect the affected setting or compare the previous picture without changing the saved chart. Start with one recent batch. Keep prompts and private assistant conversations out of shared history.

**Acceptance check.** A second reviewer can name all three changes after the theme edit, identify which work was manual and inspect the earlier state without creating another revision or setting up a model. See [outside edit labels](../../apps/web/src/charts/store-words.ts), [history controls](../../apps/web/src/editor/HistoryButtons.tsx) and [the write receipt](../../apps/api/src/mcp/results.ts).

### Product 4

**“Leave me both versions” is a normal editorial request the agent cannot complete directly.** AX and UX.

A person has Duplicate in the document menu. With MCP I rendered a proposed alternate headline as a social-size SVG. It included the new text and `list_charts` still showed the original at revision 7. That is a useful private preview. The ten advertised tools offered no way to save that proposal as another editable copy of the existing project.

I tried creating a second chart from the same five rows with a different title. That produced a new Clarity Bar in source order, without the subtitle, highlight or note. Rebuilding manually is particularly risky for a real chart because a normal read can return sampled, prepared rows and withholds hidden values. Those rows are insufficient for a faithful copy.

**Expected behavior.** An agent asked for a headline variation can return two editable chart links. The copy opens with the new headline and the original data, preparation, theme, sort, highlight and note. Editing the copy leaves the original untouched.

**Design review** · Friction **Agree** · Expected behavior **Agree**

Reconstructing a draft from `read_chart` can lose hidden data. Let the agent duplicate the saved document and return a new editable ID. Address [QA 20](#20-renaming-a-working-copy-changes-the-public-headline) so a working label such as “Copy of” stays out of the reader headline.

**Product change.** Let an authorized agent save a checked alternative as a new chart using the same duplication rules as the editor. Name the source ID and revision, return links to both, and identify the alternate without changing reader-facing copy by default. Copy the project within its existing access boundary. Do not send hidden cells back to the client or copy a private assistant conversation.

**Acceptance check.** Ask for a headline-only alternative. Both designs reopen for editing, and only the headline differs in the rendered result. The original revision remains unchanged. A stale proposal asks for review before copying. See [library duplication](../../apps/web/src/charts/library-actions.ts), [MCP tools](../../apps/api/src/mcp/tools.ts) and [the naming problem in finding 20](#20-renaming-a-working-copy-changes-the-public-headline).

### Product 5

**After Create chart, the most prominent pictures show other people's data.** UX.

The paste succeeded and OpenStudio selected a Bar. The next screen showed five spreadsheet rows, “Recipe / No steps,” filters and a large gallery of sample thumbnails. The author's bar chart was not visible. “A clear comparison” sounded close to the assignment, so I tried it. A new chart about two countries opened. The library now had the sample and the intact project called “What does your data show?” Reopening that project recovered the work.

There are also two ways forward. After visiting Layout and returning to Data, Visualize reopened Layout. Returning to Data again and clicking Proceed opened Chart type. Remembering a tab is useful, but “Proceed” gives no clue that these routes differ.

**Expected behavior.** After Create chart, the reporter sees a preview of Visits by Branch alongside the five imported rows and knows where to edit it. Opening an unrelated sample clearly starts a separate project. Each navigation action identifies its destination.

**Design review** · Friction **Partly agree** · Expected behavior **Partly agree**

Prioritize the author’s own chart and name the destination of Proceed. The walkthrough establishes that a sample opened another document and that the two routes differ. Watch first-time authors use the screen before concluding that sample prominence causes confusion or hiding examples by default.

**Product change.** Once data exists, use the most prominent space for a thumbnail of this chart with “Visits by Branch” and “Edit chart type.” Keep the editable grid and validation visible. Put unrelated examples behind “Open a separate sample.” Label the step button with its actual destination, such as “Choose chart type,” while retaining the last-tab shortcut.

**Acceptance check.** Give a first-time author this CSV and ask them to show the editor a comparison. Observe whether they reach their own chart, can name its measure and avoid creating an unintended second document. See [Data step](../../apps/web/src/steps/data/DataStep.tsx), [step navigation](../../apps/web/src/app/routes.ts) and [footer buttons](../../apps/web/src/steps/StepFooter.tsx).

### Product 6

**The agent cannot reliably fulfill or verify “Use Broadsheet.”** AX.

The new alternate chart's receipt said “Theme: Clarity, as new charts start. Change it with the theme operations.” Discovering the theme area offered only `theme.setLocale` and `theme.setDarkMode`. Previewing `theme.apply` returned “is not an operation agents can use.” In the editor, Visualize, Layout, Broadsheet applied the theme with one choice.

The saved project contained `theme.ref.id` of `broadsheet` and name “Broadsheet.” The 5,050-character `read_chart` response included detailed colors and typography but never named Broadsheet. The [agent guide](../../docs/agents.md) says the agent sees saved theme names. An agent checking compliance with a house style should not have to recognize a palette by its hex values.

**Expected behavior.** An agent can identify Broadsheet by name on the saved chart and apply it to the alternate when available. If only the editor can apply it, the agent knows that before attempting the edit and can give the author the exact path.

**Design review** · Friction **Agree** · Expected behavior **Agree**

The creation response sends agents to a theme operation they cannot use. Correct the instructions and report the saved theme name first. Allow agents to select available built-in themes by ID without requiring them to supply a private theme definition.

**Product change.** Fix the creation receipt first. Report the active theme's name and reference, what the agent can apply, and where the person can finish any unsupported step. Allow selection by stable reference for available built-ins. Treat unavailable custom fonts or private themes separately and keep their files private.

**Acceptance check.** A client can identify Broadsheet after a manual change, determine whether it can apply that style to the alternate, and either apply it faithfully or direct the author to the exact control without a refused call. See [`createdNotes`](../../apps/api/src/mcp/chart-tools.ts), [agent operation exclusions](../../packages/core/src/assistant/tools.ts) and [theme selection](../../apps/web/src/steps/visualize/layout/ThemeSection.tsx).

### Product 7

**Two different controls called Layout become hard to distinguish while editing.** UX.

At 1280 × 800, Refine opened with Horizontal axis and Vertical axis taking almost the whole visible inspector. Colors started at the bottom. After scrolling to Highlight, the tabs for Chart type, Refine, Annotate and Layout had disappeared above the panel. The remaining Layout button in the top bar offered “Move assistant to the right” and “Move inspector to the left.” The Layout tab inside Visualize was where I eventually found themes, motion and the footer.

**Expected behavior.** While editing Highlight, the author can switch directly to the chart’s theme controls. The command for moving workspace panels is visibly distinct and leaves the visualization unchanged.

**Design review** · Friction **Agree** · Expected behavior **Partly agree**

Two controls called Layout lead to different tasks. Rename the workspace menu to describe panel arrangement. Check whether authors can then reach the chart settings while scrolling before rearranging the inspector or pinning tabs.

**Product change.** Keep the four editing tabs reachable while scrolling the inspector. Rename the top-bar action “Arrange panels” and give the chart tab a label that exposes appearance, such as “Theme & layout.” For bars, expose common choices such as sort and color before detailed tick formatting, or jump directly to the relevant section on selection.

**Acceptance check.** From the Highlight selector, an editor can get to Broadsheet without scrolling back to the top or opening panel settings. Someone rearranging the workspace can tell that neither action changes the exported chart. See [top bar](../../apps/web/src/editor/TopBar.tsx), [Visualize tabs](../../apps/web/src/steps/visualize/VisualizeStep.tsx) and [chart layout](../../apps/web/src/steps/visualize/layout/LayoutTab.tsx).

### Product 8

**Publish makes a reporter looking for a PNG read through website setup.** UX.

With Phone preview selected, the first Publish screen showed checks, Download data, a prominent Download embed button, site address and HTML. The Image heading began at y=798 in an 800-pixel window. Export image began at y=1028 inside the scrollable panel. The document menu offered Download project and View JSON. None of the immediately visible download actions produced an image.

Once found, Social card updated the preview, showed the filename and reported 2400 by 1260 pixels at 2×. The downloaded PNG matched those dimensions. The sizing feedback is worth keeping.

**Expected behavior.** Opening Publish on a laptop immediately shows how to export a PNG. Choosing Social card at 2× displays the expected 2400 × 1260 image size and filename before download, without requiring a site address.

**Design review** · Friction **Agree** · Expected behavior **Partly agree**

Image export deserves a visible entry point. Put Image earlier or offer output choices at the top of Publish. Verify that someone preparing an embed can still reach it as easily before reorganizing the whole panel.

**Product change.** Put the output choices together at the top of Publish. Use the author's language, such as “Image for a story,” “Interactive embed” and “Reader data.” Reveal site address and code after someone chooses an embed. Keep applicable warnings and the data disclosure visible across paths. Keep an editable project backup clearly distinct from reader files.

**Acceptance check.** In the same viewport, someone can locate PNG export before scrolling and confirm the final dimensions before downloading. An experienced embed user can still reach the code directly. See [Publish section order](../../apps/web/src/steps/publish/PublishStep.tsx) and [image settings](../../apps/web/src/steps/publish/ImageSection.tsx).

### Product 9

**A text annotation asks an agent for a meaningless axis choice.** AX.

The agent had a concrete target, Central at 8,700 visits. The following proposed call was the third edit in the batch.

```json
{"name":"annotation.add","input":{"draft":{"kind":"text","x":"8700","y":"Central","text":"2,000 ahead of Valley"}}}
```

The preview refused the batch because `draft.axis` was missing. Adding `"axis":"x"` made it work. The operation description explicitly documents that the field is mandatory and ignored for text. The client supplied an incomplete input under today's rules. The product issue is that the agent has to make an arbitrary choice to express a perfectly specific note.

**Expected behavior.** The agent can attach “2,000 ahead of Valley” to Central at 8,700 using the point and note text alone. The preview shows the note on that bar, and the author can edit it in Annotate after saving.

**Design review** · Friction **Agree** · Expected behavior **Agree**

A required argument that the operation ignores makes agents guess. Accept a point and text without an axis for text notes. Continue accepting calls that already provide an axis.

**Product change.** Ask for the inputs that matter to each note kind. A point note needs its target and text. A reference line needs the relevant axis and value. Keep existing calls working. Include a short example using the active chart's field names or a point the client can select.

**Acceptance check.** The example above previews in a batch, attaches to Central and can be edited by hand. A missing meaningful anchor still gives a precise refusal. See [annotation tool descriptions](../../packages/core/src/assistant/tool-specs/annotation.ts).

### Product 10

**An unavailable animation looks ready to start.** UX.

On the five-branch Bar, Layout offered an enabled Create sequence button. It opened a large Sequence steps dialog showing Draw, Fade, None and a duration field. Inside, the message said only single-panel line charts support sequences and advised using a line mark without layers. Create was disabled. The branch comparison had no time axis. Changing it to a line just to animate it would suggest an order the data did not have.

**Expected behavior.** On the branch Bar, the author sees the available entrance effects and learns why a timed sequence needs a different chart before opening the step editor. An eligible line chart opens the editor ready to create a sequence.

**Design review** · Friction **Agree** · Expected behavior **Agree**

Explain eligibility where authors choose animation and keep entrance effects available. The reviewer confirmed the generic launcher label and relied on the walkthrough for what happened after opening it.

**Product change.** Set expectations before opening the dialog. Explain the difference between a simple entrance effect and a timed sequence in terms of the result a reader sees. For this chart, show the compatible motion settings first. Link to a suitable line example for learning without altering the current chart.

**Acceptance check.** A bar-chart author can identify which motion is available without opening a dead end. An eligible line chart still has a direct path into the step editor. See [sequence entry points](../../apps/web/src/editor/SequenceLauncher.tsx) and [the Layout tab](../../apps/web/src/steps/visualize/layout/LayoutTab.tsx).

### How to validate the product changes

Run the branch assignment twice, once with a reporter working alone and once with an agent preparing a draft for a second editor. Give both the same acceptance criteria. Central should be first and visibly distinct, its lead should be legible, and both designs should remain editable after reopening. Ask the second editor what changed without showing them the agent transcript. Record unintended documents, repairs after a chart-type change, and whether the reviewer can account for all three agent edits. These are proposed usability checks. The walkthrough establishes the observed behavior, not how many people would struggle with it.
