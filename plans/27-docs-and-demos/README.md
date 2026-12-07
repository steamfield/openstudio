# 27 Docs for two readers, and a shared demo kit

> **Status:** IN PROGRESS. Planned 2026-12-05 and reviewed by ce:devils-advocate (see Review notes); phases 1 to 5 built 2026-12-06, phases 6 and 7 built 2026-12-07; the five-tester session is still to run.
> **Author:** Riley Hilliard, drafted with Claude
> **Date:** 2026-12-05
> **Product plan:** this file. **Technical RFC:** the phase documents below (no separate `technical/27`). **Execution plan:** not written; each phase document is the input to its own `ce:deliver` plan. **Design boards:** `DocsWalkthrough` on the [landing site canvas](https://claude.ai/artifact/FnkgFqSzrxoLthyRL5n94d) (phase 3, not drawn yet).

Progress: phases 1 (the demo kit) and 2 (the landing on the kit) built 2026-12-06 and live; phase 2 closed on OpenChart 9.13.0, which removed the demos' engine workarounds (openchart#176, #177, #178). Phase 3 (docs platform) built 2026-12-06 and merged to main: the Use / Run / Reference split, the `Walkthrough` component with stills and the Markdown export, W1 "Make your first chart", and the D6 drift check with side-by-side captures. Deferred from phase 3: the captures support script (lands with phase 5's first capture page) and re-measuring the walkthrough's pinned panel height on resize.

Phases 4 and 5 built 2026-12-06 on `sprint/docs-setup-and-data` (sprint log: [../sprint-docs-setup-and-data/README.md](../sprint-docs-setup-and-data/README.md)), as seven parallel Codex lanes reviewed by opus:

- Phase 4: the Run OpenStudio pages (Choose how to run it, Host the static build with per-host headers, Run it with Docker with a compose example, Local mode, Security model, Connect an agent with Codex and Cursor, Configuration reference, Back up and upgrade, Troubleshooting); README fixes; `LOCAL_OPTIONS` with `apps/api/tests/docs-flags.test.ts`; the unpublished-names build test. Docker, compose, nginx and Caddy commands were run as written.
- Phase 5: What OpenStudio is (Introduction redirects to it), Where your charts are saved and Fix cells and columns with captures, Prepare your data (the owed best-practices page), and walkthroughs W2 Paste a table, W3 Upload a file, W4 Find public data, W5 Check how columns were read (new `hover` player step) and W6 Shape your data (W6b as a static transcript). The old Data and Public data pages redirect to Paste a table and Find public data.
- The captures script landed: `bun run docs:captures` (light only until the editor ships dark mode). D6 drift sources name a `startModule` and may supply `seed` and `perform` hooks.
- Changed from the catalog: W5 uses a Visitors column with "unknown" (core reads "n/a" as empty and a Year column as dates), and chapter 5 reads Year as a number.

Still open from phase 3: re-measuring the walkthrough's pinned panel height when the window crosses a layout breakpoint (`useTallestPanel` in `WalkthroughIsland.tsx` measures once at hydration); docs table cells render a space before commas and periods; pasting a wide table makes a one-series line chart that Highlight refuses (the docs now point at **Stack columns into series**); the editor's Undo and Redo buttons move focus on press.

Phases 6 and 7 built 2026-12-07 on `sprint/docs-chart-style-share` (sprint log: [../sprint-docs-chart-style-share/README.md](../sprint-docs-chart-style-share/README.md)), as Codex lanes reviewed by opus:

- Phase 6: Choose a chart type (W7), Highlight and color (W8), Axes, labels and sorting (W9), Notes and text (W10), Make a table (W11), Use a theme (W12), Make your house theme (captures), Export an image (W13) and Embed on your site (W14). New player step `scrollWithin` and `within` targets. The six `editor/*` pages are retired behind redirects (bare, trailing slash and `.md`), and the docs sidebar no longer has an Editor section.
- Phase 7: Ask the assistant (W15) and What is sent where (a diagram).
- D7 (2026-12-07): build-time stills removed. The live chart mounts at the end state on hydration and on every seek; readers without JavaScript get the step list.
- Possible editor bug seen while capturing: typing right after **Duplicate to edit** on a theme can be overwritten during the route change. Not yet reproduced.

