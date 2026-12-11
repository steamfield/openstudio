# Plan: code health refactor (December 2026)

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.2.2/shared/scripts/plan_graph.py
Started: 2026-12-11. Timebox: none. Landing branch: deliver/refactor (worktree `.claude/worktrees/refactor`).
Gate: `bun run lint && bun run typecheck && (cd apps/site && bun run check) && bun run test && bun run test:server && bun run test:e2e && (cd apps/site && bun run build && bun run e2e) && bun test scripts/assemble-deploy.test.ts && WORKERS_CI_BRANCH=main PUBLIC_POSTHOG_KEY=phc_ci_probe bun run build:deploy && bunx playwright test -c apps/site/playwright.routes.config.ts` (becomes `bun run gate` after phase 1), plus `rr vitest-ci` before the merge to main. Filtered tests: `bun run test -- --project <project> <files> --maxWorkers=4`; server: `bun test <files>`. Typecheck: `bun run typecheck`.
Runner: `rr` for the full gate and `rr vitest-ci`; lanes run filtered tests locally.
Worktree setup: `bun install --frozen-lockfile`.
Execution: Codex through foreman. Model column: `sol` is gpt-6.1-sol (judgment), `terra` is gpt-6.1-terra (mechanical). Never gpt-6.2. Reviews: opus ce:code-reviewer at the phase 1 end and the final.

## Spec

A refactor pass that makes future work in this repo cheaper and safer. Source: a read-only audit by gemini-4-neon (foreman run `refactor-audit`, ce:architecting-systems applied) on 2026-12-11, each finding then checked against the code by the orchestrator. Every item either turns an invariant that `AGENTS.md` enforces by prose into a check that fails, removes copy-paste that every new route, operation or editor field must repeat, splits a file whose size makes every change to it risky, or fixes agent tooling that sends sessions to a wrong or partial gate.

In scope, ranked by return:

