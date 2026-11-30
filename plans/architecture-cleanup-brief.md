# Brief: architecture and test cleanup before phase 1 sprints

> **Status:** DONE on branch `cleanup/architecture` (2026-11-29), full gate green (lint, typecheck, 2028 Vitest, 59 Playwright); awaiting merge to main. Item 5 measured: on the production build at 4x CPU throttle, each hovered-year change on a 5-series line chart with Refine open ran a 58-70 ms React task; with the selection in the canvas there are none. Item 2 adds a type-only `callInput` per operation, since `parse` returns the parsed value rather than what a control sends; nothing checks `callInput` against `parse`.
> **Source:** an outside architecture review (2026-11-29), each finding checked against the code before it went in here. Findings left out, and why, are at the end.

Repo: `/Users/riley/Projects/openstudio`. One branch, cut from main. Read `AGENTS.md`, `.claude/rules/testing.md`, `docs/testing.md` and `docs/architecture.md` first. No behavior or copy changes except where an item says so.

## Why now

Phase 1 adds dozens of operations (RFCs 04 to 07) and a lot of inspector UI. Three things in today's code get more expensive with every one of those: operation calls the compiler cannot check, operation tests that cannot fail, and test-only code in production modules. Fixing them after phase 1 means fixing them in every new file too.

## Items

### 1. Operation tests that compute `expected` with the code under test (high)

`src/core/operations/refine-chart.test.ts`, `refine-table-map.test.ts`, `chart-type.test.ts` and `annotate.test.ts` build `expected` by calling the same spec builders the operation calls (`withZeroBaseline`, `withEndpointLabels`, `withRowsPerPage`, `compose`, `defaultRoles`, `suggestionSpec`, `annotationFrom` and others). A broken builder breaks `actual` and `expected` the same way and the test passes. That breaks the "Make it able to fail" rule in `.claude/rules/testing.md`.

They get the builders through re-exports in `src/steps/` that exist only for these tests (`refine/chart-options.ts:14-25` says so in its comment), so `core` tests import upward from `steps`. `src/core/recipe/data-steps.test.ts` and `src/core/spec-kind.test.ts` also import from `steps`, and `src/core/core-boundary.test.ts` skips test files, so nothing catches it.

Done when: each case asserts a literal expected spec fragment (as `layout.test.ts:14-23` does); the test-only re-exports in `steps/visualize/refine/chart-options.ts`, `refine/table-map-options.ts`, `chart-type/gallery.ts`, `annotate/annotations.ts` and `motion.ts` are deleted where no production code uses them; `core-boundary.test.ts` also checks `core/**/*.test.ts` for imports outside `core`. For each rewritten file, break one builder and record the failing case in the commit message.

### 2. Typed operation calls (high)

`OperationCall` is `{ name: \`${string}.${string}\`; input: unknown }` (`src/core/operations/types.ts:41-44`) and `registry.ts` widens every area's list to `AnyOperationDef[]`. Every UI call site passes a string name and an untyped input, so renaming an operation or an input field compiles and fails at run time. RFCs 04 to 07 add most of the operations the editor will ever have, so type them before they land.

Done when: each area's operation list keeps its literal types (`as const` plus a `defineOperation` helper that infers name and input), the registry derives a `TypedOperationCall` union, and `EditorCommands.apply`, `applyAll` and `applyInDialog` take it. `parse(input: unknown)` stays as the runtime check for files, the assistant and the API. `bun run typecheck` passes with no casts added at call sites.

### 3. Test-only code in production (medium)

`src/charts/chart-lock.ts:107-111` has two `await Promise.resolve()` yields that exist only for the in-memory fake `LockManager` in `chart-lock.test.ts`. Fix the fake (release synchronously with the hold) or move the lock cases to browser mode against `navigator.locks`, then delete the yields. `chart-lock.test.ts:125` and `library-events.test.ts:9,15` wait with fixed `setTimeout`s; replace them with `expect.poll` or an awaited event.

### 4. Small fixes (small)

