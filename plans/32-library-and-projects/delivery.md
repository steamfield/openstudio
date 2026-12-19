# Plan: Library and projects

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Started: 2026-12-19 09:07 CST. Timebox: none. Landing branch: deliver/library-and-projects.
Base: 0f73fb167cab6de5233b2a9c103a2c0c5777048a
Gate: bun run gate. Filtered tests: bun run test -- <path> or bun test apps/api/tests/<path>. Typecheck: bun run typecheck.
Runner: plain commands, rr vitest-ci for Linux shards. Worktree setup: bun install --frozen-lockfile.

## Spec

Implement [the reviewed proposal](proposal.md) and [its boards](mocks/README.md). A reporter can find, file, create and recover charts from a large library. The proposal's Must have and Should have lists, interaction details and error table are the acceptance criteria. Theme filtering uses existing themeId. Exclude the Won't have list, publishing statuses, telemetry additions and changes to plan 15. Use the empty-project sketch only there. Admin restrictions on permanent deletion still apply on servers. No changes to StudioProject or the flat charts directory.

Error model: invalid project input, duplicate names and missing projects raise ProjectError. Missing charts use ChartNotFoundError. Keep existing quota, authorization, format and unexpected error handling, including wire conversion and logging. Undo covers successful writes only. Reject malformed sidecars without overwriting them. Never reinterpret a read failure as an empty library.

## Contracts (scaffold commit)

- packages/library/src/projects.ts defines LibraryProject, ProjectStore and pure catalogue changes. Each ChartStore has projects. A catalogue holds projects and chart-id to project-id assignments (including reserved examples). ChartMeta.projectId is joined on read, never taken from an editing tab. Project changes do not alter bodies, authorship or revisions. PurgeOptions.only fences permanent deletion to the exact selection.
- packages/library/src/search-fields.ts extracts search fields at recordFor. Browser backfill reads each older readable body once and reports progress. The file index upgrades existing entries without changing edit history.
- apps/web/src/store/indexed-projects.ts owns catalogue transactions. apps/api/src/file-store/projects.ts owns durable sidecar I/O. apps/web/src/library/query.ts owns ranking, sorting and filters.
- Next contracts cover authenticated routes and events, scoped backup, MCP, library actions, shared intake, navigation and the workspace. App entry points wire modules. UI state stays outside saved charts.

## Phases

### Phase 1: Find charts by content and file them through the store

Demo: search a newly saved chart by a column or note, then exercise membership, delete and restore via the shared contract.
Test cases: create, trim, rename, note, archive, unarchive, duplicate and invalid input, missing project or chart, stale autosave, move in and out, deletion and restoration, remove project retaining charts, examples, permanent deletion with an allowlist, storage reopen, index rebuild, older records, metadata search across every field, archive scope, dates, person, theme, pending, damaged, sorting and empty matches.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/store/indexeddb-store.ts, apps/web/src/store/indexed-projects.ts, apps/web/src/store/open-store.ts, apps/web/src/store/open-store.test.ts, apps/web/src/store/project-upgrade.test.ts, apps/web/src/test/indexed-store.ts, packages/library/src/memory-store.ts | projects.ts, types.ts | packages/library/test/describe-project-store.ts, apps/web/src/store/contract.test.ts | opus | pending | | browser stores pass the contract |
| b | M | apps/api/src/file-store/file-store.ts, apps/api/src/file-store/projects.ts, apps/api/src/file-store/index-file.ts, apps/api/src/file-store/search-index.ts, apps/api/tests/file-store/projects.test.ts | projects.ts, types.ts | packages/library/test/describe-project-store.ts, apps/api/tests/file-store/file-store.test.ts | opus | pending | | sidecar survives rebuild and purge |
| c | M | apps/web/src/library/query.ts, apps/web/src/library/query.test.ts, apps/web/src/library/library-dates.ts | types.ts, projects.ts | apps/web/src/library/query-cases.test.ts | sonnet | pending | | metadata-only queries pass |

#### Lane a brief

Implement memory and IndexedDB projects using createProjectStore in packages/library/src/projects.ts. Upgrade the browser DB in place and mirror schema in the test opener. Use one transaction per catalogue change. Join on list, get, getMeta, put return and stale errors, ignore caller projectId, keep through delete/restore and forget on purge. Honor only and keep. Avoid references escaping memory. Implement optional browser backfillSearch with progress and abort, filling missing search fields only on readable older rows including Trash without editing revisions, bodies, or membership. Use searchFields(parseProject(body)), skip empty runs, handle corrupt bodies, preserve quota errors. Test real v1 upgrade, restart, stale save and progress. Mutations: drop stored membership on put, ignore only, skip old-row backfill. Run bun run test -- apps/web/src/store packages/library/src/memory-store.test.ts and bun run typecheck. Review: lane (database migration).

