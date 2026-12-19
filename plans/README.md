# OpenStudio roadmap

> **Status:** ACTIVE. Phase 0 is done. Phase 1 rows 1 to 5 (04, 09, 05, 06, 07, 11) are done; row 4a (the post-sprint review fixes) is done. RFC 11 (refreshed) and the local-mode RFC (16) were signed off 2026-11-30; the sprint [sprint-export-embed.md](sprint-export-embed.md) ran local mode's phase 0 (the workspace migration) and RFC 11 phases 1 to 3, merged to main 2026-12-01 (see "What to work on next"). Rows 6 (10 Themes), 7 (16 Local mode, RFC phases 1a, 1b and 2) and 8 (19 AI assistant) are done and merged to main 2026-12-01. The assistant polish pass landed 2026-12-02. MCP (RFC 16 phase 3) is done and merged to main 2026-12-02 ([sprint-mcp.md](sprint-mcp.md), tags `mcp-phase-1` to `mcp-phase-6`), with RFC 21's browser-free PNG released in OpenChart 9.10.0; not deployed, since there is nowhere to deploy yet. Its open follow-ups are in that plan's "Next steps". Plan 26 (the Docker image and public URL mode) merged to main 2026-12-08; its `v0.1.0` release is still to cut. Plan 08 (maps) merged to main 2026-12-09 ([deliver-maps.md](deliver-maps.md)). Main moved to OpenChart 9.15.1 the same day, and the map workarounds that release fixed were removed (deliver-maps.md Follow-ups). Next: phase 2, starting with 12
> **Author:** Riley Hilliard
> **Date:** 2026-11-27

Product specs, one per gap. Each follows the same template: the problem and its evidence, the experience, competitive research, scope, success criteria, risks, and a handoff with a technical place to start.

## What we are building

OpenStudio is a self-hostable replacement for Datawrapper and Flourish. Newsroom graphics desks make most of their charts in those two products, and both are vendor-hosted. Neither editor can run on a desk's own servers. Custom themes and the API cost extra or are metered. An AI agent can do only what the vendor chooses to expose. OpenStudio is the editor a desk runs itself, with no seats and nothing held back.

It is built on OpenChart, which draws every chart from a JSON spec, so a chart in OpenStudio is a document. Every control in the editor is an edit to that document, and so is every change the in-app assistant or an outside agent makes. All of those edits go through one set of operations (RFC 20) and are validated before anything is drawn. That is why a chart an agent made can be finished by hand, and a chart made by hand can be updated by a script. The editor's job is to make the spec easy to write: guided steps from data to publish, controls that map to spec fields, and a click on any chart element to reach its settings.

Every spec in this folder follows from that:

- When a chart needs something the spec can't express, the capability goes into OpenChart. The editor never draws around the gap.
- Nothing exists only in the interface. Anything a person can do with a control, an agent can do with the same operation.

## What to work on next

