# Plan: Target the right chart and mark

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Status: Done for ROI ranks 19–23 and 26 on 2026-12-17. Started: 2026-12-17. Timebox: none. Landing branch: deliver/friction-editing.
Gate: `bun run gate`. Filtered tests: `bun run test -- <path>` and `bun test apps/api/tests/mcp`. Typecheck: `bun run typecheck`.
Runner: plain commands plus rr for CI shards. Worktree setup: `bun install --frozen-lockfile`.

## Spec

Complete the remaining [mark edits](friction-improvements/07-marks.md) and [agent discovery](friction-improvements/08-agent-discovery.md) in one author and agent handoff. The RFCs already received independent product and technical reviews. Keep presence rules and the project format intact. Built-in theme application stays in the editor, as allowed in RFC 08. An agent can read the current style and explain how to change it.

## Contracts

Use the existing exported operations and their typed input errors. No lane calls new code in another lane. A text note may omit axis on the wire. The editor can continue to supply a valid axis. Invalid anchors and stale revisions leave the whole project unchanged. Preserve the allowlist and existing visibility tie-break. No private theme objects or fonts in MCP. The editor alone opts into mark clicks. Invalid or ambiguous targets leave the general controls available.

The landing branch owns the shared chart-tools.ts receipts, their expected responses, the theme summary, integration tests and guides. The four Opus lanes start at the common local main revision a39bf0bc in T3 isolation. Run their tests there and the cross-lane checks on the landing branch.

## Phases

### Phase 1: Edit Central from the canvas and MCP
Scaffold: 2d71ea73
Tag: friction-editing-phase-1

Demo: Start local mode using help, create the five branches, click Central, highlight and annotate, switch to Broadsheet, read the result and preview a source credit from a background tab.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/assistant/, packages/core/src/operations/annotate.ts, packages/core/src/operations/annotate.test.ts, packages/core/src/operations/annotation-input.test.ts, packages/core/src/operations/annotation-range.test.ts, packages/assistant/src/, apps/api/tests/mcp/change-tools-annotations.test.ts | RFC 07 | | opus | merged | t3/split-annotation-schemas | Axis-free text passes preview and commit |
| b | M | apps/api/src/mcp/tools.ts, apps/api/src/mcp/inspect-tools.ts, apps/api/src/mcp/change-tools.ts, apps/api/src/mcp/chart-target.ts, apps/api/src/mcp/operation-areas.ts, apps/api/tests/mcp/tools.test.ts, apps/api/tests/mcp/inspect-tools.test.ts, apps/api/tests/mcp/change-tools.test.ts, apps/api/tests/mcp/chart-tools-read.test.ts, apps/api/tests/mcp/open-chart.test.ts, apps/api/tests/mcp/chart-target.test.ts, apps/api/tests/presence/ | RFC 08 | | opus | merged | t3/mcp-discovery-qa | Discovery and safe retargeting work |
| c | M | apps/api/src/main.ts, apps/api/src/cli/, apps/api/tests/cli/ | RFC 08 | | opus | merged | t3/cli-help-before-startup | Both usage pages exit successfully |
| d | M | packages/mount/src/, apps/web/src/editor/, apps/web/src/steps/visualize/refine/, apps/web/src/steps/visualize/annotate/, packages/embed/src/runtime-charts-and-tables.browser.test.ts, apps/web/src/test/branches.ts, apps/web/src/test/fixtures/branches-projects.ts | RFC 07, DESIGN.md | | opus | merged | t3/mark-highlighting-text-anchors | Central actions survive valid edits only |

#### Lane a brief

Split annotation.add into its text, line and range schemas. Parse an omitted axis only for text. Keep the existing editor draft usable and preserve stable IDs and undo labels. Test valid legacy calls, absent or invalid axes, incomplete and blank notes, both references, the assistant schema and an MCP preview, save and refused batch. Revert the parser and schema independently to prove coverage.

#### Lane b brief

Derive the list_operations area enum from the exposed set. Offer text for credits, preserve unfiltered lists and bounded unknown-area errors. Test both protocol eras and a rename preview without revision, then a pinned preview that writes nothing. Check current code before changing the earlier fix for sequence-only wording. Align target descriptions and the missing-tab message across MCP. Test explicit IDs across visibility changes and pinned edits. Break enum publication, missing-tab wording and preview guards separately.

#### Lane c brief

Route exactly --help and local --help before any startup work. Generate public options from LOCAL_OPTIONS in cli/help.ts. Test both commands against a temporary home with success, full stdout, no stderr or file creation, invalid arguments and unchanged startup. Remove dispatch and expose dev-proxy to prove the tests catch both.

#### Lane d brief

