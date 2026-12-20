# Sprint: docs platform (plan 27 phase 3)

Skill: sprint. On resume, re-read `/Users/riley/.claude/plugins/cache/claude-essentials/ce/6.1.4/skills/sprint/SKILL.md` and this file first.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.1.4/shared/scripts/plan_graph.py
Started: 1796601129. Timebox: 90 min. Landing branch: sprint/docs-platform.
Gate: `bun run lint && bun run typecheck && (cd apps/site && bun run check) && bun run test && bun run test:server && bun run test:e2e && bun test scripts/assemble-deploy.test.ts && WORKERS_CI_BRANCH=main PUBLIC_POSTHOG_KEY=phc_ci_probe bun run build:deploy && bunx playwright test -c apps/site/playwright.routes.config.ts`, plus the six Linux Vitest shards on rr prod.
Filtered tests: `bun run test -- <path>` from the worktree root (site and site-browser projects); build acceptance tests: `bun run --cwd apps/site build` (astro build, then `tests/*.test.ts`); site e2e: `bun run --cwd apps/site e2e -- <spec>`. Typecheck: `bun run typecheck && (cd apps/site && bun run check)`.
Worktree setup: `bun install --frozen-lockfile`.
Demo: `bun run --cwd apps/site build && bun run --cwd apps/site preview`, then open http://localhost:4321/docs/ (two tracks; phase 1) and http://localhost:4321/docs/get-started/make-your-first-chart/ (W1 walkthrough: Play, step list, Back/Next; phase 2).

## Spec

Phase 3 of `plans/27-docs-and-demos/03-docs-platform.md`: docs pages can carry walkthrough demos, the docs split into "Use OpenStudio" and "Run OpenStudio", and W1 "Make your first chart" proves the platform end to end. The design source is `plans/27-docs-and-demos/experience.md` and the approved `DocsWalkthrough` board on the landing canvas.

- In scope: the 03 doc's sections 1 to 5, except the captures support script (below the cut line).
- Error model: content mistakes fail the build with typed errors naming the file (`UnknownSectionError`, new `UnknownDemoError`); a walkthrough whose chart fails shows its still and "This demo couldn't draw. The steps still apply."
- Assumptions: lanes run as ce:builder subagents (sprint), each reviewed by an opus code-reviewer after merge; the hydration spike runs first inside lane 1/b.

## Contracts and layout

No shared scaffold code. Lanes touch disjoint files:

- 1/a owns the docs layout: areas, home, last-updated, islands policy, redirects, page moves, and `tests/build.test.ts`.
- 1/b owns the walkthrough platform: `Walkthrough.astro`, `WalkthroughIsland`, `StepList`, `walkthrough.css`, chapter stills, the Markdown export, and a new `tests/walkthrough-build.test.ts`. It tests against a fixture walkthrough under `src/demo/test/fixture/`.
- 1/c owns W1's demo: `src/docs-demos/get-started/*` metadata and island, plus its registry entry.
- The island-to-walkthrough contract, pinned for b and c: `WalkthroughIsland` takes `WalkthroughIslandProps = { demoId: string; title: string; player: DemoPlayer; panel: ReactNode; chart: ReactNode; chartFailed: boolean }` (lane b exports the type from `src/demo/react/WalkthroughIsland.tsx`). A walkthrough island module exports a hook `useFirstChart(): Omit<WalkthroughIslandProps, 'demoId' | 'title'>` and a default component `FirstChart`; in phase 1 `FirstChart` renders the hook's parts through the existing `DemoFrame`, and phase 2 changes its body to `<WalkthroughIsland demoId=... title=... {...useFirstChart()} />`. `Walkthrough.astro` maps a demo id to its island per the spike.
- Merge order: lane a merges before lane c, because `tests/build.test.ts:390` fails on any registered island off the landing page until a's policy rewrite lands. `BUILD_ONLY` (`site-boundary.test.ts`, lane a's) gains `walkthrough-stills.ts` inline when b merges.
- `src/lib/docs.ts` belongs to lane a (areas, `UnknownSectionError`, section order). The Markdown export moves to phase 2.

## Phase dictionary and cut line

| Phase | Band | Focus | Brief file |
| --- | --- | --- | --- |
| Phase 1 (MVP) | Committed | New docs layout, the walkthrough platform, W1's demo | [phase-1-mvp.md](phase-1-mvp.md) |
| Phase 2 | Committed | W1 live on its page in the walkthrough, the Markdown export, D6 drift check | [phase-2.md](phase-2.md) |

### Cut line: Deferred (ask before starting)

- **Captures support (`e2e/support/docs-captures.ts`, `bun run docs:captures`, the "Where your charts are saved" set)** - not in the gate and no phase 3 page uses it; it lands with phase 5's first capture page.

## Phases

### Phase 1: docs layout and walkthrough platform (MVP)

