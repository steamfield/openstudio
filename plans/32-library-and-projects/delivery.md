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
Scaffold: c62763759c06b2c6d6ec868144a10499c0359d6d

Demo: search a newly saved chart by a column or note, then exercise membership, delete and restore via the shared contract.
Test cases: create, trim, rename, note, archive, unarchive, duplicate and invalid input, missing project or chart, stale autosave, move in and out, deletion and restoration, remove project retaining charts, examples, permanent deletion with an allowlist, storage reopen, index rebuild, older records, metadata search across every field, archive scope, dates, person, theme, pending, damaged, sorting and empty matches.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/store/indexeddb-store.ts, apps/web/src/store/indexed-projects.ts, apps/web/src/store/open-store.ts, apps/web/src/store/open-store.test.ts, apps/web/src/store/project-upgrade.test.ts, apps/web/src/test/indexed-store.ts, packages/library/src/memory-store.ts | projects.ts, types.ts | packages/library/test/describe-project-store.ts, apps/web/src/store/contract.test.ts | opus | merged | t3/library-projects-store | browser stores pass the contract |
| b | M | apps/api/src/file-store/file-store.ts, apps/api/src/file-store/projects.ts, apps/api/src/file-store/index-file.ts, apps/api/src/file-store/search-index.ts, apps/api/tests/file-store/projects.test.ts | projects.ts, types.ts | packages/library/test/describe-project-store.ts, apps/api/tests/file-store/file-store.test.ts | opus | merged | t3/file-store-project-catalogue | sidecar survives rebuild and purge |
| c | M | apps/web/src/library/query.ts, apps/web/src/library/query.test.ts, apps/web/src/library/library-dates.ts | types.ts, projects.ts | apps/web/src/library/query-cases.test.ts | sonnet | merged | t3/library-query-filters | metadata-only queries pass |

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
| a | M | apps/api/src/routes/, apps/api/src/schemas/, apps/api/src/attribution/, apps/api/src/app.ts, apps/api/tests/routes/, apps/api/tests/http-store/, apps/api/tests/http/http-contract.test.ts, apps/api/tests/accounts/attribution/, apps/api/tests/accounts/mode/, apps/api/src/file-store/file-store.ts, apps/api/docs/api.md, packages/library/src/pending-projects.ts, packages/library/src/http-store.ts, packages/library/src/http-projects.ts | projects.ts | | opus | pending | | authenticated project API |
| b | M | apps/api/src/mcp/, apps/api/tests/mcp/, apps/api/tests/helpers/mcp-client.ts, apps/api/tests/docker/docker-mcp.test.ts, docs/agents.md, docs/mcp-architecture.md, apps/api/docs/mcp.md | projects.ts | | opus | pending | | write and list support projects |
| c | M | apps/web/src/charts/backup.ts, apps/web/src/charts/backup.test.ts, apps/web/src/charts/import-archive.ts, apps/web/src/charts/import-projects.ts, apps/web/src/charts/import-projects.test.ts, apps/web/src/charts/project-archive.ts, apps/web/src/library/useLibraryBackup.ts, apps/web/src/library/backup-projects.browser.test.tsx, apps/api/src/backup.ts, apps/api/src/backup-format.ts, apps/api/tests/backup/ | projects.ts | | opus | pending | | projects survive round trips |
| d | M | apps/web/src/charts/library-actions.ts, apps/web/src/charts/library-actions.test.ts, apps/web/src/charts/bulk-actions.ts, apps/web/src/charts/bulk-actions.test.ts, apps/web/src/charts/project-actions.ts, apps/web/src/charts/project-actions.test.ts | projects.ts | | opus | pending | | lock-aware batch actions and undo |

Test cases: shared HTTP and attributed contracts, roles, malformed requests, cross-tab stream delivery, chart creation inside projects, MCP tool calls with and without a project, archive split limits, project mapping after import, lock and quota partial failures, scoped purge and Undo.

#### Lane a brief

Expose ProjectStore over HTTP and accounts via createRouter and strict Zod OpenAPI declarations. Wire createHttpStore.projects via http-projects.ts, remove pending-projects.ts. GET and POST /projects, PATCH and DELETE /projects/{id}, PUT /charts/{id}/project with {projectId:string|null}. Accept no supplied identity or visibility, resolve actor from the signed-in member inside Attribution.storeFor so MCP inherits identical rules. Only creator or admin may edit, archive, delete. Folder token may manage projects. Use ProjectError for known refusals, preserve existing wire errors and quota handling. Pass purge only through routes, adapters and attribution. Admin-only permanent removal remains. Update OpenAPI inventories and API docs. Tests against real adapters, roles including forged owner, malformed and missing input, creator and admin, targeted purge. Mutations: remove authorization, drop only, discard notes. Run bun test apps/api/tests/routes apps/api/tests/http-store apps/api/tests/accounts/attribution apps/api/tests/http/http-contract.test.ts and bun run typecheck. Review: lane (auth and public API).

