# Plan: Keep published tables, saves and chart metadata consistent

Skill: deliver. Profile: deliver.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Started: 2026-12-20. Timebox: none. Landing branch: deliver/foundation-fixes.
Gate: `bun run gate`. Filtered tests: `bun run test -- <path>`. Typecheck: `bun run typecheck`.
Runner: plain commands. Worktree setup: `bun install --frozen-lockfile`.

## Spec

Fix the five issues approved in the architecture audit. Keep the file formats, full image exports, interactive embeds and wire protocol unchanged. Unexpected failures keep their causes and generic user messages.

## Contracts

Each lane owns its internal contracts and regression cases. The apps share table excerpt preparation through core. The library supplies metadata guards and chart metadata construction. The UI owns option presentation.

## Phases

### Phase 1: Consistent output, storage and controls
Scaffold: 03e1de199111c1961fdbe355980372b84b17c52c

Demo: compare a downloaded and hosted excerpt of a 1,000-row table with bars scaled across all rows. Exercise publish refusals, HTTP reads, save metadata and disabled selections.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/table/, apps/api/src/publish/fallback.ts, apps/api/tests/accounts/publish-fallback.test.ts, apps/web/src/editor/commands/embed-download.ts, apps/web/src/editor/commands/image-export.ts, apps/web/src/steps/publish/EmbedSectionDownload.browser.test.tsx | export-frame | | Astra | merged | t3/table-fallback-excerpt | Excerpt scales agree |
| b | M | packages/library/src/chart-record.ts, packages/library/src/chart-record.test.ts, packages/library/src/derive-meta.ts, packages/library/src/derive-meta.test.ts, apps/api/src/file-store/file-store.ts, apps/web/src/charts/, packages/core/src/project-format/saved-text.ts, packages/core/src/project.ts | ChartStore | | Astra | running | t3/dedupe-chart-serialization | No repeated body serialization |
| c | M | apps/web/src/ui/, apps/web/src/editor/commands/publish.ts, apps/web/src/editor/commands/publish.test.ts | wire | | Sol | merged | t3/share-listbox-publish-refusals | One option row and actionable messages |
| d | S | packages/library/src/http-store.ts, packages/library/src/http-store.test.ts, packages/library/src/wire.ts, packages/library/src/wire.test.ts | http-theme-store | | Astra | merged | deliver/foundation-fixes | Bad metadata refused |

#### Lane a brief

Preserve scaling for the first sorted five rows, labelled with omitted totals and original subtitle. Keep the real reader intact. Test measured and preflight size failures and an off-page maximum. Slicing data or drawing every row must fail.

#### Lane b brief

Reuse serialized text or its UTF-8 length for browser saves, creation, copy, rename, migration, and derived metadata. Preserve exact compact and file bytes and all size refusals. Test multibyte text and pretty files. Counting characters or dropping the size limit must fail.

#### Lane c brief

Share only the option row. Preserve disabled selection semantics and suppress its check. Publish shows recognized author messages including missing uploads and size refusals. Exercise stale and unexpected failures. Restoring the old message list or showing disabled checks must fail verification.

#### Lane d brief

Validate list, get, getMeta and put replies with the conflict guard, including optional search fields. Keep older rows valid. Malformed server data becomes StoreUnavailableError. Test invalid fields and each response path. Bypassing a guard must fail its case.

## Log

The pre-implementation devil's advocate review narrowed response validation to chart metadata. Browser measurements justified keeping the save change. A paginated browser export preserved full-table scales and drew five rows without controls.

## Follow-ups

None.