1. Gate parity (audit 4). `docs/testing.md:14` quotes a five-step gate, `.rr.yaml` `gate` omits the whole site job CI runs (`.github/workflows/ci.yml:67-110`), `AGENTS.md:35` holds a ten-command string with no script, and the Vitest project lists in `AGENTS.md:23` and `docs/testing.md:32` are short of `vitest.config.ts`. One `bun run gate` script, `rr gate` at CI parity, and every doc pointing at the script.
2. Operation exposure is exhaustive (audit 3). 119 registered operations, 97 with tool specs, 18 in `WONT_EXPOSE`; four are in neither (`map.uploadGeography`, `map.setRegionNames`, `layout.setLogo`, `theme.setLocale`, computed from the registry). Add the missing decisions and a test that every operation is in exactly one of `TOOL_SPECS` and `WONT_EXPOSE`.
3. Per-chart reset in one place (audit 2). `openedProject` and `imported` in `apps/web/src/editor/state/state.ts` repeat the shared part of their reset by hand, and `imported` already lost `revealedCell: null` and `patch: null`. `imported` is an import inside the same chart (dispatched from `editor/commands/importing.ts:116` and `assistant/assistant-session.ts:1884`), so it deliberately keeps `history`, the save fields, `access` and `notice` that a chart open resets. One shared reset slice, and a test with a keep-list per action that fails when a new `EditorState` key is placed in neither.
4. `themeFailure` shows typed refusals (audit 1). `apps/web/src/theme-editor/theme-failure.ts:20-40` misses `ForbiddenError`, `ImportRefusedError` and `StoreStoppedError`, all of which `http-theme-store.ts` can throw, so a 403 shows a generic sentence and logs. Fix it with its own tests, plus a narrow agreement test over the exported classifiers only (a full table over all 23 web files with `instanceof` classifiers would need test-only exports, which `.claude/rules/testing.md` bans).
5. Geography needs and workspace boundary (audits 5 and 15). `geography-needs.test.ts:100-122` exercises only some of the calls `geographyNeededBy` names (`map.setMatchColumns` is missing); cover every one. A source scan for `context.geography` was dropped: indirect readers (`chart-type.ts` through `chart-type-map.ts`, `map-upload-build.ts:111` through `buildColumnAssignment`) never contain the text. `workspace-boundary.test.ts` checks every app package name, not only `@openstudio/web`.
6. Authoring docs fixed (audit 7). `docs/authoring.md` still describes a bottom sheet below 1024px (line 17), GitHub Pages only with no accounts (line 102), `routes.ts` in `editor/` (line 111), one Playwright project (line 181), and an "Add an operation" checklist missing tool specs, `WONT_EXPOSE`, metadata sections and `SETTING_NAMES`. There is no "Add a chart type" section though `AGENTS.md:9` sends agents there for it.
7. `apps/web` folder boundaries enforced (audit 8). Five imports break `docs/architecture.md`'s folder table (`editor/Shell.tsx:14`, `assistant/AssistantPanel.tsx:14` and `assistant/useRevealChanges.ts:8` import `steps/visualize/change-section`; `assistant/NewChartSuggest.tsx:8` imports `library/ChartThumb`; `accounts/api.ts:11` imports `assistant/usage-words`; `specimen/StatusSpecimens.tsx:8` imports a map step component; `theme-editor/ThemeEditorScreen.tsx:11` imports `charts/library-events`), and `accounts/` and `admin/` are missing from the table. Move the shared pieces, document the intended edges, and add a folder-matrix test.
8. Server route boilerplate (audits 6 and 9). `json()` is defined in five route files; the admin check is hand-written six times and `routes/assistant-usage.ts:56` throws `AppError('forbidden')` instead of `ForbiddenError`; `charts.ts` repeats the attribution store line nine times; five accounts route tests carry a verbatim ~77-line fixture including a hand copy of `app.onError`.
9. Split `apps/web/src/assistant/assistant-session.ts` (audit 10). 1,934 lines; `createAssistantSession` is one closure from line 521 to the end holding four state machines (connection, reply loop, candidates, find data) that share mutable `let`s. It is the hottest large file in the repo: 39 commits touched it since 2026-12-01. Some resets cross the controller lines (lines 1881-1884 reset `openingRequest`, bump `findingEpoch`, clear the conversation and dispatch `imported`), so the brief names a coordinator that owns cross-controller resets.
10. Split `apps/api/src/main.ts` (audit 11). 1,045 lines in the one file `boundaries.grit` exempts from the `process` and `Bun` bans, so its pure argument parsing and banner code get none of that protection. Accounts wiring uses `bun:sqlite`, `Bun.password` and `process.env` (`main.ts:3, 503, 525, 532-533`), so `accounts/bootstrap.ts` takes the database constructor, hash functions and env values as parameters; `main.ts` keeps every `process` and `Bun` read, the signal and exit handling (`main.ts:763-850, 991-1035`) and the wiring. No line target.
11. Dependency cleanup (audit 12). `fontkitten` and `@opentelemetry/api` are in manifests with no imports anywhere.

Out of scope, with reasons: splitting `ThemeEditorScreen.tsx` (891 lines, audit 13) and extracting reconciliation from `DiskStore` (audit 14) are real but pay off only when those areas change, and neither is on the next roadmap item's path; both are in Follow-ups. Regrouping `packages/core/src/operations/` into subfolders, a shared adapter base class, merging the organization transport, sharing the boundary-test helper, and a `callInput` checker were rejected by the audit with reasons that hold (see Log). No OpenChart work, no editor phone layout, no bundle size work.

