# Redesign the docs home (`/docs/`)

Status: built on `site/docs-home` 2026-12-08, gate green, not merged (the owner decides). Mock: `plans/design/mocks/docs-home.html`. Engine issue filed: tryopendata/openchart#199 (an empty chrome title reserves space; the table cell fits by height around it).

## What this is

The docs landing page at `https://studio.steamfield.io/docs/` is a plain prose
page: an `h1`, a sentence, two columns of three links and a list. It works and it
looks like nobody designed it. Rebuild it as a designed page that uses real chart
renders, tells a new reader what OpenStudio is and can do, and still links to
every docs page.

The same job was done for the OpenChart site on 2026-12-08, and the owner liked
the result. This plan asks for that work again, translated to OpenStudio. The
OpenChart page is the reference for layout, density and tone. It is not a
template to copy, because OpenChart is a chart library whose docs are a chart
catalog, and OpenStudio is an editor whose docs are task guides. The section
"Translation" below says what maps to what. Those mappings are decisions; do
not re-open them.

Work in `apps/site` only. The page to replace is
`apps/site/src/pages/docs/index.astro`.

## The process the owner asked for

Follow these three steps in order. The owner asked for exactly this sequence on
OpenChart.

1. Build a design mock as an artifact (a single self-contained HTML page with
   real build-time chart renders embedded, published with the artifacts tool if
   you have one, otherwise an HTML file under `plans/design/mocks/`). Use the
   `ce:design` and `hallmark` skills if your session lists them. This repo's
   `DESIGN.md` (its Site section) outranks both skills wherever they disagree.
2. Have the `ce:devils-advocate` agent review the mock against the codebase.
   Give it the mock, this plan and the paths in "Read first". Apply every
   finding that checks out.
3. Build the page, with tests, and run the gate.

Send the owner one screenshot of the built page at 1440px before calling it
done.

## References from the OpenChart work