- `src/editor/canvas/Preview.tsx:99` exports CSV from the full `spec.data`. Downloads go through `shippedData` in `editor/commands/downloads.ts`, so the branch is unused, and any future caller would leak unpublished columns. Narrow `PreviewHandle.export` to `'svg' | 'png'` and delete the branch.
- `gifenc` and `motion` are runtime dependencies nothing imports (`package.json:21,23`). Remove them; GIF export (RFC 11 Should) adds its encoder back when it is built.
- `src/app/routes.ts` imports `EditorAction` from `editor/state/state.ts` only for `useRouteMemory` (`routes.ts:145-147`), while `state.ts` and `selectors.ts` import `routes.ts`. Move `useRouteMemory` into `src/editor/`. Then make `docs/architecture.md` agree with itself: its folder table lets `library`, `editor` and `steps` import `app` (for `routes.ts`, `notices.ts` and `StoreProvider`, as the 2026-11-29 structure refactor intended), and its Dependency direction list should say so.
- Dead reducer actions: `sampleChosen` (`state.ts:157,234`) and the `ImportKind` values nothing dispatches. Delete them with the tests that pin them.

### 5. Hover re-renders the whole editor (measure first)

`EditorProvider` builds a new `api` object every render (`EditorProvider.tsx:243-253`) and the reader `selection` from hover lives in `EditorState` (`Canvas.tsx:100` dispatches `selectionChanged`), so hovering the chart re-renders every `useEditor()` consumer. RFC 06 roughly doubles the inspector. Measure with the React profiler on a 5-series line chart with Refine open. If a hover costs more than one frame, move hover selection into canvas-local state (or its own context) and memoize `api`. Do not split the provider further without a measurement that calls for it.

### 6. Test suite cost (medium)

- `e2e/studio.spec.ts` has 8 tests against a keep list of the journey, invalid imports and map PNG export (`docs/testing.md`, Playwright keep list), and runs each on desktop, phone and WebKit. Move the cases with no boundary (the sample loop, keyboard observation, table pin clearing) to Vitest browser tests where they are not already covered, and replace the `.oc-*` class queries with role or name queries where OpenChart exposes them.
- `publish.browser.test.tsx:78-145` and `navigation.browser.test.tsx:86-125` run the same cases at desktop and phone width where the behavior does not differ. Keep one viewport per case unless the case is about the viewport.
- Node tests in `src/editor/` (`state.test.ts`, `state-ui.test.ts`, `selectors.test.ts`, `commands.test.ts`) and `src/steps/**/*.test.ts` test reducer and option internals, and some repeat browser tests (for example `commands.test.ts:144-250` and `navigation.browser.test.tsx:153-234`). Delete a case only after checking that a browser test fails when you break the same behavior, and list what each deleted file asserted in the commit.

## Left out, and why

- One chart-type registry in place of six files. RFC 05 already builds `src/core/chart-types/` and folds `CHART_TYPE_LABELS`, the gallery groups and fit rules into it. When its plan is written, add `MARK_TITLES` (`refine/chart-options.ts:106-124`) and `Preview.tsx`'s per-kind branches to its list.
- Recipe step kinds hard-coded as filter or summarize. `sprint-data-grid.md`'s scaffold widens `isRecipeStep`, `recipe/run.ts`, labels and `checkRecipeFields` to every kind.
- Export formats in several modules. RFC 11 rebuilds export; item 4 removes the one hazard now.
- Moving `routes.ts` and `notices.ts` out of `app/`. The structure refactor put them there on purpose so the library stops importing the editor; item 4 fixes the cycle and the doc.
- Two writers of `history.state` and two notice channels. They run on different routes and have not collided; revisit if a third writer appears.
- Renaming `charts/`, moving single files (the Inter font, `PhoneSheet.browser.test.tsx`, `Canvas.tsx`), and moving `core/evaluation/` fixtures. Low value for the churn.
- Shared import intake for `NewChartScreen` and `ImportDialog`. RFC 04 rewrites both paths (paste, XLSX); share the intake in that sprint.
