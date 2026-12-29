# Plan: Keep work safe and large charts usable on reload

Completed 29 December 2026. The user approved merging, pushing and deploying after review and checks.
Started: 2026-12-29. Timebox: none. Landing branch: deliver/safer-reloads.
Gate: `timeout 4800 rr gate`. Filtered tests: `timeout 1000 rr test <path>`. Typecheck: `timeout 1200 rr check`.
Runner: rr. Run the full gate once after integration per AGENTS.md.
Worktree setup: `bun install --frozen-lockfile`

## Spec

Convert [reviewed RFC 38](technical/38-editing-recovery.md) at 1ee7e753. The independent Opus critique and reproduction already ran. Keep timing, revision semantics, saved formats and storage unchanged. Only warn when losing real work. Check the keyboard observation independently on Linux. In OpenChart, a separate single-capability change on deliver/measure-reuse from 777ad996 will reuse SVG measurement in the right document and release it without retaining mounts. Verify the built dependency in a disposable integration run before release. No external publication without approval.

## Contracts

No new public interfaces. Reuse the existing native beforeunload cancellation contract. Owner saves, typed notice text, pending final writes and downloadable unsaved files have independent lifetimes. Keep the existing failed-save notice and single-file history policy. Errors continue through the existing refusal paths. A lost connection must not hide a recoverable file. No new storage or copy buttons. For OpenChart preserve MeasureTextFn and font invalidation, per-key width correctness and cleanup on successful, rejected and superseded mounts. No change in chart geometry.

## Phases

### Phase 1: Reopen a chart safely and reorder the bars

Scaffold: da064526735d3c89aea30e8429f4c851fbf780c8
Tag: safer-reloads-phase-1

Demo: Keep rejected Bus text in the library, cancel reload, dismiss and reload. Load the saved 1,200-row income chart, reach Refine and move District 2 ahead of District 1 with the keyboard, then Undo.
Test cases: kept text in editor, viewer after lock loss, library and two successive drafts, removal on last dismissal, save handoff, failure download and dismissal, correct owner and pending lifecycle. Keyboard test depends on a confirmed product failure.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/app/CellDrafts.tsx, apps/web/src/app/notices.ts, apps/web/src/app/unload.ts, apps/web/src/editor/autosave.ts, apps/web/src/editor/EditorNotice.tsx, apps/web/src/library/useLibraryNotice.ts, apps/web/src/editor/leave-chart.browser.test.tsx, apps/web/src/editor/live-grid.browser.test.tsx | contracts, apps/web/src/app/StoreProvider.tsx | existing guard cases | opus | merged | deliver/safer-reloads-1a | Unload protection follows unsaved work |
| b | M | apps/web/src/ui/ReorderList.tsx, apps/web/src/steps/visualize/refine/SortingSection.tsx, apps/web/src/steps/visualize/refine/SortingSection.browser.test.tsx, plans/keyboard-reload.md | contracts, RFC 38 C | keyboard ordering | opus | merged | deliver/safer-reloads | Linux result isolated with evidence |

#### Lane a brief

Implement RFC 38 A and B. Cover kept text while in the editor (including after lock takeover), the library provider across chart switches and multiple independently dismissible drafts. Keep active inputs and clean viewers as today. Cover owner leave-write from unmount through success or failure, including navigation to another chart, overlapping writes and a library notice with a real held download. Cancel native beforeunload while any of these is at risk. Stop on success or dismissal when no other reason remains. Do not resurrect a dismissed held file on Back or prompt on a history message alone. Do not add a recovery queue. Stopped server, unserializable file and unrelated library notices keep existing behavior. No extra writes or timing changes. Use the existing command and notice contracts. A small app/unload.ts may own common listener registration if needed. Test the actual observable state and cancelability. Existing scaffold assertions are read-only. Extend the two owned test files for additional cases per repository rules. Mutations: drop the viewer text protection, stop guarding before a pending save settles, warn on history alone, dismiss a single draft and lose protection for all. Filter: timeout 1000 rr test apps/web/src/editor/live-grid.browser.test.tsx apps/web/src/editor/leave-chart.browser.test.tsx apps/web/src/editor/viewer-mode.browser.test.tsx. Typecheck: timeout 1200 rr check.

#### Lane b brief

Investigate the Linux keyboard reorder failure after hard reload in RFC 38 C. Reproduce the original script with instrumented focus, keyboard events and accessible names, then drive the actual documented keyboard path with trusted keys. Distinguish input timing, automation mistakes, headless environment and a product defect. Check smaller controls, large data, hidden tab switches, first opening versus reload and the original test. Confirm order, focus and undo. For a confirmed app bug add a failing test first, then the smallest safe fix covering all affected entry points, with mutations for ignoring Enter and failing focus restoration. No unrelated accessibility rewrites or timeout changes. For a probe issue only, commit a concise reproducible findings document plans/keyboard-reload.md with commands, observed counts, caveats and corrected interaction, no product changes. Temporary diagnostics only in your checkout and removed before commit. Filter: timeout 1000 rr run --host prod "bun run test -- apps/web/src/steps/visualize/refine/SortingSection.browser.test.tsx". Typecheck: timeout 1200 rr check. Keep existing tests intact.

## Log

First review established two real losses, one performance bottleneck, and no demonstrated MCP or wrong-row defect. The new lock takeover expectation applies only when retained text is at risk. Small OpenChart implementation is handled inline in its own repository.

