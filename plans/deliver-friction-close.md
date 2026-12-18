# Finish the friction audit

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md first.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Started: 2026-12-17. Timebox: none. Landing branch: deliver/friction-close.
Gate: rr gate. Filtered tests: bun run test -- <path>, bun test apps/api/tests/mcp. Typecheck: bun run typecheck.
Runner: plain commands, rr vitest-ci. Worktree setup: bun install --frozen-lockfile.

## Spec

Finish [QA 15 and QA 13](friction-improvements/10-opendata.md) and resolve [QA 21](friction-improvements/11-editor-navigation.md) within the documented laptop contract. These plans received product and technical review. User requests Neon code review, independent Astra architecture and release decision and a production push after verification.

## Contracts

Base 18d060f5. Use the existing T3 worktree base for each lane. No new project fields. The author declares annual intent by running a read-only check. Never infer a cadence from a gap. The shared core module packages/core/src/annual-continuity.ts exports lineSpacing(spec: SupportedSpec): string | undefined and checkAnnual(spec: SupportedSpec, withheld?: ReadonlySet<string>): { message: string, gaps: string[], note?: string }. The note is a suggested sentence only. Core owns classification, range compaction, bounds and messages. A failure returns an explanation without private values. The editor and MCP both use these functions. Save approved text only via text.set for notes. Test drawing-only breaks against reader output before offering them. Keep the editor minimum width and preserve horizontal reach.

## Phases

### Phase 1: Check annual data and reach the workspace
Scaffold: 18d060f5

Demo: Inspect an annual line for Maryland and Utah. Restore the missing year in one series. Add a reader note and verify the CSV stays unchanged. Try intake at narrow widths. Resume a private search with live providers.

Test cases:
- Temporal and categorical spacing, order, missing 2020 by state, zero, invalid series, hidden bindings, omitted ranges and ungrouped series.
- Accessible annual check and note, undo, exports, both MCP protocols, stale data and safe refusals.
- At 390, 1024 and 1280 inspect intake and return to the library. Keep the editor laptop-only. Verify a canceled request, expired credentials and recovery.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/annual-continuity.ts, packages/core/src/annual-continuity.test.ts | RFC 10, composition.ts | packages/core/src/chart-types/ | opus | merged | t3/annual-continuity-check | Core reports per-series gaps and spacing with bounded results |
| b | M | apps/web/src/library/, apps/web/src/app/StoreProvider.tsx, apps/web/src/editor/Shell.tsx, apps/web/src/styles/app.css, e2e/library.spec.ts | RFC 11, DESIGN.md | apps/web/src/editor/panel-layout.browser.test.tsx | opus | merged | t3/responsive-library-intake | Intake fits and laptop controls stay reachable |

#### Lane a brief

Build the shared read-only check per Contracts. Use plotted rows, protect hidden fields and avoid excessive output. Check the example and near misses. No other files.

#### Lane b brief

Stack new chart intake below laptop width, state the editor minimum before input, verify the nested scroll container and preserve the laptop editor. Follow testing policy. The parent exercises the narrow layout by hand.

## Log

The initial narrow-window run found an inner 390 px scroll area with 595 px of intake and 1024 px of editor content. Inspecting only the document width missed this. Baseline screenshots taken for new chart and Refine at all three sizes.

The two Opus lanes landed at `23c6e587` and `8f59f788`. The integration keeps one core check shared by Refine and MCP. A shared width notice covers both ways into search. Each panel owns its responsive width, including the loading state. No project format, store schema, dependency or engine default changed.

## Verification

### QA 13 · Recover a waiting draft

Used an isolated browser, a local Qwen model served through an OpenAI-compatible endpoint and the production OpenData API. The configured remote model address failed DNS resolution. The local model exercised real streaming and tool calls. No operator credential or model response was committed.

1. Chose Census median household income by state. Stopped a model request after Send. The draft stayed empty and offered Retry.
2. Retried with an invalid disposable key. OpenData returned 401. This exercised the expired-connection path without revoking an account key. Reconnected with a valid key. The question survived and no model request ran until Send.
3. The small model initially proposed invalid queries. Specifying the five-row Census query in the composer produced a successful result. Accepted it and reloaded the grid. On the final replay the anonymous search allowance had run out, so discovery used an authenticated request.
4. Twice, a reload before the normal save delay brought back an empty draft. A paused-clock test reproduced the stuck Saving state. `3effecc4` starts the first save immediately and `0809ddf1` keeps the existing hidden-tab and page-exit retry paths. The live grid survived immediate reload. Both forced storage failures recovered the exact two pasted rows. Wait for Saved before closing a slow or disconnected store.

### QA 15 · Check annual observations

- Imported the same 12 Maryland and Utah observations with temporal and ordinal Year. At 1024 and 1280 px, Refine explained the axis. A keyboard check found both missing 2020 values. Adding the note preserved the existing footer and an undo restored the original document.
- Reopened both charts. The project downloads retained the two axis types and the appended notes. The two exported PNGs showed elapsed and equal spacing respectively. The downloaded CSVs were byte-identical and contained 12 observations each.
- In a separate local folder, the modern and legacy clients called `read_chart` with `annual: true`. Both reported the same two gaps at revision 1. After `replace_data` restored Utah’s row, both found only Maryland missing 2020 and reported 13 published rows at revision 2.
- A direct rendering experiment inserted nulls for 2020. OpenChart broke the strokes but the CSV grew from 12 to 14 rows and the ordinal scale gained a category. No drawing-only transform in 9.18.1 supplies that break. RFC 10 permits disclosure and an optional note in this case. Notes are ordinary author text, so review them after replacing data.

### QA 21 · Reach the intake and workspace controls

Inspected the app at 390 × 844, 1024 × 800 and 1280 × 800. Both intake screens fit without sideways scrolling. Tab moved from the question to Search. Opened a real result, reached Use this dataset, returned to New chart, created a chart, opened Import data, advanced to Annotate with Proceed and returned to Charts. Exercised touch at 390, keyboard at 1024 and pointer at 1280. A horizontal swipe exposed the right side of the 1024 px editor. The outer page stayed at 390 px. Phone authoring remains outside the design target.

## Review and checks

Astra withheld approval on `3effecc4`. The first-save path bypassed recovery listeners, two line encodings could produce a false note and explicit axis scales could contradict the spacing label. Tests reproduced all three. `0809ddf1` also handles whitespace-only values, declines logarithmic value axes and preserves the privacy check independently of grouping. All 11 new cases failed before the fixes and passed afterward. Astra reviewed the corrections through `186f2d97` and gave a GO.

The first distributed gate caught two stale expected MCP responses and a Vite build lock during an overlapping local Playwright run. Updated the complete response expectations, ran each affected test alone and separated the builds. Embed budgets and the test layout checks passed. Both MCP revisions matched their existing conformance baselines.

## Follow-ups

Revisit a drawing-only break if OpenChart gains a suitable primitive. This release makes no change to the rows or to the meaning of an ordinal scale.