Assumptions (the user can override at approval):
- `map.uploadGeography` goes into `WONT_EXPOSE` (the model holds no file to upload). `map.setRegionNames` goes into `WONT_EXPOSE` too, keeping the decision `docs/authoring.md:134` records: it only applies to a map the person uploaded. `layout.setLogo` (a boolean, `layout.ts:57-69`) and `theme.setLocale` (a nullable string, `theme.ts:44`) get tool specs, since the product rule is that agents can do what controls do. This adds two MCP and assistant tools, a public contract change.
- `bun run gate` covers CI's check, Vitest, server, Playwright and site jobs. It leaves out CI's `test:release` (`ci.yml:152-174`) and `mcp-conformance` (`ci.yml:176-198`) jobs, which AGENTS.md already keeps outside the gate, and says so. CI's nested-base-path Playwright run (`ci.yml:45-49`) is covered locally only by `rr gate`'s `e2e-csp-nested` task; the docs say that.
- `rr gate` adds a `site` task pinned to a host no root e2e shard runs on, because every root e2e shard's webServer runs `astro build` into `apps/site/dist` (`playwright.config.ts:109`) and `build:deploy` assembles into the same folder.
- `packages/assistant/spike/` stays unless the user says to delete it.
- `world-atlas` stays where it is: `apps/web` is bundled by Vite, so its dependency section changes nothing shipped.

Error model: unchanged except item 4. `themeFailure` shows the message of `ForbiddenError` and `ImportRefusedError` as is, shows the stopped-server words for `StoreStoppedError` (it extends `StoreUnavailableError`, so it must be checked first if the words differ), and logs only for unknown errors. `assistant-usage.ts` refuses with `ForbiddenError`, which `statusFor` maps to the same 403 and `forbidden` code; the message becomes `Your role does not allow this.` like its siblings.

## Contracts (scaffold commit)

Phase 1 scaffold (orchestrator, on the landing branch):
- Root `package.json` scripts: `check:site` (`bun run --cwd apps/site check`), `test:site` (`bun run --cwd apps/site build && bun run --cwd apps/site e2e`), `test:deploy` (`bun test scripts/assemble-deploy.test.ts && WORKERS_CI_BRANCH=main PUBLIC_POSTHOG_KEY=phc_ci_probe bun run build:deploy && bunx playwright test -c apps/site/playwright.routes.config.ts`), and `gate` chaining `lint`, `typecheck`, `check:site`, `test`, `test:server`, `test:e2e`, `test:site`, `test:deploy` in the order AGENTS.md uses today. Check `apps/site/package.json` script names before writing them.
- Remove `fontkitten` (root `devDependencies` and catalog) and `@opentelemetry/api` (`apps/web` `devDependencies` and the root catalog); regenerate `bun.lock`; run typecheck and `bun run build`.

Phase 2 scaffold: none planned. Each phase 2 lane creates only files inside its own folder, and no two lanes share a registration file; `docs/architecture.md` belongs to lane 2/d alone.

New modules (layout contract):

    apps/web/src/editor/state/per-chart.ts         the per-chart reset slice; pure (lane 1/c may keep it inside state.ts if under ~30 lines)
    apps/web/src/test/refusals.ts                  one instance of every exported refusal class, for tests
    apps/web/src/test/folder-boundary.test.ts      the folder matrix from docs/architecture.md, checked
    apps/web/src/editor/change-section.ts          changeSection, moved from steps/visualize/ (2/d decides the final home with the doc table)
    apps/web/src/shared/svg-data-url.ts            svgDataUrl, moved from library/ChartThumb
    apps/web/src/assistant/session-*.ts            connection, reply, candidates and find-data controllers behind createAssistantSession
    apps/api/src/cli/args.ts                       pure CLI and env parsing, UsageError
    apps/api/src/cli/banner.ts                     pure start lines
    apps/api/src/accounts/bootstrap.ts             accounts database and service wiring
    apps/api/src/routes/openapi.ts                 jsonContent, empty query and shared error response objects
    apps/api/src/routes/require-admin.ts           requireAdmin middleware throwing ForbiddenError
    apps/api/tests/routes/accounts/fixture.ts      shared accounts route fixture using the app's own error handler

No `utils` or `helpers` files: the audit's proposed `routes/helpers.ts` is split into the two named modules above.

## Phases

### Phase 1: invariants that fail when broken, and one gate

Scaffold: 55f533fe

