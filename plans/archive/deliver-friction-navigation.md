# Plan: Keep chart settings and motion within reach

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Started: 2026-12-17. Timebox: none. Landing branch: deliver/friction-navigation.
Gate: `rr gate`. Filtered tests: `bun run test -- <path>` and `bun test apps/api/tests/mcp/inspect-tools.test.ts`. Typecheck: `bun run typecheck`.
Runner: plain commands and rr vitest-ci. Worktree setup: `bun install --frozen-lockfile`.

## Spec

Deliver [RFC 11](friction-improvements/11-editor-navigation.md), ranks 31 and 32, as one editor change. The RFC already received product and technical review. Keep QA 21 deferred. Do the laptop check at the supported minimum. QA 13 requires connected accounts. Annual continuity in QA 15 is independent.

## Contracts

Base 5ff3ec38. Retain the browser preferences and the chart undo boundary. Arrange panels moves the workspace. Layout edits the chart. Keep controls reachable by pointer and keyboard, with the inspector on either side.

Use OpenChart sequenceCapability on a clone of the current base spec. Keep the full editor lazy. An unsupported chart gets guidance before the steps dialog. A saved story always keeps its editing path, including after refresh broke its playback. Keep the existing operation refusals for invalid sequences. No automatic conversion, new state on disk or extra calls to providers. The landing branch owns the agent operation description, docs, integration and verification. Agent guidance belongs at discovery, with precise engine refusals already returned on a write.

## Phases

### Phase 1: Reach chart settings and choose a supported animation
Scaffold: 00dfd2f7
Tag: friction-navigation-phase-1

Demo: Open a Bar, highlight Central and switch to Layout. Choose Broadsheet and see the Motion options. Open a line with dates and series and choose Animate.

Test cases:
- At 1280 by 800 scroll to Central's highlight in Refine. Layout stays reachable and Broadsheet opens. Confirm both sides and the 1024 minimum by eye. Existing docking, reload, reveal and Undo cases stay green.
- A Bar has an inline explanation in Layout and a keyboard-accessible explanation in the toolbar. Neither opens Steps or makes an edit. Motion still works.
- Reject a line with missing series and a layered chart. Keep direct creation for a supported line and preserve repair and removal for saved steps. Preserve reduced motion, Social and non-chart behavior.
- MCP list_operations explains the same eligibility and entrance alternative. Existing operation and playback refusal cases stay green.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/editor/TopBar.tsx, apps/web/src/editor/Shell.tsx, apps/web/src/ui/Tabs.tsx, apps/web/src/steps/visualize/VisualizeStep.tsx, apps/web/src/editor/panel-layout.browser.test.tsx, e2e/assistant-lazy.spec.ts | contracts, DESIGN.md | apps/web/src/editor/navigation.browser.test.tsx | opus | merged | t3/arrange-panels-scroll | Docking, scroll and keyboard cases pass |
| b | M | apps/web/src/editor/SequenceLauncher.tsx, apps/web/src/editor/CanvasToolbar.tsx, apps/web/src/editor/SequenceSteps.tsx, apps/web/src/steps/visualize/layout/LayoutTab.tsx, apps/web/src/editor/SequenceSteps.browser.test.tsx, apps/web/src/editor/SequenceLauncher.browser.test.tsx, apps/web/src/editor/SequenceViewEditor.browser.test.tsx | contracts, packages/core/src/sequence.ts | apps/web/src/editor/history.browser.test.tsx | opus | merged | t3/sequence-capability-ui | Supported, unsupported and saved paths pass |

#### Lane a brief

Rename the top menu and trigger to Arrange panels. Keep Layout in Visualize. Confine scrolling to the body, preserving tab state, keyboard, reveal, Social scope, Publish and the footer. Keep other tab sets unchanged. No new persistence. Test ordinary and keyboard access after scrolling, moving and hiding. Update both old button locators. Revert the name and the scroll fix separately to prove the tests. Run bun run test -- panel-layout panel-reveal navigation.browser ui/actions and bun run typecheck. Inspect at 1024 and 1280 for clipping, overlap and unreachable controls during integration.

#### Lane b brief

Replace the toolbar heuristic and unsupported Create sequence with the engine decision. Keep Steps and Edit steps for saved stories. On an ineligible chart explain inline by Motion, and offer a keyboard-accessible Sequence info popover in the toolbar using the existing Popover. Explain a single-panel line needs dates, numeric values and a color series. Direct authors to Layout and Motion for an entrance effect. Do not promise conversion. Keep tables, maps and Social behavior. Preserve all dialog defenses for saved or changing projects. Revert toolbar, Layout and saved-sequence guards separately. Run bun run test -- SequenceSteps SequenceLauncher SequenceViewEditor history.browser and bun run typecheck. Verify controls and wrapping at both laptop sizes during integration.

## Log

The panel currently scrolls the tab row offscreen. The toolbar checks only the line mark and temporal axis, while Layout offers Create sequence for every chart. The existing Step editor delegates eligibility to OpenChart. Captured both laptop sizes before edits.

## Follow-ups

QA 21 stays deferred until the editor supports phone authoring.

