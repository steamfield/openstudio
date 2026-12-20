# RFC 07 · Keep highlights and notes on the right mark

[Execution order and status](README.md) · Product 1 · Product 2 · Product 9

**Done.** [Editing delivery](../deliver-friction-editing.md) completed Products 2 and 9 after the first delivery preserved edits on rotation.

Use Central's identity throughout the [branch assignment](../friction-report.md#the-assignment). A click, a text note and a chart rotation should keep referring to Central even when the first row is Lake.

## Product 1

Preserve sort, highlight and note when Bar and Column use the same category and measure. In [carryOver](../../../packages/core/src/chart-types/carry-over.ts), recognize the orientation swap before checking anchor compatibility. Swap the category and value coordinates for a compatible point note, preserve its ID and text, and transfer the category sort and highlight to the new encoding. Check the result against the destination rows. Never transfer solely by screen position or numeric coincidence.

Return specific consequences from the actual `chartType.choose` candidate. The editor shows them in a [confirmation dialog](../../../apps/web/src/steps/visualize/chart-type/TypeChange.tsx) when the author chooses a gallery tile or suggestion. MCP operation previews report the same losses. For example, "Removes the Central note and returns to source order." Allow cancellation before a lossy change. Recheck if the project changes while the author decides. Keep a lossless switch immediate and reversible.

Limit the first release to the orientation pair and warnings for incompatible transfers. A full two-up comparison can wait. [RFC 09](09-drafts.md) covers retaining both documents. A chart change remains one history entry.

## Product 2

With Text armed, a mark click places a note before [ordinary selection routing](../../../apps/web/src/editor/canvas/selection-route.ts) can switch tabs. With no tool armed, identify the clicked category and offer "Highlight Central" alongside series controls. Pass it to [Highlight](../../../apps/web/src/steps/visualize/refine/HighlightRows.tsx) instead of choosing the first row. Keep existing title focus, keyboard cycling, empty-plot placement and Escape.

Pass `onMarkClick` through [the chart mount](../../../packages/mount/src/chart.ts). OpenChart 9.18 already reports Central through `event.datum` while `onSelect` reports the series.

Only the editor preview opts into the callback. Keep the series as the mount's selected element and attach a transient category to that selection in the editor. Clear it on deselection, another series or a chart change. Reset it through [perChartReset](../../../apps/web/src/editor/state/per-chart.ts) and revalidate after outside edits, Undo, Redo and mount updates. Cover the per-chart state contract. Verify the image mount and embed have no editing handler and that table and map interactions remain unchanged.

Verified the placement focus fix in [OpenChart #214](https://github.com/tryopendata/openchart/issues/214) on 9.18.1. Studio now offers the clicked category in Refine. OpenStudio owns the decision to anchor a branch note to its measured value. Offer a selected-mark action for that precise anchor while retaining ordinary free placement. A tooltip string or the nearest bar in the DOM is unreliable. For repeated labels or multiple series, require a unique target or present a choice. Keep generated identities out of notes and published files.

## Product 9

Split text and reference-line variants in the [agent schema](../../../packages/core/src/assistant/tool-specs/annotation.ts) and [input parser](../../../packages/core/src/operations/annotate.ts). For text, require kind, x, y and nonblank text. Accept a legacy valid axis. Validate an axis where it determines a reference line or range. Keep existing stored annotations readable.

```json
{"name":"annotation.add","input":{"draft":{"kind":"text","x":"8700","y":"Central","text":"2,000 ahead of Valley"}}}
```

## Acceptance

Start with Lake first. Click Central, apply Highlight and then use Text on the same bar. Sort descending. Undo and redo each operation. The note stays with Central and the selected bar remains distinct. Run the JSON above through preview and commit on a clean Bar. Reject a missing point and verify the batch makes no changes.

Switch to Column and back, reopen and compare the rendered marks, note ID, text and order with the original. For an incompatible assignment, check the precise losses in both clients. Cancel without a revision change. Repeat with duplicate labels, a stale selection, keyboard navigation and a fresh MCP read.

## Verification

Ran the Product 9 call above in local mode on the five branches with Lake first. Chart and Phone previews showed the note and left revision 1 unchanged. Omitting `y` on the second call of a batch refused the entire batch. The valid note saved at revision 2. A stale rename against revision 1 failed. The same note passes through both MCP protocol versions. Core tests cover older calls that include an axis, line and range anchors, invalid axes, empty text and undo labels.

With Lake first, clicked Central in the built editor at 1024 and 1280 px. **Highlight Central** picked out only Central. **Add note to Central** stored the anchor at 8,700 visits. After sorting, undoing and redoing all three edits, canceling Donut, rotating to Column and back and reloading, the note had the same ID, text and anchors. With Text armed, a click inside the bar focused free placement and stayed on Annotate.

[Mark selection](../../../apps/web/src/editor/state/selected-mark.ts) requires a single-series Bar or Column and one unambiguous category with a finite plotted value. A repeated or blank category and a generated identity get no shortcuts. The selection is temporary. Leaving Visualize clears it. The [browser tests](../../../apps/web/src/steps/visualize/refine/MarkActions.browser.test.tsx) cover the choice, draft isolation, value colors and Undo. Existing keyboard navigation and general controls remain available. The [follow-up](../deliver-friction-editing.md#follow-ups) describes the limit on keyboard activation of a specific mark.