Demo: `bun run gate` runs CI's check, test and site jobs; `rr gate` does the same across hosts; deleting `revealedCell: null` from the shared reset, removing a name from `WONT_EXPOSE`, or deleting the `ForbiddenError` branch from `themeFailure` each fails a named test.
Test cases:
- Every registered operation is in exactly one of `TOOL_SPECS` and `WONT_EXPOSE`; the failure message lists the uncategorized names.
- `theme.setLocale` and `layout.setLogo` are offered to the assistant and MCP; each spec's accepted examples pass `parse` and its rejected examples are wrong shapes `parse` refuses (an unknown locale string is refused in `run` with `OperationRefusedError`, `theme.ts:49-54`, so it is not a rejected example).
- Every call `geographyNeededBy` names is exercised in `geography-needs.test.ts`, including `map.setMatchColumns`.
- `workspace-boundary.test.ts` fails for a package file naming `@opendata-ai/openstudio` or `@openstudio/site`, with names read from `apps/*/package.json`.
- After `chartOpened` every `EditorState` key is reset or on the open keep-list; after `imported` every key is reset or on the import keep-list (which holds `history`, the save fields, `access` and `notice`); a key on neither fails the test by name. `imported` now clears `revealedCell` and `patch`.
- `themeFailure` shows the message of `ForbiddenError` and `ImportRefusedError` and the stopped words for `StoreStoppedError`, without `console.error`; an unknown `Error` and a thrown non-Error still log and show the fixed sentence.
- For every exported `Error` subclass in the error modules the store and theme paths throw (`packages/core/src/errors.ts`, `packages/library/src/errors.ts`, `packages/library/src/theme-errors.ts`, and the theme file and format errors in `packages/core/src/theme/`), the exported classifiers `themeFailure` and `libraryFailureDetail` (or its exported equivalent) have an expected outcome in one table; a class added to those modules with no row fails the test by name.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | AGENTS.md, docs/testing.md, docs/authoring.md, .rr.yaml | contracts, .github/workflows/ci.yml, vitest.config.ts | | terra | merged | foreman/rf-1a | docs match the code; rr lists the site task on its own host |
| b | M | packages/core/src/assistant/tools.ts, packages/core/src/assistant/tools.test.ts, packages/core/src/assistant/tool-specs/, packages/core/src/assistant/call-ref.test.ts, packages/core/src/operations/geography-needs.test.ts, apps/web/src/test/workspace-boundary.test.ts, apps/web/src/steps/visualize/change-section.test.ts, apps/web/src/test/hand-editable-checks.ts | contracts, apps/web/src/editor/commands/one-path.test.ts | apps/web/src/assistant/hand-editable.browser.test.tsx | sol | running | foreman/rf-1b | guard tests pass and each was seen failing; hand-editable browser test passes |
| c | M | apps/web/src/editor/state/state.ts, apps/web/src/editor/state/per-chart.ts, apps/web/src/editor/state/state.test.ts, apps/web/src/editor/state/per-chart.test.ts, apps/web/src/theme-editor/theme-failure.ts, apps/web/src/theme-editor/theme-failure.test.ts, apps/web/src/test/refusals.ts, apps/web/src/test/refusal-agreement.test.ts | contracts, apps/web/src/charts/library-failure.ts | | sol | running | foreman/rf-1c | reset and refusal tests pass, each seen failing; import and find-data browser tests pass |

#### Lane a brief