Next: the five-tester session (needs people).

## The documents

| Document | What it holds |
| --- | --- |
| This file | Problem, readers, jobs, decisions D1 to D7, scope, phases, success criteria, risks, review notes |
| [discovery.md](discovery.md) | How Datawrapper, Flourish and others teach with docs; demo-tool conventions and numbers; the accessibility rules that apply; how self-hostable products split their docs; Diátaxis |
| [experience.md](experience.md) | The walkthrough's anatomy, states, interaction, copy and accessibility rules; product, setup and home page layouts |
| [01-demo-kit.md](01-demo-kit.md) | Phase 1: the demo kit's layout, types and APIs, new player capabilities, the `describeDemo` contract, `editor-look/`, the D1 cost record |
| [02-landing-on-the-kit.md](02-landing-on-the-kit.md) | Phase 2: baseline, four lanes island by island, the parity gate |
| [03-docs-platform.md](03-docs-platform.md) | Phase 3: board, hydration spike, layout, island policy, `Walkthrough`, chapter stills, Markdown export, the D6 drift check, capture support |
| [04-setup-docs.md](04-setup-docs.md) | Phase 4: "Run OpenStudio" page outlines, facts they rest on, contradictions to fix, tests |
| [05-product-docs.md](05-product-docs.md) | Phases 5 to 7: "Use OpenStudio" pages, walkthrough or captures per page, outlines, measurement |
| [walkthrough-catalog.md](walkthrough-catalog.md) | Every walkthrough, chapter by chapter, with the editor's exact labels, operations and Undo labels |
| [content-inventory.md](content-inventory.md) | Today's 18 pages, where each goes, the new pages, redirects, inbound links |
| [writing-guide.md](writing-guide.md) | The two voices, the vocabulary, caption rules, the page checklist |

## Problem

### Who

| Reader | Wants | Reads |
| --- | --- | --- |
| The author: a reporter or producer who makes a chart a few times a week and doesn't write code | To get a spreadsheet into a chart and onto a page without learning the tool first | "Use OpenStudio" |
| The self-hoster: a newsroom developer | To know which way of running OpenStudio fits the desk, and to stand it up without reading the source | "Run OpenStudio" |
| The automator: someone connecting an agent | The MCP connect line, the tools and their limits | "Run OpenStudio" and "Reference" |

These are the roadmap's personas (`plans/README.md`, "Who it is for"). The style owner's needs (themes) are covered in "Use OpenStudio".

### What

`/docs/` on studio.steamfield.io has 18 pages under "Guides / Running OpenStudio / Reference" (inventory in [content-inventory.md](content-inventory.md)). There are three problems.

The product pages are short prose (19 to 58 lines each) written for someone who already has the editor open. A reader meets "Recipe filter and summary" with nothing to look at, and one page covers what the editor spreads across a whole step.

The setup pages contradict each other and the repo:

- The root README and `apps/api/README.md` say `bunx @opendata-ai/openstudio local` and a curl installer, but nothing is published (no `v*` tag).
- `install.sh` and the release workflows say `tryopendata`, while the repo is `steamfield/openstudio`.
- `hostGuard` refuses any Host but localhost, so the Docker image can't sit behind a domain, and the Docker page doesn't say so.
- There's no comparison of the ways to run it, no configuration reference, and no backup or troubleshooting page.

The landing page already has what the product docs lack: eight demos where a pointer works a copy of the editor, every change runs a real operation, and an Undo label names it. Docs can't use them. Docs pages may not hydrate islands (`apps/site/tests/build.test.ts:360`), and the landing's demos repeat the same visibility gate, still, state hook and pressed style in each island ([01-demo-kit.md](01-demo-kit.md), "Duplication").

### Evidence

Reading the code and the live site on 2026-12-05, plus a research pass over competitor and peer docs ([discovery.md](discovery.md)). No readers were interviewed.

Two facts shape the bet:

- Neither Datawrapper nor Flourish embeds a working editor in its docs; both use screenshots and video.
- Vendor data on step-through demos says completion falls with step count, and the best flows run 5 to 9 steps.

