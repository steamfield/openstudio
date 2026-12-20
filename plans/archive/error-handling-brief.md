# Brief: error infrastructure and error states

Repo: `/Users/riley/Projects/openstudio`. Work on branch `fix/errors`, cut from main after the structure refactor (`plans/archive/architecture-refactor-brief.md`) has merged; the paths below are the new ones. If a file isn't where this brief says, find it by name (`git grep`) and note it in your report.

Read first: `/Users/riley/.claude/plugins/cache/claude-essentials/ce/6.0.6/skills/handling-errors/SKILL.md` and its `references/typescript-react.md`, `.claude/rules/testing.md`, `docs/testing.md`, `docs/architecture.md`, `DESIGN.md` (notices, dialogs, voice), `src/ui/Notice.tsx`, `src/core/errors.ts`, `src/store/errors.ts`.

## The model to end up with

Three kinds of failure, each handled one way:

| Kind | Examples | Represented as | Shown as |
| --- | --- | --- | --- |
| Expected refusal | bad input, a project that doesn't parse, storage full, a chart another tab owns | a typed error class, or `Result` `{ ok: false, message, cause? }` from a function whose callers branch on it | one surface, chosen by the caller: inline in the dialog or field that caused it, else the notice row. Fixed, user-facing sentence with the next step |
| Unexpected failure | a `TypeError` in an operation, a render throw | rethrown, or mapped once to a fixed sentence with the original kept as `cause` | a fixed sentence ("This change could not be applied. Undo and try again."), never the raw message; a route error boundary for render throws |
| Standing condition | storage unavailable, read-only tab | state, not an error | a banner (`isLive={false}` or tone `warning`), not an alert announced on every mount |

Rules for every message a user reads: what happened and what to do next, about 12 to 18 words, no internal details (ids, exception text, `DOMException` messages), no blame. Developers get the detail in one `console.error` (or `warn` for degraded-but-fine) at the layer that handles the failure, with a context string, and never at two layers.

## Shared pieces (build these first, one commit)