- Goal: every place that tells an agent how to verify work names the same gate, and the docs say exactly what it covers. Fix the stale parts of `docs/authoring.md` and complete its checklists.
- Interface: the root scripts from the scaffold (`gate`, `check:site`, `test:site`, `test:deploy`). `.rr.yaml` task names stay; add one `site` task to `gate`'s `parallel` list.
- Behavior:
  - `AGENTS.md`: the "full gate" paragraph becomes `bun run gate` (and `rr gate`), naming what it covers and that `test:release` and `test:mcp-conformance` run in CI only; the commands table gets the new scripts; the Vitest project list matches `vitest.config.ts` exactly. Leave the "Per-chart editor state" invariant sentence alone: the orchestrator updates it when lane c lands.
  - `docs/testing.md`: line 14's gate sentence and the project list at line 32 match the code; keep the rr timing explanation, add that the site task's timing is not yet measured, and say CI's nested-base-path Playwright run is mirrored by `e2e-csp-nested`.
  - `.rr.yaml`: a `site` task running `bun run check:site && bun run test:site && bun run test:deploy`, pinned with `hosts:` to one host, and the root `e2e-*` shards given a `hosts:` list that excludes it, because every root e2e shard's webServer runs `astro build` into `apps/site/dist` (`playwright.config.ts:109`) and `build:deploy` writes the same folder. Read `~/.rr/config.yaml` for host names; prefer the fastest host the vitest halves don't use. Check whether the site e2e needs its own port (`apps/site/playwright.config.ts`). Add the task to `gate.parallel` and the description.
  - `docs/authoring.md`: fix lines 17, 102, 111 and 181 against the code (laptop-only editor; the deploy at studio.steamfield.io and local mode with accounts; `apps/web/src/app/routes.ts`; the three Playwright projects in `playwright.config.ts`). Expand "Add an operation" with every touchpoint: a tool spec or `WONT_EXPOSE` with a reason (and that `tools.test.ts` fails otherwise), the `EXPECTED` rows in `change-section.test.ts` and `call-ref.test.ts` and a control check in `apps/web/src/test/hand-editable-checks.ts` for an exposed operation, `geographyNeededBy` for a reader of `context.geography`, the section in `chart-types/metadata.ts` and `SETTING_NAMES`, and the undo-label test. Line 134's sentence about `map.uploadGeography` and `map.setRegionNames` now says they are in `WONT_EXPOSE`. Add an "Add a chart type" section listing the five lists in AGENTS.md's chart-types invariant and `registry.test.ts`, checked against the code.
- Entry points: `AGENTS.md`, `docs/testing.md`, `docs/authoring.md`, `.rr.yaml`; `.claude/skills/*/SKILL.md` and `.claude/rules/*` are out of scope; grep them for the old gate and report any hit rather than editing.
- Invalid inputs: none; docs and config only.
- Mutations: n/a. Instead, run `bun run lint` and the rr config check (`rr --help` for a dry run or config validation command) and report the output, and back each fixed sentence with the file:line that proves it.
- Decisions already made: one script named `gate`; release and conformance stay CI-only; `site` task on its own host.
- Out of scope: rewriting correct sections; new skills; running the full gate.
- Done when: `bun run lint` passes; rr accepts the config; every changed claim is backed by a file:line in the hand-off.

#### Lane b brief

- Goal: operation exposure becomes exhaustive and checked, every geography-needing call is exercised, and the workspace boundary covers every app package name.
- Interface: `TOOL_SPECS` (`packages/core/src/assistant/tool-specs/index.ts`), `WONT_EXPOSE` (`packages/core/src/assistant/tools.ts:35`), `operations` (`packages/core/src/operations/registry.ts:108`), `geographyNeededBy` (`packages/core/src/operations/geography-needs.ts`).
- Behavior:
  - Add `map.uploadGeography` (the model holds no file) and `map.setRegionNames` (applies only to a map the person uploaded; the decision in `docs/authoring.md:134`) to `WONT_EXPOSE`, with a reason each in the doc comment.
  - Add tool specs for `layout.setLogo` (`{ show: boolean }`, `layout.ts:57-69`) and `theme.setLocale` (`{ locale: string | null }`, `theme.ts:40-55`) in the matching `tool-specs/` area files, following an existing spec in the same area. Rejected examples are wrong shapes `parse` refuses (a non-boolean `show`, a number `locale`); an unknown locale string is refused by `run` with `OperationRefusedError` and is not a rejected example. Describe in the spec text that the logo can be shown only when the theme has one.
  - Add the two operations' rows wherever a test requires one row per exposed tool: `EXPECTED` in `apps/web/src/steps/visualize/change-section.test.ts:134-148` (and remove them from its "outside the exposed tool set" case at lines 142-143), `EXPECTED` in `packages/core/src/assistant/call-ref.test.ts:178-179`, and a control check in `apps/web/src/test/hand-editable-checks.ts` used by `hand-editable.browser.test.tsx`. Grep for other per-tool lists (`rg -n "theme_setFont|theme.setFont"` across `apps` and `packages` shows where a sibling tool is listed) and report any you can't edit.
  - In `tools.test.ts`, a test that `Object.keys(operations)` minus `TOOL_SPECS` minus `WONT_EXPOSE` is `[]`, beside the existing subset and disjoint tests.
  - In `geography-needs.test.ts`, extend the "every call it names a set for" block (lines 100-122) so every call `geographyNeededBy` can name is exercised, including `map.setMatchColumns`. No source scan.
  - In `workspace-boundary.test.ts`, read every `apps/*/package.json` name and fail when a file under `packages/` names any of them; keep the existing `@openstudio/web` behavior.
