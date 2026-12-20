# Brief: folder structure and shared code (no behavior change)

Repo: `/Users/riley/Projects/openstudio`. Work in your own worktree on branch `refactor/structure`, cut from main. This is a structural refactor: moves, renames of paths, import updates, and four small DRY merges. No behavior, copy, styling or test-assertion changes. Every test that passes on main must pass after, unchanged except for import paths and file locations.

Read first: `AGENTS.md`, `.claude/rules/testing.md`, `docs/testing.md`, `vitest.config.ts`, `biome.json`, `src/__tests__/core-boundary.test.ts`, `src/__tests__/design-rules.test.ts`.

## Why

An audit of `src/` found five things that make the code hard to navigate:

1. Loose files at `src/` root with no home (`App.tsx`, `RecoveryBoundary.tsx`, `Preview.tsx`, `AuthoringDrafts.tsx`, `patterns.ts`), while `src/app/` holds a single file.
2. App routing lives in `src/editor/routes.ts`, so the library imports the editor to build a link (`library/ChartRow.tsx`, `NewChartScreen.tsx`, `useLibraryActions.ts`, `useLibraryNotice.ts`).
3. Node tests sit in a flat `src/__tests__/` (64 files) far from their modules, while browser tests are colocated. Test helpers are split between `src/test/` and four `*.browser.ts` files scattered in feature folders, though the testing rules say helpers go in `src/test/`.
4. `src/editor/` has 36 files flat: reducers, selectors, commands, components and hooks side by side.
5. The same small pieces are written several times: the "message of a caught error" one-liner in about ten files, two separate download-an-anchor implementations, and a chart-type drawing component that lives in `steps/` but is used by the library.

## Target layout

```
src/
  main.tsx                 Vite entry (stays; index.html points at it)
  app/                     the app shell: App.tsx, RecoveryBoundary.tsx, StoreProvider.tsx, routes.ts
  core/                    pure domain: project format, operations, recipe, evaluation (unchanged except colocated tests)
  store/                   storage adapters behind ChartStore (unchanged except colocated tests)
  charts/                  chart services over the store: session, locks, backup, import, thumbnails, library events
  library/                 the library and new-chart screens
  editor/                  the editor frame and its state
    state/                 state.ts, canvasReducers.ts, overlayReducers.ts, selection.ts, selectors.ts
    commands/              commands.ts, run-operation.ts, importing.ts, start-chart.ts, downloads.ts
    canvas/                (exists) plus Preview.tsx moved in from src/
    (components, EditorProvider, hooks such as useChartLock and the autosave/open-chart/shortcuts modules stay at editor/ root)
  steps/                   the Data, Visualize and Publish steps; steps/ root keeps only what several steps share
  samples/                 sample charts: patterns.ts and the datasets now in src/data/
  shared/                  small, named cross-feature modules (see below); never a utils or helpers file
  ui/                      design-system components (unchanged)
  specimen/                the design-system specimen page (unchanged)
  styles/                  tokens and app css; design-rules.test.ts moves here
  test/                    all test infrastructure: render harness, store fakes, fixtures, and the *.browser.ts helpers
```

`shared/` holds exactly these after this change, each a named module with JSDoc:

- `shared/errors.ts`: `messageOf(error: unknown): string`, moved from `src/editor/errors.ts`.
- `shared/download.ts`: one function that downloads a Blob under a file name through an object URL and revokes it, replacing the anchor code in `src/library/library-download.ts` (`downloadBytes`) and `src/editor/downloads.ts` (`saveFile`). Keep `downloadBytes`, `downloadChartFile` and `saveFile` as thin callers if that keeps call sites unchanged, or update the call sites; either way one place creates the anchor.
- `shared/ChartThumbnail.tsx`: moved from `src/steps/ChartThumbnail.tsx` (used by `library/ChartThumb.tsx` and the chart-type gallery).

`src/core/` must not import `shared/` (the core-boundary test enforces this); core keeps its own error wording.

## Moves, exactly

Use `git mv` for every move so history follows the file. Then fix imports.

