# Plan: Reduce the cost of embedded charts

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Started: 2026-12-20. Timebox: none. Landing branch: deliver/embed-performance.
Gate: `bun run gate` (measure at implementation start). Filtered tests: `bun run test -- packages/core/src/embed-folder.test.ts`. Typecheck: `bun run typecheck`.
Runner: plain commands from the Studio worktree root.
Worktree setup: `bun install --frozen-lockfile`.

**Planning only.** This folder is on `plan/embed-performance`. The implementation and any release are future work. [Review decisions](review.md) · [Evidence and reproduction](evidence.md) · [OpenChart work](openchart.md) · [Existing embed RFC](../technical/11-export-and-embed-bundle.md) · [Hosted publishing](../28-publishing-to-cloudflare.md)

**Re-measure before implementing.** Every number here was taken at `ae1453ff`, on OpenChart 10.0.0-rc.1. Main has since moved to 10.0.0-rc.4, which builds the chart, map and table renderers into their own files, and `runtime.js` grew from 323,725 to 355,579 gzip bytes in [the budgets](../../packages/embed/test/gzip-budgets.ts). The publishing code under `apps/api/src/publish/` changed too. Redo the baseline and check the OpenChart recommendations against rc.4 first.

## Spec

Cut the bytes an external reader downloads while preserving the editor's drawing, accessibility, responsive behavior and all interactions. Start with real network budgets and smaller default assets. In parallel, add a mixed-import consumer in OpenChart and evaluate its Vanilla build. Choose the JS layout after testing both cold and cached articles.