- Entry points: the assistant tool list (`assistantTools`) and the MCP tools that read it (`apps/api/src/mcp/change-tools.ts:173`, `apps/api/src/mcp/inspect-tools.ts:57`); `editorAssistantTools` and `PENDING_CONTROLS` stay as they are. Run the MCP tests to see the two new tools listed.
- Invalid inputs: `layout.setLogo` with `show` missing or a string; `theme.setLocale` with a number or object `locale`: refused by `parse` with its existing message. `layout.setLogo { show: true }` on a theme without a logo: refused by `run` with `This theme has no logo. Add one in Edit themes.`
- Mutations: remove `map.setRegionNames` from `WONT_EXPOSE` (exhaustiveness test fails naming it); delete the `theme.setLocale` spec (exhaustiveness fails); put `@openstudio/site` in a package source (boundary test fails); give the `layout.setLogo` spec a rejected example `parse` accepts (spec test fails).
- Decisions already made: the four exposure decisions above.
- Out of scope: other new tool specs; reorganizing tool specs.
- Done when: `bun run test -- --project core packages/core/src/assistant packages/core/src/operations/geography-needs.test.ts`, `bun run test -- --project web-node apps/web/src/test/workspace-boundary.test.ts apps/web/src/steps/visualize/change-section.test.ts`, `bun run test -- --project web-browser apps/web/src/assistant/hand-editable.browser.test.tsx` and `bun test apps/api/tests/mcp` pass; typecheck passes.
- Review: `lane`, because it adds two MCP tools, a public API contract.

#### Lane c brief