The roadmap already owes one page from this plan: the data best-practices page (`plans/README.md`, Decisions, "What OpenStudio does with data").

### Why now

The landing page merged on 2026-12-03, and its demo player is fresh and tested. Phase 1 of the roadmap is done, so the product docs can describe a stable editor. Plan 26 (the published image) is next on the roadmap, and the setup docs should be true before it ships and right after.

## Jobs to be done

When I have a spreadsheet and a deadline, I want to see exactly where to click to get my data in and make a chart from it, so I don't have to explore the editor to find out.

- Functional: find the page for my task, watch it done, do it myself.
- Emotional: "I can do this without asking the graphics desk."

When I'm deciding how my desk will run OpenStudio, I want one page that compares the options and a setup page that works on the first try, so I can stand it up in an afternoon.

- Functional: pick an option, run the commands, know what to back up.
- Emotional: "Nothing in these docs is aspirational."

## Hypotheses

- We believe authors will finish a task more often with a walkthrough than with prose alone, because they can see where each control is. We'll test it with play and completion rates, and with the five-tester session.
- We believe self-hosters will stand up local mode or Docker from the docs alone, because every command on the page was run before it landed. We'll test it by having someone outside the project follow the Docker page on a clean machine.

## Decisions

| # | Decision | Answer | Why |
|---|---|---|---|
| D1 | How "real" the demos' editor UI is | Real where it's cheap, a lookalike where it isn't. The chart, data, operations and Undo labels stay real (the `src/lib/studio-*.ts` seam over core and mount, as today). Editor chrome stays site-written, in one place: the kit's `editor-look/` module. Checks keep it faithful (D6, size tokens). Where a lookalike would have to reimplement real behavior (grid keyboard editing, the theme editor), the page shows captures of the real editor instead. No `packages/ui`, no mounted editor. | Weighed 2026-12-05 at Riley's request. A `packages/ui` extraction has four costs. It rewrites 161 editor import sites. It moves 21 `@utility` recipes into CSS that must work under two Tailwind setups (the editor's reset `@theme` with `data-theme`, the site's stock theme with `.dark`). It couples the site's tests to the editor's busiest folder (44 commits to `apps/web/src/ui` since 2026-11-27). And it only makes the cheap controls real: the grid, gallery and inspector sections need `EditorProvider` either way, and that's where drift shows. Mounting the whole editor costs provider coupling, 2.75 MB of JS, same-origin library writes and `X-Frame-Options: DENY`. Revisit when the primitives get a second consumer (an RFC 12 admin UI) or when drift gets past D6 twice. Cost record in [01-demo-kit.md](01-demo-kit.md). |
| D2 | Where the demo kit lives | `apps/site/src/demo/`, one public `index.ts`. `player/` imports nothing from the site at runtime; analytics come in through an `onEvent` callback. | Only this site uses it. A clean `player/` keeps a later move to `@steamfield/ui` cheap (floated in `plans/landing-pages-openchart-and-openstudio.md:180`) without doing it now. |
| D3 | How a docs demo plays | A walkthrough. Captioned chapters (5 to 9, 25 words or fewer each) sit beside the demo, and the reader can jump to any chapter, step forward and back, or replay one. Docs demos never autoplay: the reader presses Play, and one plays per page. Under reduced motion each chapter shows the live chart at that step (D7), and the reader steps through without motion. The landing keeps autoplay-once with no step list. | A learner reads at their own pace, re-watches one action, and may meet several demos on a page. Autoplay pulls attention while they read the prose around it (WCAG 2.2.2), and completion falls with length ([discovery.md](discovery.md)). |
| D4 | Setup docs vs plan 26 | Write to what works today (build from a clone), remove every claim about an unpublished package, and mark the pages plan 26 rewrites. Plan 26 is not a prerequisite. | True now beats waiting on a release. Keeps `deliver-landing-site.md` Decision 2. |
| D5 | Docs layout | Two top areas, "Use OpenStudio" (non-technical) and "Run OpenStudio" (install, host, agents, configuration), plus "Reference". "Working with an agent" moves to Run. Pages follow Diátaxis: one tutorial, task-named how-tos, reference, a few explanations. | The reader picks a track on the first click, the area switcher already exists, and it matches how Metabase, Grafana and n8n split theirs. |
| D6 | Catching drift between demos and the editor | A gating e2e spec in root `e2e/`. Per walkthrough chapter, it seeds the built editor with the chapter's checkpoint project and asserts each non-proxy target's role and name exist. It also saves a side-by-side capture of the editor panel and the demo panel. Targets standing in for a click on the chart SVG are marked `proxy` and skipped by rule. `tokens.test.ts` also pins the size tokens the lookalikes copy. | It needs the built app, a real boundary under `.claude/rules/testing.md`. When an editor change renames a target, the fix is a one-line script or lookalike change in the same PR. |
| D7 | What a walkthrough shows before Play, and without motion | The live chart, mounted at the walkthrough's end state when the island hydrates; seeks and Back and Next render the live chart at that chapter. No build-time stills (decided 2026-12-07, replacing phase 3's per-chapter SVG stills). A still never matched the live chart's aspect ratio, so the swap at Play jumped; stills don't help agents, who read the Markdown export; and their generator, build test and per-walkthrough registration cost upkeep with no reader left to serve but no-JS humans. Readers without JavaScript now see the step list as text and no chart. |

