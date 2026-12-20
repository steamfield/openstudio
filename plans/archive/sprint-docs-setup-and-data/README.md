# Sprint: setup docs and data docs (plan 27 phases 4 and 5)

Skill: sprint. On resume, re-read `/Users/riley/.claude/plugins/cache/claude-essentials/ce/6.1.4/skills/sprint/SKILL.md` and this file first.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.1.4/shared/scripts/plan_graph.py
Started: 1796611801. Timebox: 120 min (user: fine to go over). Landing branch: sprint/docs-setup-and-data.
Gate: the full gate in root `AGENTS.md`, plus the six Linux Vitest shards on rr prod.
Filtered tests: `bun run test -- <paths>`; build acceptance: `bun run --cwd apps/site build`; D6: `bun run test:e2e -- e2e/docs-demo-labels.spec.ts -g "<demo id>"`. Typecheck: `bun run typecheck && (cd apps/site && bun run check)`.
Worktree setup: `bun install --frozen-lockfile`.
Demo: `bun run --cwd apps/site build && bun run --cwd apps/site preview`, then /docs/ (Run area pages) and /docs/add-data/paste-a-table/ (W2).

## Spec

Plan 27 phase 4 (`plans/27-docs-and-demos/04-setup-docs.md`) and phase 5 (`05-product-docs.md`, phase 5 table). Lanes are Codex runs through foreman (gpt-6.1-sol), each reviewed by an opus ce:code-reviewer after landing. Phases 4 and 5 run at once (they touch different content folders), from one base.

- Shared wiring is the orchestrator's, done at landing: `apps/site/public/_redirects`, `apps/site/e2e/routes.spec.ts`, `USE_PAGES`/`RUN_PAGES` in `apps/site/tests/docs-guides.test.ts`, `START_PAGES` in `apps/site/src/lib/docs.ts`, and deleting the old `editor/data.mdx`, `editor/public-data.mdx` and `get-started/introduction.mdx`. Walkthrough lanes each append only their own entry to `src/demo/registry.ts`, `STILLS_SOURCES` in `components/docs/Walkthrough.astro` and `DRIFT_DEMOS` in `e2e/support/docs-demos.ts`; append conflicts are resolved at landing.
- Configuration reference and the flags test (`LOCAL_OPTIONS`, `apps/api/tests/docs-flags.test.ts`) are done inline by the orchestrator.
- Deferred, not in this sprint: phases 6 and 7, the five-tester session.

## Phase dictionary and cut line

| Phase | Band | Focus | Brief file |
| --- | --- | --- | --- |
| Phase 1 | Committed | Plan 27 phase 4: Run OpenStudio pages | contracts in the session scratchpad |
| Phase 2 | Committed | Plan 27 phase 5: Use OpenStudio data pages, W2 to W6b | contracts in the session scratchpad |

### Cut line: Deferred (ask before starting)

- **Plan 27 phases 6 and 7** - Deferred because they don't fit this sprint; phase 6 ends with a five-tester session that needs people.

## Phases

### Phase 1: Run OpenStudio (plan 27 phase 4)

Demo: /docs/choose-how-to-run/compare/, /docs/configuration/reference/, /docs/self-hosting/docker/
Scaffold: 40615f08

| Lane | Size | Owns files | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| a | L | apps/site/src/content/docs/choose-how-to-run/, apps/site/src/content/docs/self-hosting/, apps/site/src/content/docs/local-mode/, apps/site/src/content/docs/configuration/troubleshooting.mdx, docs/local-mode.md, docs/agents.md, README.md, apps/api/README.md, plans/archive/26-docker-image-and-self-hosting.md, apps/site/tests/build.test.ts | gpt-6.1-sol | merged | foreman/docs-run | build tests pass, commands run |

### Phase 2: Add your data (plan 27 phase 5)

Demo: /docs/add-data/paste-a-table/ and the other add-data pages
Scaffold: 40615f08