For OpenStudio UX and agent experience work, follow the [friction tracker](friction-improvements/README.md#progress-and-next-work). It records completed fixes and the next item in ROI order.

Work top to bottom. Take the first row that is not done whose "Starts after" rows are all done; rows marked "alongside" can run in parallel with the row above them. Each row's documents are listed in the document map below. Update this table and the spec's Status line at every landing.

| Order | Spec | State (2026-12-01) | Next action | Starts after |
| --- | --- | --- | --- | --- |
| 1 | 04 Data input and grid | Done, merged to main and pushed 2026-11-29 (`grid-phase-4`) | Write the data best-practices page in `docs/` (see Decisions); fix column order following JS key order (sprint-data-grid.md Log); redraw the Data board headers to match main (2026-11-30: slim header with the type icon and name, a second line only for a non-plain reading or Hidden, and a hover card for the reading, summary and first values; the board still draws three sample values) | 02, 20 (done) |
| 1a | 09 Tables | Done, merged to main and pushed 2026-11-29 (`tables-phase-1` to `tables-phase-4`; OpenChart 9.3.0) | Open items in sprint-tables.md Log (2026-11-29, final review): image check at Phone width, Preview.tsx size, OpenChart wide-table PNG parity and sparkline formatting | 02, 20 (done); alongside 04 |
| 1b | [Architecture and test cleanup](architecture-cleanup-brief.md) | Done, merged to main 2026-11-29 | none | 04 and 09 merged (both sprints are editing the operation modules it touches); before 05 |
| 2 | 05 Chart catalog | Done, merged to main 2026-11-30: all 5 phases tagged (`catalog-phase-1` registry, assignment, suggestions, tile grid; `catalog-phase-2` the Chart type tab and new charts opening on a suggestion; `catalog-phase-3` several Values and small multiples; `catalog-phase-4` safe switching, the question select and repeat fixes; `catalog-phase-5` the election donut); final review fixes tagged `catalog-final` | None. Follow-ups on main (2026-11-30): the Refine repeats sentence, the `__none__` crash, and several Values with a calculated column (a fold after the authored transforms). Upstream, no workaround here: pie and donut labels on the left are offset by their width (tryopendata/openchart#151); pinning two folded series at one category replaces the first pin (tryopendata/openchart#152) | 04 (done) |
| 3 | 06 Refine controls | Done, merged to main 2026-11-30 ([sprint-refine-annotate.md](sprint-refine-annotate.md), with 07 and the RFC 21 engine items; `ra-phase-1` to `ra-phase-10`, `ra-final`; OpenChart 9.4.0 to 9.6.1) | Follow-ups in the sprint Log (final review, 2026-11-30): canvas Line tool axis against typed Line, refline undo label on date axes, a stray date tick on the two-date stacked-column fixture (lane 3/c log); upstream tryopendata/openchart#155, #157 | 05 phase 1 |
| 4 | 07 Annotations and text | Done, merged to main 2026-11-30 with 06 ([sprint-refine-annotate.md](sprint-refine-annotate.md)) | Folding `tableColumn` into `selectedPart` (deferred out of the sprint) | 05 (`carryOver`) |
| 4a | Post-sprint code review of 06/07 | Done (2026-11-30): agy gemini-4-neon reviewed `590128f..80b795e` (58 findings); 35 kept and fixed in Codex lanes rq-core-a, rq-core-b, rq-editor, rq-steps and rq-refine, merged to main 7e6d876, CI green, live. Triage and rejections in sprint-refine-annotate.md Log | Open follow-ups, none blocking: a live text field loses a keystroke typed less than one frame before leaving the whole chart (`DraftTextField.tsx` cleanup dispatches into the unmounting `EditorProvider`; `autosave.ts` leave-save reads the earlier project); tryopendata/openchart#158 (table redraws on height-only resizes and closes open row disclosures; OpenStudio mounts tables with `autoResize: false` and resizes on width only, which can go once #158 ships) | 06, 07 |
| 5 | 11 Export and embed bundle | Done (RFC phases 1 to 3), merged to main 2026-12-01 through [sprint-export-embed.md](sprint-export-embed.md): workspace migration tagged `export-embed-phase-1`, mount module and pure export and embed functions tagged `export-embed-phase-2`, image export, Download data and the embed runtime build tagged `export-embed-phase-3`, Download embed and Test locally tagged `export-embed-phase-4`, Get the data, URL parameters and the Playwright embed spec tagged `export-embed-phase-5`; final review fixes tagged `export-embed-final`; open items in issues #32, #33, #34 | RFC 11 phase 4 after RFC 10; redraw `PublishVariants` (#33) | 05, 06, 07 |
| 6 | 10 Themes and branding | Done: phase 1 landed 2026-12-01 and merged to main; phase 2 released as OpenChart 9.7.0 and 9.7.1, main on 9.7.1; phase 3 (Theme section, default theme, theme notices) and phase 4 (theme editor, theme files, backups, fonts in exports; OpenChart 9.8.0) landed and merged to main locally; phase 5 (locale, logo, Brand, title font, alignment, sequential dark ramps, in-place dark mode; OpenChart 9.8.1) and phase 7 (dark mode and theme fonts in the embed) landed and merged to main locally | Done 2026-12-01: phase 6 (contrast and colorblind flags, apply to all charts) landed and the final review's 16 findings fixed; merged to main locally | 06, 11 |
| 7 | 16 Local mode (the phase 1 part of 16) | [Technical RFC](technical/16-local-mode.md) reviewed 2026-11-30 (devil's-advocate, 22 findings folded); signed off 2026-11-30 with its recommended defaults. Size L. Its phase 0 (the workspace migration to `apps/web` and `packages/core`) is done and merged to main through the export-embed sprint (tag `export-embed-phase-1`) | Plan written 2026-11-30: [sprint-local-mode.md](sprint-local-mode.md) (phases 1a, 1b and 2, critiqued against the code; its questions decided the same day as RFC 16 Open decisions 11 to 15) and the `LocalMode` board drawn; running on `deliver/local-mode` since 2026-12-01: phase 1 (`packages/library` and the local server skeleton) done, tag `local-mode-phase-1`; phase 2 (file store and HTTP surface) done, tag `local-mode-phase-2`; phase 3 (the editor on the HTTP store, RFC phase 1a complete) done, tag `local-mode-phase-3`; phase 4 (live outside changes, RFC phase 1b) done, tag `local-mode-phase-4`; phase 5 (distribution: npm package, binaries, Docker image, RFC phase 2) done, tag `local-mode-phase-5`; final review fixes landed; merged to main 2026-12-01 (RFC phases 1a, 1b and 2 done). MCP (RFC 16 phase 3) planned 2026-12-02 in [sprint-mcp.md](sprint-mcp.md) as five phases (the endpoint and the text render report; browser-free PNG and font measurement in OpenChart; pictures for the agent; the editor following the agent with labelled Undo steps, the change reveal and the open chart; docs, Docker token and the end-to-end spec); done and merged to main 2026-12-02 in six phases, the DX foundation split out first (tags `mcp-phase-1` to `mcp-phase-6`). It owns the workspace split and the Bun server skeleton (router choice included) that RFC 12 later adds accounts to, since RFC 16 calls local mode "the same server binary with accounts off". It holds no assistant key (decision 2026-11-30) | 03, 20 (done); alongside 11 |
| 8 | 19 AI assistant | [Technical RFC](technical/19-ai-assistant.md) reviewed 2026-11-30 (devil's-advocate, findings folded) and signed off 2026-11-30 with its recommended defaults: no `connect-src` in the static build, Remember disabled on `*.github.io` until the demo has its own origin. Four providers: OpenRouter (sign-in or key), OpenAI, Anthropic, Gemini (keys). `Assistant` board redrawn for browser-held keys | Done: executed as [sprint-assistant.md](sprint-assistant.md) on `deliver/assistant`, phases 0 to 5 tagged `assistant-phase-0` to `assistant-phase-5`, final review fixes landed, merged to main 2026-12-01. Still open on the user's own key: the live Gemini checks (idless parallel calls, the `compute_rows` boolean enum) and the default-model 100-case eval | 06, 07 (done); 10 for lane 1b; no longer waits on 16 |
| 8a | 24 OpenData discovery | Done, merged to main 2026-12-02 through [the delivery plan](deliver-opendata-discovery.md): phases 1 to 3 tagged `opendata-discovery-phase-1` to `-phase-3` (search, data plan and import, connect handoff); OpenData side (CORS, capped anonymous discover, `/connect` and app keys) deployed as OpenData 2.190.0; manual QA fixes and the final review's findings (agy gemini-4-neon, 19, plus 6 from the fix review) landed | Live run of the connect handoff and a model-driven data plan with a signed-in OpenData account | 19 |
| 8b | 25 Derived data | [Technical RFC](technical/25-derived-data.md) REVIEWED 2026-12-03; delivered ([execution plan](deliver-derived-data.md)), open decisions taken at the RFC's recommendations | Phases 1 (registry, order rules, shared transform model), 2 (summary period, derive step in core), 3 (`recipe.derive`, recipe list, assistant and MCP) and 4 (browser demo, performance script, data principle) merged; OpenChart 9.11.0 shipped E1 to E4 (fixes tryopendata/openchart#174). Done 2026-12-05, merged to main | 04, 19, 20 (done) |
| site | [Landing site, docs and blog](deliver-landing-site.md) | Merged to main 2026-12-03 from `deliver/landing-site` (tag `landing-phase-1`; phases 2 to 4 landed with their lane reviews' fixes) | Product-review fixes, test reliability under load, final review | none |
| site-phone | [Landing demos on a phone](deliver-mobile-landing.md) | Done, merged to main and pushed 2026-12-06 (`mobile-landing-phase-1` to `mobile-landing-phase-4`) | The final review's open items and the fit-one-screen phone rework landed 2026-12-06; the data demo is still two screens tall on a phone | site |
| 9 | [26 Docker image on GHCR](26-docker-image-and-self-hosting.md) | Built 2026-12-05 and merged to main 2026-12-08 from `deliver/docker-image` ([execution plan](deliver-docker-image.md), tags `docker-image-phase-1` and `-phase-2`): public URL mode (Host check, sign-in page and cookie, trusted proxy, distinct-wrong-token limit), `deploy/compose.yaml` with a Caddy profile, publishing to `ghcr.io/steamfield/openstudio` (version, minor, `latest`, `edge`), docs and `docs/releasing.md` | `v0.1.0` tagged 2026-12-08 on `0012aca6`, image only (the npm and binaries workflow was held off for this tag, so npm starts at a later version). The image is published and the package public; `0.1.0` pulled anonymously and ran healthy on amd64 and arm64 on 2026-12-08. Done | 16 (done); before 12 |
| site-2 | [27 Docs and the demo kit](27-docs-and-demos/README.md) | Planned 2026-12-05 (devil's-advocate review folded in): demo kit, landing on the kit, two-track docs with walkthroughs, setup docs true to today | Phases 1 to 7 built (6 and 7 on 2026-12-07): the demo kit, the docs platform, the Run OpenStudio pages, and the Use pages with walkthroughs W1 to W15; the five-tester session is next | site (done); phase 4 alongside 26 |
| tests | [Test suite consolidation](test-suite-consolidation.md) | Implemented 2026-12-11 through `deliver/test-consolidation` (run plan `deliver-test-consolidation.md`): production React and duration sharding, placement rule and coverage map, duplicates removed with assertions carried, oversized tests split, Playwright cases without a boundary moved to Vitest, timings reported not gated | Closed 2026-12-12 in `deliver/test-closeout`. [CI times and shard rebalance](test-suite-consolidation.md#closeout-measurements) use all six shard reports | `deliver/test-hardening` merged |
| tests | [Test layout and map](test-layout.md) | Done 2026-12-12: 800-line cap (existing files split at 500), no regressions files, domain folders for test-only trees, `docs/test-map.md` and `scripts/test-layout.test.ts`. Follow-ups reviewed in `deliver/test-closeout`. |
| shipped | [30 Social sizes](30-social-sizes.md) | Product, [RFC](technical/30-social-sizes.md) and [interactive board](design/mocks/SocialSizes.dc.html) | Preview exact sizes and export a PNG or ZIP | 11, chart size |
| shipped | [31 Global and size-specific edits](31-preset-specific-edits.md) | [PRD](31-preset-specific-edits.md) and [RFC](technical/31-preset-specific-edits.md) | Keep note and legend positions per size | alongside 30 |
| ongoing | 21 OpenChart engine work | Items land ahead of each consumer | Land the items the next row needs, in tryopendata/openchart | none |

After phase 1, phase 2 starts with 12 then 13, strictly in that order (see "The specs, in order").

## Document map

Every spec has up to three documents. The product plan (`NN-*.md`) says what to build and why. The technical RFC (`technical/NN-*.md`) says how it fits the code. The execution plan (`sprint-*.md`) is the `ce:deliver` plan that lanes run from. Specs 01 to 04, 09 and 20 have no separate RFC: their technical design is in the execution plan. Design boards are on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z) as `project/<Name>.dc.html`, mirrored in `design/mocks/`. Each document's header repeats its links, so start from any of them.

| Spec | Product plan | Technical RFC | Execution plan | Design boards | State |
| --- | --- | --- | --- | --- | --- |
| 01 | [Design system and DESIGN.md](01-design-system.md) | none; `DESIGN.md` is its output | [sprint-editor-shell.md](sprint-editor-shell.md) | `Pickers` | Done |
| 02 | [Editor workflow and information architecture](02-editor-workflow.md) | in the execution plan | [sprint-editor-shell.md](sprint-editor-shell.md) | `Library`, `NewChart`, `Data`, `DataError`, `NoData`, `ChartType`, `ChartTypeTags`, `Main`, `Selected`, `Annotate`, `Layout`, `Publish`, `RenderError`, `StorageFull`, `Phone`, `DocMenu` | Done |
| 03 | [Local chart library](03-chart-library.md) | in the execution plan | [sprint-operations-library.md](sprint-operations-library.md) | `Library`, `NewChart`, `StorageFull`, `DocMenu` | Done |
| 04 | [Data input and the data grid](04-data-input-and-grid.md) | in the execution plan | [sprint-data-grid.md](sprint-data-grid.md) | `NewChart`, `Data`, `DataError`, `DataMixed`, `DataRange`, `DataRecipe`, `DataDates`, `DataDialogs`, `ColumnsValues` | Done |
| 05 | [Chart type gallery and catalog](05-chart-catalog.md) | [RFC](technical/05-chart-catalog.md) | [sprint-chart-catalog.md](sprint-chart-catalog.md) | `NoData`, `ChartType`, `ChartTypeTags`, `Phone`, `Pickers`, `DataRecipe`, `ColumnsValues`, `ColumnsRoles`, `PhoneSheets` | Done |
| 06 | [Refine: axes, colors, labels and sorting](06-refine-controls.md) | [RFC](technical/06-refine-controls.md) | [sprint](sprint-refine-annotate.md) | `Main`, `Selected`, `RenderError`, `Phone`, `Pickers`, `RefineHighlight`, `RefineBars`, `RefineVariants` | Done (2026-11-30); `Phone` was editor phone work, dropped (decision 2026-11-30) |
| 07 | [Annotate: text, annotations and tooltips](07-annotations-and-text.md) | [RFC](technical/07-annotations-and-text.md) | [sprint](sprint-refine-annotate.md) | `Annotate`, `Publish`, `AnnotatePhone`, `AnnotateVariants`, `PhoneSheets` | Done (2026-11-30); `AnnotatePhone` and `PhoneSheets` were editor phone work, dropped (decision 2026-11-30) |
| 08 | [Maps: choropleth and symbol](08-maps.md) | [RFC](technical/08-maps.md) (REVIEWED 2026-12-08) | [deliver-maps.md](deliver-maps.md) | `MapGeography`, `MapMatch`, `MapColor`, `MapSymbols` and `MapUpload` drawn 2026-12-08, with a design review of their controls; built as drawn | Done, merged to main 2026-12-09 (OpenChart 9.14.0; tags `deliver-maps-phase-1` to `deliver-maps-phase-6`): choropleth and symbol maps with a geography picker, place matching and its validation states, color and size controls, boundary upload, maps over the server and MCP, a Maps docs page with a walkthrough, and a homepage Maps section. Open follow-ups and the upstream issues (tryopendata/openchart#200 to #206) are in the plan's Follow-ups |
| 09 | [Tables](09-tables.md) | in the execution plan | [sprint-tables.md](sprint-tables.md) | `TableColumn`, `TableShowAs`, `TableList` | Done |
| 10 | [Themes, branding and locale](10-themes-and-branding.md) | [RFC](technical/10-themes-and-branding.md) | [sprint-themes.md](sprint-themes.md) | `Layout`, `ThemeColors`, `ThemeType`, `ThemeDialogs`, `ThemeChecks`, `ThemePhone` | Done (2026-12-01); `ThemePhone` is editor phone work, out of scope (decision 2026-11-30) |
| 11 | [Export and the self-contained embed](11-export-and-embed-bundle.md) | [RFC](technical/11-export-and-embed-bundle.md) | [sprint-export-embed.md](sprint-export-embed.md) | `Publish`, `PublishHosted`, `RenderError`, `PublishSized`, `PublishVariants`, `EmbedPage`, `PhoneSheets` | Phases 1 to 3 done 2026-12-01; phase 4 waits on 10. `PhoneSheets` is editor phone work, out of scope (decision 2026-11-30) |
| 12 | [Self-hosted server](12-self-hosted-server.md) | [RFC](technical/12-self-hosted-server.md) (DRAFT 2026-12-08, devil's-advocate review folded in: 16 findings) | [deliver-self-hosted.md](deliver-self-hosted.md) | none yet; `ServerSetup`, `ServerSignIn`, `AdminMembers`, `AdminAssistant` and `AdminSystem` are needed before interface lanes | Done, merged to main and deployed 2026-12-08 ([plan](deliver-self-hosted.md)): all 11 phases tagged 2026-12-08 (accounts kernel, served client; sign in to a server; accounts in the editor; admin members and invites; people on charts; themes and workspace settings on the server; backups, Docker and docs; the assistant proxy on the organization key; admin System, assistant settings and usage; server themes; the editor's assistant on the workspace key); final review fixes merged; boards approved 2026-12-08. This run covers RFC phases 1 to 5; OIDC and SMTP (RFC phase 6) follow it as their own row in Phase 2 below |
| 13 | [Publish and hosted embeds](13-publish-and-hosted-embeds.md) | [28](28-publishing-to-cloudflare.md) (server publishing, R2 and the demo) | not written | `PublishHosted` | Product plan only |
| 14 | [Live data](14-live-data.md) | not written | not written | none yet | Product plan only |
| 15 | [Teams and collaboration](15-teams-and-collaboration.md) | not written | not written | none yet | Product plan only |
| 16 | [API, CLI and MCP](16-api-and-automation.md) | [local mode RFC](technical/16-local-mode.md) (phase 1 part); the rest not written | [sprint-local-mode.md](sprint-local-mode.md) (local mode), [sprint-mcp.md](sprint-mcp.md) (MCP) | `LocalMode` | Local mode (RFC phases 1a, 1b, 2) merged to main 2026-12-01; MCP (RFC phase 3) merged to main 2026-12-02 |
| 17 | [Stories and scrollytelling](17-stories-and-scrollytelling.md) | not written | not written | Steps (planned) | Reader-driven formats on the step model in 29 |
| 18 | [Flow, race and seat charts](18-flow-network-and-animated-templates.md) | not written | not written | none yet | Product plan only |
| 19 | [AI assistant](19-ai-assistant.md) | [RFC](technical/19-ai-assistant.md) | not written | `Assistant`, `AssistantNewChart` | Done, merged to main 2026-12-01; polish pass (model picker, dockable panels, chat progress, recoverable errors, change reveal) landed 2026-12-02 |
| 20 | [Project format and chart operations](20-project-format-and-operations.md) | in the execution plan | [sprint-operations-library.md](sprint-operations-library.md) | `Data`, `Publish`, `PublishHosted`, `DataRecipe`, `PublishVariants` | Done |
| 21 | [OpenChart engine work](21-openchart-engine-work.md) | each item's shape is in the consuming RFC's Engine work section | items land in tryopendata/openchart | `Selected`, `RefineHighlight`, `AnnotateVariants`, `ThemeType` | Ongoing |
| 22 | [Import from Datawrapper](22-import-from-datawrapper.md) | not written | not written | none yet | Product plan only |
| 23 | [Animated chart changes](23-animated-chart-changes.md) | in the plan (OpenChart work) | lands in tryopendata/openchart | none | Ordinary updates, partly implemented in OpenChart 9.17.0 |
| 24 | [OpenData discovery](24-opendata-data-discovery.md) | in the product plan | [delivery plan](deliver-opendata-discovery.md) | none | Done (follow-up done: [sprint plan](sprint-new-chart.md), find-data route, one composer, no automatic runs) |
| 25 | [Derived data](25-derived-data.md) | [RFC](technical/25-derived-data.md) | [deliver-derived-data.md](deliver-derived-data.md) | `DataDerive` (phase 4, not drawn) | Done (2026-12-05): summary periods, derived steps, `recipe.derive`, assistant and MCP; OpenChart 9.11.0 released |
| 26 | [One Docker image on GHCR you can host](26-docker-image-and-self-hosting.md) | not written | not written | none needed | Built and merged to main 2026-12-08 ([deliver-docker-image.md](deliver-docker-image.md)); `v0.1.0` not yet released |
| 27 | [Docs for two readers, and a shared demo kit](27-docs-and-demos/README.md) | in the phase documents (`27-docs-and-demos/01` to `05`) | not written | `DocsWalkthrough` on the [landing site canvas](https://claude.ai/artifact/FnkgFqSzrxoLthyRL5n94d) (approved 2026-12-06) | Phases 1 to 7 built (2026-12-07); tester session open |
| 28 | [Publishing to Cloudflare, and the public demo on a self-hosted server](28-publishing-to-cloudflare.md) | in the spec (Architecture); it is also RFC 13's technical design | not written | `PublishHosted`; `RequestAccess`, `AdminRequests` and a browser-only `Publish` variant needed | Ready for execution planning 2026-12-11 (two devil's-advocate reviews folded in), rewritten after the user's decisions (self-hosted first, demo on `prod-local` with invited publishers and request access, R2 at `cdn.steamfield.io`, Workers Free); the devil's-advocate review of the first draft is folded in. Demo stays at studio.steamfield.io behind a routing Worker (decided 2026-12-11). Open: the Tunnel's origin hostname, where reports go |
| 29 | [Timed chart sequences](29-timed-chart-sequences.md) | not written | not written | Steps dialog | Timed line charts on OpenChart 9.18.0, with step editing, agent previews and portable playback |
| 30 | [Social sizes](30-social-sizes.md) | [RFC](technical/30-social-sizes.md) | [Delivery](deliver-social-sizes.md) | [SocialSizes](design/mocks/SocialSizes.dc.html) | Implemented |
| 31 | [Global and size-specific edits](31-preset-specific-edits.md) | [RFC](technical/31-preset-specific-edits.md) | [Delivery](deliver-social-sizes.md) | [Editing walkthrough](design/mocks/SocialEditing.html) | Implemented |
| 32 | [Library and projects](32-library-and-projects/proposal.md) | not written | not written | [Library and projects canvas](https://claude.ai/artifact/UJqNKPt44MzLL8QzMDVhxR), mirrored in [32-library-and-projects/mocks](32-library-and-projects/mocks/README.md) with JPGs and a text description of each screen | Proposal and 14 mock boards, both devil's-advocate reviewed and canvas comments folded in 2026-12-19; awaiting sign-off (open: empty-state sketch vs DESIGN.md) |

History, not plans to execute: `sprint-phase2.md`, `sprint-phase3.md` and `sprint-phase1-lane-brief.txt` are sections and briefs from the editor-shell sprint. `architecture-refactor-brief.md` and `error-handling-brief.md` are the briefs for work merged on 2026-11-29; `error-handling-brief.md` still defines the error model RFCs cite.

Rules for new documents: a product plan, RFC or execution plan carries the header links above (Product plan, Technical RFC, Execution plan, Design boards) and is added to this table and to "What to work on next". New RFCs follow the template in [technical/README.md](technical/README.md). Interface work without a board gets one on the canvas first.

## Design assets

Read these before any interface work. `DESIGN.md` at the repo root is the rulebook and the tiebreaker.

| Asset | Location | Holds |
| --- | --- | --- |
| Design rules | `DESIGN.md` (repo root) | The six rules, token tables, per-component rules, copy rules, the "do not" list with its greps |
| Design system artifact | https://claude.ai/artifact/JALGhkALph8ja4FSh4xVHr | Tokens (`project/tokens.json`), usage rules (`project/README.md`), the `os-` component stylesheet (`project/components/bundle.css`), fonts (`project/fonts/`) |
| Editor mock canvas (Design canvas) | https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z | Forty-six boards, each `project/<Name>.dc.html`, mirrored in `plans/design/mocks/` and generated by `plans/design/build_boards.py` (rows 1 to 5, the editor shell) and `plans/design/build_spec_boards.py` (rows 6 to 13, added 2026-11-29 for specs 04 to 11 and 19: Data; Chart type and Refine; Annotate; Tables; Themes; Export and embed; Phone sheets; Assistant; row 14, Local mode, added 2026-11-30 for spec 16). Each board carries a sticky note naming the spec state, the RFC section it follows, what is left out and which copy is proposed. The document map above lists the boards per spec, and each spec's header names them with their titles. Tokens and fonts are in `project/shell.css`; the boards link to each other as a prototype |
| Tokens in the app | `src/styles/tokens.css` | The design system's tokens as CSS custom properties, light and dark |
| Fonts in the app | `src/assets/fonts/` | Schibsted Grotesk, Newsreader, IBM Plex Mono |

Boards are a contract. An implementation agent builds what a board shows, so a board shows only what its spec's RFC or execution plan builds:

- Every interactive control traces to an operation, route or command named in that RFC or plan. A control waiting on engine work is left off the screen, and the board note names it and its gate (RFC 21: "The control does not appear half-working"). Interface copy never mentions engine releases.
- Every sentence is the spec's fixed copy where one exists. Copy the designer wrote is marked "proposed copy" in the board note.
- Each board note names the spec state it shows and the RFC section it follows.
- When a board and its RFC disagree, the disagreement is fixed in one of them before a lane starts; the lane does not pick. `DESIGN.md` still wins over both on visual rules.

The design system settled several values differently from RFC 01's proposed starting tokens: Schibsted Grotesk with Newsreader headlines in place of IBM Plex Sans, a teal accent in place of blue, an accent-filled primary button in place of ink, and a 2px maximum radius. Where RFC 01 and `DESIGN.md` disagree, `DESIGN.md` wins.

## The bar

OpenStudio should be the chart tool an organization can run itself in place of Datawrapper, and in place of most of what it uses Flourish for. That means four things:

1. It supports the features of those products that people use most. Not every feature.
2. Its editor is better to use than theirs.
3. It is AI-first: an author can create and iterate on a chart by asking, inside the app with their own key, or from an outside agent over MCP.
4. It stands up with Docker. A browser-only build with no backend remains supported.

## Decisions already made

| Decision | Answer | Effect on the plan |
| --- | --- | --- |
| Who is the first team to win | A newsroom graphics desk | Hosted publish and republish come as early as possible; maps, live data and Datawrapper import follow directly |
| When AI arrives | After the chart catalog and refine controls | The operations layer is built in phase 0 so controls are AI-ready from the start; the assistant ships late in phase 1 |
| bugs | [Bug sweep and error states](sprint-bug-sweep/README.md) | Done 2026-12-10 (`bug-sweep-final`): key column editable, notices by tone with the close on the title line, OpenData reconnect, suggestions pickable as they arrive, next step after a pick, canvas click focuses the part's field, rejected grid edits stay open with their reason, plain Data refusals, export failures beside their buttons, inspector field errors under the field, assistant endings by tone | Deferred: 30-day OpenData session (opendata repo), 403 to sign-in mapping, action buttons on refusals; note-id repair cut (every path already repairs) | none |
| size | [Chart size and canvas zoom](sprint-chart-size/README.md) | Done 2026-12-10 (`chart-size-final`), merged to main: saved chart height (field, bottom and corner handles; preview, image export, embed, MCP picture, maps via OpenChart 9.16.1), true-size canvas with width handle, zoom (Fit width, control, Cmd/Ctrl+wheel and pinch, Space+drag) | Flaky tests under CI shard load (they predate this sprint) are being fixed on branch `flake-purge` | none |
| Business model | Fully open, self-host first | No held-back features, no seats. The one hosted service is the public demo server: invited members publish from it (RFC 28, decided 2026-12-11); open sign-up is not offered |
| Engine gaps | They are landed in OpenChart. OpenStudio is a builder on top of it | RFC 21 lists the engine work and schedules it ahead of each consuming spec |
| Treemap and hierarchy charts | In scope | Treemap joins RFC 18, with the layout built in OpenChart |
| Where the assistant's key lives (revised 2026-11-30) | Browser first: the author's own OpenRouter, OpenAI or Anthropic key, held in the browser (session-only by default, encrypted when remembered, strict CSP, own origin) and sent only to the provider. Then, with RFC 12, organization keys on the server with an admin allowlist of models | The assistant works in every build, the static one included, and no longer waits on local mode; inference costs stay with the author or the organization. RFC 12 gains an Assistant admin page and a model proxy. Local mode holds no key |
| Editor screen size (2026-11-30) | The editor targets laptop screens and wider. Phone layouts of the editor are out of scope; the existing phone sheet is removed in sprint-refine-annotate phase 10 | Phone rendering of the charts, embeds and published pages stays in scope. Specs and RFCs drop their editor phone work; board names stay as they are |
| The current app | A prototype. A rewrite is acceptable | The interface is rebuilt fresh; the domain logic and its tests carry over (see below) |
| What OpenStudio does with data (revised 2026-12-04) | It visualizes data; it does not clean or process it. Authors clean, join and reshape their data before it lands, and the Data step only reads it correctly, fixes the odd cell, and applies light non-destructive shaping (filter, summarize including grouping by period, and add derived steps that keep every row: calculated columns, running and rolling values, group totals, bins and thinning; read as, hide) | No cleaning, joining or pipeline features in any spec. The 20,000-row import limit stays as a ceiling, not a target. A data best-practices page (prepare and trim your data before importing, one row per observation, what the Data step will and won't fix) is at `/docs/add-data/prepare-your-data/` (plan 27 phase 5, 2026-12-06). A cleaning companion is a candidate ("Data Studio" under Not planned) |

## Where it stands

The current product is about 3 out of 10 against the bar. The later numbers are judgment.

| Area | Today | After phase 1 | After specs 12 and 13 | After phase 2 |
| --- | --- | --- | --- | --- |
| Editor design | Reads as generated UI | A design system, a guided workflow, click-to-select | Same | Same |
| Chart types | 8 compositions, table, basic map | About 20 standard types, full tables | Same | Plus real maps |
| Data | CSV, TSV, JSON; strict parsing | XLSX, paste, lenient parsing, a real grid | Same | Plus live data |
| Branding | One hard-coded theme | Theme editor, logo, dark mode, locale | Same | Plus workspace defaults and bulk republish |
| Getting onto a page | SVG or PNG download | Sized exports, a downloadable embed | One-click publish and republish on your own server | Same |
| AI | Rule-based suggestions | In-app assistant; local MCP for agents | Same | Plus API, CLI and remote MCP |
| Teams | None | None | One shared library with accounts | Folders, roles, locking, history |
| Overall | 3 | 6 | 8 | 9 |

A single author can make a publishable chart after phase 1. A desk can adopt the product after specs 12 and 13, when a reporter can press Publish, paste an embed code and correct the chart later. That is the milestone to aim design partners at.

## The main finding

Most of the gap is in the editor. OpenChart 9.2.2 already renders nearly everything the specs call for: stacked and grouped bars, dot and range plots, small multiples, choropleth and symbol maps, rich table columns, Sankey, bar chart races, tile maps, a story runtime, static SVG rendering, and spec validation and patching. The editor exposes a fraction of it through 34 native dropdowns.

The engine does have gaps, and several were found only by checking the type definitions: no locale, no logo image, no separate title font, no source link, no static rendering for tables, no hierarchy layouts, and no way to select chart elements while values stay inspectable. They are listed with their consumers in [RFC 21](21-openchart-engine-work.md) and start in phase 0.

## The current app is a prototype

> History: this section and the "Today" column of "Where it stands" describe the app as of 2026-11-27, before specs 01, 02, 03 and 20 landed. The files named below are gone; `docs/architecture.md` describes the code as it is.

Rebuild the interface and keep the domain logic. Specs 01, 02, 04 and 20 between them replace every interface file: a new frame, new components in place of 34 native selects, a new grid, and every setter turned into an operation. Migrating the old interface piece by piece would mean touching each control twice.

| Part | Files | Verdict | Why |
| --- | --- | --- | --- |
| Domain logic | `src/project.ts`, `src/document.ts`, `src/composition.ts`, `src/drafts.ts` (about 870 lines) and `src/__tests__/` (four files, about 750 lines) | Keep; move into the shared package from RFC 20 | Validation, replace-data-keep-design, import limits, undo history and draft recovery are careful and tested |
| Chart mounting | `src/Preview.tsx` | Rewrite as the mount module shared with the embed (RFC 11) | It works, but it is tied to React and to an edit mode that selection replaces |
| Interface | `src/Workbench.tsx` (934 lines, about 25 state hooks), `src/Inspector.tsx`, `src/ChartControls.tsx`, `src/TableMapControls.tsx`, `src/DataEditor.tsx`, `src/PreparationPanel.tsx`, `src/studio.css` (about 3,400 lines in all) | Rewrite | Nothing in these files survives specs 01, 02, 04 and 20 |
| End-to-end tests | `e2e/` (three files, 20 tests) | Rewrite, keeping the scenarios | Their selectors depend on native selects and labels that go away |
| Sample documents | `src/patterns.ts` | Keep | They become fixtures and the "Try a sample" list |

Build the new app beside the old one in the workspace layout the server needs anyway, and keep the old one deployed until the new shell passes the reachability checklist in RFC 02. The stack stays: React, Vite, Bun and plain CSS did not cause any of the problems.

## Who it is for

| Person | Wants | Served by |
| --- | --- | --- |
| The author: a reporter or producer who makes a chart a few times a week | To get from data to a published chart without thinking about the tool | Phases 0 and 1, RFC 13 |
| The style owner: a graphics editor or designer | Every chart on brand without policing | RFCs 10, 15 |
| The self-hoster: a newsroom developer | Something that runs in a quarter of an hour and stays running | RFC 12 |
| The automator: a data journalist with scripts, or anyone working through an AI agent | Charts made and updated without clicking | RFCs 16, 19 |

## Why a desk would choose it

| Incumbent position (research pass, 2026-11-27) | OpenStudio's answer |
| --- | --- |
| Datawrapper's editor cannot be self-hosted on any plan; Enterprise self-hosting covers published files only | The whole product runs in one container |
| Datawrapper custom themes are built by its staff as a $499 per month add-on | A self-serve theme editor (RFC 10) |
| Datawrapper's API has been metered since October 2026 | An unmetered API, CLI and MCP server (RFC 16) |
| Datawrapper has no first-party AI; Flourish's Assistant and MCP connector are vendor-hosted | An assistant on the author's own key or the organization's own endpoint, which sends no rows by default (RFC 19) |
| Flourish's free projects are public and can be duplicated with their data; scrollytelling, live data and HTML export are on quote-only plans | Private by default, with all of those in the open product (RFCs 11, 14, 17) |
| Neither lets an author click an axis or a series to reach its settings | Click anything on the chart to select it and open its controls (RFC 02) |
| Both price per seat | No seats |
| Leaving Datawrapper means rebuilding every chart | An importer with an honest report (RFC 22) |

## Parity at a glance

| Capability | Datawrapper | Flourish | OpenStudio today | Spec |
| --- | --- | --- | --- | --- |
| Guided steps from data to publish | Yes | Partly | No | [02](02-editor-workflow.md) |
| Chart library | Yes | Yes | One draft | [03](03-chart-library.md) |
| XLSX, paste, Google Sheet link | Yes | Yes | CSV, TSV, JSON | [04](04-data-input-and-grid.md), [14](14-live-data.md) |
| About 20 standard chart types | Yes | Yes | 8 | [05](05-chart-catalog.md) |
| Axis, color, label and sort controls | Yes | Yes | Partial | [06](06-refine-controls.md) |
| Annotations placed on the chart | Yes | Yes | Typed coordinates | [07](07-annotations-and-text.md) |
| Choropleth and symbol maps | Yes | Yes | Basic | [08](08-maps.md) |
| Locator maps | Yes | Yes | No | Not planned |
| Rich tables | Yes | Yes | Partial | [09](09-tables.md) |
| Custom themes | Paid add-on | Paid plans | No | [10](10-themes-and-branding.md) |
| Dark mode, output locale | Yes | Partly | No | [10](10-themes-and-branding.md), [21](21-openchart-engine-work.md) |
| Export with size options | PNG free, rest paid | Paid | Fixed-size PNG, SVG | [11](11-export-and-embed-bundle.md) |
| Responsive embed | Yes | Yes | No | [11](11-export-and-embed-bundle.md), [13](13-publish-and-hosted-embeds.md) |
| Publish, republish, versions | Yes | Yes | No | [13](13-publish-and-hosted-embeds.md) |
| Live data | Yes | Paid plans | No | [14](14-live-data.md) |
| Teams, roles, history | Yes | Paid plans | No | [15](15-teams-and-collaboration.md) |
| Real-time co-editing | Yes (to confirm) | Not verified | No | Not planned |
| API | Metered | Enterprise | No | [16](16-api-and-automation.md) |
| Agent access (MCP) | Community only | Official | No | [16](16-api-and-automation.md) |
| In-app AI assistant | No | Yes | No | [19](19-ai-assistant.md) |
| Stories and scrollytelling | No | Yes, partly paid | No | [17](17-stories-and-scrollytelling.md) |
| Sankey, race, treemap, parliament | No | Yes | No | [18](18-flow-network-and-animated-templates.md) |
| Import from the other tool | No | No | No | [22](22-import-from-datawrapper.md) |
| Self-hosted editor | No | No | Static files | [12](12-self-hosted-server.md) |

## The specs, in order

Sizes are relative: S is days, M about a week or two, L several weeks.

### Phase 0: foundation

Nothing else starts until 01, 02 and 20 land. Every later spec adds interface and changes charts, and doing that on the current frame and without a shared operation makes the rebuild larger.

| Spec | What it delivers | Size | Depends on |
| --- | --- | --- | --- |
| [01 Design system and DESIGN.md](01-design-system.md) (done 2026-11-28, merged to main in 0b86e9d) | A design system artifact, `DESIGN.md`, tokens and primitives; mocks for the new editor | M | None |
| [02 Editor workflow](02-editor-workflow.md) (done 2026-11-28, merged to main in 0b86e9d; click-to-select waits for 21) | Data, Visualize, Publish; click any chart element to select it | L | 01, 21 |
| [20 Project format and operations](20-project-format-and-operations.md) (done 2026-11-28: every phase of [the sprint plan](sprint-operations-library.md) merged to main; final review fixes, the structure refactor and the error-handling pass merged 2026-11-29) | One file format and one kind of change under every control, the assistant and the API | M | None |
| [21 OpenChart engine work](21-openchart-engine-work.md) | Selection, locale, logo, table rendering and the rest, landed in the engine | L, ongoing | None |

Also in phase 0, and not a spec: recruit five to eight newsroom design partners. About twenty success criteria in these specs are moderated tests or pilot reviews, and several phase 2 decisions say "ask the first teams". No interviews were done for this plan.

### Phase 1: the core editor

| Spec | What it delivers | Size | Depends on |
| --- | --- | --- | --- |
| [04 Data input and grid](04-data-input-and-grid.md) (done 2026-11-29 through [sprint-data-grid.md](sprint-data-grid.md)) | XLSX and paste, forgiving parsing, a real grid, reshaping | L | 02, 20 |
| [05 Chart catalog](05-chart-catalog.md) | A gallery of about 20 types with suggestions | L | 02, 04, 20 |
| [06 Refine controls](06-refine-controls.md) | Axes, colors, labels, sorting, highlight | L | 01, 02, 05, 20 |
| [07 Annotations and text](07-annotations-and-text.md) | Click-to-place annotations, complete text fields, alt text | M | 01, 02 |
| [03 Local chart library](03-chart-library.md) (done 2026-11-28: every phase of `sprint-operations-library.md` merged to main; final review fixes, the structure refactor and the error-handling pass merged 2026-11-29) | Many charts, thumbnails, search, backup | M | 02 |
| [09 Tables](09-tables.md) (done 2026-11-29 through [sprint-tables.md](sprint-tables.md), with the engine work it needed from 21 as its phase 2, released as OpenChart 9.3.0) | Column-first table editing | S | 01, 02, 21 |
| [10 Themes and branding](10-themes-and-branding.md) | Theme editor, logo, dark mode, locale | L | 01, 02, 06, 11, 21 |
| [11 Export and embed bundle](11-export-and-embed-bundle.md) | Sized exports and a downloadable responsive embed | M | 02, 05, 06, 07 |
| [16 Local mode](16-api-and-automation.md) | One command that runs the editor on one machine, keeps charts as files and serves an MCP endpoint | Part of 16 | 03, 20 |
| [19 AI assistant](19-ai-assistant.md) | In-app assistant on the author's own key, held in the browser; organization keys on a server come with 12 | L | 20, 05, 06, 07 |

Order: 04, 05, 06, 07 in sequence (05's phase 1 can start before 04 finishes), with 09 alongside; 03 is done. Then 11, then 10: the technical RFCs put the shared mount module and font export in 11, and 10 builds on them. "What to work on next" above has the exact order. Everything in this phase runs in the static build, the assistant included: it holds the author's key in the browser (decision 2026-11-30). Local mode and the assistant are independent; local mode gains its MCP endpoint after the assistant, whose evaluation set the MCP tools reuse. If time is short, the depth of the theme editor is what to trim: a desk needs its fonts, colors and logo before it can publish, and can live without the colorblind simulation and the four-chart preview.

### Phase 2: a desk can run on it

| Spec | What it delivers | Size | Depends on |
| --- | --- | --- | --- |
| [12 Self-hosted server](12-self-hosted-server.md) | One container, accounts, one shared library | L | 03, 20 |
| [12 SSO and email](technical/12-self-hosted-server.md) (RFC 12 phase 6) | OIDC sign-in (Google Workspace, Okta, Entra and other OIDC providers) with the Sign-in admin page; SMTP for invite and reset emails. Out of the first accounts run by decision 2026-12-08; next after it | M | 12 |
| [13 Publish and hosted embeds](13-publish-and-hosted-embeds.md) | One-click publish to stable URLs; republish to correct | L | 11, 12, 21 |
| [08 Maps](08-maps.md) | Choropleth and symbol maps with a geography picker and matcher | L | 02, 04, 05 |
| [14 Live data](14-live-data.md) | Charts that follow a sheet or CSV link | M | 04, 12, 13 |
| [22 Import from Datawrapper](22-import-from-datawrapper.md) | A desk's existing charts come with it | M | 05, 06, 07, 10, 12 |
| [24 OpenData discovery](24-opendata-data-discovery.md) (done) | Search public data and shape it for a chart with the assistant | M | 03, 04, 19, 20; OpenData API |
| [15 Teams and collaboration](15-teams-and-collaboration.md) | Private and shared folders, roles, locking, history | L | 10, 12, 13 |
| [16 API, CLI and MCP](16-api-and-automation.md) | Scripts and remote agents can make, change and publish charts | L | 12, 13, 19, 20 |

12 then 13 are strictly ordered and come first. After them, the order above is the order a news desk will ask for things, and the remaining items are independent unless their dependencies say otherwise.

### Phase 3: beyond Datawrapper

| Spec | What it delivers | Size | Depends on |
| --- | --- | --- | --- |
| [29 Timed chart sequences](29-timed-chart-sequences.md) | Author and play a timed sequence on one chart | L | 07, 11, 16 (MCP), 19, 20, 21 |
| [17 Stories and scrollytelling](17-stories-and-scrollytelling.md) | Slideshow and scroll navigation on the same steps | L | 07, 11, 13, 21, 29 (shared steps) |
| [18 Flow, race and seat charts](18-flow-network-and-animated-templates.md) | Sankey, bar chart race, treemap, tile map, parliament | L | 04, 05, 08, 11, 21 |

## Rules that apply to every spec

The engine draws the chart. The editor never renders or restyles any part of a published chart itself. If a chart needs something OpenChart cannot express, it is added to OpenChart first (RFC 21).

No capability lives in only one surface. Every chart change is an operation (RFC 20) that the editor's controls, the assistant, the API and the MCP server all call. This keeps AI-made charts editable by hand and API-made charts openable in the editor.

The project file changes once. Version 2 is designed in RFC 20 with room for everything later specs add, and no later spec bumps the version.

Published data is minimal by default. A published chart or embed carries only the columns and rows the chart uses, and the Publish step says what ships.

One writer wins, visibly. On the server every save names the version it started from, and a stale save is refused. Live data, locking and the API all build on that rule (RFC 12).

Browser-only keeps working. Server features appear when a server is present. The assistant works in both: in the browser on the author's own key, and on a server on the organization's keys and model allowlist. The same e2e suite runs against both builds.

Every spec ships with e2e coverage in the same change. The current suite has 20 tests that lean on native selects (33 `selectOption` calls), so RFC 01 will rewrite most of it. Budget for that in phase 0.

Interface work follows `DESIGN.md` once RFC 01 produces it.

## Decisions still open

None at the plan level. On 2026-11-29 the user asked for every call that has a conventional answer to be made; these were settled then, and each spec's open questions are marked:

| Decision | Spec | Decided |
| --- | --- | --- |
| Accent color, and whether OpenStudio carries OpenData branding | 01 | One teal `accent` as `DESIGN.md` sets it; OpenStudio carries the OpenChart mark and its own name, not OpenData's |
| Headless component library | 01 | React Aria Components (in use) |
| Inspector on the right or controls on the left | 02 | Right (built) |
| Assistant panel placement | 19 | Docked left of the canvas, as the Assistant boards draw it |
| Assistant changes apply at once with undo, or wait for approval | 19 | Apply at once, with the per-reply change list and one-step undo; test with five authors |
| Assistant default model | 19 | Not decided now: the evaluation picks it when RFC 19 is built |
| Which locales ship first | 21 | The list in RFC 21; design partners correct it |
| One hostname with sandboxed published pages, or two hostnames required | 12, 13 | One hostname by default: published pages are served with a `sandbox` CSP (no `allow-same-origin`) and the session cookie is `SameSite=Strict`. Two hostnames are documented as hardening. A security review signs this off before RFC 13 ships |
| Server framework and repo layout | 12, 16 | Bun with workspaces; the router is chosen when the local-mode RFC (16) is written, since local mode is the first server code, to match the rest of the OpenData stack |
| Whether browser-free PNG lives in OpenChart or the server | 21 | OpenChart |
| Locking in place of real-time co-editing | 15 | Locking; ask the first three teams how often two people edit one chart |

The technical RFCs' and execution plans' own open decisions were settled the same day; see each document's Open decisions section.

## Not planned

Locator maps (street-level maps with markers) need a basemap. A single-file vector basemap served from the same container would avoid running a tile server, so this is the cut most worth revisiting once a desk asks. Real-time co-editing costs more than the rest of collaboration combined. Print output with CMYK is a niche Datawrapper feature. A custom template SDK is Flourish's model and conflicts with a curated catalog. A hosted service run by the project is out of scope, except the public demo server, where invited members publish ([28](28-publishing-to-cloudflare.md), decided 2026-12-11). Sunburst, chord, radar and word cloud charts wait for evidence that teams want them.

Data cleaning stays outside OpenStudio (see "What OpenStudio does with data" above). The candidate for it is a separate companion, "Data Studio", recorded 2026-11-29: an interactive UI that builds an OpenData ingest transform spec (`~/Projects/opendata`, `opendata/docs/guides/dataset-yaml/transforms.md`: `wide_to_long`, `cast`, `parse_date`, `split_column`, `map_values`, `dedup`, `normalize_text` and the rest, run on DuckDB) with a live preview of the author's rows, the way `opendata preview` runs the chain without writing. Its output is a CSV or a hosted OpenData dataset, which OpenStudio takes through import or RFC 14's live data, so OpenStudio stays browser-only and never bundles a query engine (DuckDB-wasm in the editor was considered and rejected for that reason). What it would add over OpenRefine is that the cleaning is saved as a spec and re-runs when the source updates, which suits recurring newsroom series. It waits on evidence: ask the first design partners what they clean with today and how often the same cleanup repeats. If cleanup is mostly one-off, OpenRefine covers it and the data best-practices page points there.

## How this plan was checked

Competitor claims come from a research pass on 2026-11-27 over public documentation, pricing pages and changelogs. Flourish's help center blocked automated reading, so some Flourish details come from search snippets. Whether Datawrapper offers real-time co-editing should be confirmed before it is cited.

A devil's-advocate review read all the specs against the code and the engine's type definitions. Its findings are folded in: the sequence was reordered to reach hosted publishing sooner, the operations layer and the engine work became their own specs, the server was cut down, canvas selection was added, and the defaults for published data and for what the assistant sends were tightened.

Items marked as assumptions in a spec are things to check with real teams before building.