| From | To |
| --- | --- |
| `src/App.tsx` | `src/app/App.tsx` |
| `src/RecoveryBoundary.tsx` | `src/app/RecoveryBoundary.tsx` |
| `src/editor/routes.ts` | `src/app/routes.ts` |
| `src/Preview.tsx` | `src/editor/canvas/Preview.tsx` |
| `src/AuthoringDrafts.tsx` | `src/editor/AuthoringDrafts.tsx` |
| `src/patterns.ts` | `src/samples/patterns.ts` |
| `src/data/*` | `src/samples/data/*` (keep its `index.ts`) |
| `src/editor/errors.ts` | `src/shared/errors.ts` |
| `src/steps/ChartThumbnail.tsx` | `src/shared/ChartThumbnail.tsx` |
| `src/editor/{state,canvasReducers,overlayReducers,selection,selectors}.ts` | `src/editor/state/` |
| `src/editor/{commands,run-operation,importing,start-chart,downloads}.ts` | `src/editor/commands/` |
| `src/editor/document-menu.browser.ts`, `src/steps/data/data.browser.ts`, `src/steps/visualize/visualize.browser.ts`, `src/ui/specimen.browser.ts`, `src/editor/chart-lock.browser.ts` | `src/test/` (names: `document-menu.ts`, `chart-lock.ts`, `data-step.ts`, `visualize-step.ts`, `specimen.ts`) |
| `src/__tests__/fixtures/` and `src/__tests__/editor-state-fixtures.ts` | `src/test/fixtures/` |
| each `src/__tests__/<name>.test.ts` | next to the module it tests, named for that module (for example `operations-data.test.ts` to `src/core/operations/data.test.ts`, `chart-session.test.ts` to `src/charts/chart-session.test.ts`, `editor-state*.test.ts` to `src/editor/state/`). A `-regressions` file goes beside its module's test as `<module>.regressions.test.ts`. A test that covers several modules goes beside the entry it calls. `core-boundary.test.ts` goes to `src/core/`, `design-rules.test.ts` to `src/styles/`. When unsure, put it where someone changing that module would look first, and list it in your report. |

Three review-fix lanes merged just before this brief went out. `src/editor/effects.ts` no longer exists: it is now `open-chart.ts`, `autosave.ts` and `shortcuts.ts`, which stay at `src/editor/` root, and `useRouteMemory` now lives in `routes.ts` (so it moves to `src/app/routes.ts` with it). New node tests from those lanes are in `src/__tests__/` and move like the rest. If any other listed file has moved or been split, apply the same rule to its new name and say so.

After the moves, `src/__tests__/`, `src/data/`, and `src/editor/errors.ts` no longer exist, and no file sits at `src/` root except `main.tsx` and `vite-env.d.ts`.

## DRY merges

1. Replace every inline `x instanceof Error ? x.message : String(x)` outside `src/core/` with `messageOf` from `shared/errors.ts`. Leave lines whose fallback is a sentence instead of `String(x)` (for example `chart-session.ts:74`), and leave `src/core/`.
2. One anchor-download implementation in `shared/download.ts`, as above.
3. Nothing else. Do not invent new shared abstractions; two similar blocks are fine.

## Rules

- No behavior change. Don't touch copy, classes, logic or assertions. The only edits inside a moved file are its import paths, and the JSDoc module line where it names an old path.
- Update `design-rules.test.ts`: it now skips `src/__tests__`; make it skip `*.test.ts` files and `src/test/fixtures/` instead, so it scans exactly what it scanned before. Update `core-boundary.test.ts` for any paths it names. Both must still be able to fail: break one rule each (add a hex color to a component, add a `window` reference to a core file), watch it fail, restore, and say so in your report.
- Update `vitest.config.ts` or `biome.json` only if a glob there names an old path.
- Update the docs that name moved paths: `docs/testing.md`, `docs/authoring.md`, `AGENTS.md` if it does, and `DESIGN.md` if it does. Add a `docs/architecture.md` of at most 60 lines: the folder map above in one table (folder, what lives there, what it may import), and the dependency direction (`core` imports nothing of ours; `store` and `charts` import `core`; `library` and `editor` import `charts`, `store`, `core`, `shared`, `ui`; `steps` import `editor`; nothing imports `test` except tests). Link it from `AGENTS.md` in one line.
- Update path references in the two not-started sprint plans, `plans/archive/sprint-data-grid.md` and `plans/archive/sprint-tables.md`, with the same mapping (paths only, no other plan edits). Leave every other file in `plans/` alone: they are history.
- No new `.skip`, `.only`, `biome-ignore` or `@ts-expect-error`.
- Commit in a few steps on your branch (for example: app shell and samples; editor grouping; tests colocated; shared and DRY; docs and plans), each with lint and typecheck green. No attribution lines. Don't merge, push or touch main.

## Done when

```sh
bun run lint
bun run typecheck
bun run test            # same pass count as main before you started, nothing skipped that wasn't
STUDIO_TEST_PORT=6371 bun run test:e2e
git grep -n "__tests__\|src/patterns\|src/Preview\|editor/routes\|editor/errors\|editor/effects\|steps/ChartThumbnail" -- src docs AGENTS.md plans/archive/sprint-data-grid.md plans/archive/sprint-tables.md   # no hits
```

Delete any `test-results-6371` or `playwright-report-6371` folders. Report: the commits, the test counts before and after, every test file whose placement you were unsure of, what you broke to check the two rule tests, and anything you could not do.