## Core experience

**A product page** opens with what the reader will have at the end, then a walkthrough. The walkthrough shows the editor's Data step (a lookalike) with a live chart beside it, the finished chart showing before Play, and a numbered list of steps: "Paste your table into the box", "Press **Create chart**", and so on.

- The reader presses Play, and the pointer does step one while the list follows.
- They can pause, jump to step three, or take over and click themselves.
- The last step offers "Open this in the editor".
- The prose after it covers the why and the edge cases.

Full spec in [experience.md](experience.md).

**A setup page** reads like a runbook: what you'll have, what you need, numbered commands with what you should see after each one, and troubleshooting.

### Error states

| Situation | Reader sees | Recovery |
| --- | --- | --- |
| Reduced motion | The live chart at each chapter, no pointer; Next and Back step through them | None needed |
| No JavaScript | The numbered steps as text, no chart (D7) | None needed |
| Phone or coarse pointer | Steps under the frame; the live chart plus Play, no cursor | None needed |
| The chart fails to draw | The steps, plus "This demo couldn't draw. The steps still apply." | Open in the editor |
| A setup step needs something unpublished | The page says so and links plan 26's state | Build from a clone |
| An old docs URL | A 301 to its new page | None needed |

## Scope

In:

- The demo kit (phase 1) and the landing moved onto it (phase 2).
- The docs layout, demos on docs pages, `Walkthrough`, its Markdown export, the D6 check, and the capture script (phase 3).
- Setup docs and the README fixes (phase 4).
- Product docs with walkthroughs or captures on every "Use OpenStudio" page, including the owed data best-practices page (phases 5 to 7).

Out:

- `packages/ui` or any shared component package (D1).
- Publishing the npm package, binaries or image, and the `tryopendata`/`steamfield` workflow fix. These belong to plan 26.
- Docs for unbuilt features: hosted publish, accounts, maps in the gallery, live data, Datawrapper import.
- New Data-step controls for summarize-by-period or calculated columns. Those are assistant and MCP only today, and the docs say so.
- Editor phone layouts. The editor is laptop-only; docs pages themselves work on phones.
- A "Was this helpful?" widget. PostHog already sees exits and clicks to the editor.

## Phases

| Phase | Document | Delivers | Size | Starts after | Gate beyond the full gate |
| --- | --- | --- | --- | --- | --- |
| 1 | [01](01-demo-kit.md) | The demo kit, `editor-look/`, size tokens | M | none | `describeDemo` on a fixture; landing tests untouched |
| 2 | [02](02-landing-on-the-kit.md) | The landing on the kit | M | 1 | Parity gate: baseline images, recording approved, unchanged assertions |
| 3 | [03](03-docs-platform.md) | Board, layout, island policy, `Walkthrough`, stills, export, D6, captures, W1 | M | 2 | Board approved; spike recorded; routes suite |
| 4 | [04](04-setup-docs.md) | Nine "Run OpenStudio" pages, README fixes | S to M | 3, lane a | Every command run; flags test |
| 5 | [05](05-product-docs.md) | Get started and Add your data: 10 pages, W2 to W6b | L | 3 | `describeDemo` and D6 per walkthrough; writing passes |
| 6 | [05](05-product-docs.md) | Make the chart, Style, Share: 9 pages, W7 to W14; then the five-tester session | L | 5 | Same; session findings recorded |
| 7 | [05](05-product-docs.md) | The assistant: 2 pages, W15 | S | 6 | Same |

