# RFC 11 · Keep editing controls within reach

[Execution order and status](README.md) · Product 7 · Product 10 · QA 21

Keep chart settings reachable while an author is editing. Distinguish a workspace change from a chart change and explain which motion the current chart supports.

## Product 7

Rename the [top-bar Layout menu](../../../apps/web/src/editor/TopBar.tsx) to "Arrange panels". Keep the [Visualize Layout tab](../../../apps/web/src/steps/visualize/VisualizeStep.tsx) as the destination for Broadsheet and motion. First try limiting scrolling to the panel body so the tab row stays reachable. Inspect the result before adding sticky behavior or rearranging controls.

At 1280 by 800, open Highlight on the [branch Bar](../friction-report.md#the-assignment), then reach Broadsheet directly without scrolling back to the start. Repeat with the inspector on either side and by keyboard. Moving panels leaves the project, Undo and PNG unchanged. Choosing a theme is an edit.

## Product 10

Use the same `sequenceCapability` decision as [Sequence steps](../../../apps/web/src/editor/SequenceSteps.tsx) in both [launcher variants](../../../apps/web/src/editor/SequenceLauncher.tsx). On an ineligible Bar, explain the line-chart requirement at the entry point and direct the author to the available Motion choices. Keep a reachable explanation for keyboard users. Never convert a branch comparison to a line automatically.

For an eligible line, keep direct creation. For a saved sequence that no longer plays, keep inspection, repair and removal reachable. Distinguish unsupported chart type from broken playback after refresh as described by [RFC 02](02-refresh.md). Use the same reason in agent guidance.

Check the toolbar and Layout with a Bar, a supported Line, a layered chart and a broken saved story. Verify entrance effects still work, reduced motion is honored and inspecting eligibility makes no edit.

## QA 21

The [design guide](../../../DESIGN.md) sets a laptop target with horizontal scrolling below 1024 px. The audit measured Search beginning beyond the document width at 390 px. The document width alone cannot establish whether a nested scroll area exposes it. The original reviewer disagreed with treating mobile reflow as required.

Defer phone authoring under the current [testing policy](../../../.claude/rules/testing.md). Retain the 390 px observation in the audit. Reopen it if the supported editor width changes. As part of Product 7, check Search, import, Visualize, the next step and the route back to Charts by pointer and keyboard at the supported 1024 px minimum. Treat an unreachable control there as a laptop defect. Keep Phone tests for the visualization and exported file.

## Verification

**Products 7 and 10 complete** · Tagged `friction-navigation-phase-1` at `20a22990`. See the [delivery log](../deliver-friction-navigation.md) for regression coverage and the release checks. The [final delivery](../deliver-friction-close.md) closes QA 21 under the existing 1024 px editor contract.

- At 1024 × 800 and 1280 × 800, with the inspector on either side, highlighting Central kept the Visualize tabs and Proceed in view. Layout opened directly by keyboard and pointer. Applying Broadsheet and then undoing twice restored the original chart. Moving the inspector alone changed neither the project download nor the PNG, compared byte for byte.
- At both sizes, Search, Create chart, Import data, Visualize, Proceed and the link back to Charts were reachable. The new menu label fit alongside a long document title. The toolbar explanation fit in the viewport and Escape returned focus to Sequence info.
- A Bar and an imported layered line explained the single-panel line requirement. A Bar still accepted the Subtle entrance effect. Both launchers on a supported line opened creation and respected reduced motion. A saved sequence with a missing point still opened for inspection, editing and removal. The regression tests also cover a missing series, a logarithmic axis and a saved sequence on an imported table.
- The modern and legacy MCP clients both saw the requirements and the entrance alternative in `list_operations`. The Bar refused `sequence.set`. Previewing `layout.setMotion` left the saved revision unchanged.

**QA 21 complete** · New chart and Public data stack below 1024 px and explain the minimum before input. A 390 px window previously held 595 px of intake in a nested scroll area. Intake now fits. The editor has one horizontal scroll area. A manual touch swipe reached Proceed. Search, results, import, Visualize, Proceed and the link back to Charts all worked at 390, 1024 and 1280 px. The automated tests cover resized desktop windows.
