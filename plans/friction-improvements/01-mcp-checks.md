# RFC 01 · Check the right revision and frame

[Execution order and status](README.md) · QA 10 · QA 19

An agent that asks to check Draft A can get a clean report for Draft B. Reject that request before drawing. Then make the dimensions in a successful check reproducible in a second call.

## QA 10

[Plain checks](../../apps/api/src/mcp/inspect-tools.ts) currently discard the revision when attaching boundaries. Resolve the target once. Compare any supplied revision with the record returned by `readLiveChart` before attaching a copy. Return a stale error with a request to read again and compare. Never retry a pinned check against a newer revision.

| Request | Expected result |
| --- | --- |
| Plain check, no revision | Check the live snapshot and return its ID and revision. |
| Plain check, revision supplied | Require the ID for a pinned request, as render does. Reject a missing ID or a mismatch. |
| Check or render proposed edits | Require both fields. Label the base revision and identify the result as an unsaved preview. |
| Write with feedback | Label the saved revision, including when the picture fails. A later edit cannot relabel this report. |

Requiring an ID alongside a revision tightens the current plain-check contract. Update [tool discovery](../../apps/api/src/mcp/tools.ts) and the [agent guide](../../docs/agents.md). A revision number alone can match a different chart when tab visibility changes. Preserve unpinned exploration.

## QA 19

Use the [browser Phone export](../../apps/web/src/editor/commands/image-export.ts) as the reference. Its [preset](../../packages/core/src/export-options.ts) sets width 320 and lets content resolve the height, respecting authored height. The server advertises 320 by 400, can use 480 as a fallback and returned a 515.2-high SVG. A plot budget and a finished picture have different heights. Align the automatic sizing inputs with browser export. Never force a 400 px output. Keep explicit dimensions as a fixed frame for charts. Tables retain content height.

Keep the [internal layout checks](../../packages/core/src/render-report/sizes.ts) for sequence validation separate from the dimensions promised by a file. Label a check-only viewport if the engine cannot resolve an export size. Resolve the preset and effective `imageSpec` once in core. Use the same dimensions, font measurements and chrome rules in [server rendering](../../apps/api/src/mcp/render.ts) and report compilation. Report input dimensions separately from the measured final SVG bounds and actual PNG pixels after scaling. Use the existing layout result where available. If a final bound requires drawing, respect render limits and label estimates or unavailable bounds honestly. Never render every step just to populate a receipt.

For a settled step, add optional `stepId` to `check_chart` with the same pinning and withholding rules as SVG. Resolve that destination at both widths through the sequence engine. Keep base and step dimensions separate. A step PNG remains unsupported. Use the same fonts in parity checks. Identify fallback fonts when they differ.

## Verification

1. Save Draft A at revision 1, rename it at 2 and request 1 through plain check, change preview and render. Each refuses. Repeat after a browser Undo saves another revision. An unpinned read and check agree on the latest ID and revision.
2. Replay the [Census line](../friction-report.md#opendata-replay) and [sequence](../friction-report.md#sequence-replay). Compare Phone inputs and resolved bounds with the SVG viewBox for base and step. For the base, also download the actual browser Phone PNG at 1x and compare its pixel dimensions after rounding. Use a matched font set. A mismatch with that file fails the check even if both MCP tools agree. Exercise a tall title, explicit dimensions and the 1,568 px PNG cap. Use the measured file as the oracle.
3. With rendering unavailable, require a labeled estimate or explicit refusal. A failed map load or withheld step must never look like a passed proof.
