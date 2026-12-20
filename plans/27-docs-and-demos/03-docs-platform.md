# 27 Phase 3: the docs platform

> **Status:** BUILT 2026-12-06 on `sprint/docs-platform` (sprint log: [../sprint-docs-platform/README.md](../archive/sprint-docs-platform/README.md)). Deferred: the captures support script (to phase 5) and re-measuring the pinned panel height on resize.
> **Product plan:** [README.md](README.md). **Previous:** [02-landing-on-the-kit.md](02-landing-on-the-kit.md). **Next:** [04-setup-docs.md](04-setup-docs.md), [05-product-docs.md](05-product-docs.md). **Experience:** [experience.md](experience.md). **URL map:** [content-inventory.md](content-inventory.md).

This phase lets docs pages carry demos and splits the docs into two tracks. It ships the platform plus one sample walkthrough, W1 "Make your first chart" from [walkthrough-catalog.md](walkthrough-catalog.md), to prove the platform end to end. No other page is rewritten here.

## Order of work

1. Draw the `DocsWalkthrough` board and get it approved.
2. Run the hydration spike.
3. Lane a (layout and islands policy) and lane b (Walkthrough, stills, export) run in parallel. They touch different files; ownership is below.
4. Lane c (W1, D6, captures support) runs once a and b land.

## 1. Design board

