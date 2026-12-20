# RFC 06 · Make table images and totals reconcile

[Execution order and status](README.md) · QA 3 · QA 4 · QA 24

**Done.** Verified OpenChart 9.18.1 with the eight routes in the editor, downloaded images, extracted embed and live MCP. Totals use the saved per-column flags. Switching away from Table retains those choices for re-enabling the total row. New fields start excluded. A real refresh added Cost and a hide, rename and restore changed Trips to Rides. Only Rides totaled, at 6,307. Search updates the sum across all matching rows. A 500-row table exceeded the image limit and kept its interactive embed with an explicitly labeled five-row fallback.

Default to a complete static table. Five visible routes adding to 4,154 trips cannot explain an unlabeled 6,307. Make the export scope explicit even when the live preview is on page two.

## QA 3

Show the row count and a static proof beside Image. For PNG and SVG use all prepared rows with the saved sort, independent of transient search and pagination. Build an export-only copy with `pagination: false`. Apply [imageSpec](../../../packages/core/src/export-options.ts) normally. Keep the all-rows policy out of that shared function because [interactive embeds](../../../packages/embed/src/runtime.ts) also call it.

Match the chosen width. In OpenChart 9.18 static cards and priority layouts below 400 px keep only priority 1 columns, falling back to the first column when none qualify. Interactive readers can expand details. A static image cannot. Show the actual omitted names, including any selected sum, and let the author export that disclosed Phone view or choose a wider size. Never restore hidden source columns. Check the rendered SVG, since the compiled table alone can still list every column.

Use one static-table preparation step for [browser measurement and export](../../../apps/web/src/editor/commands/image-export.ts), [MCP render](../../../apps/api/src/mcp/inspect-tools.ts) and [write pictures](../../../apps/api/src/mcp/results.ts). Compare output with the promised scope. Refuse an unexplained crop. Retain the server's pixel cap. If an image fails after saving, return the saved revision and explain the failure.

Bound the work before mounting a large table. Reject clearly oversized requests using row count and minimum row height, then reuse `largestScale` on actual dimensions for raster limits. Offer a smaller scale, a narrower selection or the reader CSV. Update [image link checks](../../../packages/core/src/table/image-links.ts), which assume page one. Respect their 200-link budget and flag incomplete checks.

Keep the [embed fallback](../../../apps/web/src/editor/commands/embed-download.ts) usable for large interactive tables. When the full static table exceeds its budget, use an explicitly labeled excerpt with a row count and omit totals on that fallback copy. Keep this label in the fallback itself, including when scripts fail. Preserve live search, pagination and totals. Defer an author-selectable current-page export.

## QA 4

The [totals operation](../../../packages/core/src/operations/table-settings.ts) accepts only `show`. First identify all summed columns in Refine and MCP and warn that numeric identifiers and rates are included. Let the author turn totals off. Avoid a recommendation to sum every number.

OpenChart 9.18 already supports `ColumnConfig.total: false` and sums filtered rows across pages. A standalone two-row check returned 2,000 trips, then 800 for a search matching Route 19. Extend the Studio operation, agent schema and settings to choose Trips. Validate shown numeric targets by key and index where a field repeats.

Store the choice on the existing column configurations. Write `total: true` on selected columns and `false` on all others. Distinguish legacy implicit totals by the absence of any explicit flag. Retain imported partial settings as authored. If the last selected column disappears, disable the row with a notice. Keep new columns excluded while an explicit selection remains. No new envelope field is needed.

Carry those flags through [updateSpec](../../../packages/core/src/project.ts), source columns and [hidden settings](../../../packages/core/src/table/columns.ts). Cover rename, reorder, hide/show, add/delete, replacement, recipe output rebuilds in [prepareSpec](../../../packages/core/src/prepare-spec.ts), header and transpose resets and [Table creation](../../../packages/core/src/chart-types/table.ts). Reuse settings for an unambiguous surviving column. If a rebuild loses identity, turn off totals and request a new choice. Keep the old boolean API and its unconfigured default.

Use `totalRow.label` for scope where it fits. Show the matching row count with search. The separate renderer defect in [OpenChart #213](https://github.com/tryopendata/openchart/issues/213) hides even an explicit label when the first cell has a sum. The routes fixture works with Route excluded. Ship selection independently and keep the numeric-first label check open until the renderer fix is verified. Do not change the engine's default aggregation or pagination policy.

## QA 24

Give [column alignment](../../../apps/web/src/steps/visualize/refine/ColumnAlignField.tsx) a full row. If the choice still clips, wrap it with a visible focus ring. Retain the accessible single-choice group. Check other instances before changing the shared segmented control. This part can ship independently of OpenChart.

## Acceptance

Use the [routes table](../friction-report.md#routes-table), hide Dispatcher and set page size five. Move to page two. At Desktop, compare the file with the proof for all eight routes and Trips 6,307. At Phone, verify the proof names omitted columns and that the downloaded image matches it. Check both priority and scroll layouts. Verify that the embed still pages five at a time and its fallback shows either all rows or the promised labeled excerpt. Check all supported static formats and an over-limit export.

Select Trips only. Confirm no totals of 343, 718.0 or 29.30. Search Downtown in both editor and embed and verify "1 matching route" and 800 trips. Clear search to restore 6,307. Add a numeric field after choosing Trips, then hide, restore and rename Trips. Only the selected measure can total after reopening. Test zero matches and legacy documents. At 1536 by 960 and minimum inspector width, read and select Automatic, Left, Center and Right by pointer and keyboard.

### Iframe and search checks

The live iframe measures the initial page with its controls. The ZIP download does not need this measurement. At 768 px, the generated snippets reserved 537 px for eight routes and 487 px for 500 stops with five rows per page. The extracted pages measured 536.59 and 486.59 px. The full-table fallback or labeled excerpt has separate dimensions. A live MCP attempt to re-enable an empty totals choice left the saved revision unchanged.

[OpenChart #216](https://github.com/tryopendata/openchart/issues/216) tracks an incorrect search announcement in the standalone renderer. Keep the Studio correction until the renderer announces the full match count.