Demo: `/docs/` shows Use and Run tracks; `/docs/get-started/your-first-chart/` 301s in the routes suite; `WalkthroughIsland.browser.test.tsx` plays, seeks and steps a fixture walkthrough; W1's island passes `describeDemo`. No page shows a walkthrough until phase 2.
Scaffold: 70023ea5e5d4f82e4aa30cb4ed96d12638cc2583
Tag: docs-platform-phase-1
Checkpoint: 40% (36 min)

| Lane | Size | Owns files | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/site/src/config.ts, apps/site/src/content/schema.ts, apps/site/src/content/schema.test.ts, apps/site/src/lib/collection.ts, apps/site/src/lib/docs.ts, apps/site/src/lib/docs-types.ts, apps/site/src/lib/search/area-search.test.ts, apps/site/src/lib/last-updated.ts, apps/site/src/lib/last-updated.test.ts, apps/site/src/lib/search-index.ts, apps/site/src/lib/search-index.test.ts, apps/site/src/lib/search/groups.ts, apps/site/src/lib/search/groups.test.ts, apps/site/src/lib/search/result-shape.ts, apps/site/src/lib/docs.test.ts, apps/site/src/layouts/DocsLayout.astro, apps/site/src/components/docs/Sidebar.astro, apps/site/src/pages/docs/, apps/site/src/content/docs/get-started/your-first-chart.mdx, apps/site/src/content/docs/get-started/make-your-first-chart.mdx, apps/site/src/content/docs/get-started/introduction.mdx, apps/site/src/content/docs/self-hosting/docker.mdx, apps/site/src/content/blog/introducing-openstudio.md, apps/site/src/components/landing/start/Start.astro, apps/site/src/components/landing/agents/Agents.astro, apps/site/src/components/blog/BlogCta.astro, docs/agents.md, apps/site/public/_redirects, apps/site/tests/build.test.ts, apps/site/tests/docs-guides.test.ts, apps/site/e2e/search.spec.ts, apps/site/e2e/routes.spec.ts, apps/site/src/site-boundary.test.ts, apps/site/AGENTS.md | sonnet | merged | sprint/docs-platform-1a | build, docs-guides, search and routes tests pass |
| b | L | apps/site/src/components/docs/Walkthrough.astro, apps/site/src/demo/react/WalkthroughIsland.tsx, apps/site/src/demo/react/WalkthroughIsland.browser.test.tsx, apps/site/src/demo/react/StepList.tsx, apps/site/src/demo/styles/walkthrough.css, apps/site/src/demo/test/fixture/walkthrough-fixture.ts, apps/site/src/demo/test/fixture/WalkthroughFixture.tsx, apps/site/src/demo/index.ts, apps/site/src/lib/walkthrough-stills.ts, apps/site/src/lib/walkthrough-stills.test.ts | opus | merged | sprint/docs-platform-1b | island browser test and stills test pass |
| c | L | apps/site/src/docs-demos/get-started/first-chart.ts, apps/site/src/docs-demos/get-started/FirstChart.tsx, apps/site/src/docs-demos/get-started/first-chart.browser.test.tsx, apps/site/src/docs-demos/get-started/first-chart-panels.tsx, apps/site/src/docs-demos/get-started/first-chart-project.ts, apps/site/src/docs-demos/get-started/first-chart-ui.ts, apps/site/src/docs-demos/get-started/use-first-chart.tsx, apps/site/src/demo/registry.ts, apps/site/src/demo/registry.test.ts | opus | merged | sprint/docs-platform-1c | describeDemo and W1's own cases pass |

### Phase 2: W1 live in its walkthrough, D6

Demo: open http://localhost:4321/docs/get-started/make-your-first-chart/ after build+preview; press Play, jump to step 5, step Back; `.md` export lists the seven steps; `bun run test:e2e -- docs-demo-labels` passes.
Depends on: phase 1
Scaffold: 4232216a94723b01d02b8c5b7500f8598d5024fd
Tag: docs-platform-phase-2
Checkpoint: 75% (68 min)

