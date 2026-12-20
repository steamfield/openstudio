# RFC 05 · Show what the first chart measures

[Execution order and status](README.md) · QA 7 · QA 17 · QA 8 · Product 5

**Done.** [Delivery checks](#delivery-checks) cover assignment, comparison, units and the Data preview.

After import, show the author's own data and the measure OpenStudio chose. Make the same assignment visible to an agent before either starts styling the chart.

## QA 7

For the [two-state example](../friction-report.md#two-state-comparison), show "2023 by State. 2024 is available." A single-value Bar is reasonable when its scope is explicit. For the [routes sheet](../friction-report.md#routes-table), suggest Trips ahead of Route. Keep Route available for labeling and deliberate assignment.

In [automatic assignment](../../../packages/core/src/chart-types/assign.ts), demote likely identifiers only when a plausible alternative exists. Use a conservative combination of heading and values. Uniqueness by itself would penalize valid measurements. Keep manual assignments authoritative. When the choice is ambiguous, ask the author to choose and let an agent see the candidates. Read actual assignments from the completed chart for the first preview and [creation receipt](../../../apps/api/src/mcp/chart-tools.ts). Exclude hidden alternatives.

## QA 17

[Values](../../../apps/web/src/steps/visualize/chart-type/ValuesPicker.tsx) should say how many fields the active type accepts. A Bar selection replaces its current measure. Offer Grouped bar for multiple compatible measures. Pass a complete assignment with State as label and 2023 and 2024 as values in one `chartType.choose`. Also describe the long-form alternative with a grouping field in MCP discovery.

Show a refusal at the active tile, keep focus there and leave the original chart intact. Use the same loss warning as [RFC 07](07-marks.md) once available. Avoid automatically converting every pair of adjacent years into a comparison.

## QA 8

The [percentage preset](../../../apps/web/src/steps/visualize/refine/number-formats.ts) for values on a 0 to 100 scale drops the unit. Show a real formatted cell beside each choice. Render 92 as 92% on that scale and 0.92 as 92% on the fractional scale. A fixed decimal count may add trailing zeroes. Use the literal suffix format `.1f%`, verified in OpenChart 9.18 with 92 producing 92.0%. Keep `.1%` for fractions and leave the generic `.1f` decimal format intact.

Use recognized column formats for defaults on new charts. Preserve explicit formats on saved charts. Identify dollars on the Sales axis even with compact ticks. Keep numeric inputs unchanged and avoid guessing a currency when the import is ambiguous.

## Product 5

In [Data](../../../apps/web/src/steps/data/DataStep.tsx), show a preview of Visits by Branch next to the imported grid and keep validation in view. Label samples "Open a separate sample" and replace Proceed with "Choose chart type" where that is the destination. Visualize can still resume the last tab. Use the existing preview or thumbnail path with a text fallback when a thumbnail is unavailable. Test prominence before removing or collapsing samples.

## Verification

Give first-time authors the [branch assignment](../friction-report.md#the-assignment) and the starter example. Record which project opens, the measure they name, help requests and whether they reach four grouped marks. Compare with a fresh MCP creation and checked operation. Verify an intentional numeric label and a sheet of distinct sales values.

Check 92 and 0.92 through table, Phone details, embed and PNG. Verify the dollar cue on the [monthly sheet](../friction-report.md#monthly-spreadsheet) and unchanged values in calculations. Test a hand-authored format after reopen. Verify the percent symbol appears exactly once.

### Delivery checks

On 2026-12-17, the editor and HTTP MCP replay both picked 2023 by State, offered 2024 and produced four marks after an explicit Grouped bar choice. Undo restored Bar. The routes sheet picked Trips, and the monthly sheet showed dollars. At 1024, 1280 and 1536 px the Data screen kept the assignment and separate sample action visible. The small preview needed 300 × 200 to keep the five branch labels legible.

Phone details, the downloaded PNG and the extracted embed all displayed 92.0% for both 92 percentage points and a fraction of 0.92 with their respective presets. A saved format survives refresh. The project does not record who picked the format, so a refresh cannot safely replace it. This was a scripted and visual replay. First-time authors' help requests and preferences about samples still need participant research.
