# Plan: Keep published tables, saves and chart metadata consistent

Skill: deliver. Profile: deliver.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Status: done. Started: 2026-12-20. Timebox: none. Landing branch: deliver/foundation-fixes.
Gate: `bun run gate`. Filtered tests: `bun run test -- <path>`. Typecheck: `bun run typecheck`.
Runner: plain commands. Worktree setup: `bun install --frozen-lockfile`.

## Spec

Fix the five issues approved in the architecture audit. Keep the file formats, full image exports, interactive embeds and wire protocol unchanged. Unexpected failures keep their causes and generic user messages.

## Contracts

Each lane owns its internal contracts and regression cases. The apps share table excerpt preparation through core. The library supplies metadata guards and chart metadata construction. The UI owns option presentation.

## Phases

### Phase 1: Consistent output, storage and controls
Scaffold: 03e1de199111c1961fdbe355980372b84b17c52c
Tag: foundation-fixes-phase-1

Demo: compare a downloaded and hosted excerpt of a 1,000-row table with bars scaled across all rows. Exercise publish refusals, HTTP reads, save metadata and disabled selections.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/table/, apps/api/src/publish/fallback.ts, apps/api/tests/accounts/publish-fallback.test.ts, apps/web/src/editor/commands/embed-download.ts, apps/web/src/editor/commands/image-export.ts, apps/web/src/steps/publish/EmbedSectionDownload.browser.test.tsx | export-frame | | Astra | merged | t3/table-fallback-excerpt | Excerpt scales agree |
| b | M | packages/library/src/chart-record.ts, packages/library/src/chart-record.test.ts, packages/library/src/derive-meta.ts, packages/library/src/derive-meta.test.ts, apps/api/src/file-store/file-store.ts, apps/web/src/charts/, packages/core/src/project-format/saved-text.ts, packages/core/src/project.ts | ChartStore | | Astra | merged | t3/dedupe-chart-serialization | Reuse measured output on trusted writes |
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

### Decisions and verification

- Both renderers let OpenChart sort and scale the full table before drawing page one. This also preserves heatmap and sparkline domains without copying scale logic. In a 1,000-row table with the maximum off the first page, the fifth bar in the downloaded PNG went from 658 px to 33 px, matching the hosted PNG. Checked descending order without a subtitle and confirmed identical heatmap cell colors. The two renderers still differ by a pixel in rounding. The live reader kept all rows, three rows per page, totals and search.
- Publishing uses the existing wire mapping for expected refusals. Exercised oversized images, missing fonts and full storage. Stale writes and stale versions keep their separate outcomes.
- Chart reads, lists, writes and conflicts now check the same metadata shape, including optional search fields. Kept the review's narrower scope because there was no evidence to justify a general decoder for all project responses.
- In Chromium, the median of 15 measured in-memory chart saves after two warmups fell from 88.2 ms to 33.1 ms on the same 20,000-row, 17,623,430-byte project. The stored text and UTF-8 byte count matched. Both writers accepted exactly 20,000,000 bytes and refused one byte more. The file store still records the indented body size when it fits.
- Select and Combobox now share the row where selection styling had diverged. Checked both controls in Chromium with a disabled selection. It stays selected for assistive technology and has no visible checkmark.
- The date pattern registries already have compile-time checks or deliberate ordering. Left them separate. The development-only MCP seed and test fixtures can still use the metadata helper's default measurement. They do not run on the editor save path.
- Ran each changed case individually. Verified that regressions failed when slicing the table, dropping the sort, drawing extra rows, bypassing metadata checks, restoring the old publish refusal list, ignoring disabled state, counting characters, using compact sizes for indented files or dropping the size limit.

### Integration review

The first full run flagged a new call to `imageSpec`. Extended the architecture check to cover both callers of `tableExcerpt`, the server publication path and the shared image call. Confirmed the check failed before registering the new paths and passed individually after.

Astra found and then verified the following corrections.

- A 10 MB source with a short stale table can grow beyond 20 MB when parsing rebuilds its rows. The raw byte count cannot prove that the prepared table is safe to save. Kept the compact size check when deriving metadata from incoming text. Confirmed both the memory and file routes return HTTP 413 without creating the chart. Each regression case failed when its check was disabled.
- The metadata guard now rejects dates outside JavaScript's range and revisions the server cannot read in a conditional save. Seven new cases failed before the change and passed individually after it.
- Removing the disabled guard or removing every checkmark now fails both controls' browser cases. The checks compare the visible notes' alignment before and after choosing with the keyboard.
- HTTP saves skip allocating another UTF-8 buffer when the text is already too long for keepalive. The existing multibyte tests passed just below, at and above the 60 KiB threshold.

To try the excerpt, sort a tall table with a bar column so its largest value falls after the fifth row. Download its embed folder and compare the fallback image with the hosted version. Both show the first five sorted rows on the same scale. Open the interactive table to see the remaining pages.

### Final checks

- Local lint, both TypeScript projects, site checks, 13,963 Vitest tests, 2,484 API tests and five embed build tests passed. Biome reported an existing site CSS specificity warning and an API configuration deprecation.
- The editor passed 184 end-to-end cases. Its one configured WebKit skip covers a browser-independent policy check exercised in Chromium.
- Another process owned the default site port. Reran the full site stage with `PORT_E2E=14322 PORT_ROUTES=18788 bun run test:site`. All 61 support tests, 101 build tests, 125 applicable site cases and 32 deploy route cases passed.
- The Linux run exposed a race when reopening a Combobox rendered directly across the viewport. A trace showed the page scrolling horizontally by 12 px and React Aria closing the menu on scroll. Mounted both controls in the editor's Field component. Preserved both checkmark assertions and the keyboard transition. The 18-case overlay file passed five consecutive runs on Linux, with each changed case also run alone locally. Both checkmark mutations still failed for both controls. The affected Linux editor shard then passed all 539 cases across 71 files. The other eleven shard passes were already green.

## Follow-ups

None.
