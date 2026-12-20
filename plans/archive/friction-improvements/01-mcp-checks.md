# RFC 01 · Check the right revision and frame

[Execution order and status](README.md) · QA 10 · QA 19

**Done.** QA 10 guards the requested revision. QA 19 uses the named export width and distinguishes the layout input, final SVG bounds and raster pixels. [Delivery checks](#delivery-checks) include actual browser files.

## QA 10

[Plain checks](../../../apps/api/src/mcp/inspect-tools.ts), renders and previews now use [readInspection](../../../apps/api/src/mcp/chart-target.ts) to compare the revision before attaching boundaries. Verified stale pins after a save and a restore in both MCP protocol eras. A stale check asks the caller to read again.

| Request | Expected result |
| --- | --- |
| Plain check, no revision | Check the live snapshot and return its ID and revision. |
| Plain check, revision supplied | Require the ID for a pinned request, as render does. Reject a missing ID or a mismatch. |
| Check or render proposed edits | Require both fields. Label the base revision and identify the result as an unsaved preview. |
| Write with feedback | Label the saved revision, including when the picture fails. A later edit cannot relabel this report. |

Requiring an ID alongside a revision tightens the current plain-check contract. Update [tool discovery](../../../apps/api/src/mcp/tools.ts) and the [agent guide](../../../docs/agents.md). A revision number alone can match a different chart when tab visibility changes. Preserve unpinned exploration.

## QA 19

Use the [browser Phone export](../../../apps/web/src/editor/commands/image-export.ts) as the reference. Its [preset](../../../packages/core/src/export-options.ts) sets width 320 and lets content resolve the height, respecting authored height. The server advertises 320 by 400, can use 480 as a fallback and returned a 515.2-high SVG. A plot budget and a finished picture have different heights. Align the automatic sizing inputs with browser export. Never force a 400 px output. Keep explicit dimensions as a fixed frame for charts. Tables retain content height.

Keep the [internal layout checks](../../../packages/core/src/render-report/sizes.ts) for sequence validation separate from the dimensions promised by a file. Label a check-only viewport if the engine cannot resolve an export size. Resolve the preset and effective `imageSpec` once in core. Use the same dimensions, font measurements and chrome rules in [server rendering](../../../apps/api/src/mcp/render.ts) and report compilation. Report input dimensions separately from the measured final SVG bounds and actual PNG pixels after scaling. Use the existing layout result where available. If a final bound requires drawing, respect render limits and label estimates or unavailable bounds honestly. Never render every step just to populate a receipt.

For a settled step, add optional `stepId` to `check_chart` with the same pinning and withholding rules as SVG. Resolve that destination at both widths through the sequence engine. Keep base and step dimensions separate. A step PNG remains unsupported. Use the same fonts in parity checks. Identify fallback fonts when they differ.

## Verification

1. Save Draft A at revision 1, rename it at 2 and request 1 through plain check, change preview and render. Each refuses. Repeat after a browser Undo saves another revision. An unpinned read and check agree on the latest ID and revision.
2. Replay the [Census line](../friction-report.md#opendata-replay) and [sequence](../friction-report.md#sequence-replay). Compare Phone inputs and resolved bounds with the SVG viewBox for base and step. For the base, also download the actual browser Phone PNG at 1x and compare its pixel dimensions after rounding. Use a matched font set. A mismatch with that file fails the check even if both MCP tools agree. Exercise a tall title, explicit dimensions and the 1,568 px PNG cap. Use the measured file as the oracle.
3. With rendering unavailable, require a labeled estimate or explicit refusal. A failed map load or withheld step must never look like a passed proof.

### Delivery checks

On 2026-12-17, the OpenData Census line used Inter Variable in the local editor and HTTP MCP. The first replay downloaded a 320 × 547 PNG while the check still said 320 × 400. The corrected check measured a 320 × 511.9 layout, a 320 × 547.1 SVG and a 640 × 1094 MCP PNG. The Playwright case decoded the 1x browser PNG at 320 × 547 and read the actual SVG viewBox. The Regional rates base SVG measured 320 × 522.95. East measured 320 × 507.35. Only the base offers PNG.

A longer title, an authored 630 px height, a table and a map all matched their browser files. The test suite checks explicit sizes and the 1,568 px cap. Without a renderer the report labels its check viewports and declines a settled proof. A withheld or unknown step gets a refusal. Previews leave the file unchanged.

For cross-client comparisons use a named preset. Chart size in the editor follows the preview width. The server has no preview and still uses the saved dimensions or a 768 × 480 chart frame. A map defaults to 768 × 500 and keeps its 500 px height for Phone. Recheck the Phone download case on OpenChart upgrades because the server models the browser's automatic plot budget.