| Lane | Size | Owns files | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- |
| a | L | apps/site/src/docs-demos/get-started/FirstChart.tsx, apps/site/src/docs-demos/get-started/use-first-chart.tsx, apps/site/src/docs-demos/get-started/first-chart.browser.test.tsx, apps/site/src/docs-demos/get-started/first-chart-ui.ts, apps/site/src/docs-demos/get-started/first-chart-panels.tsx, apps/site/src/docs-demos/get-started/first-chart.ts, apps/site/src/components/docs/Walkthrough.astro, apps/site/src/demo/styles/walkthrough.css, apps/site/src/demo/react/WalkthroughIsland.tsx, apps/site/src/demo/react/WalkthroughIsland.browser.test.tsx, apps/site/src/demo/test/fixture/WalkthroughFixture.tsx, apps/site/src/lib/walkthrough-stills.ts, apps/site/src/lib/walkthrough-stills.test.ts, apps/site/e2e/walkthrough.spec.ts, apps/site/src/content/docs/get-started/make-your-first-chart.mdx, apps/site/tests/walkthrough-build.test.ts, apps/site/e2e/site.spec.ts | opus | merged | sprint/docs-platform-2a | W1 page builds and passes build, axe and describeDemo |
| b | M | e2e/docs-demo-labels.spec.ts, e2e/support/docs-demos.ts, AGENTS.md | sonnet | merged | sprint/docs-platform-2b | drift spec passes and its self-test fails on a renamed target |
| c | M | apps/site/src/lib/mdx-markdown.ts, apps/site/src/lib/mdx-markdown.test.ts, apps/site/src/lib/walkthrough-markdown.ts, apps/site/src/lib/docs.ts, apps/site/tests/walkthrough-markdown.test.ts, apps/site/src/pages/llms.txt.ts, apps/site/src/pages/llms-full.txt.ts | opus | merged | sprint/docs-platform-2c | markdown unit and build tests pass |


## Log

- 2/a merged; inline at merge: W1 title and caption pins, straight apostrophe in its description, walkthrough export test names W1 and its 7 steps (seen failing with the tag removed).
- Final review (opus): 5 findings. 4 (landing hydration + no islands elsewhere) and 5 (routes suite loads the W1 page, stills 200 svg immutable, no CSP violations) fixed inline; 1-3 (phone seek then Play, panel height not reserved, seek before tools load) to a fix lane.
- W1 ending fix (Undo then Redo, ends highlighting Student pass) in flight. Riley: all prose uses ce:writer Educator; a fresh-context Educator pass runs after it lands.

- 2/b review fixes merged (seed timeout + JSON check, libraryChart by title, only Undo/Redo may be disabled, paths from module location).

- 2/b review (opus): bun in CI and studio-desktop project confirmed. Findings 1,2,3,5 (seed timeout/validation, markup query, disabled-target skip, cwd paths) to a quick-fix builder. Finding 4 (side-by-side capture) waits for 2/a's hashed stills; do it then if time allows, else defer with captures support.

- 2/b merged: all seven W1 chapters find every target in the real editor. Seeds through `bun -e` because Playwright's loader can't import core's package.json; DRIFT_DEMOS lists scripts since DemoMeta has no targets. Captures hold the editor half only until the W1 page lands.

- 2/c review fixes merged (START_PAGES explicit; imports dropped anywhere; components keep their indent). 256 lib tests pass.