The initial five cancellation checks all failed on the base version. The lock-loss case needed to select the retained-text notice because a separate refusal is dismissible too. Four native Chromium checks now pass for the built browser and folder apps, including cancel, success and dismissal. The first automation attempt waited for a canceled navigation to complete. The working probe observes the browser dialog and then checks the actual page.

Returning through a fresh link originally kept the file guard without a Download project button. Re-offer the held file on fresh library entries. If another final save fails, the one-file channel offers the latest failed project with its own title. Added a red then green case for each. The history message alone still does not trigger a warning.

OpenChart `bd9243ae` shares one measuring SVG per synchronous pass in a closed shadow root. A microtask removes its host, even without a mount. A probe in the document exposed duplicate titles in five React and Svelte cases and could take a pinned guide from a chart mounted directly on the body. The isolated probe keeps both labels and SVG out of document queries. Chromium checks cover guide placement, one attachment in each of two passes, and removal after late font loading. Disabling cleanup left two hosts and failed the test.

OpenStudio ran against the earlier temporary builds of core, engine and vanilla, with 154 mount, export, embed and sorting checks and four native dialog checks passing.

The original 1,200-row District income project was opened in a fresh Chromium profile for each run on Linux. From a full reload until the Refine click completed, the installed 10.0.0 took 87.54 seconds and the longest task took 34.00 seconds. The three runs with the earlier build took 4.697, 4.653 and 4.650 seconds, with longest tasks of 684, 694 and 688 ms. Each made 21,193 measurements. The full mapping of font weight, size, family, numeric variant, letter spacing and text to measured width matched all 2,134 reference entries on each run. These observations describe this fixture and host. The regression test checks synchronous text visibility, widths, attachment and cleanup without a wall-clock threshold.

The Linux runner stopped answering SSH during the follow-up, so the isolated probe build and 10.0.0 were compared on the same M4 Mini in Chromium. The 1,200-row reload to Refine took 36.754 seconds on 10.0.0 and 2.736, 3.007 and 2.383 seconds with the isolated probe. The longest task fell from 18,973 ms to 278, 304 and 274 ms. All 2,134 distinct widths matched the M4 control on each run.

OpenChart [#260](https://github.com/tryopendata/openchart/pull/260) merged at `0fd997f8` after all checks cleared and all review threads were resolved. The final change lets Firefox collapse whitespace like the rendered label. The expanded test caught a 6.45 px error with the old style and passed in Firefox, Chromium and WebKit. The review also fixed an intermittent site layout shift when the payroll chart replaced its still. The approved release script pushed all six 10.0.2 tags at `c69ccf57`.

The [release workflow](https://github.com/tryopendata/openchart/actions/runs/52510769432) published all six packages. All six npm downloads matched the published SHA-512 checksums and pointed at the release commit. Studio pins core, engine and vanilla at 10.0.2. The frozen install, 154 mount, embed, export and sorting cases, five embed build tests, lint and typechecking passed. On the published packages, all four Chromium checks for real reload dialogs passed in browser and folder modes. They covered canceling reload with rejected text in the chart and library, a pending write that succeeds, and a failed write with a verified project download. Dismissal or success allowed a clean reload.

Using the same Linux ARM64 Chromium 159.0.8154.6 container for both builds, the original 1,200-row income chart took 47.189 seconds from a hard reload until Refine responded on 10.0.0. Its longest task was 16.060 seconds. With the published 10.0.2 packages the three runs took 3.277, 3.321 and 3.209 seconds. Their longest tasks took 402, 430 and 408 ms. All 2,134 widths matched the reference by key every time. Each run moved District 2 above District 1 using ArrowRight, Enter, Home and Enter from row 2, checked focus and the Undo description, and restored the complete order. A separate run on each build entered the list from Refine using Tab, then used ArrowDown to reach District 2. Both passed.

I also replayed the RFC reviewer's script with event tracing on the published packages. Load the 1,200-row income or unique Trips fixture in Chromium, reload, click Refine, Chart type and Refine again. Starting from the tab, focus the Move District 2 button directly with Playwright and press Enter. In both cases focus passed through District 1, the first insertion point was after District 1, and the moved row lacked focus five seconds after the drop. The drag did start. This does not reproduce the earlier failure to start a drag.

Keeping the same steps and changing only how focus entered the list, Tab to District 1, press ArrowDown, ArrowRight, Enter, ArrowUp twice and Enter. On both fixtures the first insertion point was after District 2, District 2 moved above District 1, focus followed it and Undo restored every label. These were Chromium keyboard events in a Linux container. They do not cover assistive technology that moves focus straight to the button.

The final review found that an open error could replace a failed save, and that a history message without its file could suppress the next failed save. It also found that Back could hide Download and Delete could clear a file without dismissal. All four reproduced in the browser suite. The file now lives independently from the history message. Undo and a concurrent failure can share the notice. The latest failed project replaces an earlier file. Only dismissal releases it. Each of the four regression cases passed in isolation.

The fix review confirmed all four changes and found two lost warnings. A second failed save without a file now keeps its warning next to the earlier download. A library deletion while the final write is pending now explains the failure too. Only Delete in the editor records that it already warned about unsaved edits. Both new cases failed before the fix and passed alone afterward.

Verification at safer-reloads-phase-1 (7daf424b). All 12 jobs of the full gate passed on the normal four hosts. The separate Linux run passed all 14,694 tests across 12 shards. The four native Chromium reload checks passed again after the review fixes.

## Follow-ups

Check direct focus with a screen reader if an author reports this path. The keyboard investigation was completed inline in Linux Chromium because the dedicated runner was unavailable. No app change was justified by these runs.
