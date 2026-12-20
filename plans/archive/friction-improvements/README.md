# OpenStudio friction improvements

## Progress and next work

**36 of 36 findings addressed across 11 RFCs.** The [final delivery](../deliver-friction-close.md) covers [live OpenData recovery](10-opendata.md#qa-13), [missing years](10-opendata.md#qa-15) and [narrow-window access](11-editor-navigation.md#qa-21). No ranked item remains open. The editor keeps its 1024 px minimum. Drawing a break without extra observations is a separate engine question.

**Shipped on 17 December 2026** in [`a0791bf3`](https://github.com/steamfield/openstudio/commit/a0791bf3d934ddd83a6580ca30e9097fcdd63f38). Cloudflare deployed the [editor](https://studio.steamfield.io/app/). [CI](https://github.com/steamfield/openstudio/actions/runs/50209805348) and the [Docker build](https://github.com/steamfield/openstudio/actions/runs/50209805218) passed. The [before-and-after UX review](ux-review.md) rates the audited workflows **5.5 → 8.5 out of 10** and lists the next user checks.

The [OpenChart 10 release check](../deliver-friction-close.md#openchart-10-release-candidate) covers the v9 project replay, v10 defaults, reader files and MCP compatibility. It adds no ranked item.

The [navigation delivery](../deliver-friction-navigation.md) completed ranks 31 and 32. The [OpenData delivery](../deliver-friction-opendata.md#qa-16-integration-and-evidence) covers both import paths and checks on downloaded files.

The [drafts delivery](../deliver-friction-drafts.md) completed ranks 24, 25, 33 and 35. The [editing delivery](../deliver-friction-editing.md) completed ranks 19–23 and 26. The [output delivery](../deliver-friction-output.md) completed ranks 11–15, 18, 27 and 28.

The [first delivery](../deliver-friction-first.md) covered ranks 1–3 and OpenChart 9.18.1. The [publishing delivery](03-publishing.md#verification) covered ranks 4–6. The [map delivery](04-map-repair.md#verification) completed ranks 7, 16 and 17 together by request. The [refresh delivery](02-refresh.md#verification) completed ranks 8–10.

| Completed | Verified behavior | Remaining work in this RFC |
| --- | --- | --- |
| [01 · QA 10 and QA 19](01-mcp-checks.md#verification) | Pinned inspections refuse outdated revisions. Checks identify the file size for the base or a settled step and distinguish it from the layout inputs. | Complete |
| [02 · QA 1, QA 11, QA 2 and QA 14](02-refresh.md#verification) | The editor and MCP preview a replacement, disclose changed headings and check playback. Reimport repairs a missing input while stale output stays blocked. | Complete |
| [07 · Products 1, 2 and 9](07-marks.md#verification) | Authors can highlight and annotate the clicked category. Rotation preserves compatible edits. Agents can add a point note with its coordinates and text. | Complete |
| [03 · QA 9, QA 18 and Product 8](03-publishing.md#verification) | Working downloads disclose hidden fields and generated IDs. Publish and MCP distinguish reader files. Three buttons move keyboard focus to the chosen output. | Complete |
| [04 · QA 5, QA 6 and QA 12](04-map-repair.md#verification) | Match previews sums, averages and spelling edits. Publish and MCP distinguish matched names from regions with values. | Complete. A weight picker and persistent aliases remain outside this RFC. |
| [05 · QA 7, QA 8, QA 17 and Product 5](05-first-chart.md#verification) | Data and the creation receipt name the measure. New charts retain recognized units. Authors can compare two years from the chart picker. | Complete |
| [06 · QA 3, QA 4 and QA 24](06-table-output.md#acceptance) | Images include every row and disclose narrow layouts. Authors choose columns to sum and see how many rows match their search. Alignment fits the inspector. | Complete |
| [08 · QA 22, QA 25, QA 26 and Product 6](08-agent-discovery.md#verification) | CLI help works before startup. Agents can discover operations, identify the visible target and report the saved theme. | Complete. Apply a different theme in the editor. |
| [09 · QA 20, Product 4, QA 23 and Product 3](09-drafts.md#verification) | Duplicates keep their public title. Restored charts have direct links. MCP can copy a pinned revision. A fresh browser can review the latest agent batch. | Complete for one batch on the running server. |
| [10 · QA 13, QA 16 and QA 15](10-opendata.md#verification) | Stopping and reconnecting preserve the question. Only approved plans retain the query. Annual checks preserve the reader CSV and distinguish time from categories. | Complete within the supported drawing options. |
| [11 · Products 7 and 10, QA 21](11-editor-navigation.md#verification) | Arrange panels moves the workspace. Layout remains in reach. The toolbar and Layout explain unavailable sequences and keep saved steps accessible. | Complete. Intake fits a narrow window and the laptop workspace scrolls inside the app. |

After each delivery, update this summary, the [feedback tracker](#feedback-tracker) and the affected RFCs. Resume at the highest-ranked actionable item.

The [audit](../friction-report.md) records 26 QA findings and 10 product findings at `25141ca1`. It preserves the original expectations, replay data and [independent design review](../friction-report.md#product-and-design-review). These 11 proposals group the work by the decision an author or agent needs to make. The statuses below track implementation. Three independent reviewers checked the overall plan and the RFCs before implementation.

## Execution order

The queue ranks individual changes by expected return. Errors that can reach readers unnoticed come first, especially when one small change protects several workflows. Reproducible failures carry more weight than untested preferences. Reach is inferred from authoring paths because there is no usage telemetry.

The size estimates cover the first change in each group. Small means a local change using an existing contract. Medium means coordinated changes across surfaces. Later work in the same RFC can be much larger.

| Start | RFC | Group status | First change | Why here |
| ---: | --- | --- | --- | --- |
| 1 | [01 · Check the right revision and frame](01-mcp-checks.md) | Done | QA 10 · Small | A stale approval survives handoff. The revision guard is local to MCP. |
| 2 | [02 · Replace data without publishing stale figures](02-refresh.md) | Done | QA 1 · Medium | One broken filter can leave old figures in every output. Block stale results first, then add the larger replacement preview. |
| 3 | [07 · Keep highlights and notes on the right mark](07-marks.md) | Done | Product 1 · Small | One type change can discard a finished callout. Start by preserving compatible anchors in core. |
| 4 | [03 · Choose a file and see what it contains](03-publishing.md) | Done | QA 9 · Small | The reader policy already exists. Showing it at download can prevent sharing hidden notes. |
| 7 | [04 · Explain missing regions and repair duplicates](04-map-repair.md) | Done | QA 5 · Small | Bad advice changes a survey result. Correct that first, then reuse the match report in Publish. |
| 11 | [05 · Show what the first chart measures](05-first-chart.md) | Done | QA 8 · Small | A supported format corrects the percentage preset. Then fix misleading roles in the starter chart. |
| 14 | [06 · Make table images and totals reconcile](06-table-output.md) | Done | QA 3 · Medium | A cropped image can mislead readers. Column selection already exists in OpenChart, so Studio can ship it independently. |
| 20 | [08 · Make agent setup and commands discoverable](08-agent-discovery.md) | Done | QA 22 · Small | Describing the available commands removes repeated trial calls. Most clients can recover today without losing work. |
| 24 | [09 · Keep copies separate and review agent edits](09-drafts.md) | Done | QA 20 · Small | Correct public headings before handing a draft to another editor or agent. Keep the review limited to the latest batch. |
| 29 | [10 · Resume a public-data task and verify its source](10-opendata.md) | Done | QA 13 · Medium | Verified live cancellation and reconnection. QA 15 at rank 34 covers the resulting line. |
| 31 | [11 · Keep editing controls within reach](11-editor-navigation.md) | Done | Product 7 · Small | Keep editing controls reachable at laptop widths. QA 21 covers narrow intake at rank 36. |

**Start** is the rank of the first item in that RFC. Work down the item queue below. The RFC number stays fixed when priorities change. If a dependency blocks one part, continue with the next unblocked item and return to the blocked part after verification.

## Feedback tracker

Each finding links to its original observation. Its RFC link opens the proposed behavior. Update the item and group rows together. When reranking, update the Start column to match the first item in each group.

Use **Planned** for proposed work and **Validate** for an open product question. Move work to **In progress** when it starts. Mark **Blocked** with the dependency or **Deferred** with a reason and revisit condition. Mark an item **Done** with a PR or verification result. Close the group when all items are verified or explicitly deferred, and name any deferrals.

| ROI rank | Evidence | Surface | RFC | Outcome to verify | Status and evidence |
| ---: | --- | --- | --- | --- | --- |
| 1 | [QA 10](../friction-report.md#10-a-stale-revision-passes-a-plain-mcp-check) | AX | [01](01-mcp-checks.md#qa-10) | Refuse stale checks and identify the inspected revision. | Done · Both MCP eras, stale after restore and live check at revision 2. |
| 2 | [QA 1](../friction-report.md#1-a-failed-refresh-leaves-old-figures-in-exports-and-calculations) | UX + AX | [02](02-refresh.md#qa-1) | Flag stale rows on reopen, stop reader output and support a later repair. | Done · Reopened a broken chart, restored Region from Area, downloaded 120 and 180 and computed 300 through MCP. Undo blocks output again. |
| 3 | [Product 1](../friction-report.md#product-1) | UX + AX | [07](07-marks.md#product-1) | Keep Central first, highlighted and annotated when switching orientation. | Done · Rotated the annotated Bar to Column. The editor and MCP both named the three losses for Pie. Cancel and Undo preserved the original edits. |
| 4 | [QA 9](../friction-report.md#9-a-source-csv-can-send-hidden-notes-to-the-wrong-audience) | UX | [03](03-publishing.md#qa-9) | Identify hidden fields and generated IDs before a working CSV leaves Data. | Done · Monthly source retained Staff note and IDs. Reader CSV and embed contained only Month and Sales. |
| 5 | [QA 18](../friction-report.md#18-an-agent-cannot-tell-the-author-exactly-what-will-leave-the-project) | AX | [03](03-publishing.md#qa-18) | Let agents inspect the fields readers receive. | Done · Compared four live revisions with the exported files. The optional 2024 download, missing selection and off state were distinct. |
| 6 | [Product 8](../friction-report.md#product-8) | UX | [03](03-publishing.md#product-8) | Expose PNG and embed entry points together on a laptop. | Done · At 1280 × 800, keyboard navigation reached both sections. The 2× Social card matched the displayed filename and measured 2400 × 1260. |
| 7 | [QA 5](../friction-report.md#5-map-repair-recommends-an-unweighted-mean-for-percentages) | UX | [04](04-map-repair.md#qa-5) | Explain equal row weights and preview Ohio at 50%. | Done · Ohio preview showed 50% with equal weights. The guide works through the 18% pooled rate. |
| 8 | [QA 11](../friction-report.md#11-preview-your-data-commits-a-replacement-and-drops-incoming-fields) | UX + AX | [02](02-refresh.md#qa-11) | Preview extra and ignored columns without saving. | Done · Cancel kept revision 1. Keeping 2025 added it to Data and left it out of the reader CSV. A routine MCP write named the ignored year. |
| 9 | [QA 2](../friction-report.md#2-a-mapped-replacement-can-label-2025-observations-as-2024) | UX + AX | [02](02-refresh.md#qa-2) | Show where 2025 values will land and let the author update the heading. | Done · The Maryland sample showed 109,500. Choosing Rename changed the binding in one save. Undo restored the chart. MCP rejected a mismatched confirmation. |
| 10 | [QA 14](../friction-report.md#14-refreshing-a-timed-chart-can-leave-its-saved-steps-unusable) | AX | [02](02-refresh.md#qa-14) | List every affected step and distinguish drawing from playback. | Done · Preview named east and back. Static output was labeled. After repair the downloaded embed played to back at four seconds. |
| 11 | [QA 8](../friction-report.md#8-data-recognizes-units-that-the-visualization-loses) | UX | [05](05-first-chart.md#qa-8) | Keep percentage scale and currency legible in reader output. | Done · [Phone, PNG and embed](05-first-chart.md#delivery-checks) showed 92.0% for both 92 points and 0.92 with the corresponding formats. |
| 12 | [QA 17](../friction-report.md#17-the-starter-chart-recommends-a-multi-select-that-is-actually-single-select) | UX + AX | [05](05-first-chart.md#qa-17) | Explain single-value Bar and offer the two-year Grouped bar. | Done · [Editor and MCP replay](05-first-chart.md#delivery-checks) produced four grouped marks for two years. Undo restored Bar. |
| 13 | [QA 7](../friction-report.md#7-the-suggested-chart-can-answer-the-wrong-question) | UX + AX | [05](05-first-chart.md#qa-7) | Name the measure and avoid suggesting route identifiers as values. | Done · [New charts](05-first-chart.md#delivery-checks) picked Trips on the routes sheet and showed dollars on the monthly sheet. |
| 14 | [QA 3](../friction-report.md#3-the-table-image-shows-one-page-and-totals-every-page) | UX | [06](06-table-output.md#qa-3) | Export all rows and disclose the columns visible at the chosen width. | Done · [Desktop and Phone files](../deliver-friction-output.md#log) matched their proofs. The 500-row image was refused and the interactive embed remained available. |
| 15 | [QA 4](../friction-report.md#4-totals-treat-every-number-as-additive) | UX + AX | [06](06-table-output.md#qa-4) | Choose Trips alone for totals and state which rows count. | Done · [Routes replay](../deliver-friction-output.md#log) summed only Trips. Downtown showed 800 and clearing search restored 6,307. |
| 16 | [QA 6](../friction-report.md#6-a-map-can-match-every-place-name-and-still-omit-a-state) | UX + AX | [04](04-map-repair.md#qa-6) | Report colored regions separately from matched names. | Done · Editor and MCP showed four, five and six regions with values. Verified the PNG, legend, accessible labels and CSV. |
| 17 | [QA 12](../friction-report.md#12-the-duplicate-place-fix-fails-when-two-spellings-name-one-region) | UX + AX | [04](04-map-repair.md#qa-12) | Normalize Texas and TX before summing to 53. | Done · Texas and TX became 53. Cancel, Undo and reopen worked. A refresh exposed both spellings again in Publish and MCP. |
| 18 | [QA 19](../friction-report.md#19-phone-is-a-different-proof-depending-on-the-tool) | AX | [01](01-mcp-checks.md#qa-19) | Make Phone checks and renders reproducible for the same view. | Done · [Phone replay](../deliver-friction-output.md#log) measured a 320 × 547 browser PNG and a 640 × 1094 MCP PNG for the same chart. |
| 19 | [Product 9](../friction-report.md#product-9) | AX | [07](07-marks.md#product-9) | Accept a point note without a meaningless axis. | Done · Both protocols preview and save a note at Central, 8,700. A missing coordinate aborts the batch. |
| 20 | [QA 22](../friction-report.md#22-operation-discovery-makes-a-simple-edit-expensive) | AX | [08](08-agent-discovery.md#qa-22) | List operation areas up front and give relevant preview errors. | Done · The text area lists the source operations. A preview error names the proposed edit. |
| 21 | [QA 25](../friction-report.md#25-a-background-editor-is-described-as-absent) | AX | [08](08-agent-discovery.md#qa-25) | Explain how to target a background chart safely. | Done · A pinned credit edit landed on the hidden chart after a tab switch. |
| 22 | [QA 26](../friction-report.md#26-the-command-to-start-an-agent-session-has-no-built-in-help) | AX | [08](08-agent-discovery.md#qa-26) | Show local CLI help without starting the server. | Done · The local binary and npm entry agree on both help forms and an invalid flag. |
| 23 | [Product 6](../friction-report.md#product-6) | AX | [08](08-agent-discovery.md#product-6) | Report the saved theme and offer an accurate path to Broadsheet. | Done · Applied Broadsheet in Layout and read its name and ID after reload. |
| 24 | [QA 20](../friction-report.md#20-renaming-a-working-copy-changes-the-public-headline) | UX + AX | [09](09-drafts.md#qa-20) | Make public title edits explicit and catch the starter question. | Done · The Census PNG, embed title and ZIP folder kept the headline. Repeated Publish links focused Title. |
| 25 | [Product 4](../friction-report.md#product-4) | UX + AX | [09](09-drafts.md#product-4) | Save an editable alternate without recreating it from sampled rows. | Done · Only the requested headline changed in a full Broadsheet copy. A stale pin created nothing. |
| 26 | [Product 2](../friction-report.md#product-2) | UX | [07](07-marks.md#product-2) | Use the clicked branch for Highlight and Text. | Done · Clicked Central with Lake first, then verified the highlight and note after sorting, rotation and reload. |
| 27 | [QA 24](../friction-report.md#24-right-alignment-is-clipped-at-the-default-inspector-width) | UX | [06](06-table-output.md#qa-24) | Fit all four alignment choices in the inspector. | Done · [At 1024 and 1536 px](../deliver-friction-output.md#log) all four choices fit. Keyboard navigation moved from Right to Center. |
| 28 | [Product 5](../friction-report.md#product-5) | UX | [05](05-first-chart.md#product-5) | Show the imported chart and name where each action leads. | Done · [At three laptop widths](05-first-chart.md#delivery-checks) the assignment and separate sample action stayed in view. |
| 29 | [QA 13](../friction-report.md#13-public-data-setup-saves-a-chart-before-it-has-data-then-loses-the-task) | UX + AX | [10](10-opendata.md#qa-13) | Explain setup, resume pending work and stop empty exports. | Done · Stopped a local model and reconnected to OpenData after a real 401. The first import saved before the usual delay. |
| 30 | [QA 16](../friction-report.md#16-the-opendata-handoff-loses-the-recipe-for-reproducing-a-chart) | UX + AX | [10](10-opendata.md#qa-16) | Accept the OpenData handoff and distinguish credit from query history. | Done · [12-row replay and file checks](../deliver-friction-opendata.md#qa-16-integration-and-evidence) |
| 31 | [Product 7](../friction-report.md#product-7) | UX | [11](11-editor-navigation.md#product-7) | Distinguish panel arrangement from chart appearance. | Done · At both laptop widths Layout stayed visible after Highlight. Docking left the project and PNG identical. |
| 32 | [Product 10](../friction-report.md#product-10) | UX | [11](11-editor-navigation.md#product-10) | Explain sequence eligibility before opening the dialog. | Done · Both launchers explained unsupported charts and opened eligible lines. A broken saved sequence retained repair and removal. Both MCP protocols identified Motion. |
| 33 | [QA 23](../friction-report.md#23-a-successful-backup-restore-leaves-duplicate-titles-with-no-visible-origin) | UX | [09](09-drafts.md#qa-23) | Identify restored copies without overwriting later work. | Done · Restored both archived charts by ID alongside three existing entries. Removing the last filtered copy revealed the originals. |
| 34 | [QA 15](../friction-report.md#15-the-same-public-series-can-imply-two-different-time-intervals) | UX + AX | [10](10-opendata.md#qa-15) | Explain missing years per series and preserve imported axis choices. | Done · Both views exported the same 12 observations. Restoring Utah left only Maryland flagged. |
| 35 | [Product 3](../friction-report.md#product-3) | UX + AX | [09](09-drafts.md#product-3) | Let a reviewer identify the last agent batch after a manual edit. | Done · A fresh browser showed the agent batch at revision 2 after a personal save at revision 3. An independent reviewer identified all three changes. |
| 36 | [QA 21](../friction-report.md#21-at-a-narrow-width-the-next-step-can-be-off-screen) | UX | [11](11-editor-navigation.md#qa-21) | Verify access below 1024 px. | Done · Verified Search and the path back to Charts at 390, 1024 and 1280 px. |

## Shared decisions and dependencies

- Derive readiness in core. RFC 02 owns stale preparation and invalid playback. RFC 10 adds pending data. RFC 03 displays those results at the output choices. RFC 01 identifies the inspected snapshot. A clean layout cannot overrule blocked data.
- Apply [the repository invariants](../../../AGENTS.md). Keep one operation path, one undo entry per accepted batch and no writes during preview. Use existing store attribution, publication filtering and geometry rules. Preserve the [MCP boundary](../../../docs/mcp-architecture.md) and assistant withholding. Update client discovery and guides with any contract change.
- RFC 05 can reuse RFC 07’s loss warnings when updating picker help. RFC 09 preserves public titles for both editor and agent copies. RFC 10 reuses the replacement assessment for an existing document. The later-reviewer exercise passed with an independent agent. The [signed-in OpenData replay](../deliver-friction-close.md#qa-13--recover-a-waiting-draft) verified recovery and a first import.

### OpenChart dependencies

Studio uses OpenChart `10.0.0-rc.1`. The first three issue reproductions failed on 9.18.0 and first passed on 9.18.1. The map described 2 of 51 regions with values, the total kept “All trips” beside 2,000 and an armed click over Central focused the text box and produced one edit.

| Issue | Affected check | Work that stays in OpenStudio |
| --- | --- | --- |
| [#212 · Map coverage in alt text](https://github.com/tryopendata/openchart/issues/212) | RFC 04, QA 6 | [Verified](04-map-repair.md#verification) · Partial coverage stays publishable. Match and Publish flag duplicates. |
| [#213 · Missing total label](https://github.com/tryopendata/openchart/issues/213) | RFC 06, QA 4 | [Verified](06-table-output.md#acceptance) · Trips totaled 6,307 across eight routes in both exports. Searching Downtown showed 800. |
| [#214 · Placement loses focus](https://github.com/tryopendata/openchart/issues/214) | RFC 07, Product 2 | [Verified](07-marks.md#verification) · Central gets the highlight and exact note. Armed Text keeps keyboard focus and free placement. |
| [#216 · Search announces the page count](https://github.com/tryopendata/openchart/issues/216) | RFC 06, QA 4 | Open. [Reproduced on v10 RC](https://github.com/tryopendata/openchart/issues/216#issuecomment-7827865721). The standalone table announced two of three matches. Studio corrects the announcement and displays the total. |

OpenChart already accepts a literal percent suffix, filters table totals across pages and distinguishes categorical from elapsed time. Choosing a display scale, deciding that a year is missing and interpreting weights belong to the authoring workflow. Keep the upstream requests limited to behavior reproducible without Studio.

## Review decisions

The product review moved orientation changes up to third and deferred phone authoring. The technical reviews made browser export the reference for Phone sizing and separated static tables from interactive embeds. Routine refreshes keep their one-call path. Risky replacements require acknowledgment of the specific consequences. The [original review](../friction-report.md#product-and-design-review) remains intact, including its earlier assumption that selective totals needed new engine support. OpenChart 9.18 already provides that control.

## Verification before closing a group

Use the [replay inputs](../friction-report.md#replay-inputs) and [branch assignment](../friction-report.md#the-assignment). Compare real CSV, embedded payload and images with a fresh client read and a reopened editor where applicable. Record the build, fixture and result in the tracker. For schema or storage changes, include legacy input, a refusal and a concurrent edit. Follow [testing guidance](../../../.claude/rules/testing.md) and [visual checks](../../../.claude/rules/ux-polish.md).

For uncertain design choices, give five authors the same tasks without hints. Record wrong artifacts, accidental projects, requests for help and unaided recovery. Ask a second editor to explain the agent's work without the external transcript. Use these observations to rerank the remaining work. A wrong result presented as current blocks completion of the affected item.