The [upstream sprint](https://github.com/tryopendata/openchart/blob/74fb11aa/docs/architecture.md#import-time-purity) succeeds for single imports. Our 85 KB table factory becomes 472 KB of iframe JS when built alongside other renderers. Three private Vanilla build roots saved 122 KB on that table. The mixed article saved only 6 KB. Studio can start on the current RC. No upstream release is required to ship font and fallback improvements.

In scope are published objects on disk and S3-compatible storage, portable ZIPs, local test pages, loaders and iframe pages. Include chart, table, map, timed line, dark and transparent modes, plain and static parameters, image links, corrections and takedowns. Existing runtime hashes must stay usable. Keep the one mount path and all input checks. Preserve the CSV projection, Region id rules, private fields and social PNG links.

Out of scope are saved project changes, a Web Component rewrite, removing compatibility, simplifying data or boundaries, lossy rendering, changing the chart's typography, modifying uploaded fonts, adding mandatory cloud services and automatic republication. Keep the default responsive snippet compatible with existing articles.

Assumptions are provisional until measured. Prefer shared hosted URLs and self-contained folders. A 500 KB total line is a stretch goal. The measured font/image trial reached 659 KB. The isolated 113 KB JS saving did not survive a shared build. No claim of 350 KB parity or additive upstream savings. Use the fixed samples to set budgets, never to refuse a larger author project.

### Acceptance

| Measurement | Current | Proposed decision |
| --- | ---: | --- |
| Cold hosted line / bar / table / world, KB | 950 / 939 / 887 / 1,073 | Goal if both asset changes qualify, at most 690 / 680 / 680 / 780 on Clarity samples |
| Cold iframe JS chart / table / map, KB | 450 / 472 / 450 | Stretch targets of 350 / 165 / 275. No shared build met them. Require no cold regression on the chosen graph and enforce the hard mixed cap. |
| Second hosted bar after line | 78.7 KB | At most 85 KB on the same publisher, runtime and theme |
| Mixed article including images | 1,269 KB | At most 1,270 KB, with JS at most 500 KB across all four frames |
| Unavailable iframe JS | 326 KB | At most 3 KB on new runtimes. Old editions still resize. |
| Downloaded revenue ZIP with CSV | 1,116 KB | No growth. Check extracted files and network bytes separately. |
| First fallback, usable drawing, settled fonts, host movement | [Trial](evidence.md#whole-asset-audit) | Compare five matched cold and warm runs at 360 and 640 px plus desktop control. Reject repeated regressions above the larger of 100 ms and 5%. Require no increase in host layout shift. |

KB means 1,000 bytes. Use gzip 9 per text response and original PNG, WebP and WOFF2 body lengths. Gate byte totals in a pinned environment. Profile CPU, peak memory, request depth, rendering milestones and real encoding separately. Record normalized and on-wire results. Check network failures, quality and cache reuse before accepting a byte reduction. Establish separate baselines for sequences, custom fonts, larger tables and maps. Use the existing CI runner and its supported browser versions.

### Error model

Keep a visible fallback and one contextual error on malformed documents, unsupported versions, missing modules or failed drawing. Preserve current height messages and footer. A missing optional image must leave the PNG usable, including an actual WebP fetch failure. A broken subset must leave legible text and trigger font-aware remeasurement. Never turn a bad upload or an unavailable geography into silent substitution. Keep typed refusals, log unexpected causes once, and cancel abandoned previews and downloads. An invalid manifest or missing required artifact must stop publication before any stable write. Preserve quota, revision, ordered swap and rollback behavior. Keep external URLs and object keys independent of user-controlled paths.

## Contracts (scaffold commit)

No scaffold exists yet. Phase 1 adds test infrastructure only. At implementation start, read [.claude/rules/testing.md](../../.claude/rules/testing.md), [test map](../../docs/test-map.md) and [testing guide](../../docs/testing.md). Verify the frozen baseline. Put the following contracts, regression cases and runner wiring in the scaffold. A failed budget must report the scenario, file breakdown, observed total and ceiling.

- `e2e/support/embed-traffic.ts` owns one isolated loopback asset origin and one article origin. `recordArticle(browser, scenario): Promise<ArticleTrace>` loads only the supplied publication or unzipped folder via its own snippet, records actual responses at the server, and closes the contexts and listeners. Bind the asset origin first, then pass its final base URL to a fixture callback supplied by the scenario. Lane a uses a self-contained callback. The harness mirrors the declared cache policy and can reuse one context across navigations. Preserve the existing host helpers where possible.
- `e2e/support/embed-cost.ts` owns `summarizeTraffic(trace: ArticleTrace): AssetCost` and `budgetFailures(cost: AssetCost, limits: Limits): string[]`. Define shared types here. Trace each served response as scenario, request URL, status, content type, encoding, body bytes before HTTP compression and wire body length. AssetCost includes normalized totals by class, raw and sent totals, iframe JS and an ordered ledger. Use actual GET bodies. Keep redirects and errors visible. Do not collapse repeated transfers by URL.
- `e2e/support/embed-publications.ts` owns building the deterministic hosted fixtures. Launch a Bun child at `apps/api/scripts/embed-publications.ts` to use the built embed assets, production `buildPublication`, real bundled fonts, memory theme store, server geography and reference projects. It writes a private temporary directory containing asset bytes, declared headers and snippets. No production test hooks or remote writes. Keep server-only imports under apps/api. Build temporary real embed assets for the Bun test in a clean checkout. CI runs server tests before the editor build. Use the Playwright build under STUDIO_TEST_DIST for the article run. Validate the manifest returned to the parent, propagate nonzero exit and clean up fixtures even after a timeout. Pair it with the existing `downloadedEmbed` fixture for portable files.
- `e2e/embed-performance.spec.ts` exercises the built cross-origin and cache boundaries. `e2e/support/embed-limits.ts` holds literal thresholds by scenario. Refresh the test map. Keep chart selector and drawing comparisons in the existing embed support where possible. In the scaffold, append `scripts/embed-cost.test.ts` to the Bun invocation in `package.json` under `test:embed-build`. Both `gate` and the CI verify job already run that command. Include the browser spec in the existing desktop project and demo shards.

## Phases

### Phase 1: Measure the real article (MVP)

Demo: `STUDIO_TEST_PORT=6293 bun run test:e2e e2e/embed-performance.spec.ts --project=studio-desktop` prints the actual file ledger and checks the baseline on the unmodified product.

Test cases:

- Build line, bar, table, world map and timed line with the actual manifest. Check complete rendered text, marks or cells and accessible names, correct fallback replacement, valid source links and file paths. Verify the regular chart works without requesting player, controls, GIF, CSV or simulation worker. Show the corresponding player and CSV in the paths that need them.
- Use isolated contexts for cold runs. Load line then bar in one context and all four in a mixed article. Compare the ordered navigation groups and the full response multiset within each group. Verify hashed runtime and bundled faces are reused without counting cache hits as transfers. Keep the loader per chart visible.
- Serve the downloaded CSV-enabled ZIP at a subpath on another origin. Preserve fallback and alt text without script inside the iframe document. Verify image-only and static paths separately. Exercise a real unavailable panel.
- Check binary bytes, non-ASCII HTML, duplicate responses, empty and truncated assets, a 404, a redirect, identity and gzip, optional Brotli and conditional responses. Reject a malformed capture instead of treating absent files as savings. Reject absolute, parent, encoded traversal or symlink escapes on fixture input. Use native directory separators only on disk. Clean up on abort.
- Establish visible output before measuring completion. Wait on draw, fonts, settled animation or deliberate reduced motion and expected lazy interaction. A broken dynamic import must fail even if the PNG is visible. Report times without gating on a single run.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | e2e/support/embed-traffic.ts, e2e/support/embed-cost.ts | contracts, e2e/support/embed.ts | scripts/embed-cost.test.ts | opus | pending | | Wire and normalized ledgers match independent fixtures |
| b | M | apps/api/scripts/embed-publications.ts, e2e/support/embed-publications.ts, e2e/support/embed-limits.ts | contracts, apps/api/src/publish/build.ts, packages/core/samples/patterns.ts | apps/api/tests/accounts/mode/embed-publications.test.ts | opus | pending | | Real publication files agree with independent expected records |

#### Lane a brief

Implement the traffic and accounting contracts above. Bind loopback hosts on unique ports. Mirror declared cache headers, serve only fixture keys and reject unsafe paths. Apply the selected encoding to bytes exactly once. Include every transferred body, count 304 and HEAD as zero body, keep request failures separately and exclude host scaffolding. Scope the trace to the article lifetime. Tear down even when navigation or validation fails. Check exact outputs using `bun test scripts/embed-cost.test.ts`. Prove failures by counting gzip twice, charging duplicate cached requests, and accepting a missing module. No changes to runtime or product headers.

#### Lane b brief

Build host fixtures with the same public APIs and embedded assets as the server. Use real prepared rows, selected fonts and topology. Keep the downloaded browser artifact independent. Include the sequence and unavailable cases. Expose only the fixture records described above, under a unique run-owned directory. Propagate generation errors with their chart and path. Refuse missing bytes before navigation. Clean files on success and failure. Use the recorded baseline for initial limits. Prove failures by dropping a referenced file, swapping table fallback for PNG and including a withheld field. Run `bun test apps/api/tests/accounts/mode/embed-publications.test.ts` with a fixed loopback base independent of the traffic harness. No production routes, uploads or generated fixtures checked in.

#### Integration check

The scaffold owns the combined browser cases. At integration, confirm initial limits within 3% on repeated pinned runs and tighten at each landing. Run the demo against both lanes, compare every accounting row to the server log, and exercise a failing cap before restoring it. Verify the gate invokes both checks. The phase is complete when a clean build produces the documented scenarios, stable byte ranges and working interactions.

### Phase 2: Deliver a smaller hosted reader font

Depends on: phase 1
Demo: Publish the four hosted samples. Compare font transfers, glyphs, table sorting, PNG output and late or failed loads. Show the full face on uncertain coverage and sequences. Verify unchanged ZIPs and editor typography.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/fonts/, packages/library/src/published-fonts.ts, apps/api/src/fonts.ts, apps/api/src/publish/render.ts, apps/api/src/publish/serve.ts, packages/core/src/embed-folder.ts, packages/core/src/published-folder.ts, e2e/support/embed-limits.ts | delivery.md, packages/mount/src/draws.ts | packages/library/src/published-fonts.test.ts, apps/api/tests/accounts/publish-render.test.ts, packages/core/src/published-folder.test.ts, apps/web/src/themes/fonts.browser.test.tsx, e2e/embed-performance.spec.ts | opus | pending | | review: lane. A reader-only inventory preserves full static faces, aliases and licenses |
| b | S | packages/mount/src/draws.ts, packages/embed/src/runtime.ts, packages/embed/test/gzip-budgets.ts | delivery.md, packages/mount/src/index.ts | packages/mount/src/mount-fonts.browser.test.ts, packages/embed/src/runtime-fonts.browser.test.ts, packages/embed/test/embed-build.test.ts | opus | pending | | Stopped, failed and late font cases work with existing faces and no duplicate redraw |

Lane b uses existing faces and independent broken font fixtures. It first verifies OpenChart's own settled-load handling. Only fill measured gaps. Lane a uses the current mount and proves static and hosted file selection independently. Exercise combined failures at integration. Preserve the editor catalog. Keep full faces in portable downloads and local previews this phase. See [font contracts](delivery.md#assets).

### Phase 3: Reduce fallback image cost where safe

Depends on: phase 2
Demo: Compare a normal image, a missing preferred format, a failed script and an offline ZIP. Show the unchanged social PNG, disk host move and edition cleanup.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/publish/fallback.ts, apps/api/src/publish/render.ts, apps/api/src/publish/build.ts, apps/api/src/publish/serve.ts, packages/core/src/embed-folder.ts, packages/core/src/published-folder.ts, packages/core/src/published-layout.ts, packages/embed/scripts/build-embed.mjs, packages/embed/src/fallback.ts, packages/embed/src/runtime.ts, packages/embed/test/gzip-budgets.ts, e2e/support/embed-limits.ts | delivery.md, deploy/publishing/rules/response-headers.json | apps/api/tests/accounts/publish-fallback.test.ts, apps/api/tests/accounts/mode/publication.test.ts, packages/core/src/published-folder.test.ts, packages/embed/test/embed-build.test.ts, e2e/embed-performance.spec.ts | opus | pending | | review: lane. The approved image path survives failure with one successful image transfer |

Run inline. First compare tighter PNG and hosted WebP on the [failure matrix](delivery.md#assets). Require a portable production encoder, byte headroom and failure proof before changing public output. If WebP fails, keep PNG and record the shortfall. Never require a second format in the ZIP. Give any new runtime file a manifest entry, a matching budget and coverage under the existing CSP. No deployment policy relaxation.

### Phase 4: Select the JavaScript build

Depends on: phase 3
Demo: Show the best packed candidate alongside the current reader on individual, mixed, warm and timed pages. Include editor and download comparisons. Record a ship or hold decision.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/embed/scripts/, packages/embed/test/gzip-budgets.ts, apps/web/embed-assets.ts, packages/mount/src/load.ts, packages/mount/src/index.ts, packages/embed/src/runtime.ts, packages/embed/src/controls.ts, e2e/support/embed-limits.ts | openchart.md, delivery.md | packages/embed/test/embed-build.test.ts, packages/mount/src/mount-drawing-and-export.browser.test.ts, packages/embed/src/runtime-charts-and-tables.browser.test.ts, e2e/embed-performance.spec.ts | opus | pending | | review: lane. Decision, graph budgets and real requests agree for the selected build |

Run inline. The [shared build comparison](evidence.md#shared-build-after-review) rules out assuming that four entry points solve the problem. Prefer the current reader unless a packed candidate improves the shipping graph within the hard limits. Add per-graph checks against the chosen build. Keep the current manifest and public mount API by default. If a new graph needs a persisted contract, first stage it in the comparison harness. Only enable those entries in phase 5. The [OpenChart effort](openchart.md) runs separately. A release is optional.

### Phase 5: Verify distribution and old editions

Depends on: phase 4
Demo: Open an existing pinned edition, a new correction, a downloaded ZIP and a local preview. Compare every requested file with the selected inventory. Exercise a broken manifest and prove that no stable write occurred.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/embed-folder.ts, packages/core/src/published-folder.ts, packages/core/src/published-layout.ts, apps/web/src/editor/commands/embed-download.ts, apps/web/src/editor/commands/test-embed.ts, apps/api/src/publish/build.ts, packages/embed/scripts/build-embed.mjs, packages/embed/test/gzip-budgets.ts, apps/web/embed-assets.ts | delivery.md, phase 4 decision | packages/core/src/embed-folder.test.ts, packages/core/src/published-folder.test.ts, packages/embed/test/embed-build.test.ts, apps/api/tests/accounts/mode/publication.test.ts, e2e/embed.spec.ts | opus | pending | | review: lane. Every reachable URL resolves and every historical reader remains pinned |

Run inline. Apply [distribution rules](delivery.md#javascript) only for a justified change. On a hold decision, exercise the existing format and leave it unchanged. Verify ZIP font and image choices against the original full files. Retain full portable assets if backup duplication would increase total cost. Re-run the mixed and warm gates on the actual emitted URLs before rollout.

### Phase 6: Reserve space and defer distant frames

Depends on: phase 5
Demo: Load a tall article with a chart at the top and one below the fold. Compare responsive, fixed and scripts-off snippets after moving the disk host.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/embed/src/loader.ts, packages/embed/src/embed.ts, packages/embed/test/gzip-budgets.ts, packages/core/src/embed-folder.ts, packages/core/src/published-folder.ts, apps/web/src/steps/publish/EmbedSection.tsx, apps/site/src/demo/editor-look/EmbedPanel.tsx, apps/site/src/docs-demos/share/embed-on-your-site/embed-on-your-site-panels.tsx, apps/api/src/publish/records.ts | delivery.md, apps/web/src/editor/commands/image-export.ts | packages/embed/src/loader.browser.test.ts, apps/web/src/steps/publish/EmbedSectionSnippets.browser.test.tsx, apps/site/src/demo/editor-look/EmbedPanel.browser.test.tsx, packages/core/src/embed-folder.test.ts, apps/api/tests/accounts/publish-records.test.ts, e2e/embed.spec.ts | opus | pending | | review: lane. New markup reserves space and resizes correctly alongside old snippets |

Run inline across [all snippet callers](delivery.md#article-and-rollout). Record host layout movement and time to a usable above-fold chart. Do not defer above-fold charts on the assumption that all embeds are distant.

### Phase 7: Unpublish with a small height reporter

Depends on: phase 6
Demo: Remove a chart, reload after cache expiry and verify title, focus, height, unavailable message and old pinned URL behavior.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/embed/src/height.ts, packages/embed/src/runtime.ts, packages/embed/scripts/build-embed.mjs, packages/embed/test/gzip-budgets.ts, packages/core/src/published-page.ts, packages/core/src/published-folder.ts, apps/api/src/publish/service.ts, apps/api/src/publish/inventory.ts, e2e/support/embed-limits.ts | delivery.md | packages/embed/test/embed-build.test.ts, packages/embed/src/runtime-height.browser.test.ts, apps/api/tests/accounts/mode/publication.test.ts, apps/api/tests/accounts/mode/publication-recovery.test.ts, e2e/embed-performance.spec.ts | opus | pending | | review: lane. New panels load only the reporter and historical pins still work |

Run inline. Use the [rollout checks](delivery.md#article-and-rollout) before accepting the phase. Every phase that changes build output checks exact file-to-budget coverage. Review byte increases individually and never update budgets solely to make tests pass.

## Log

- 2026-12-20. Baseline, build probes and Chromium comparisons recorded. No product implementation. The branch and phase labels above are for future execution.

- 2026-12-20. Gemini Neon review reconciled in [review.md](review.md). Added shared-graph measurements, kept the current JS layout as default and split interdependent work into sequential phases.

## Follow-ups

- Profile large table HTML duplication, map topology reuse, immutable runtime churn and server write latency separately. Keep the current recovery protocol.
- Recheck Datawrapper using more closely matched maps and publishers at the next benchmark. No external site dependency in CI.