- Goal: the shared part of the per-chart reset lives in one place with a test that catches a forgotten key, and `themeFailure` shows typed refusals.
- Interface: `editorReducer`, `openedProject` and the `imported` reducer in `apps/web/src/editor/state/state.ts`; `themeFailure` in `theme-failure.ts`; `libraryFailureDetail` (or the exported function in `charts/library-failure.ts`).
- Behavior:
  - Extract the reset both actions share into `per-chart.ts` (`perChartReset(state): Partial<EditorState>` or a better-named equivalent), used by `openedProject` and `imported`. `openedProject` keeps its own extra resets (history, save fields, `access`, `notice`, find-data request). `imported` gains `revealedCell: null` and `patch: null` and keeps everything it keeps today on purpose.
  - `per-chart.test.ts`: dirty every key of a real `EditorState` and dispatch `chartOpened` and `imported` through `editorReducer`. Each action has its own keep-list in the test, with the reason next to each key (desk state like `zoom` on both; `history`, `autosaveArmed`, `saveStatus`, `unsavedSince`, `access`, `notice` on the import list only, checked against today's reducer). The check runs over `Object.keys` of the state, so a new key fails by name until it is reset or kept. Read `outsideChartChanged` against AGENTS.md's description and report any mismatch; don't change it.
  - `themeFailure`: show `ForbiddenError` and `ImportRefusedError` messages as is; `StoreStoppedError` gets the stopped-server words the chart side uses (find them in `charts/library-failure.ts` or `store-words.ts`), checked before the `StoreUnavailableError` branch since it extends that class; no `console.error` for any of them.
  - `refusals.ts` (test helper): one instance of every exported `Error` subclass in `packages/core/src/errors.ts`, `packages/library/src/errors.ts`, `packages/library/src/theme-errors.ts` and the theme file and format errors (`FontFileError`, `ThemeFormatError`; find their modules). `refusal-agreement.test.ts`: enumerate those modules' exports and fail by name when a class has no instance; then one table giving, per class, the expected result of `themeFailure` and of the library failure classifier (shown as is, location words, or the fixed sentence with a log). Only exported classifiers; no new exports.
- Entry points: `chartOpened` (via `openedProject`), `imported` (dispatched from `editor/commands/importing.ts:116` and `assistant/assistant-session.ts:1884`), `outsideChartChanged` (read only), `themeFailure`, the library failure classifier.
- Invalid inputs: a thrown string or `undefined` to `themeFailure`: logs and shows the fixed sentence, no crash.
- Mutations: drop `revealedCell: null` from the shared reset; add a throwaway key to `EditorState` without placing it (the test fails naming it); delete the `ForbiddenError` branch in `themeFailure`; add a throwaway class to `library/src/errors.ts` (the agreement test fails naming it).
- Decisions already made: classifier copy is unchanged except `themeFailure`'s three classes; the 23 other web classifier sites are out of scope.
- Out of scope: merging the classifiers; changing message text; exporting private classifiers.
- Done when: `bun run test -- --project web-node apps/web/src/editor/state apps/web/src/theme-editor/theme-failure.test.ts apps/web/src/test/refusal-agreement.test.ts` passes, and `bun run test -- --project web-browser` passes on the import dialog tests (`apps/web/src/steps/data/*import*.browser.test.tsx`), `apps/web/src/assistant/find-data-session.browser.test.tsx` and the theme-editor failure tests; typecheck passes.

### Phase 2: structure where future work lands

Demo: `bun run gate` green; `assistant-session.ts` is a coordinator over four controllers and `apps/api/src/main.ts` holds only platform reads and wiring, both with the same public exports; `folder-boundary.test.ts` fails on a new upward import; a new admin route is one `requireAdmin` line.
Depends on: phase 1

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/assistant/assistant-session.ts, apps/web/src/assistant/session-connection.ts, apps/web/src/assistant/session-reply.ts, apps/web/src/assistant/session-candidates.ts, apps/web/src/assistant/session-find-data.ts, apps/web/src/assistant/session-regressions.browser.test.tsx | contracts | apps/web/src/assistant/assistant-session.browser.test.tsx | sol | pending | | assistant browser suites pass unchanged |
| b | M | apps/api/src/main.ts, apps/api/src/cli/, apps/api/src/accounts/bootstrap.ts, apps/api/tests/cli.test.ts, apps/api/tests/token-flag.test.ts, apps/api/tests/public-config.test.ts, apps/api/tests/accounts-config/ | contracts, apps/api/biome-plugins/boundaries.grit | apps/api/tests/boundaries.test.ts, apps/api/tests/docs-flags.test.ts | sol | pending | | server tests pass; lint shows the new modules under the grit rules |
| c | M | apps/api/src/routes/, apps/api/tests/routes/accounts/, .claude/skills/server-route/ | contracts, apps/api/src/app.ts | apps/api/tests/http-contract.test.ts | sol | pending | | route and contract tests pass; each admin route refuses a member and allows an admin |
| d | M | apps/web/src/editor/Shell.tsx, apps/web/src/editor/change-section.ts, apps/web/src/steps/visualize/change-section.ts, apps/web/src/assistant/AssistantPanel.tsx, apps/web/src/assistant/useRevealChanges.ts, apps/web/src/assistant/NewChartSuggest.tsx, apps/web/src/assistant/usage-words.ts, apps/web/src/library/ChartThumb.tsx, apps/web/src/shared/svg-data-url.ts, apps/web/src/accounts/, apps/web/src/specimen/, apps/web/src/test/folder-boundary.test.ts, docs/architecture.md | contracts, apps/site/src/site-boundary.test.ts | | sol | pending | | folder test passes and was seen failing; web-node and affected browser tests pass |

(Briefs written while phase 1 runs. Constraints already settled:
- 2/a: a thin coordinator in `assistant-session.ts` owns every reset that crosses controllers (for example lines 1881-1884) and the epochs; controllers get a narrow host interface; the public `AssistantSession` interface and its 18 importers are unchanged.
- 2/b: `main.ts` keeps every `process` and `Bun` read, `bun:sqlite`, `Bun.password`, signal and exit handling and the wiring; `accounts/bootstrap.ts` takes the database constructor, hash functions and env values as parameters so `boundaries.grit` covers it. No line target.
- 2/c: `requireAdmin` covers the routes whose check is exactly `member?.role !== 'admin'`; the `backups.ts` backup-key exception and `charts.ts`'s optional member stay inline unless the helper expresses them without a flag. Review: `lane`, because it changes authorization on six routes. The `assistant-usage.ts` message change is a wire change; its test asserts the new envelope.
- 2/d: moves use `git mv`; the folder test reads its matrix from one table in the test, mirroring `docs/architecture.md`.)

## Log

- 2026-12-11: audit by gemini-4-neon (read-only foreman run `refactor-audit`, 7 min). 15 findings; the orchestrator re-checked each against the code. Kept: 1-12 and 15. Deferred to Follow-ups: 13, 14. From audit 12, dropped the `world-atlas` move (no shipped effect) and the `PENDING_CONTROLS` removal (an empty hook costs nothing); `spike/` deletion is a user question.
- Audit's rejected list, accepted as is: operations subfolders (import churn across apps), adapter base class (vendor protocols differ), organization transport merge (different failure contract), `derivesMeta` dedupe (two callers, five lines), splitting cohesive large files (`Canvas.tsx`, `autosave.ts`, `theme-library.ts`, built-in themes, name tables), shared boundary-test helper (core may not import outside core), local-server test harness split, removing the MCP inspector (documented use), `callInput` checker (covered by the group tests).
- Orchestrator additions: refusal classifiers exist outside AGENTS.md's list (`theme-backup.ts:106`, `use-start-chart.ts:14`, `downloads.ts:102-108`, `commands.ts:229`, `ImportThemeDialog.tsx:145`, `admin/admin-failure.ts`); lane 1/c's agreement test covers them.
- 2026-12-11: devil's-advocate (opus) critique, eight findings, all checked against the code and applied. (1) `layout.setLogo` takes a boolean and `map.setRegionNames` a field name, so "no file to upload" didn't fit them: `setLogo` now gets a spec; `setRegionNames` stays out on the recorded upload-only decision. (2) New specs need rows in `change-section.test.ts`, `call-ref.test.ts` and `hand-editable-checks.ts`, now owned by 1/b; `theme.setLocale`'s `parse` accepts any string, so the rejected examples are wrong shapes. (3) Refusal agreement cut to exported classifiers and widened to `theme-errors.ts` and the theme format errors; 23 web files classify with `instanceof`, most private. (4) `imported` is an in-chart import that keeps history and save fields: one keep-list per action; AGENTS.md's invariant sentence is updated by the orchestrator at 1/c's landing; find-data browser tests added to 1/c. (5) Gate claims narrowed (release and conformance stay CI-only) and the rr `site` task pinned away from e2e shards that share `apps/site/dist`. (6) `accounts/bootstrap.ts` takes Bun and env pieces as parameters; no `main.ts` line target. (7) 1/b and 2/c marked `review: lane`; 2/c moved to sol. (8) Geography source scan dropped (misses indirect readers); 2/a kept because the file is the hottest large file (39 commits since 2026-12-01), with the cross-controller reset rule in its constraints.

## Follow-ups

- `apps/web/src/theme-editor/ThemeEditorScreen.tsx` (891 lines, one component with 19 `useState` and 8 `useEffect`): extract `useThemeEditorSession` and `useApplyThemeAll` when theme work next touches it (audit 13).
- `apps/api/src/file-store/file-store.ts` (802 lines): move case-collision and outside-file refresh into `reconcile.ts` behind a narrow host interface before Phase 2 storage work (audit 14).