- 2/c review (opus): metadata loading clean (pure modules only). Findings 2-5 (mid-body and multi-line imports, indented components, an explicit llms.txt Start with list) sent to a quick-fix builder; finding 1 (walkthrough test vacuous until W1's page lands) is applied after 2/a merges: assert the W1 page and its seven steps by name.

- 1/c review (opus): wide-table claim confirmed in core (a wide paste makes a one-series line that Highlight refuses). 4 findings sent to 2/a: second Create chart edits the old chart; reduced-motion still ignores reader edits; Visualize opens on Refine not Chart type; W1's Undo becomes the editor's icon button with its tooltip wording (landing UndoButton unchanged).

- 2/c merged (c8e2ea44..fafb64b9). Inline at merge: the .md route passes lastUpdated; docs.test.ts expects llms.txt's area sentence and Start with line. 62 build tests pass.

- 1/c merged (ac60e661..736a7927). Followed the editor over the catalog: Colors starts expanded (pointed at, not clicked); the pasted table is long (Month, Pass, Trips) because a wide table gives a one-series line chart that Highlight refuses; FirstChart renders its own frame since DemoFrame can't take panel/chart nodes.
- 1/b review (opus): 6 findings, all confirmed by reading, folded into 2/a: client:visible never hydrates under display:none; layout shift on hydration; unhashed stills under immutable cache; dev 404s and writes into dist; still vs panel mismatch after seek; four weak assertions.
- Phase 1 merged and green: 294 unit/browser tests, typecheck, check, lint, 55 build tests.

- 1/b merged (ff659fd3..cf5a7474). Spike failed (NoMatchingImport), so MDX wraps the island: `<Walkthrough demo=...><FirstChart client:visible /></Walkthrough>`. Contract grew an optional `rootRef`; reduced-motion seek leaves the panel to the hook. Inline at merge: BUILD_ONLY gains walkthrough-stills.ts; click-to-copy skips `.not-prose`.

- 1/a review (opus): 3 findings, all fixed inline in 72e1aeaa (frontmatter date test could not fail; islands now matched by component file so a lookup wrapper passes; DOM_ONLY player modules barred from docs-demos metadata). Build paths checked: none fail on lastUpdated.
- Board approved by Riley; decisions in DESIGN.md Site and experience.md. Riley: demos must be true to the real editor flow (sent to 1/c).

- 2/c started early from 4232216a, before phase 1 finished: it only needs lane a's docs.ts (merged) and the DemoMeta shape.

- Riley, 2026-12-06: time spent on design mocks (the DocsWalkthrough board and its review) does not count toward the 90-minute clock; subtract it when measuring checkpoints.
- Riley, 2026-12-06: over 90 percent of docs traffic is desktop or agents. Phone layouts of docs pages must work but get less polish than the landing's phone layout. Agents matter more than phones: the Markdown export and llms.txt are a first-class entry point (lane 2/c).
- 1/a merged (712c52d6..23cc59b7): docs-types.ts and area-search.test.ts added to its files at merge (AreaId rename; stale 'Guides' fixed inline). Builder skipped the break-once pass; the review checks it.

- DA (sonnet) findings folded in before start: docs.ts to lane a, merge order a before c, island contract pinned, Markdown export and walkthrough build test moved to phase 2, demo line split by phase. Kept: last-updated in lane a and narrow stills in lane b (experience.md needs both).
- W1 ending fix merged (47cbdae8): chapter 5 ends highlighting Student pass alone, chapter 6 is Undo then Redo; the demo history gained redo. Opus review dispatched.
- Linux shard 1 (on cb2ab640) failed workspace-boundary: the D6 drift check imported apps/site modules from e2e/. Fixed in b7216107: e2e reads them through apps/site/src/test/docs-demo-scripts.ts, and the rule allows each app's src/test. W1 case 6 also failed there once; rerunning on Linux at HEAD.
- Educator prose pass dispatched to a fresh builder (sprint/docs-platform-prose).
- Educator prose pass merged (7987a16a): captions 2 and 5, the page opener and AREA_AUDIENCE.use. Caption 5 then reworded to "Open Refine" (23714bac), since the script clicks the Refine tab.
- Opus review of the W1 merge: redo logic and checkpoints confirmed. Seven fixes sent to sprint/docs-platform-fix-redo: stale Redo during a title draft, the purity rule for the new test helper, the seed's string imports bypassing the boundary, a fail case for the widened e2e rule, a synchronous checkbox read, and two missing Redo-clearing cases (a reader's change, a seek).
- Linux shards (cb2ab640): only shard 1's two failures. W1 contract case 6 (click takeover) is a test race on Linux: `slow` only slows typing, W1's first step clicks New chart after 40ms, and held timers advance in real time during userEvent.click, so the link unmounts before the reader's click lands. Sent to the seek/layout lane (owns src/demo/test): slow every step kind.
- Static build page rewritten in plain sentences at the user's request (3a2792e8); also corrected "other hosts ignore _headers" (Netlify and Cloudflare Pages read it).
- Redo review fixes merged (a80dff63): Redo off during an open title draft; docs-demo-* test helpers under the metadata rule; the drift seed imports only src/test/docs-demo-project.ts (one narrow mount allowance through studio-demo.ts); the widened e2e rule has its own fail case; new cases for a reader change and a seek clearing Redo.
- Seek/layout lane merged (64d40c0c): Play after a result-seek replays from the chapter start; the island pins the tallest chapter panel on desktop; a seek before GSAP loads is kept; describeDemo `slow` slows moves and presses (case 6 passed 5/5 on rr prod). Opus review dispatched; full gate and Linux shards running.
- Opus review of 64d40c0c: 10 findings. Sent 9 to sprint/docs-platform-fix-seek2 (Play-after-seek races and error path, island seek not checking it was superseded, chapter 0's start unmeasured, failed last measure, three test gaps, hold-motion cleanup, commit boundary note). Deferred: re-measuring the pinned panel height when the window crosses a layout breakpoint.
- Clock: past the 90-minute box (started ~17:52; board time excluded ~10 min). Remaining work is review fixes and the gate only; no new scope.
- Seek review fixes merged (04989d49): seeks report whether they landed; Play's re-seek and island seeks drop when superseded; chapter 1's start is measured for the pin; the pin ends on the end state.
- D6 side-by-side capture and the docs island record merged (80453328): test:e2e now also builds and previews the site (~11 s) so the drift check captures the demo panel next to the editor's; apps/site/tests/docs-island-record.test.ts records islands and JS bytes per docs page (W1: 1 island, 1,531,896 bytes), no budget.
- Flaky-test rule added to .claude/rules/testing.md at the user's request.
- Final gate on 62a384fb+: full gate green (9,500 Vitest, 96 root e2e, 66 site build, 22 routes, 118 site e2e) and the six Linux shards green (9,500). Tagged docs-platform-phase-2 and docs-platform-final. Handoff for phase 4 written in plans/27-docs-and-demos/README.md.