Profile large-chart edits if editor latency becomes an issue. A cheap engine-supported eligibility check could avoid cloning the rows for unsupported charts.

## Evidence before integration

The T3 isolated branches use the shared base 5ff3ec38. The landing branch holds the additional read-only tests at 00dfd2f7. Check ownership relative to the common base before merging each branch. The integrated run repeats both sets of tests.

- The original Refine scroll moved Layout from y = 48 to y = −332 at 1280 × 800. The original toolbar offered Animate on a temporal line without a series field. The old MCP description omitted the entrance alternative. All three cases failed before the fixes.
- The local MCP server reported the new requirements through both modern and legacy list_operations. A five-branch Bar refused sequence.set, previewed layout.setMotion with subtle and stayed at its original revision. A linked point missing from a saved sequence produced a playback warning on a supported chart. Import kept the layer on a separate layered line.
- Before integration, 63 MCP cases, 1,346 core and assistant cases, 5 API documentation cases and 8 test-layout cases passed. The test map now includes the first Visualize-level test. The original editor produced the same project and PNG bytes after moving the inspector. Repeat the check after the UI changes.

### Panel navigation

Accepted 50a99270. The scrolling layout is opt-in on Visualize. Publish and other tab sets retain their previous behavior. The Social size panel scrolls below its scope choice. The pointer regression passed alone, the related tests passed 69 cases, and typecheck and lint passed with two existing site CSS warnings.

At 1024 × 800 and 1280 × 800, the five-branch Bar retained identical project and PNG bytes across moving the inspector. The long-title header fit at both sizes. Highlight Central left Layout visible on both edges. Keyboard End on Refine reached Layout, and Broadsheet appeared without a scroll back. Undo restored the theme and highlight separately. Closing the test page immediately after Undo once left the previous highlight on disk. Waiting for Saved and comparing the restored project before reopening verified the round trip.

### Choosing motion

Accepted a57a1114 with three integration changes. The editor selector supplies the base specification. Both launchers share the eligibility result for it, and the dialog remains lazy. SequenceLauncher owns the field and its explanation so a map or table without a sequence skips the capability check. Saved sequences retain their toolbar controls even when the imported base is a table.

The first integrated tests failed on a Bar, a layered line, a logarithmic axis and a saved story on a table. A Bar and an imported layered line now explain the single-panel line requirement, a missing series gets field guidance, and other failures keep the engine remedy. The six related files passed all 33 cases and typecheck passed. Reverting each launcher guard and the pinned panel or Social body individually broke its regression test.

### Integrated checks

Manually exercised the local editor and MCP server at both laptop sizes. The [RFC verification](friction-improvements/11-editor-navigation.md#verification) records the routes and outcomes. The project and PNG were identical before and after docking at 1,945 and 69,721 bytes respectively. Focus returned after dismissing the toolbar explanation. Both entry points on the monthly line opened with reduced motion. The saved story still exposed Edit view and Confirm removal. Neither route raised a browser error.

All six changed sequence cases passed individually after failing on the previous guidance or missing controls. The test layout check passed eight cases and the embed manifest and gzip budget passed five.

### Review and release checks

The Opus review of 5ff3ec38 through dd9e333c found no blockers. Two suggestions received separate checks.

- Keep the engine as the authority for eligibility. It already refuses non-line marks before compiling. Adding a second list of supported marks to the editor could diverge when the engine changes. A shared weak cache limits the clone to once per distinct base specification across the two launchers. Cloning a synthetic four-field, 20,000-row chart took a median 5 ms over 11 samples in local Chromium. Track large-chart edit costs as a follow-up.
- Keep the short explanation for an author considering a new sequence. A saved sequence bypasses that explanation entirely and opens the existing dialog, which shows the specific engine error and remedy. The two messages cannot appear for the same saved state. Tests pin the messages before and after removal.

Nine of ten distributed gate jobs passed. The shell test was still checking whether the outer inspector could scroll. The new built-editor check turns the wheel over Refine, verifies that the body moved, and compares both the tab row and footer geometry. It still checks page height on all three steps. Reverting the inspector to outer scrolling left the panel at zero and failed the new check. Restoring the change passed the case alone.

The affected Playwright group passed all 22 cases after the shell test correction. The second Opus review confirmed the check exercises the scrollable body and found no regression. Typecheck and the test layout check passed again. The product files were unchanged from the gate, which passed 13,202 Vitest cases, 2,019 server cases, the other Playwright groups and site and deployment checks. Lint reported the two existing site CSS warnings.

The additional six-shard Linux run passed 13,198 of 13,202 tests. The swap-coordinates and region-center cases timed out clicking View JSON. The county picker timed out clicking Refine. In each case the click log reached a visible and enabled control. The local embed case timed out awaiting a CSV link. Earlier Linux logs contain failures for three of these exact cases. All four passed five times on that Linux host with the same React modes and timeouts in a smaller run. The failures under concurrent load remain unresolved. No retries or waits were changed.

**Done** · `friction-navigation-phase-1` at `20a22990`. The [tracker](friction-improvements/README.md) puts annual gaps next. QA 13 still needs live provider verification.
