# Plan: Keep work safe and large charts usable on reload

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.4.0/shared/scripts/plan_graph.py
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

Demo: Keep rejected Bus text in the library, cancel reload, dismiss and reload. Load the saved 1,200-row income chart, reach Refine and move District 2 ahead of District 1 with the keyboard, then Undo.
Test cases: kept text in editor, viewer after lock loss, library and two successive drafts, removal on last dismissal, save handoff, failure download and dismissal, correct owner and pending lifecycle. Keyboard test depends on a confirmed product failure.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/app/CellDrafts.tsx, apps/web/src/app/notices.ts, apps/web/src/app/unload.ts, apps/web/src/editor/autosave.ts, apps/web/src/editor/EditorNotice.tsx, apps/web/src/library/useLibraryNotice.ts, apps/web/src/editor/leave-chart.browser.test.tsx, apps/web/src/editor/live-grid.browser.test.tsx | contracts, apps/web/src/app/StoreProvider.tsx | existing guard cases | opus | merged | deliver/safer-reloads-1a | Unload protection follows unsaved work |
| b | M | apps/web/src/ui/ReorderList.tsx, apps/web/src/steps/visualize/refine/SortingSection.tsx, apps/web/src/steps/visualize/refine/SortingSection.browser.test.tsx, plans/keyboard-reload.md | contracts, RFC 38 C | keyboard ordering | opus | running | deliver/safer-reloads-1b | Linux result isolated with evidence |

#### Lane a brief

Implement RFC 38 A and B. Cover kept text while in the editor (including after lock takeover), the library provider across chart switches and multiple independently dismissible drafts. Keep active inputs and clean viewers as today. Cover owner leave-write from unmount through success or failure, including navigation to another chart, overlapping writes and a library notice with a real held download. Cancel native beforeunload while any of these is at risk. Stop on success or dismissal when no other reason remains. Do not resurrect a dismissed held file on Back or prompt on a history message alone. Do not add a recovery queue. Stopped server, unserializable file and unrelated library notices keep existing behavior. No extra writes or timing changes. Use the existing command and notice contracts. A small app/unload.ts may own common listener registration if needed. Test the actual observable state and cancelability. Existing scaffold assertions are read-only. Extend the two owned test files for additional cases per repository rules. Mutations: drop the viewer text protection, stop guarding before a pending save settles, warn on history alone, dismiss a single draft and lose protection for all. Filter: timeout 1000 rr test apps/web/src/editor/live-grid.browser.test.tsx apps/web/src/editor/leave-chart.browser.test.tsx apps/web/src/editor/viewer-mode.browser.test.tsx. Typecheck: timeout 1200 rr check.

#### Lane b brief

Investigate the Linux keyboard reorder failure after hard reload in RFC 38 C. Reproduce the original script with instrumented focus, keyboard events and accessible names, then drive the actual documented keyboard path with trusted keys. Distinguish input timing, automation mistakes, headless environment and a product defect. Check smaller controls, large data, hidden tab switches, first opening versus reload and the original test. Confirm order, focus and undo. For a confirmed app bug add a failing test first, then the smallest safe fix covering all affected entry points, with mutations for ignoring Enter and failing focus restoration. No unrelated accessibility rewrites or timeout changes. For a probe issue only, commit a concise reproducible findings document plans/keyboard-reload.md with commands, observed counts, caveats and corrected interaction, no product changes. Temporary diagnostics only in your checkout and removed before commit. Filter: timeout 1000 rr run --host prod "bun run test -- apps/web/src/steps/visualize/refine/SortingSection.browser.test.tsx". Typecheck: timeout 1200 rr check. Keep existing tests intact.

## Log

First review established two real losses, one performance bottleneck, and no demonstrated MCP or wrong-row defect. The new lock takeover expectation applies only when retained text is at risk. Small OpenChart implementation is handled inline in its own repository.

The initial five cancellation checks all failed on the base version. The lock-loss case needed to select the retained-text notice because a separate refusal is dismissible too. Four native Chromium checks now pass for the built browser and folder apps, including cancel, success and dismissal. The first automation attempt waited for a canceled navigation to complete. The working probe observes the browser dialog and then checks the actual page.

Returning through a fresh link originally kept the file guard without a Download project button. Re-offer the held file on fresh library entries. If another final save fails, the one-file channel offers the latest failed project with its own title. Added a red then green case for each. The history message alone still does not trigger a warning.

## Follow-ups

Publishing OpenChart and changing the Studio catalog require a released version.