#### Lane b brief

Implement agent project organization with the existing MCP registry, runTool, context.store.projects and typed refusals. Both protocol eras. Add list_projects with names, ids, notes, archive state and live counts. create_project(name,note?), update_project(id,name?,note?,archived?), delete_project(id) keeping charts, move_charts(ids,projectId:string|null) with results identifying partial failures, live charts only including damaged ones. list_charts reports project when filed and can filter by project. Optional project name on create_chart and duplicate_chart resolves an existing active destination before saving. Missing or archived destinations refuse with an actionable message. Never edit a chart body to file it or infer a project from an untrusted string. Explicitly report a saved chart id if filing fails after save. Omitted project on edits preserves current membership. Preserve registry, budgets, account identity checks, editor links, schema strictness and logging. Update author docs and inventories. Test every added tool, invalid/archived names, failures, both eras. Mutations: drop filing after save, let missing id through, remove project deletes contents. Run bun test apps/api/tests/mcp and bun run typecheck. Review: lane (public tool contract).

#### Lane c brief

Back up and restore project metadata and assignments separately from chart bodies. Extend backupZips(records, extraEntries?, projects?) with per-archive projects.json keyed by entry name, respecting existing split limits. Preserve legacy backups, raw downloads, empty projects, notes, archive status and example membership. Import into new ids without overwriting existing projects or trusting creator fields. Handle duplicate names, malformed metadata and multi-part archives. Wire Back up all and add useLibraryBackup.downloadCharts(charts: readonly ChartMeta[], name?: string) for project and selection downloads, scoping the metadata and excluding unrelated charts. Account for explicitly selected deleted rows. Server snapshots already copy .openstudio, prove a restoration with assignments. Mutations: drop projects.json, lose a remapped id, skip one part. Run bun run test -- apps/web/src/charts/backup.test.ts apps/web/src/charts/import-projects.test.ts apps/web/src/library/backup-projects.browser.test.tsx and bun test apps/api/tests/backup plus bun run typecheck. Review: lane (portable archives).

#### Lane d brief

Implement the bulk action contract in charts/bulk-actions.ts through library-actions.ts. Only library-actions.ts directly writes project or chart metadata in web, and announces project changes via announceProjectsChanged(location). Add optional projectId to createChart, preserving standalone calls. Wrap project CRUD, deletion with keep or trash and Undo in project-actions.ts. Move existing charts without the edit lock or body reads. Check lock for soft delete and skip locked names with the proposal's notice. Target permanent deletion via only restricted to confirmed ids, no purge of live rows. Report one result covering successes and failures by title, one Undo for successful changes only, including restoration to their previous groups. Leave newer changes alone when undoing stale work. Never lose charts on partial failure. Test malformed destinations, real locks, move, restore, trash, partial results and deletion undo. Mutations: apply delete lock to move, drop a previous project in Undo, purge unselected rows. Run bun run test -- apps/web/src/charts/library-actions.test.ts apps/web/src/charts/bulk-actions apps/web/src/charts/project-actions and bun run typecheck.

Inline: wire the catalogue SSE event to BroadcastChannel without causing an editor body reload. Extend the shared contract to the authenticated production store and both HTTP variants. Keep project id out of the serialized chart. Exercise routes and stream before tagging.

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

- Baseline gate stopped after 343 seconds with exactly one host-dependent failure. Pin the healthy-disk fixture at 37% as the existing warning fixture pins 95%, verified all eight System checks.
- The MCP operations are named create_chart, duplicate_chart and list_charts. User requested support for agent organization. Add dedicated management and move tools, keeping charts on project deletion.

## Follow-ups

- Accepted both store reviews. A broken catalogue no longer interrupts removal or leaves orphaned sidecars. Reload drops assignments for missing charts, invalid references refuse writes, open logs the refusal. Both stores share parse recovery and the browser adapters share filing helpers. Corrupt bodies get title-only search once. Memory has no pre-upgrade rows.
- Search uses title then field matches, prefix first. My charts means creator, Person includes last editor, calendar ranges use local time. Validate custom dates before applying.
- Phase 1 gate used rr gate plus the embed build. The failures were tests pinned to schema v1, a body-read fault that also broke the catalogue read, and expectations without derived fields. Only tests changed. Reran the affected Vitest files, Playwright shard, lint and typecheck. Search demo verified fiscal-year matches Notes and company matches Column.