Phases 4 and 5 can run in parallel; they touch different content folders. Inside each phase, lanes and file ownership are in its document.

The full gate, at each phase landing:

```bash
bun run lint && bun run typecheck && (cd apps/site && bun run check) && bun run test && bun run --cwd apps/site build && bun run --cwd apps/site e2e
```

From phase 3 on, also run `bun run test:e2e` (D6), and `bunx playwright test -c apps/site/playwright.routes.config.ts` after `WORKERS_CI_BRANCH=main PUBLIC_POSTHOG_KEY=phc_ci_probe bun run build:deploy` (redirects). From phase 4, also `bun run test:server` (the flags test). Lanes run filtered tests only.

## Success criteria

| Criterion | Measured by | When |
| --- | --- | --- |
| Every landing island and docs walkthrough runs `describeDemo`; no island keeps its own gate, still, pressed style or state hook | Tests; the greps in phase 2 "Done when" | Phase 2 |
| The landing looks and behaves as before | Parity gate; Riley approves the recording | Phase 2 |
| Every "Use OpenStudio" page has a walkthrough or capture sequence, and its Markdown export lists the steps | Build tests | Phase 7 |
| Walkthrough completion (`done` over `play`) at or above 50% on the data pages | PostHog | 30 days after phase 5 |
| Five non-technical testers each make a chart from their own spreadsheet using only the docs; we record where each stopped | Moderated session | After phase 6 |
| Someone outside the project stands up the Docker setup from the page alone | One run, recorded | Phase 4 |
| No setup page names something that doesn't exist | Build test | Phase 4 |
| Docs-to-editor clicks visible by page | PostHog | After phase 5 |

The 50% completion target is a guess anchored on vendor medians (54 to 58%). It gets revised after the first month of our own numbers.

## Risks

| Risk | Likelihood | Mitigation |
| --- | --- | --- |
| Lookalikes drift from the editor in size and behavior | High over a year | D6 checks labels and saves captures; `tokens.test.ts` pins sizes; captures replace lookalikes where behavior is involved. Drift caught twice triggers D1's revisit |
| An editor change fails D6 and annoys the editor author | Medium | The fix is a one-line change in the same PR; `AGENTS.md` says so; the failure message names the demo, chapter and target |
| Phase 2 changes something a reader notices | Low | Baseline images and recording before any change; a parity gate |
| The hydration spike fails | Medium | The fallback (MDX imports the island, `Walkthrough` wraps it) is already designed |
| Seek shows a wrong state | Low | `describeDemo` checks every checkpoint against a played-through state |
| Docs pages with several demos are heavy | Medium | One shared chart chunk; `client:visible`; at most three walkthroughs per page (build test); the chart mounts only when the frame scrolls into view |
| Lookalike scope creeps in phases 5 and 6 | Medium | Each page decided in advance with a size; past M it becomes captures |
| Last-updated dates are wrong on a shallow CI clone | Medium | The date line is omitted when the clone is shallow; frontmatter `updated` wins |
| Plan 26 lands mid-way and changes the setup pages | Medium | The marker callout lists the pages; plan 26 owns the rewrite |
| Docs describe features that change (the assistant, derived data) | Medium | Labels come from core at build time; D6 fails on renamed targets; captures regenerate |

## Open questions

None block phase 1. Each has a default that the plan follows unless changed:

| Question | Default | Decide by |
| --- | --- | --- |
| Do baseline PNGs live in `plans/27-docs-and-demos/baseline/` (committed), or only in the phase 2 brief? | Committed, so phase 2's re-run compares against the same files | Phase 2 start |
| Does `docs:captures` run in CI to catch stale captures? | No; on demand, with captures committed. D6 covers labels | Phase 5 |
| Do docs pages carry the walkthrough on the `.md` export only as steps, or also link the HTML page? | Steps plus a link to the HTML page | Phase 3 |
| Should the landing get the step list too? | No (D3) | Revisit after phase 5's numbers |

## Glossary

| Term | Meaning here |
| --- | --- |
| Island | A React component Astro hydrates on a static page |
| Demo | A registered island the kit plays: a landing demo, a walkthrough or a transcript |
| Walkthrough | A docs demo with captioned chapters, a step list and no autoplay |
| Chapter | One captioned group of steps in a walkthrough |
| Checkpoint | The operation calls and small UI state at the start of a chapter, so the demo can jump there |
| Lookalike | Site-written editor chrome in `editor-look/` |
| Proxy target | A site-laid button over the chart SVG, standing in for a click on the chart; D6 skips it |
| Capture | A screenshot of the real editor made by `e2e/support/docs-captures.ts` |
| Transcript | An assistant conversation demo on the `@steamfield/ui` agent-demo engine |

## Review notes

A ce:devils-advocate review on 2026-12-05 checked the plan against the code. Changes made from it:

- Seek applies checkpoints instead of replaying steps instantly. Instant replay meant timer clamps, a redraw per keystroke, visible flicker, and stalls under the stage hold.
- D6 runs per chapter checkpoint, marks proxy targets, saves captures, and pins size tokens.
- The Markdown export gains props support; captions live in pure, Node-safe modules.
- Lane 1b runs after 1a, with `demo-desk.css` split first.
- Paste and drop go through island handlers; XLSX uses a pre-parsed fixture.
- Docs demos don't autoplay, play one at a time, and give reduced-motion readers the live chart at each chapter without motion (stills were removed by D7).
- `Walkthrough` uses `not-prose`, `data-pagefind-ignore` and a live region.
- A hydration spike comes before `Walkthrough` is built.
- "Try it" is limited to the scripted controls, with the rest inert, plus an editor link.
- Analytics go through `onEvent`, keeping `player/` free of site imports.
- Each page chooses captures or an interactive lookalike, with a size, before it's built.

Its questions were answered here: D6 gates the build; docs demos on phones are in scope as a stepper (stills since removed, D7); the best-practices page belongs to phase 5.

Earlier the same day, the `packages/ui` extraction was dropped on ROI grounds (D1).

After the review, the plan was expanded with:

- a research pass ([discovery.md](discovery.md))
- a trace of the editor's real labels for every walkthrough ([walkthrough-catalog.md](walkthrough-catalog.md)), which corrected three assumptions:
  - the subtitle field is **Description**
  - summarize-by-period and calculated columns have no Data-step control
  - annotate's drag exists because the runner's `drag` takes a fixed offset, which phase 1 changes to a measured one
- the experience spec, the content inventory and the writing guide

A second ce:devils-advocate review of the expanded folder, the same day, checked the catalog's targets and labels against the editor and the kit's API against `controller.ts`. Changes made from it:

- Select targets are written `select "Label"` and match the trigger's "<value> <label>" name with an end-anchored pattern, the way `apps/web/src/test/data-step.ts` does. Undo targets match `/^Undo\b/`, which covers the editor's icon button and the demos' text button.
- Corrected labels and steps: W1's Highlight needs Color mode set first, and the first series is highlighted when it is; W7, W10, W12 and W13 labels now match core; W9's Swap axes lives in the vertical-axis section; W10's note is placed with a click, under **Add**.
- The player gains a start index for `runScript`, `play()` after a seek no longer resets, `onChapter` drives the step list, and the controller forwards `paste` and `drop`.
- Phase 3 keeps a transitional `editor` section so today's pages still build, points `DOCS_HOME` at the rewritten first-chart page, and adds two `DESIGN.md` Site rules (Play's rank, docs pointer motion).
- Smaller consistency fixes: demo ids follow `docs/<section>/<slug>`, redirect cases live in `apps/site/e2e/routes.spec.ts`, one page title for "Fix cells and columns", one Undo casing, and a tab order that follows the visual order.