| Lane | Size | Owns files | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| a | M | e2e/support/docs-captures.ts, e2e/docs-captures.spec.ts, package.json, apps/site/src/content/docs/get-started/what-openstudio-is.mdx, apps/site/src/content/docs/get-started/where-your-charts-are-saved.mdx, apps/site/src/content/docs/add-data/fix-cells-and-columns.mdx, apps/site/src/content/docs/add-data/prepare-your-data.mdx, apps/site/src/assets/docs-captures/ | gpt-6.1-sol | merged | foreman/docs-captures | captures generate, build passes |
| b | L | apps/site/src/docs-demos/add-data/paste-a-table/, apps/site/src/content/docs/add-data/paste-a-table.mdx, apps/site/src/demo/editor-look/ImportDialog.tsx, apps/site/src/demo/editor-look/ImportDialog.browser.test.tsx | gpt-6.1-sol | merged | foreman/docs-w2 | describeDemo, own cases, D6 |
| c | M | apps/site/src/docs-demos/add-data/upload-a-file/, apps/site/src/content/docs/add-data/upload-a-file.mdx, apps/site/src/demo/editor-look/Dropzone.tsx, apps/site/src/demo/editor-look/Dropzone.browser.test.tsx, apps/site/src/demo/editor-look/SheetPicker.tsx, apps/site/src/demo/editor-look/SheetPicker.browser.test.tsx | gpt-6.1-sol | merged | foreman/docs-w3 | describeDemo, own cases, D6 |
| d | L | apps/site/src/docs-demos/add-data/find-public-data/, apps/site/src/content/docs/add-data/find-public-data.mdx, apps/site/src/demo/editor-look/SearchPanel.tsx, apps/site/src/demo/editor-look/SearchPanel.browser.test.tsx, apps/site/src/demo/editor-look/DatasetDetail.tsx, apps/site/src/demo/editor-look/DatasetDetail.browser.test.tsx | gpt-6.1-sol | merged | foreman/docs-w4 | describeDemo, own cases, D6 |
| e | L | apps/site/src/docs-demos/add-data/check-columns/, apps/site/src/content/docs/add-data/check-columns.mdx, apps/site/src/demo/editor-look/ColumnHeader.tsx, apps/site/src/demo/editor-look/ColumnHeader.browser.test.tsx, apps/site/src/demo/editor-look/ColumnNotice.tsx, apps/site/src/demo/editor-look/ColumnNotice.browser.test.tsx, apps/site/src/demo/player/ | gpt-6.1-sol | merged | foreman/docs-w5 | describeDemo, own cases, hover step tests, D6 |
| f | L | apps/site/src/docs-demos/add-data/shape-your-data/, apps/site/src/content/docs/add-data/shape-your-data.mdx, apps/site/src/demo/editor-look/FilterDialog.tsx, apps/site/src/demo/editor-look/FilterDialog.browser.test.tsx, apps/site/src/demo/editor-look/RecipeList.tsx, apps/site/src/demo/editor-look/RecipeList.browser.test.tsx | gpt-6.1-sol | merged | foreman/docs-w6 | describeDemo, own cases, D6 |

## Log
- Shared D6 seeding generalized inline before the walkthrough lanes needed it (62b103ae): `startModule`, `seed`, `perform`.
- Configuration reference and `docs-flags.test.ts` written inline (`LOCAL_OPTIONS` exported from `main.ts`).
- W5 followed core over the catalog: "n/a" reads as empty and a Year column as dates, so the mixed column is Visitors with "unknown".
- Opus review of 1/a and 2/a: eight fixes applied inline (fadd8723); dark captures dropped until the editor ships dark mode.
- Opus review of W2, W4, W5, W6: thirteen findings fixed by a Codex fix lane (a62f9b17), including a red site-boundary test and the Data page content (Stack columns, Swap rows and columns, Add column, Data view) the retirement had dropped.
- Linux shards caught workspace-boundary: e2e imported site source directly; routed through `apps/site/src/test/docs-demo-scripts.ts` (0fea5dbd).
- `apps/api/tests/mcp/config-docs.test.ts` pin updated for the documented `--host` flag and the log folder paragraph.