Draw `DocsWalkthrough` on the landing site canvas (https://claude.ai/artifact/FnkgFqSzrxoLthyRL5n94d) from [experience.md](experience.md):

- the frame at 1280 and at 390
- the step list in its three item states
- the control bar in every status
- the reduced-motion stepper
- the inert-control tooltip
- the done state
- the chart-failed state
- the docs home with two tracks

It follows `DESIGN.md` "Site":

- no cards or tinted sections; a hairline frame like the agents demo
- one primary button per screen
- accent only on focus
- the current step marked by ink weight, never an accent rule or left border

Two rules the board settles go into `DESIGN.md`'s Site table in the same change, so later pages don't relitigate them:

- Walkthrough Play is the page's primary button when the page has one walkthrough. When a page has more than one, every Play after the first is secondary, keeping one primary per screen.
- Docs pointer motion uses the landing's timing (`DEFAULT_TIMING`) and press ring, and adds `chapterHoldMs` (600) between chapters. Reduced motion means the live chart at each chapter and no pointer (D7).

It's judged rendered and by eye, by an agent that looks at it in a browser, then by Riley. Where the board and `experience.md` disagree, one of them is fixed before lane b starts.

## 2. Spike: hydrating a demo chosen by a prop

Astro needs a statically resolvable component for a `client:*` directive, so `<Walkthrough demo="docs/add-data/paste-a-table" />` choosing its island from a map may render without hydrating.

**Test.** Build one page with the wrapper form and check for an `astro-island` with the right `component-url`, then check that the demo plays.

**If it passes,** MDX writes:

```mdx
<Walkthrough demo="docs/get-started/make-your-first-chart" />
```

**If it fails,** MDX imports the island and wraps it:

```mdx
import FirstChart from '../../../docs-demos/get-started/FirstChart';

<Walkthrough demo="docs/get-started/make-your-first-chart"><FirstChart client:visible /></Walkthrough>
```

`Walkthrough.astro` supplies the frame chrome around the slot, the server-rendered step list and the export metadata either way.

Record the result here before lane b starts:

> Spike result: fails. Astro throws `NoMatchingImport: Could not render Island` for an island chosen from a map, so MDX imports the island and wraps it (the fallback form).

Board: approved by Riley 2026-12-06, the `DocsWalkthrough` artboard on the canvas. Decisions it settled: chart left of the panel (chart first when stacked), square frame corners like the live agents demo, the editor-look tabs keep their accent underline, upcoming steps muted, only Play filled, the failure note replaces Play, the step list under the frame at every width.

## 3. Lane a: layout and islands policy

### Docs areas (D5)

`docsAreas` in `apps/site/src/config.ts` becomes:

```ts
[
  { id: 'use', label: 'Use OpenStudio', sections: [
    { id: 'get-started', label: 'Get started' },
    { id: 'add-data', label: 'Add your data' },
    { id: 'make-the-chart', label: 'Make the chart' },
    { id: 'style', label: 'Style' },
    { id: 'share', label: 'Share' },
    { id: 'assistant', label: 'The assistant' },
    { id: 'editor', label: 'The editor (being rewritten)' }, // transitional, see below
  ]},
  { id: 'run', label: 'Run OpenStudio', sections: [
    { id: 'choose-how-to-run', label: 'Choose how to run it' },
    { id: 'self-hosting', label: 'Self-hosting' },
    { id: 'local-mode', label: 'Local mode' },
    { id: 'agents', label: 'Agents' },
    { id: 'configuration', label: 'Configuration' },
  ]},
  { id: 'reference', label: 'Reference', sections: [ /* unchanged */ ] },
]
```

The `editor` section is transitional. Today's `editor/*.mdx` pages carry `section: editor`, and `collection.ts` throws `UnknownSectionError` for a page whose section no area lists, so dropping it in phase 3 would fail the build before phases 5 to 7 move those pages. It stays in the Use area until the last of them moves (phase 7, `editor/assistant.mdx`), and that phase deletes it. A build test fails if the section still exists once it has no pages, so it can't outlive its job.

A section with no pages yet must not render. If `collection.ts` or the sidebar fails on an empty section, this lane makes empty sections hidden. The sections fill over phases 4 to 7.

Moves done in this phase (the rest happen with their rewrite, per [content-inventory.md](content-inventory.md)):

- `get-started/your-first-chart` becomes `get-started/make-your-first-chart`. Lane c rewrites it.
- `agents/working-with-an-agent` becomes `agents/connect-an-agent`, in the Run area. It changes only the `section`, `slug` and `order` frontmatter in `docs/agents.md`.

Update these in the same change:

- `SEARCH_AREAS` in `src/lib/search-index.ts` (the area labels group results)
- `GUIDE_PAGES` in `tests/docs-guides.test.ts` (it moves to `USE_PAGES` and gains `RUN_PAGES`)
- `DOC_PAGES` in `tests/build.test.ts`
- `e2e/search.spec.ts`
- `DOCS_HOME`
- the blog post's `related` ids
- `_redirects`, with a routes-suite case per redirect

### Docs home

`src/pages/docs/index.astro` lists the two tracks first, each with one sentence saying who it's for and its first three pages, then Reference as one list. No cards, no icons. A build test checks that both track headings and their first links are present.

### Last-updated dates

Each docs page shows "Last updated <date>" under the article. The date is the last git commit touching the source file (`git log -1 --format=%cs -- <file>`), read at build time.

The deploy builds on Cloudflare Workers CI, where the clone may be shallow. A shallow clone shows the build date for every page, which is wrong. Fallback: if `git rev-parse --is-shallow-repository` says true, omit the line rather than print a wrong date.

The schema also allows an `updated` frontmatter date, which wins when set. The `.md` export carries the same line. A build test checks the line on a page whose source has an `updated` date.

### Islands on docs pages

`tests/build.test.ts:360` ("islands only on the landing page") becomes two rules:

1. Every hydrated island on any page names a component in `src/demo/registry.ts`.
2. A docs page hydrates exactly the demos its MDX names, no more.

`apps/site/AGENTS.md` Conventions is updated to match. `src/site-boundary.test.ts` gains a rule that `src/docs-demos/**` metadata modules import no React, GSAP or DOM (see the registry in phase 1).

## 4. Lane b: `Walkthrough`, chapter stills, Markdown export

### Files

| File | Role |
| --- | --- |
| `src/components/docs/Walkthrough.astro` | Server part: frame chrome, the `<ol>` of captions (text in the HTML before hydration), and the island slot or lookup (per the spike) |
| `src/demo/react/WalkthroughIsland.tsx` | Client part: `DemoFrame` with `chapters`, the step list buttons, the control bar (Play, `N of M`, Back, Next, "Open in the editor"), and the live region |
| `src/demo/react/StepList.tsx` | The step list buttons; arrow keys between steps; `aria-current="step"` |
| `src/demo/styles/walkthrough.css` | Layout per [experience.md](experience.md), `@reference` global.css |

### Isolation inside the docs prose

MDX renders inside `.prose docs-prose` (`DocsLayout.astro:77`).

- The wrapper carries `not-prose`, so typography styles don't reach the demo.
- It carries `data-pagefind-ignore`, so demo text like "Nothing to undo yet" stays out of search. The caption list sits outside the ignored region, so the steps are searchable.
- Inline `<code>` inside the demo must not get `[data-copy-inline]` click-to-copy (`global.css:337`).

A build test checks all three on the W1 page.

### Per-chapter stills (removed 2026-12-07, D7)

Phase 3 built these and they shipped; D7 in the README removed them. The island now mounts the live chart at the end state on hydration and renders the live chart on every seek. What follows is the original design, kept for the record.

Reduced motion, no-JS and the before-Play state show stills of the real chart.

**Generation.** At build time, `walkthrough-stills.ts` plays each chapter's checkpoint calls from the demo's start project, using `playCalls` (`demo-history.ts`). It renders each state with OpenChart's static renderer through `src/lib/studio-export.ts`, which is build-only and listed in `BUILD_ONLY`, so no island can reach it. It renders at `STILL_WIDTHS.wide` and `STILL_WIDTHS.narrow`, like the landing.

**Shipping.** The SVGs are emitted as files under `dist/_astro/walkthrough/<demo>/<chapter>-<width>.svg` and loaded as `<img>` with the chart's alt text. They aren't inlined, which keeps the HTML small when a page has several walkthroughs. The final chapter's still is the only one fetched eagerly; the others load lazily.

**Check.** A build test asserts every registered walkthrough has `chapters × 2` still files, and that the final one matches the server-rendered end state's SVG.

### Markdown export

`src/lib/mdx-markdown.ts` today:

- matches only self-closing, prop-less components (`COMPONENT_LINE`, L10)
- calls renderers with no arguments (L18)
- fails the build on any component line left over (`tests/build.test.ts:192`)

It changes so that:

- `mdxToMarkdown` parses string props, plus JSX that spans several lines, including the wrapping form from the spike's fallback.
- Renderers receive the props.
- `Walkthrough`'s renderer is registered in `GENERATED_COMPONENTS` (`src/lib/docs.ts:163`). It loads the demo's metadata module in Node and writes:

  ```md
  **Walkthrough: <title>**

  1. <caption 1>
  2. <caption 2>
  ...
  ```

The `.md` export, `llms-full.txt` and the no-JS fallback all show the same steps. Tests go in `mdx-markdown.test.ts`:

- props parsed
- the multi-line wrapping form
- an unknown component still fails
- a walkthrough whose metadata module is missing fails with a typed `UnknownDemoError` naming the page

### Performance

- Each walkthrough mounts `client:visible`. The chart chunk (about 1.08 MB, `use-live-chart`) is shared across walkthroughs and with the landing.
- GSAP loads through `useMotionTools`, as today.
- No budget gate is set (bundle size isn't a gate here). A build test does record each docs page's island count and total JS bytes, and fails on a page with more than three walkthroughs, which keeps pages short too.

## 5. Lane c: W1, the drift check, capture support

### W1

`src/docs-demos/get-started/first-chart.ts` (metadata) and `FirstChart.tsx` (island), per [walkthrough-catalog.md](walkthrough-catalog.md) W1. The page `get-started/make-your-first-chart.mdx` is written in full here as the reference page for phase 5, following [writing-guide.md](writing-guide.md).

### The drift check (D6)

`e2e/docs-demo-labels.spec.ts` runs in `bun run test:e2e`, against the built editor. It reads `apps/site/src/demo/registry.ts` metadata, which is allowed because `e2e/` may read both apps.

For each walkthrough and each chapter `k` it:

1. Seeds the editor through `e2e/support/` with a project made by applying the chapter's checkpoint calls to the demo's start project. The testing rules allow seeding when replaying the steps by hand would be impractical, and this seed is exactly what those steps produce.
2. Navigates to the route and tab the checkpoint's `ui` names (for example `#/chart/<id>/visualize/refine`), and opens the named section.
3. For each non-proxy target in chapter `k`, asserts `getByRole(role, { name })` exists in the editor. A missing one fails with the demo id, the chapter, and the `role "name"` it looked for.
4. Saves a side-by-side capture, the editor's panel next to the demo's panel at the same checkpoint, to `test-results/docs-demo-drift/<demo>/<k>.png`, for the review in each docs phase.

Targets with `proxy` set are skipped by rule; there is no allowlist. A test of the spec itself renames one target in a fixture demo and expects the failure message.

`AGENTS.md` (root) gains one line under Code Review Rules: "An editor change that fails `e2e/docs-demo-labels.spec.ts` updates the demo's script or lookalike in the same PR."

### Capture support

`e2e/support/docs-captures.ts` drives the built editor to the states [walkthrough-catalog.md](walkthrough-catalog.md) lists under Captures, and writes PNGs to `apps/site/src/assets/docs/<page>/<n>.png` at 1280x900 in light mode, with a dark copy.

It's a support script run on demand (`bun run docs:captures`), not part of the gate. Captures are committed. Phase 3 builds it and one capture set (Where your charts are saved), to prove it.

## Tests added in phase 3

| Test | Where | Checks |
| --- | --- | --- |
| Island policy | `tests/build.test.ts` | Only registered demos hydrate; a docs page hydrates exactly the demos its MDX names |
| Walkthrough isolation | `tests/build.test.ts` | `not-prose`, `data-pagefind-ignore`, no `[data-copy-inline]` inside the frame; captions are outside the ignored region |
| Chapter stills (removed by D7) | `tests/build.test.ts` | Now: no `_astro/walkthrough/` files are built, and no walkthrough frame holds an `<img>` |
| Markdown export | `src/lib/mdx-markdown.test.ts`, `tests/build.test.ts` | Props, the multi-line form, the numbered steps in `.md` and `llms-full.txt` |
| Last updated | `tests/build.test.ts` | Present from frontmatter, omitted on a shallow clone |
| Docs home | `tests/build.test.ts` | Both tracks and their first links |
| Layout | `tests/docs-guides.test.ts` | `USE_PAGES` and `RUN_PAGES`: one h1, breadcrumb area then section, Pagefind area grouping |
| Redirects | `apps/site/e2e/routes.spec.ts` | Each moved URL 301s to its new place |
| Walkthrough UI | `src/demo/react/WalkthroughIsland.browser.test.tsx` | The [experience.md](experience.md) states: before Play, playing, paused, seek, done, takeover with inert controls, reduced-motion stepper, chart failed, keyboard order, live region text |
| W1 | `src/docs-demos/get-started/first-chart.browser.test.tsx` | `describeDemo`, plus its own cases |
| Drift | `e2e/docs-demo-labels.spec.ts` | D6, per chapter |
| Axe | `apps/site/e2e/site.spec.ts` | The W1 page in light and dark, with and without reduced motion |

Every new test is seen failing once by breaking what it covers, and the handback says what was broken.

## Done when

- The board is approved, and the spike result is recorded above.
- The new layout is live, with redirects passing in the routes suite.
- W1 renders on its page and passes every test above.
- `apps/site/AGENTS.md` and the root `AGENTS.md` are updated.
- The full gate passes, including `bun run test:e2e` and the routes suite after `build:deploy`.