#### Lane b brief

Implement FileStore.projects with createProjectStore, an atomic .openstudio/projects.json sidecar independent of library.json. Serialize catalogue writes including cleanup on forget and purge, respect hold/close, reject invalid data and symlinks, retain disk errors. Join in meta so list/get/put/conflicts agree. Preserve membership on edits, external changes and trash/restore. No project for a new outside chart. Support only and keep through purgeRemoved, never purge a live shadow on targeted purge. Persist search fields in index-file and backfill older readable entries once, preserving bytes, revision and edit time. Add a subscribeProjects listener for successful catalogue changes to wire in phase 2. Test reopen/rebuild, stale saves, outside changes, corrupt sidecar, concurrent changes, search upgrade. Mutations: forget sidecar on rebuild, strip search on reopen, lose one concurrent move. Run bun test apps/api/tests/file-store and bun run typecheck. Review: lane (durable metadata).

#### Lane c brief

Implement queryLibrary using query.ts types. Pure metadata in, ordered matches out, no mutation. Case-insensitive trimmed substring, title before other fields, prefix before substring, ties latest then id. Return the exact field and full text for captions. Empty query includes all. All and mine exclude archived unless included. Project scope includes its archived charts. Examples and Trash are separate. Apply every active filter together, no status for unreadable. Date bounds local and inclusive, past periods ending now. Title ascending, times descending. Add tests for uncovered combinations, edited date boundaries and each field. Mutations: remove notes, include archived by default, OR filters together. Run bun run test -- apps/web/src/library/query and bun run typecheck. No UI work.

### Phase 2: Manage projects on a server and exchange libraries
Depends on: phase 1
Demo: create a project over HTTP, write and list with MCP, download it and import the archive.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/routes/, apps/api/src/schemas/, apps/api/src/attribution/, apps/api/src/app.ts, apps/api/tests/routes/, apps/api/tests/http-store/, apps/api/tests/accounts/attribution/, packages/library/src/http-store.ts, packages/library/src/http-projects.ts | projects.ts | | opus | pending | | authenticated project API |
| b | M | apps/api/src/mcp/, apps/api/tests/mcp/, docs/agents.md, apps/api/docs/mcp.md | projects.ts | | opus | pending | | write and list support projects |
| c | M | apps/web/src/charts/backup.ts, apps/web/src/charts/backup.test.ts, apps/web/src/charts/import-archive.ts, apps/web/src/charts/import-projects.ts, apps/web/src/charts/import-projects.test.ts, apps/web/src/charts/project-archive.ts, apps/api/src/backup.ts, apps/api/src/backup-format.ts, apps/api/tests/backup/ | projects.ts | | opus | pending | | projects survive round trips |
| d | M | apps/web/src/charts/library-actions.ts, apps/web/src/charts/library-actions.test.ts, apps/web/src/charts/bulk-actions.ts, apps/web/src/charts/bulk-actions.test.ts | projects.ts | | opus | pending | | lock-aware batch actions and undo |

### Phase 3: Work in the library and return from the editor
Depends on: phase 2
Demo: first-run paste, create and enter a project, search, move a range, undo, switch from editor, archive, restore and empty Trash in browser and Docker.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/library/NewChartScreen.tsx, apps/web/src/library/SampleTiles.tsx, apps/web/src/library/use-start-chart.ts, apps/web/src/library/FirstRun.tsx, apps/web/src/library/NewChartScreen.browser.test.tsx, apps/web/src/charts/bootstrap.ts, apps/web/src/charts/bootstrap.test.ts, apps/api/src/local-store.ts | proposal.md | | opus | pending | | shared intake and examples |
| b | M | apps/web/src/library/ProjectDialogs.tsx, apps/web/src/library/MovePicker.tsx, apps/web/src/library/ProjectMenu.tsx, apps/web/src/library/useProjectActions.ts | proposal.md | | opus | pending | | project controls and permissions |
| c | M | apps/web/src/library/LibraryToolbar.tsx, apps/web/src/library/LibraryFilters.tsx, apps/web/src/library/view-preferences.ts | query.ts | | sonnet | pending | | filter tokens, date range and saved view |
| d | M | e2e/ | docs/testing.md | | sonnet | pending | | migrate old seed-dependent journeys |

Inline: Astra owns the workspace layout, rows, windowing, selection, drag, rail, editor crumb, quick switcher, visual polish, responsive checks, integration, and test coverage for those changes.

## Log

- Proposal and canvas already reviewed on December 19. Use mirrored boards. User authorized commit, merge to main, cleanup and push once browser and Docker are production ready.
- T3 creates isolated worktrees and assigns branch names. Lanes integrate the scaffold commit before implementation. Testing rules put regression cases with the feature. Baseline screenshots under /tmp/os32 at 1024, 1280, 1376 and 1440.

## Follow-ups