All of these are in the sibling checkout `~/Projects/openchart`, commit
`dc253734` on `main` ("feat(site): redesign the docs home around a live chart
and its spec"). Read them before designing. They are another product's files:
read, do not import, do not copy class names blindly.

| What | Where |
| --- | --- |
| The built page, live | https://openchart.steamfield.io/docs/ |
| Screenshot of the built page at 1440px | `plans/design/renders/openchart-docs-home-1440.png` in this repo (the flow tile in it was later swapped for a simpler sankey) |
| The design mock | https://claude.ai/artifact/E7qqRVbW3A9MGBuZjppg5S (private to the owner; open it with the artifacts tool's `read_artifact` if your session has it, otherwise use the screenshot and the live page). The built page departs from the mock; where they differ, the built page is right |
| The page | `~/Projects/openchart/site/src/pages/docs/index.astro` |
| Its styles | `~/Projects/openchart/site/src/styles/docs-home.css` |
| Its copy and data modules | `~/Projects/openchart/site/src/components/docs/home/` (`home-copy.ts`, `home-data.ts`, `home-tiles.ts`, `spec-blocks.ts`, `spec-panel.ts`, and their tests) |
| Its browser tests | `~/Projects/openchart/site/e2e/docs-home.spec.ts` |
| Its docs | the "Docs home" section of `~/Projects/openchart/site/docs/DEVELOPMENT.md` |

What the OpenChart page does, top to bottom:

1. A masthead: a serif `h1` on the left, one sentence and two buttons on the
   right.
2. A lead figure under an axis rule: a live chart on one side and, on the other,
   the full JSON spec that draws it, split into four blocks, each block linking
   to the docs page that explains that part.
3. A four-column row of the docs areas, each with a page count and one sentence,
   each jumping to its section lower on the page.
4. One section per area, each opened by an axis rule, a serif `h2` that is the
   area's name, and one sentence on the right. Guides is a featured first page
   plus link groups with descriptions. Visualizations is a 3 by 3 grid of chart
   renders, each under the question it answers, with links to every page in the
   group. Building blocks and Reference are plain link indexes.

## Translation to OpenStudio

OpenStudio has three docs areas in `apps/site/src/config.ts` (`docsAreas`):
`use` ("Use OpenStudio", six sections), `run` ("Run OpenStudio", five sections)
and `reference` ("Reference", three sections). There are 33 pages: 31 `.mdx`
files under `apps/site/src/content/docs/` and two repository docs
(`docs/agents.md`, `docs/local-mode.md`).

| OpenChart | OpenStudio |
| --- | --- |
| `h1` "OpenChart documentation" | `h1` "OpenStudio documentation" |
| Buttons "Get started", "Browse the visualizations" | "Make your first chart" (to `DOCS_HOME` from `src/config.ts`, the page's one `.btn-primary`) and "Choose how to run it" (to `/docs/choose-how-to-run/compare/`, a plain `.btn`). Do not add "Open the editor": the header already has it |
| Lead figure: a chart beside the spec that draws it | A finished chart beside the steps that made it (below) |
| Four-area row | Three-area row: Use, Run, Reference, each with its page count and its `AREA_AUDIENCE` sentence from `src/lib/docs.ts` |
| Guides section | "Use OpenStudio": "Make your first chart" featured, then all six sections as link groups |
| Visualizations grid of chart renders | A chart types grid, one cell per gallery group, inside Reference (below) |
| Building blocks index | "Run OpenStudio": five sections as an index |
| Reference index | "Reference": the chart types grid, then Operations and Project format as links |
| Agent note beside "Working with agents" | The Markdown and `llms.txt` note beside the Run area's Agents section |

### The lead figure

The chart is the end state of the "Make your first chart" walkthrough, drawn at
build time as static SVG. It is not an island. Build it like this:

```ts
import { start } from '../../../docs-demos/get-started/first-chart-project';
import { FIRST_CHART_END_CALLS } from '../../../docs-demos/get-started/first-chart';
import { demoContext, runOperation, staticSvg } from '../../../lib/studio-demo';
```

Start from `start()`, apply each call in `FIRST_CHART_END_CALLS` in order with
`runOperation(project, call, demoContext('docs-home'))`, and throw a typed error
naming this module and the refusal message if any call is refused (see
`FirstChartSampleError` in `first-chart-project.ts` for the shape). Draw the
result with `staticSvg(project, { width, idPrefix: 'docs-home-lead' })`. The
chart is Austin MetroBike trips by pass type with the student pass highlighted
and the title "Student rides follow the semester"
(`FIRST_CHART_CHART_TITLE`).

Beside the chart, a panel headed "How this chart was made" lists five steps in
order. Each step is one short sentence and a link to the page that teaches it:

| Step | Links to (page id) |
| --- | --- |
| Paste a table | `add-data/paste-a-table` |
| Choose a chart type | `make-the-chart/choose-a-chart-type` |
| Write the title | `make-the-chart/notes-and-text` |
| Highlight one series | `make-the-chart/highlight-and-color` |
| Export an image | `share/export-an-image` |

Keep the step sentences in a `home-copy.ts` module. Take each link's label from
the page's `sidebarLabel ?? title` and its href from `docHref`, and throw a
typed error naming the missing id when a step names a page that does not exist,
so a renamed page fails the build instead of leaving a dead link.

Under the chart, a `.figure-caption` line says the chart is the one the first
walkthrough makes, and links to it. On a phone the chart comes first and the
steps follow. Put them side by side only at a width where neither is cramped;
OpenChart needed `xl` (1280px), so check 1024px and 1280px before choosing.

Dark mode: `staticSvg` takes `darkMode`. Look at how a landing section that
embeds stills handles the two themes (`src/components/landing/tables/Tables.astro`,
`src/components/landing/data/Data.astro` and their CSS) and do the same. If they
render one light still on a `canvas` sheet in both themes, do that.

### The chart types grid

One cell per gallery group, from `chartTypeGroups()` in
`src/lib/studio-chart-types.ts`. Today that is seven groups and 19 types: Bars,
Columns, Lines and areas, Parts of a whole, Distribution, Correlation, Tables
and maps. Never write the counts or the group names in the page; read them.

Each cell is: an axis rule, a static render of one chart type from that group,
the group name as an `h4` (or `h3`, whichever keeps the heading order valid),
the names of its types as a comma-separated run, and a link to that group on the
chart types page: `/docs/chart-types/list/#group-<slug>`, with the slug computed
exactly as `src/components/docs/ChartTypeList.astro` computes it (move that
`slug` function to `studio-chart-types.ts` and use it from both places, so the
two cannot drift).

For the renders, keep a record in the home's own module from group name to the
project to draw, typed so that a new gallery group fails to compile until it has
an entry (the `DRAWS` record in `studio-chart-types.ts` is the pattern). Draw
each with `staticSvg`. Sources, in order of preference: a reference sample
through `sampleProject(id)` (ids: `line`, `ranking`, `composition`,
`distribution`, `change`, `map`, `table`, `narrative`), then a sample with
`chartType.choose` applied through `runOperation`, then a small spec kept in the
module. Add a unit test that `deriveChartType(project.spec)` (from
`@openstudio/core/chart-type`) is one of that group's type ids for every entry,
so no cell shows a chart from another group. Read
`packages/core/samples/patterns.ts` before picking: several samples draw marks
the gallery does not list (the `distribution` sample is a beeswarm, `change` is
a range), so check each with that test instead of trusting the name.

Tables may have no static SVG. Check what `staticSvg` does with the `table`
sample; if it cannot draw one, look at how `landing/tables/Tables.astro` shows
a table still and reuse that, or render the first four rows as a real HTML
`<table>` in the cell. Never show an empty frame.

The renders are decoration next to the text that names the types: mark each
`aria-hidden="true"` and keep it out of search with `data-pagefind-ignore`. They
are not links and not interactive. Give all seven cells the same tile shape
(OpenChart used 438 by 292, a 3:2 tile). Seven cells in a three-column grid
leaves two in the last row; that is fine, do not pad the grid with an invented
eighth cell.

### Everything else on the page

- Area sections appear in `docsAreas` order: Use, Run, Reference. Each `h2` is
  the area's `label` and has the id `area-<id>` (`area-use`, `area-run`,
  `area-reference`). The area row links to those ids. Section headings inside
  an area use `section-<id>`.
- Every published docs page is linked from the page at least once, by its full
  route with a trailing slash. Add a build test for this (below). Lists come
  from `docsNav(pages, areaId)`; nothing lists pages by hand.
- Link text is the page's sidebar label. Where a description is shown it is the
  page's `description` in full, never truncated.
- A section with no pages is left out, as everywhere else in the docs.
- The page count in the area row says "pages" ("17 pages").
- The line "Every page here is also served as Markdown, and llms.txt lists them
  all" moves next to the Run area's Agents section. Check the wording against
  how the `.md` exports are actually addressed (`src/pages/docs/[...slug].md.ts`
  and `markdownHref` in `src/lib/docs.ts`) before writing it.

## Design rules that bind

Read `DESIGN.md` at the repository root, all of the Site section and the "Do
not" list. The ones this page will press against:

- Structure comes from rules, never boxes. No cards, no shadows, no tinted
  section backgrounds. The lead figure's steps panel is separated by a rule or a
  `line` frame with `rounded-xs` at most. The current page's "no cards, no
  icons" rule from `plans/27-docs-and-demos/experience.md` still holds; this
  plan replaces that section's layout description, so update that file's "The
  docs home" paragraph to describe the new page.
- The chart is the only colored object. Chrome is `canvas`, `panel`, `ink` and
  rules. `accent` is for focus, links and the one primary button's states.
- Headlines are Newsreader, everything else Schibsted Grotesk, numbers and code
  IBM Plex Mono. Use the role tokens in `@theme` in `src/styles/global.css`
  (`text-heading`, `text-headline`, `text-ui`, `text-caption` and the rest); no
  pixel font sizes, no hex values.
- One `.btn-primary` per screen.
- The axis rule (`.rule-axis`) opens each section, once per section.
- Motion: only the `@steamfield/ui/reveal` roles, and nothing starts hidden
  without JavaScript or under reduced motion. No motion is required here; if you
  add an entrance, it moves a frame around a chart, never the chart's marks.
- Writing: sentence case, no exclamation marks, no emoji. Headings name the
  thing plainly. The owner rejected "Pick a chart by the question it answers"
  and "Start here" on the OpenChart mock as dressed-up headings: an area's
  heading is the area's name, and supporting lines state a fact. If your session
  has the `ce:writer` or `ai-slop-writing` skill, run the page's copy through
  it. No eyebrow labels, no tracked capitals, no numbered section labels, no
  invented counts or claims.

## Technical rules that bind

From `apps/site/AGENTS.md` and the root `AGENTS.md`:

- The docs home ships no island. Nothing on it takes a `client:` directive.
- No third-party script, and every inline script or style needs its CSP hash in
  `src/scripts/inline/hashes.ts`, or `tests/build.test.ts` fails. Inline SVG
  from `staticSvg` is already used on the landing page (`set:html={svg}` in
  `Tables.astro` and `Data.astro`); follow that. Do not add a `<style>` element
  of your own to the page (OpenChart's page had one for syntax colors; this page
  has no code panel and needs none).
- Styles: a component stylesheet that starts with `@reference` to `global.css`,
  then `@apply` inside `@layer components`, with a plain declaration only where
  no utility exists. Put grid templates in `@apply` as arbitrary utilities
  (`grid-cols-[minmax(0,1fr)]`); on OpenChart a plain `grid-template-columns`
  declaration after `@apply` overrode the breakpoint utilities and broke every
  grid. Image-bearing grid tracks are `minmax(0, 1fr)`.
- Use `page-container` for the page column, as the header and footer do, so the
  page lines up with them.
- `src/lib/collection.ts` is the only `astro:content` import outside routes.
- Typed build errors that name the file or id for every content mistake.
- Biome skips `.astro` files; `bun run check` in `apps/site` covers them.
- Work in a worktree: `git worktree add .claude/worktrees/docs-home -b
  site/docs-home main`, then `bun install --frozen-lockfile`. The primary
  checkout stays on `main`. Do not merge, push or deploy; the owner decides
  that.

## Files

Suggested layout, mirroring the OpenChart one. Each file gets a file-level doc
comment.

| File | Holds |
| --- | --- |
| `apps/site/src/pages/docs/index.astro` | The page: markup only, data from the modules below |
| `apps/site/src/components/docs/home/home-copy.ts` | The masthead sentence, the five steps and their page ids, any per-section sentence |
| `apps/site/src/components/docs/home/home-data.ts` | Pure functions over `DocPage[]`: the area row (label, count, audience, href), the step links, and a typed `DocsHomeError` |
| `apps/site/src/components/docs/home/home-charts.ts` | The lead project and the per-group projects, and their `staticSvg` calls |
| `apps/site/src/styles/docs-home.css` | Every `.docs-home-*` class |
| `apps/site/src/lib/docs.ts` | Replace `docsHome`, `HomeTrack`, `DocsHome`, `TRACK_PAGE_COUNT` and `HOME_TRACKS` if the new page no longer uses them; keep `AREA_AUDIENCE` (llms.txt reads it) |
| `apps/site/e2e/docs-home.spec.ts` | Browser tests |

## Tests

Follow `.claude/rules/testing.md`: real modules, no mocks of our own code,
queries by role and visible text, condition waits, each new test seen failing
once.

Unit (Vitest project `site`, run from the repository root with `bunx vitest run
--project site <file>`):

- Area row: each area with pages appears once with the right count; an area with
  no pages is left out.
- Step links: every step resolves to a page; a step naming a missing page throws
  `DocsHomeError` naming the id.
- Chart cells: every gallery group has an entry, and each entry's
  `deriveChartType` is in its group.
- Update or replace the `docsHome` block in `src/lib/docs.test.ts` (lines
  110 to 154 at the time of writing) to match what `docs.ts` now exports.

Build acceptance (`apps/site/tests/build.test.ts`, runs inside `bun run build`):

- Replace the test at line 375, "opens the docs home with the Use and Run tracks
  and their first pages, then Reference". The new one asserts the `main h2`
  texts are the three area labels in order with ids `area-use`, `area-run`,
  `area-reference`, and that the featured first link is `DOCS_HOME`.
- Add: every docs page in `dist` (`docs/**/index.html` other than
  `docs/index.html`) has a `main a[href="/docs/<id>/"]` on the docs home.
- Add: `docs/index.html` hydrates no island (see `hydratedIslands` in that
  file; line 590's test deliberately skips the docs home today).
- Add `docs/index.html` to whatever page-weight check exists there, if one
  does. The inline SVGs make this page heavier than most; OpenChart capped its
  docs home at 500 KB.
- The existing CSP test must still pass with the inline SVGs.

Browser (`apps/site/e2e/docs-home.spec.ts`, import `test` from `./test` like the
other specs; run with `bun run build` then `bunx playwright test
e2e/docs-home.spec.ts` in `apps/site`):

- axe passes in light and in dark after scrolling the whole page, with no
  console errors (see `e2e/axe.ts`).
- Each link in the area row moves to its area's `h2` and that heading is in the
  viewport.
- At 360px and 390px wide the page does not scroll sideways.
- A gotcha from OpenChart: do not locate a button by a name that changes when it
  is pressed (`getByRole('button', { name: 'Copy' })` stops matching once the
  label reads "Copied").

Check `e2e/routes.spec.ts` and `e2e/analytics.spec.ts` for assertions about
`/docs/` that the new markup changes, and `src/pages/404.astro`,
`src/layouts/SiteHeader.astro` and `src/integrations/csp-first.test.ts`, which
all mention the docs home.

## Done when

- `/docs/` matches the structure above at 1440px, 1024px, 768px and 390px, in
  light and dark, checked by eye from a production build (`bun run build`, then
  `bun run preview`; the dev server has no search index and can differ).
- Every docs page is linked from the page.
- The site gate passes: from the repository root `bun run lint && bun run
  typecheck`, then in `apps/site` `bun run check && bun run build && bun run
  e2e`, and from the root `bun run test -- --project site`. The full gate in
  the root `AGENTS.md` is the bar before merging.
- `apps/site/AGENTS.md` ("Where things live") and
  `plans/27-docs-and-demos/experience.md` ("The docs home") describe the new
  page.
- The owner has seen a 1440px screenshot.

## Out of scope and rejected

- No island, live chart or walkthrough player on the docs home. The walkthrough
  lives on its own page and never autoplays.
- No spec or code panel. OpenChart's lead shows JSON because its reader writes
  JSON; OpenStudio's reader uses an editor.
- No "Open the editor" button in the masthead, no hero-style marketing copy, no
  testimonials, logos or usage numbers.
- No hand-written counts ("19 chart types") or hand-written page lists.
- No truncated descriptions, no cards, no icons, no per-section illustrations
  other than the chart renders named here.
- Do not restyle the docs layout, sidebar, header or footer, and do not change
  `docsAreas`.
- Do not pad the chart types grid or add cells for maps or types the gallery
  does not have.

## Executor notes

- Line numbers here are from `main` at `c7d03b12`. If they have drifted, find
  the code by the quoted names.
- `apps/site` began as a copy of the OpenChart site, so many helpers have the
  same names (`docsNav`, `docHref`, `.rule-axis`, `.btn`, `.copy-button`), but
  they have diverged. Read this repo's version before using one.
- OpenChart's site has a tile pipeline (`tileChartHtml`, `/tiles/*.svg`) and a
  demo registry with live mounting. OpenStudio's site has neither. Use
  `staticSvg` inline.
- If a decision here turns out to be impossible (a group has no drawable chart,
  a page id in the steps table no longer exists), stop and report what you found
  with the options, instead of improvising a different design.