1. `src/core/errors.ts` already holds `messageOf` after the refactor. Add `ProjectFormatError` (a project or spec that doesn't meet the format) and `ImportRefusedError` (size, row and heading limits), each `extends Error` with `name` set and `{ cause }` passed through. Make `NewerProjectError` and `ProjectUpgradeError` extend `ProjectFormatError` (keep them where they are). Add `type Result<T = void> = { ok: true; value: T } | { ok: false; message: string; cause?: unknown }`. Don't move the other existing classes.
2. `src/app/RouteBoundary.tsx`: a React error boundary with a full-page fallback (heading "Something went wrong on this page", body "Your saved charts are safe. Go back to the library or reload.", buttons "Open library" and "Reload"). No `componentDidCatch` logging: React 19's `onCaughtError` already logs once. Key it on the route name so moving to another route resets it.
3. `src/app/notices.ts`: one app-level notice channel (an `EventTarget` plus the existing history-state notice reader), replacing `LIBRARY_NOTICE_EVENT` and the `key={libraryNotices}` remount of `LibraryScreen` in `App.tsx`. Export the event name and a `showAppNotice(notice)` from here only.

## Fixes (one commit per group; each bug fix gets a browser test, or a node test for pure core logic, that fails before the fix)

A. Export failure shown as info. `editor/commands/downloads.ts` catch dispatches `exportEnded`, which `editor/state/overlayReducers.ts` stores as `tone: 'info'`. Split into `exportEnded` and `exportFailed` (danger). Show "The export could not be made. Switch to preview and try again."; log `messageOf(error)` once.

B. Chart creation failure shown twice. `editor/commands/start-chart.ts` `startDocument` calls `deps.showError` and also returns `{ ok: false, message }`; the Import and JSON dialogs then show it again. `startDocument` only returns the `Result`. Callers pick one surface: the two dialogs show it inline; `chooseSample`, `duplicateOpenChart` and `RecoveryBoundary` call `showError` themselves. For `StoreFullError` the message adds "Download a project or delete charts to free space."

C. Dialog failure plumbing. `importDocument` (typed `boolean | Promise<boolean>`) and `applyJson` should return `Promise<Result>`; `commands.ts`'s `startNew` stops turning a result into `throw new Error`. In `steps/data/ImportDialog.tsx` delete the dead `imported === false` branch, `dangerMessage`/`failureMessage` and the `state.notice` coupling; `importError` becomes `string | null` from `result.message`. Same in `editor/JsonDialog.tsx`.

D. Operations: programming bugs called refusals. `core/operations/apply.ts` `caughtFailure` maps every throw to `reason: 'refused'` with the raw message. Map only `OperationInputError`, `OperationRefusedError`, `ProjectFormatError` and `CompositionError` to `refused`; anything else becomes `reason: 'unexpected'` with "This change could not be applied. Undo and try again." and the original as `cause`. Have `applyInDialog` return the `OperationResult` instead of throwing, and update its callers (`AnnotationsSection`, `ColorsSection`, `FixPreviewDialog`, `chart-type/useCommitFailure`) to branch on it with no catch-all. In `editor/commands/run-operation.ts` log only `unexpected` failures, naming the operation ("Operation chart.setType failed"). Node test: a `run` that throws a `TypeError` gives `unexpected` with the fixed message and the cause.

E. Raw text reaching users.
   - `editor/commands/importing.ts`: wrap `JSON.parse` like `core/new-chart.ts` does ("This is not valid JSON. Check it and try again.", `{ cause }`).
   - `editor/ReadOnlyNotice.tsx`: Take over failure says "Could not take over this chart. Close it in the other tab, then try again." without the `DOMException` text.
   - `library/useLibraryActions.ts`: map `ChartNotFoundError` to "This chart is no longer in this browser. Refresh the list." and the other store errors to their fixed sentences; never append raw text.

F. Core format failures typed. Validation refusals in `core/project.ts`, `core/project-format/parse.ts`, `read-v1.ts`, `fields.ts`, `annotation-ids.ts` and `core/document.ts` throw `ProjectFormatError` (or `ImportRefusedError` for the row, size and heading limits) instead of `Error`, with the same message text (existing assertions on text stay). Then:
   - `charts/chart-session.ts`: the library's "damaged" reason and the save notice use the message only for `ProjectFormatError`/store errors; anything else gets a fixed sentence and a log.
   - `core/project-format/migrate-v1.ts`: wrap only `ProjectFormatError`s into the upgrade message; rethrow others.
   - `charts/import-projects.ts`: decode UTF-8 in its own `try` inside `readProject` and map that catch to `INVALID_UTF8` directly, instead of matching `/utf-8|decode/i` on a `TypeError` message.

G. Library notices.
   - `library/useLibraryBackup.ts` import result: title is the summary ("37 files could not be imported"), per-file reasons go in the notice's children as a list capped at 10 with "and N more", next step in the body.
   - `LibraryScreen.tsx` and `NewChartScreen.tsx`: `unavailableReason` becomes a banner (title "This browser is not keeping charts", body "Download projects to save your work.", not live). Show at most one store-failure notice: when the load `failure` is set, don't also show `actions.problem` for the same failure.
   - `library/useLibraryCharts.ts`: `console.error` the load failure once; notice title "Could not load your charts", body "Try again, or reload the page.", keep "Try again".
   - `library/useLibraryNotice.ts` listens on the new channel from `app/notices.ts` instead of relying on a remount; remove the `key` in `App.tsx`. Browser test: with a search typed in the library, a notice arriving from the channel shows and the search text is still there.

H. Startup and routes.
   - `app/App.tsx`: wrap each route (library, new chart, legacy, specimen, chart) in `RouteBoundary`. `RecoveryBoundary` reuses its fallback where they match.
   - `app/StoreProvider.tsx` `bootstrapLibrary().then(...)` and `App.tsx` `store.list().then(...)` get rejection branches: StoreProvider renders a full-page "Your charts could not be opened. Reload the page to try again."; the legacy route falls back to `location.replace('#/')`.
   - `charts/legacy-migration.ts` and `charts/bootstrap.ts`: a draft that fails to migrate returns `{ problem, cause }`; `bootstrapLibrary` logs it once with the cause and exposes `migrationProblem` on the store context; `LibraryScreen` shows a warning "Your earlier draft could not be moved into the library. It is still saved; reload to try again."
   - Browser tests: a library render throw shows the route fallback, not a blank page (throw from a seeded record the screen can't render, reached the way a user would; if there's no realistic way, say so and test the boundary through the chart route instead); a rejected bootstrap shows the full-page message.

I. Lost edits only logged. `editor/autosave.ts`: when the final write on leave fails and the author has gone to another chart, or the library entry already has a notice, send "Your latest edits to <title> were not saved." through `app/notices.ts` so the next screen shows it, with "Download project" when the project is still held.

J. Logging cleanup. Remove the dead outer handlers: `RecoveryBoundary`'s catch around `startDocument` (it never rejects) and `chart-session.ts`'s catch around `requestPersistence` (it already warns). In `library/NewChartScreen.tsx`, log only the store or unknown branch, not CSV/JSON parse refusals.

## Rules

- Follow `.claude/rules/testing.md`: browser tests by default with `renderStudio` and real user steps, node tests for core logic, no new Playwright unless a boundary needs it. Watch each new test fail once by breaking its fix; say what you broke. Assert whole results, including the exact notice text and that it appears on one surface only.
- Existing tests: update an assertion only where this brief changes the copy or the surface, and list each one in your report with old and new text.
- JSDoc on every export, `@throws` for errors callers can see. Files under about 250 lines. `src/core/` imports nothing of ours outside it.
- No new `.skip`, `.only`, `biome-ignore` or `@ts-expect-error`.
- Commits on `fix/errors`, one per group above (shared pieces first), each with lint and typecheck green. No attribution lines. Don't merge or push.

## Done when

```sh
bun run lint
bun run typecheck
bun run test
STUDIO_TEST_PORT=6372 bun run test:e2e
git grep -n "instanceof Error ? .*\.message : String" -- src ':!src/core/errors.ts'   # no hits
```

Delete any `test-results-6372` or `playwright-report-6372` folders. Report per group: done or not and why, the tests added and what you broke for each, every existing assertion you changed (old and new text), and the command counts.