Pass onMarkClick through chart mount only when requested. Derive a unique mark from the datum and prepared bindings, retain series selection and offer Highlight Central and a precise text note. Honor armed placement, free placement and Escape. Revalidate transient selection on changes, Undo, Redo and outside writes. Reset on deselection, chart switch and import. Test Lake first, repeated labels, invalidated and changed selection, sorting and orientation, exact anchors, placement focus, Undo, keyboard selection, embed and export isolation. Break datum handling, priority, reset and highlight defaults to prove coverage. Check laptop layouts at 1024 and 1280 pixels.

## Log

- Adopted reviewed RFCs 07 and 08. No new operation or storage format. The landing branch verifies real browser and CLI/MCP behavior together.

- Lane c passed both help forms with a fresh home and no files left behind. The local page links to the published agent guide. Corrected the accounts exception for public URLs and described the data logged by --log-mcp-args.
- The normal chart read now names its resolved ID explicitly. A client previously had to extract it from the editor link to pin an edit. The shared context omits raw themes because they may contain a private logo. MCP uses the same theme reference as Layout.

- Lane b kept the existing preview and sequence write checks separate. The preview error now identifies the proposed operation. The SDK rejects unknown areas at schema validation. A malformed object with a null toString produced “No default value” during review, so the refusal now asks for an area name without coercing input. Confirmed both hidden-tab paths in the browser.
- In local mode the example command listed all ten tools at its printed address. The editor applied Broadsheet at revision 2. An unpinned MCP read returned the same chart ID and the saved theme without its definition. Reload showed Broadsheet in use.

- Lane a accepts axis-free point notes. Reference lines and ranges still require an axis but can omit unused anchors. Restoring the old parser failed all three new MCP tests. The integrated annotation, assistant and provider schema suites passed.
- Replayed the [RFC 07 example](friction-improvements/07-marks.md#verification) and [RFC 08 tab handoff](friction-improvements/08-agent-discovery.md#verification) with a live local folder. Used Chromium with focus emulation off so that opening a second tab actually hid the first. A pinned source edit appeared only on the original chart.

- Lane d shares branch fixtures and accessible locators between the state and browser suites. Accepted the two test helpers outside the initial file list.

- At 1024 and 1280 px the inspector showed Central's actions after a click. Replayed highlight, exact note, descending sort, three Undo and Redo steps, Donut cancellation, rotation and reload. The saved note retained its ID and coordinates. With Text armed, a click kept focus in the inline editor and saved the clicked position on Central.
- Fixed two issues found by hand. An unfinished note followed the author to the next category. A long branch name made both action buttons extend past the inspector. The field now resets per target. The 516 px group now fits its 295 px container, with the full category visible in the heading and the complete button names available to assistive technology.
- The Opus review found no blockers. The selection now drops if a transform fails, the direct and picker highlights share value-color handling and Undo, and three route and assistant-state checks have separate cases. Added refusal cases for blank categories and generated IDs.
- Kept the mount's single deselection callback. Clear worked on an ordinary one-color bar and after rotating a selected Bar to Column. The existing browser test protects that contract. Dispatching a second clear would hide a lost callback.
- Checked the aggregate concern against OpenChart 9.18.1. With a field present, an encoding-level count drew the same two values and widths as the original Bar. A count transform produced 1 for each branch in both the drawing and prepared rows. The new test checks the transformed value. There is no shortcut for a value channel without a field.
- The first gate exposed a mismatch in the assistant handoff. Its example for a Year and Rate line had changed to a horizontal branch note. Kept both examples, with an axis-free Peak note first for the line demonstration.
- A second Opus review confirmed the seven corrections and found no regression in the fixes. The review and hands-on checks covered the same five-branch example used by the editor and MCP.

## Verification

At `friction-editing-phase-1`, all 12,707 Vitest cases passed locally and across the six Linux CI shards. The local gate passed lint, typechecking, site checks, 1,902 server tests, five embed build tests and 173 editor Playwright cases. An unrelated service held port 4322. Ran the final site stage separately with `PORT_E2E=14322 PORT_ROUTES=18788 bun run test:site`. The build, 125 site cases and 23 route checks passed. The separate nested deployment checks passed as well. MCP conformance matched the existing baseline for both protocol versions.

The first Linux run had 11 browser failures, including the assistant example fixed above. After the full Linux run passed, all 11 passed in five consecutive focused runs on the same host with two workers. The other ten failures did not reproduce. No wait or assertion was relaxed.

The [tracker](friction-improvements/README.md) now counts 26 of 36 findings complete. Start with [RFC 09, QA 20](friction-improvements/09-drafts.md#qa-20) to make the effect of library edits on public titles clear.

## Follow-ups

OpenChart 9.18.1 cycles through chart parts with the keyboard but only sends the clicked datum on pointer activation. A keyboard author can use **Color by → Highlight → Highlighted bar** and **Annotate → Add with values**. Consider keyboard access to the same per-category shortcuts in Studio. No change to the engine's click semantics is required for this release.
