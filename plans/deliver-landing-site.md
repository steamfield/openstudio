# Plan: OpenStudio site (landing page, /docs, /blog)

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.0.12/shared/scripts/plan_graph.py
Started: 2026-12-03. Timebox: none. Landing branch: deliver/landing-site (worktree `.claude/worktrees/landing-site`).
Gate: `bun run lint && bun run typecheck && bun run test && bun run --cwd apps/site check && bun run --cwd apps/site build && bun run --cwd apps/site e2e`, and from phase 4 on, which moves the editor, also `bun run test:server && bun run test:e2e` (the editor's full gate) (`build` runs the site's build acceptance tests over `dist/` through its own `vitest.build.config.ts`, never the root Vitest projects, which run before the build; the site's `package.json` gains these scripts because the OpenChart site only has a Makefile) (site part measured in phase 1). `check` is the workspace `tsc` over the site's `.ts` and `.tsx` plus `astro check` over `.astro` files only, because `@openstudio/core` exports raw sources and `astro check` would type-check every imported package file under TS6 whatever `exclude` and `skipLibCheck` say. Filtered tests: `bunx vitest run --project site <file>`. Typecheck: `bun run --cwd apps/site check`.
Runner: plain commands.
Worktree setup: `bun install --frozen-lockfile`.

Design boards: the `OpenStudio site: landing page look and feel` canvas, https://claude.ai/artifact/FnkgFqSzrxoLthyRL5n94d (Landing page, Docs page, Blog index; charts are real OpenChart renders of the editor sample). Reference build: `/Users/riley/Projects/openchart/site` (read-only), the OpenChart site at https://openchart.steamfield.io.

Status: APPROVED to build 2026-12-03. The design artifact is signed off (Riley: "the design artifact is complete") and Decision 1 is taken (the editor moves to `/app/`, Riley's request). Decision 2 is still open, so the `run` section ships without the local-mode and Docker tabs until Riley answers it. A second plan critique runs before the scaffold (see Log). Riley pre-approved the end of the run (2026-12-03): after a ce:code-reviewer final review finds it production ready, merge to main, remove the worktree and push main to deploy.

Progress (updated at every landing, here and in the plans/README.md row): phase 1 done and tagged `landing-phase-1` (the copied and pruned site, rebrand, repository docs, blog, CSP, analytics, e2e, CI job, `DESIGN.md` Site section, boundary and lane review fixes). Phase 2 in progress: scaffold, pointer player and lanes a, c and d landed with their lane reviews' fixes (a's in flight); lane b building. Phases 3 and 4 started early, since their files don't overlap phase 2's: docs lanes a to c, the deploy assembly and the editor's About link are running. OpenChart issue filed: tryopendata/openchart#168 (table year columns render as 2,015).

## Spec

OpenStudio gets a public site in the shape of the OpenChart site: a landing page that shows what the editor does with live, working demos, a `/docs` area for people using and running OpenStudio, and a `/blog`. The readers are a newsroom graphics desk deciding whether to replace Datawrapper or Flourish, the developer who would host it, and coding agents (every docs page is also served as Markdown and listed in `/llms.txt`). The site is a new static Astro app at `apps/site`, started as a copy of `openchart/site` with everything OpenChart-specific removed, because the two products share a design language (the "graphics desk" tokens in `openchart/site/src/styles/global.css` and OpenStudio's `DESIGN.md` are the same palette, fonts and 2px radius) and the OpenChart site already solves search, docs navigation, Markdown export, social cards, consent and analytics.

In scope:

- `apps/site`: Astro 7, static output, React islands, Tailwind 4, Pagefind search, PostHog behind the shared Steamfield consent banner, social cards, sitemap, RSS, `llms.txt` and `llms-full.txt`, light and dark theme. Same `make`-free commands as the rest of the workspace (`bun run --cwd apps/site <script>`).
- Landing page at `/`: hero plus eight sections (below), each with one honest demo of a shipped feature, drawn by the real OpenStudio packages, with a deep link into the editor where one exists. Nothing on the page claims RFC 12 (shared server and accounts), 13 (hosted publish), 15 (teams), 08 (maps) or 22 (Datawrapper import). The one "Not yet" line on the page is hosted publishing, in the `publish` section beside what it limits.
- `/docs/`: user and operator documentation. Pages come from two places, as on the OpenChart site: the repository's `docs/*.md` files that declare a `section` in frontmatter (`local-mode.md`, `agents.md` today), and site-only MDX pages under `apps/site/src/content/docs/`.
- `/blog/`: index, post pages, tag pages, RSS, one launch post.
- Deploy on the existing `studio.steamfield.io` Worker per Decision 1: the site at `/`, `/docs/` and `/blog/`, the editor moved to `/app/`.

Out of scope:

- The examples gallery (`/examples/`), the chart catalog pages, the demo registry and tile wall of the OpenChart site. OpenStudio's chart types are documented as one "Chart types" page that links to OpenChart's catalog for engine detail.
- Any change to how the editor works, apart from its move to `/app/` (Decision 1) and one "About OpenStudio" link in the editor's library header (phase 4).
- Contributor docs (`docs/architecture.md`, `docs/testing.md`, `docs/mcp-architecture.md`, `apps/api/docs/*`) stay repository-only: they have no `section` frontmatter, so the site never loads them.
- A comparison page against Datawrapper and Flourish. It can be a later blog post once the feature list is checked against both products; a claim we can't back is worse than none.

Assumptions (defaulted; override any of them):

- The site keeps OpenChart's header, footer, docs chrome, search dialog and blog layout, with OpenStudio's mark, name and links, and follows `DESIGN.md`'s six rules and "Do not" list: no kickers, cards or tinted sections, the accent only on focus, the current tab and selection, no left-border selection (the copied docs sidebar's current page changes to weight and an ink rule), and no OpenStudio-side motion on charts (the theme scrub and resize frame redraw through OpenChart). Phase 1 adds a short "Site" section to `DESIGN.md` with the marketing type scale (hero 68/70 Newsreader, section h2 40/44, lede 18/28, body 16/26), the ink-filled primary button the OpenChart site uses, and that the site follows `prefers-color-scheme` (the editor does not). The site's tokens are generated from `apps/web/src/styles/tokens.css` at build time instead of hand-copied, so the two can't drift.
- Analytics: PostHog on the site with the shared `sf-consent` banner, `site: "openstudio"` on every event, exactly as the OpenChart site does it. The editor stays analytics-free (RFC 19's script policy); Decision 1 says how the two share a host.
- The site's typecheck runs `astro check` on TypeScript 6 through the same `npm:@typescript/typescript6` alias the OpenChart site uses, because the workspace's TypeScript 7 has no language-service API for Astro. The workspace's `tsc --noEmit` excludes `apps/site`.
- The site's code is reformatted to the workspace's Biome style (single quotes) on copy; no second Biome config.
- Every chart on the site draws through `mountVisualization` (live) or `renderStaticSVG` with the studio theme applied (build-time, for no-JS readers), the two paths the editor and MCP already use. The OpenChart site's `LiveChart.tsx` (openchart-react) is dropped, so no `openchart-react` dependency.
- The site runs on the workspace's linker. `.ts` and `.tsx` are type-checked by the workspace `tsc` (TS7, through a site tsconfig), and `astro check` on the TS6 alias runs only over `.astro` files. Phase 1's spike confirms `astro check` runs without OpenChart's hoisted-linker `bunfig.toml`; its result is logged before the copy starts.
- Copy follows `ce:writer` and the OpenChart site's voice: sentence-case imperative headings, no kicker labels, no hype.

Error model: analytics depends on a build-time variable. Under Workers Builds, wrangler `vars` are runtime bindings and never reach `import.meta.env`, so `PUBLIC_POSTHOG_KEY` is set as a Workers Builds build variable, and `tests/build.test.ts` fails a production build (`CF_PAGES_BRANCH`/`WORKERS_CI_BRANCH` is `main`) that has no key, so analytics can't go off silently. PostHog is configured with `cross_subdomain_cookie: false`, `disable_external_dependency_loading: true` (the OpenChart site loads the recorder from PostHog's CDN; here it is bundled or session recording is off).

Build-time content mistakes fail `astro build` with the OpenChart site's typed errors, renamed where they mention OpenChart (`DuplicatePageError`, `UnknownSectionError`, `InvalidRepoDocError`, `PageLocationError`, the blog schema's tag error), each naming the file. An operation a demo runs can refuse once the reader has the controls (Highlight on a chart with one series, for example): `runOperation` returns the refusal, the island leaves the chart and Undo as they were, and shows the operation's message in the demo's status line, as the editor does. A landing island that cannot mount keeps its static server-rendered fallback (the OpenChart site's `StillNote` and `use-load-failed` pattern) and logs once; the page never shows a blank box. A missing PostHog key leaves analytics off. A visitor without JavaScript gets every page's text, every static chart image and working links; only the live controls need scripts.

### Decision 2: what the `run` section may advertise (needs Riley)

`bunx @opendata-ai/openstudio local` and `ghcr.io/tryopendata/openstudio` are what `docs/local-mode.md` documents, but neither resolves publicly today (npm answers not found; ghcr answers 401), and the repository moved to `steamfield/openstudio`. Recommended: publish the npm package and the image (under the names Riley picks; the docs and `package.json` follow) before the site launches, and until then the `run` section shows the hosted editor and "build from source" only. The site's copy reads both names from `config.ts`, so the rename is one edit.

### Decision 1: routes on `studio.steamfield.io` (needs Riley)

Recommended: the site takes the root and the editor moves to `/app/`, all on the one `studio.steamfield.io` Worker.

| Path | Serves |
| --- | --- |
| `/` | Landing page |
| `/docs/`, `/docs/<area>/<page>/` | Docs |
| `/blog/`, `/blog/<slug>/`, `/blog/tags/<tag>/`, `/rss.xml` | Blog |
| `/app/` | The editor, unchanged inside: its hash routes become `/app/#/chart/<id>/...`, `/app/#/new/find?q=`, `/app/#/themes` |
| `/app/opendata-callback.html`, `/app/openrouter-callback.html` | The sign-in callbacks, which already resolve relative to the editor's page (`apps/web/src/opendata/connect.ts:36`), so they move with it |

Why `/app/` and not a subdomain. The two conventions for "marketing site plus app" are a path under the marketing host (`/app/`) and a separate `app.` host, which Datawrapper and Flourish use. The path keeps the editor on the same origin, and that is what decides it here: charts, themes and remembered keys live in the origin's IndexedDB, so a new host would strand every chart saved since the editor went live (commit `7051680`) and send authors through Back up all and import. A path also keeps one Worker, one certificate and one deploy, and "Open the editor" is a same-site link. `/app/` over `/editor/` or `/studio/` because it is the name people expect to type and it reads the same in every product.

The cost is security, and the plan pays it in code. RFC 19 accepted browser-held keys on the condition that every script on the editor's origin is the editor's own (`plans/technical/19-ai-assistant.md`, risk table), and the site now shares that origin. So:

- No third-party script executes anywhere on the host. Each site page gets a `Content-Security-Policy` `<meta>` tag with `script-src 'self'` plus a hash for each inline script (the theme-before-paint script, the reveal gate, the demo gate, the legacy-hash forwarder and Astro's hydration code), generated at build time by Astro's own CSP support (`security.csp`; phase 1's spike confirms it covers every inline script, and if not, `tests/build.test.ts` hashes them), plus `'wasm-unsafe-eval'` for Pagefind. The site starts no workers, so no `blob:`. posthog-js, the consent banner and every island are bundled from the site's own build; PostHog runs with `disable_external_dependency_loading: true` (the OpenChart site lets it pull the recorder from PostHog's CDN, which this policy would block). `connect-src` on site pages allows only `'self'`, the PostHog host and `api.github.com` (the star count).
- The site's CSP is a meta tag per page, so it never reaches `/app/*`, which keeps the editor's own `<meta>` policy, built with `STUDIO_CSP_SCRIPT_SRC=https://studio.steamfield.io/app/`, which CI already exercises for a nested path.
- The site's npm dependencies join the editor's trust base. `apps/site/src/site-boundary.test.ts` also pins the site's runtime dependency list, so adding one is a reviewed change.
- The vault's Remember guard (`vault.ts:85-88`, `*.github.io` only) is unchanged: the host still serves only our own code.

Migration, all in phase 4:

- Old links. `studio.steamfield.io/#/chart/...` is the only shape shared today, and the hash never reaches the server, so a small inline script at the top of the landing page's `<head>` (hashed in the CSP; a deferred module would run after paint) replaces `/#/...` with `/app/#/...` before paint. `/?…` query links forward the same way.
- Callbacks. `_redirects` sends `/opendata-callback.html` and `/openrouter-callback.html` to their `/app/` paths with a 301, for sign-ins started before the deploy. The OpenData app's allowed callback list gains `https://studio.steamfield.io/app/opendata-callback.html` (Riley's action, listed below); OpenRouter's PKCE flow passes its callback per request; phase 4 confirms it needs no registration.
- Build. One deploy directory: the site's `dist/` with `apps/web/dist/` copied into `dist/app/` by `scripts/assemble-deploy.ts`, which the root `wrangler.jsonc` points `assets.directory` at. Workers reads `_headers` and `_redirects` only at the root, so the script leaves out `app/_headers` and the site's `_headers` carries the `/app/*` rules that `apps/web/public/_headers` holds today. The script gets its own test in the same commit.
- Search. `/app/*` sends `X-Robots-Tag: noindex`; the site's pages are canonical; `package.json` `homepage` stays `https://studio.steamfield.io/`, which is now the landing page.
- Local mode and the npm or Docker builds are unchanged: they serve the editor at their own root, and the site is never part of them.

Alternative, if Riley prefers the convention of a separate host: the site at `studio.steamfield.io` and the editor at `app.studio.steamfield.io`. It keeps analytics off the editor's origin by construction, at the price of stranding today's charts and a second custom domain. Phases 1 to 3 are the same either way; only phase 4's lane a changes.

## Landing page

The OpenChart landing page is a sequence of full-width sections, each a one-sentence imperative h2 and one working demo, ending in an install block. OpenStudio's follows that rhythm. The story is the product's own claim from `plans/README.md`: a chart is a document, and every control, the assistant and an outside agent all edit it through the same operations.

| Id | Heading (proposed copy) | Demo | Built from |
| --- | --- | --- | --- |
| `desk` (hero) | h1: "A chart and table editor for newsroom graphics desks". Lede: import a spreadsheet, click any part of the chart to change it, export a PNG, an SVG or an embed that runs without a server; it is free and open source; use it without an account or run your own copy. Primary "Open the editor", secondary "Run it yourself" | A small working desk: the revenue chart on its paper beside an inspector with the Chart type list (Line, Grouped column, Stacked area, each built by `chartType.choose` on the same data), a Refine tab with the Title field and the Highlight list, and the Undo button, which starts as "Nothing to undo yet" and then names the last step with the operation's real label. Its scripted beat is in the Motion table. No caption under the desk | `studio-demo.ts` over `@openstudio/core` operations and `@openstudio/mount` |
| `data` | "Paste a table, or search public data" | A paste box with a sample CSV and the suggested charts for it; a second tab shows the public-data search with a deep link to `#/new/find?q=` | core's import reader and chart-type suggestions; the find screen's link |
| `refine` | "Click any part of the chart to change it" | The energy-mix stacked area ("Fossil fuels still dominate the mix"): clicking the title, an axis or a series selects it on the chart and shows its fields | mount's selection; the fields drawn from the editor's own labels |
| `annotate` | "Highlight a series and add notes" | A highlight and a text note on the revenue chart, with the Annotate fields beside it | mount, annotation operations |
| `tables` | "Make a table instead of a chart" | A searchable table with an inline bar column, drawn by OpenChart | mount (table spec) |
| `agents` | "Ask the assistant in the editor, or connect your own agent" | One chat beside one live chart. A scripted five-turn assistant session: the reader's question finds real OpenData rows (world share of primary energy by source, 2015 to 2024, from `eia/electricity-generation`), then they pick a suggested chart, shade 2020 to 2021 as "Pandemic", highlight Renewables, and set the title and source. The chart and the Undo line change at each turn. Turn-jump buttons let the reader go to any turn. Copy mentions local mode and MCP clients; the demo stays in the hosted assistant. No network | `@steamfield/ui` `react/agent-demo` (`AgentDemo`, `controls="full"`, `onStepStart`); undo labels from the real operations and `assistant-session.ts` |
| `themes` | "Set your house style in a theme" | One stacked bar chart (share of electricity by source in seven countries, 2024, real OpenData rows from `eia/electricity-generation`) in three very different themes side by side: Broadsheet (built in, editorial serif and red rule), Quarterly (a custom corporate theme: navy, blues, teal, sans) and Loud (a custom playful theme: neon on deep purple, rounded type). The chart has five color series so palettes show. The custom themes ship as theme files in `apps/site/src/landing/themes/` and are applied with the real `theme.apply`; copy says a theme is a file you share, since the theme library is per browser today | `BUILT_IN_THEMES` plus two theme files, through mount |
| `publish` | "Check it at phone width, then export" | The life-expectancy dot chart at Phone, Tablet and Desktop widths (`SIZE_PRESETS`), then PNG, SVG and CSV buttons that download real files made at build time (SVG and PNG from `staticSvg` over core's `imageSpec`, PNG drawn by OpenChart's `renderStaticPNG` with the same measured fonts, as the MCP server's picture is; CSV from core's `shippedData`), and the Embed folder shown as its file list with a link to the Publish and embed docs page. The embed folder itself is not downloadable from the site: its assembly lives in `apps/web` (`editor/commands/embed-download.ts`, with the `embedAssets` Vite plugin), and copying it would fork published output. The copy says where an embed lives: the author uploads the folder to their CMS or web server, and fixes a published chart by exporting again and replacing the folder. The "Not yet: hosted publishing" line sits here, beside what it limits | mount; `imageSpec` and `shippedData` from core, run at build time |
| `run` | "Where to run OpenStudio" | Tabs: the hosted editor as a plain link (no copy box); host the static build; local mode and Docker only once Decision 2 publishes them. | Static, from `docs/local-mode.md` and README Deployment |
| `start` | "Make your next chart in OpenStudio" | Its own band on the `panel` surface after `run`, so it reads as the page's close. Left: the heading, one line (free, in the browser, no account) and the "Open the editor" primary with a "Make your first chart" docs link. Right: the editor's empty Data step as a picture of where the button lands (paste or drop a table, search OpenData, start from a sample, showing the revenue sample), linked to `/app/` | Static; the sample is `revenueSpec` drawn through mount |

Each section uses its own sample chart from `packages/core/samples/patterns.ts`, so the page shows the range: the revenue line appears only in the hero and Annotate, the election bars in Data, the energy mix in Refine, OpenData electricity by source in Agents (world, over time) and Themes (seven countries, 2024), and the life-expectancy dots in Publish. The header's "Open the editor" is the outlined button; the hero's is the one ink-filled primary in view (`DESIGN.md`, one primary per screen).

The demos are built from the packages, not an iframed editor, because an iframed editor on the same origin would write into the reader's own chart library; each section ends with a link into the editor at the matching screen. Copy on the canvas was checked against `ce:writer`'s forbidden patterns on 2026-12-03; new copy gets the same pass before it lands.

### Motion: demos that play themselves

Riley wants the page to move, the way the OpenChart site's does: a pointer that clicks controls and types values, and charts that animate in response. The canvas boards stay still; the motion is specified here and built in phase 2.

What the OpenChart site already does, and what this plan reuses: GSAP loaded lazily through a `withMotion` gate that returns nothing under `prefers-reduced-motion` (`src/components/shared/use-motion-tools.ts`); `@steamfield/ui`'s sequencer and `useAgentDemo` for the scripted agent transcript with Play, Pause and Replay (`components/landing/agents/AgentSession.tsx`); a one-time self-demonstration of a draggable callout (`components/landing/edit/callout-demo.ts`); a frame that narrows as its section scrolls past, snapped to 8 px steps so the chart re-lays out in steps (`components/landing/responsive/frame-scroll.ts`); and a scroll-driven house-style scrub (`components/landing/styles/PresetScrub.tsx`). It has no simulated pointer, so that part is new.

Entrances come first, and most of them arrive with the copy in phase 1. The OpenChart site and the other Steamfield sites use `@steamfield/ui/reveal`: an inline `revealGateScript` in `<head>` sets `data-motion-ready` before first paint, `initReveal()` flips `data-revealed` on each `[data-reveal]` container the first time it scrolls in, and `reveal/styles.css` animates every `[data-motion="<role>"]` inside it (`lift-xs` to `lift-xl`, `wipe`, `quiet`, `scale-in-media`, `blur-in-soft`, `slide-in-chip`, and `[data-motion-part]` rows staggered up to six steps). Static HTML is always visible: without JavaScript, under reduced motion or `[data-sf-motion="reduce"]`, nothing starts hidden. `BaseLayout`, `SectionHead`, `FigureFrame`, `PublishedFigure` and the blog's `PostList` already carry these attributes, and phase 1 keeps them. OpenStudio's sections use them the same way:

| Where | Entrance |
| --- | --- |
| Hero | The headline's words lift in one after another (OpenChart's `headline-words.ts`), then the lede, the buttons and the license line as `lift-sm`; the desk enters as `scale-in-media` and its inspector rows as `[data-motion-part]` |
| Every section | The axis rule draws across (`wipe`), the h2 lifts (`lift-md`), the body follows (`lift-sm`), and the demo frame enters as `scale-in-media` |
| Data | The three suggestion cards come in as staggered parts |
| Tables | The rows come in as staggered parts; the bars are OpenChart's |
| Themes | The three theme renders come in as staggered parts, left to right |
| Run | The tabs `slide-in-chip`; the command block `lift-sm` |
| Docs and blog | Unchanged from the OpenChart site: post rows wipe and lift, the docs page body `quiet` |

The axis rule opens every section, as on the OpenChart site; `DESIGN.md` allows `.os-rule-axis` once per page in the editor, so the Site section states that the site uses it once per section. The entrance moves the frame around a chart, never the chart's own marks: inside the frame the chart draws with OpenChart's entrance animation once it mounts, which keeps `DESIGN.md` rule 6. Phase 1's `DESIGN.md` Site section records this and names the roles above as the site's whole motion vocabulary, so a section can't invent a new one. A demo's scripted pointer waits until its section's `data-revealed` is set and the entrance has finished, so the two never run at once.

The site's CSP allows the inline gate by its hash (`'sha256-…'` from `revealGateHash`, which the package exports for this) and nothing else inline; `tests/build.test.ts` checks the meta tag's hash matches the built gate.

The new piece is a pointer player, `src/components/shared/demo-pointer/`, written in the phase 2 scaffold so every lane uses the same one:

- A section's script is data in `src/landing/<id>.ts`: a list of steps, `move(target)`, `click(target)`, `type(target, text)`, `wait(ms)` and `settle()` (wait for the chart's redraw). A target is a role and accessible name inside the island, the same way the tests find elements, so a renamed control breaks the script's test instead of silently missing.
- The player draws an `aria-hidden` arrow cursor and moves it with GSAP. A click calls the control's real handler, so every change goes through `studio-demo.ts`'s `runOperation` and the chart redraws through `mountVisualization`. The chart's own transition comes from OpenChart and the spec's `animation` settings; the site never tweens, overlays or crossfades a chart (`DESIGN.md` rule 6). Typing sets the field one character at a time through the island's state.
- It starts when the island is half in view, pauses when it leaves the viewport or the tab is hidden, and plays once per page view. It never loops.
- The moment the reader presses, clicks or types inside the demo, the script stops where it is and the controls are theirs. Every scripted demo has the same small control as the agents section: Pause while it plays, Replay once it has played.
- On a coarse pointer (`(pointer: coarse)`, phones and tablets) there is no cursor and no autoplay: the demo shows its end state and the Play control runs the beats without a cursor. At 360 px the hero stacks the desk under the text and the inspector under the chart.
- A chart mounts only after its frame's entrance has finished (`data-revealed` set and the transition ended), so OpenChart's own entrance plays where the reader can see it, not while the frame is still at opacity 0.
- Under reduced motion, or before GSAP loads, or if it fails to load, there is no cursor: the island shows the script's end state, which is also what the server renders, so readers without JavaScript see the same thing.
- A script never causes a side effect a reader didn't ask for. During playback, the PNG, SVG and CSV buttons show their pressed state and a "Saved revenue.png" status but download nothing, and editor links are never followed. A real click downloads.
- The player never moves focus and never scrolls the page.

Beats per section, each a few seconds long:

| Id | What plays |
| --- | --- |
| `desk` | The hero's own script, and the longest one on the page (about 14 s), so the first screen shows the editor doing real work: the pointer clicks Grouped column (chart redraws; Undo reads "Change chart type to Grouped column"), clicks Line to go back ("Change chart type to Line"), opens the Refine tab, clicks the Title field, selects the text and types "Amazon now outsells Apple and Meta combined" at a readable pace, presses Enter (the chart's title changes; "Set the title to “Amazon now outsells Apple and Meta combined”"), then clicks Amazon in the Highlight list (the other lines turn gray; "Highlight Amazon"). It ends on the highlighted, retitled chart with the Undo line showing the last step. Every label is the operation's own, checked by running the calls on `revenueSpec`. During playback the downloads in `publish` show their pressed state and download nothing. Chart changes use OpenChart's own transitions on `update`; OpenStudio animates only the pointer, the field text and the inspector. Starts after the hero's entrance, plays once, stops for good on the reader's first press, and has the shared Pause/Replay control. Reduced motion, coarse pointers and no-JS show the end state |
| `data` | The sample CSV lands in the paste box at once, as a paste does, the column types appear ("party is text, seats is a number"), the three suggestions arrive with their reasons, and the pointer picks Bars so the chart draws with OpenChart's entrance |
| `refine` | The pointer clicks the chart's title, the selection outline appears and the Title field opens; it selects the text, types a new title, and the chart updates when the field commits, then clicks size L |
| `annotate` | The longest beat on the page. The pointer clicks Amazon's line and the other companies go grey; it clicks the 2024 point, and a text note appears there with its connector; it types the note; then it drags the note from on top of the line to open space above-left, and the connector follows the whole way, so the reader sees the note stays tied to its value. The drag reuses the OpenChart site's callout demo (`components/landing/edit/callout-demo.ts`): GSAP tweens a plain `{ dx, dy }` and the island redraws the note's offset through OpenChart at each step (the drag preview), nothing tweens the SVG, and the drop commits one `canvas.edit` transaction, the same operation the editor records when an author drags a note, so Undo then reads "Move" and the note's name (`canvasLabel` in `packages/core/src/operations/annotate.ts`). Undo names each earlier step too |
| `tables` | The pointer types "a" into the table's search and the rows filter, then clicks the 2024 header and the rows re-sort |
| `agents` | `AgentDemo` in the chat layout with `controls="full"` (Play/Pause/Replay, one jump button per turn, Next, 1x/2x). The script is five turns: find data (search, query preview, data plan, "Used this data"), suggested charts with one picked, then one change per turn. Tool steps are `tool-call` steps with `body: { kind: "custom" }`, drawn by `renderToolBody` as the editor's change list. The chart beside the chat shows the project for the turn the controller is on, derived from its current step index, not accumulated from `onStepStart` events (the API only promises those for steps a forward seek skips), so a backward jump restores the earlier chart; the chart uses OpenChart's own transition on `update`. Turn 1's import is the reader's own "Use this data" press on the data plan, labelled "Use OpenData data" (`data.importOpenData`, which the assistant cannot call); turns 2 to 5 are assistant tool calls. Projects for each turn are built at build time by running the real operations (`data.importOpenData`, `chartType.choose`, `annotation.add`, `colors.setHighlight`, `text.set` twice) on the stored OpenData rows. Assistant turns are labelled with the editor's prefix, which the phase 2 scaffold moves from `apps/web/src/assistant/assistant-session.ts` (`ASSISTANT_LABEL_PREFIX`) to `packages/core/src/assistant/` so the site composes the same string: "Assistant: Each source as a line" (the candidate's title, which is script copy), "Assistant: Add the range “Pandemic”", "Assistant: Highlight Renewables", "Assistant: Set the title to “…”". Only operations the assistant exposes appear in assistant turns, so no theme change. Reduced motion and no-JS show the last turn through `StaticTranscript` |
| `themes` | No pointer and no scrub: the three renders sit side by side and enter as staggered parts. A scrub of one chart would cost scroll distance and show less than the three together |
| `publish` | Scroll-driven, from `ResizeFrame`: the frame narrows from Desktop through Tablet to Phone width and the chart re-lays out. The moment the reader touches the width toggle, scroll stops driving the width. No pointer beat |
| `run` | No pointer and no typing. The first tab is a plain link to the editor; the host tab's build command is a static code block with a copy button |

Test cases for the player, in the phase 2 scaffold: every step's target resolves in its island; the state after a full play equals the server-rendered state; a real pointer press mid-script stops it and leaves the controls working; under reduced motion no cursor renders and the end state shows at once; an island off-screen does not start; no download and no navigation happen during playback; focus and scroll position are unchanged after a play. Timing is pure (`compileScript(steps) -> timeline`) and unit-tested; the rest are browser tests. For the hero: after a full play the chart is a line chart titled "Amazon now outsells Apple and Meta combined" with only Amazon in color and Undo reads "Undo: Highlight Amazon"; a press during the typing stops it with the field holding what was typed so far and no title change on the chart.

Test cases for the agents demo (lane c): jumping to each turn shows that turn's transcript, chart and Undo label; jumping back to turn 2 after turn 5 restores the line chart with no range, highlight or title (a stale chart fails it); the stored project for each turn equals running the listed operations on the stored rows, with the exact labels above; no assistant turn's tool call is in `WONT_EXPOSE` (turn 1's import is the reader's press and is excluded by name); under reduced motion the last turn renders with no clock running.

## Docs

Areas and sections (proposed; `config.ts` `docsAreas`):

| Area | Sections | First pages |
| --- | --- | --- |
| Guides | Get started, The editor, Working with agents | Introduction; Your first chart; Where your charts are saved (browser storage, Back up all, moving hosts); Data; Public data; Visualize; Annotate; Tables; Publish and embed; Themes; The assistant; `agents.md` |
| Running OpenStudio | Local mode, Self-hosting | `local-mode.md`; Docker; Hosting the static build |
| Reference | Chart types, Operations, Project format | Chart types (links to OpenChart's catalog); the operation list (generated from the registry, as MCP's `list_operations` reads it); `.studio.json` format |

Docs layout: two columns, the left nav and the article. No right rail: the current page's h2s are listed under its own link in the left nav, with a scroll-spy mark (`aria-current="location"`), as `decks/site` does (`src/layouts/DocsLayout.astro`, `src/components/docs/PageOutline.astro`, `spyToc` in `src/scripts/site.ts`). The mobile docs menu shows the same nested list. Test case: on a docs page with h2s, the left nav lists them under the current page only, in order, and scrolling to a heading marks its link.

Guide pages are written from `README.md`, `docs/authoring.md` and the product plans, checked against the editor, with screenshots taken from the running editor at build time only if phase 3's review asks for them.

## Contracts (scaffold commit)

Phase 1 is the copy itself, done inline, so its "scaffold" is the pruned site. Layout after phase 1:

    apps/site/
      astro.config.mjs        integrations, Markdown pipeline, site URL; wiring only
      src/config.ts           product name, URL, editor URL, nav, footer, islands, docsAreas, blogTags
      src/landing/copy.ts     LANDING_SECTION_IDS, headline, lede and every section heading
      src/landing/<id>.ts     one section's data (sample CSV, scripted session, theme list)
      src/components/landing/<id>/   one directory per section: the .astro section and its island
      src/components/shared/  FigureFrame, StillNote, CopyText, SectionHead (kept from OpenChart), demo-pointer/ (phase 2)
      src/lib/studio-demo.ts  the only landing module that imports @openstudio/*: builds the sample project, runs an operation, returns the next project and its undo label
      src/lib/{docs,blog,collection,repo-docs,repo-markdown,search-index,og,analytics,consent,stars}.ts   kept from OpenChart, OpenChart names removed
      src/layouts/            BaseLayout, DocsLayout, BlogLayout, SiteHeader, SiteFooter, BrandMark
      src/pages/              index, docs, blog, llms files, og cards, robots, 404
      src/content/docs/       site-only docs pages
      src/content/blog/       posts
      tests/build.test.ts     build acceptance over dist/
      e2e/                    Playwright specs over the built site

`src/lib/studio-demo.ts`'s interface is fixed here and written in the phase 2 scaffold, before any lane starts: `sampleProject(id)`; `runOperation(project, call) -> { ok: true, project, label } | { ok: false, message }`, which calls `applyOperation` with a fixed `OperationContext` (`now` from the page clock, `newId` from a counter seeded per island, so `annotation.add` gets stable ids) and passes a refusal's message through unchanged; `specFor(project, { width })`, which is core's `imageSpec` on `project.spec` (the theme already lives in `spec.theme`, where `theme.apply` writes it); and `staticSvg(project, options)` for build time. Export helpers for `publish` are build-time only and live in `src/lib/studio-export.ts`, so the demo seam doesn't also become the export module. A boundary test in `apps/site/src/site-boundary.test.ts` fails on any `@openstudio/*` import outside `src/lib/studio-*.ts` and `src/pages/docs/reference/` (the generated operation list is the second allowed reader), since `workspace-boundary.test.ts` doesn't scan `apps/site`.

`src/lib/studio-demo.ts` is the seam between the site and the editor's packages: islands call it, it calls `@openstudio/core`'s public operations and `@openstudio/mount`, and nothing else in the site imports `@openstudio/*`. That keeps the site off the editor's internals (`apps/web` is never imported) and lets the workspace boundary tests stay as they are.

## Phases

### Phase 1: the pruned site, building and deployable locally (MVP)

Demo: `bun run --cwd apps/site dev`, then open `/` (hero with both buttons, the `run` section, header, footer, theme toggle), `/docs/` (Local mode and Working with an agent rendered from `docs/`), `/blog/` (one placeholder post), Cmd+K search, `/llms.txt`, `/blog/rss.xml`.

Test cases:

- Build fails with `UnknownSectionError` naming the file when a docs page declares a section not in `docsAreas`.
- `docs/local-mode.md` and `docs/agents.md` build as pages once given `section` frontmatter; `docs/architecture.md` and `docs/testing.md` do not appear in `dist/`, the sitemap, search or `llms.txt`.
- A relative link from `docs/agents.md` to `mcp-architecture.md` (not published) is rewritten to the file on GitHub under `steamfield/openstudio`; a link to `local-mode.md` goes to its docs page.
- Every built page's visible text names OpenStudio, and no page's text says "OpenChart" outside links to the OpenChart site, the "Built on OpenChart" line and the chart-types reference page (scoped to page text, not bundled JS or the mark).
- `docs/agents.md`'s link to `../apps/api/docs/mcp.md` (outside `docs/`) is rewritten to that file on GitHub.
- A production build with no `PUBLIC_POSTHOG_KEY` fails, naming the variable; a preview build without it passes with analytics off.
- At 360px wide, `/`, a docs page and a post have no horizontal overflow, and the hero's buttons are at least 44px tall (Playwright, since it is layout at a viewport).
- The site boundary test fails on an `@openstudio/*` import outside `src/lib/studio-*.ts` and the reference route.
- The header links Docs, Blog and GitHub, and the primary button goes to the editor URL from `config.ts`.
- `/llms.txt` lists every docs page's Markdown URL; `/docs/<id>.md` serves each one.
- The blog index lists the post; its RSS item has an absolute URL on the site's host.
- With `PUBLIC_POSTHOG_KEY` unset the built pages load no PostHog script; with it set, events carry `site: "openstudio"`.
- Only components named in `site.islands` hydrate, and only on `/`.
- An unknown path builds to the site's `404.html` (served under `wrangler dev` in phase 4, which owns the Worker config).
- No page logs a CSP violation: `/`, a docs page with search open and run, and a post (Playwright, against the built site served with its `_headers`).
- axe finds no violations on `/`, a docs page and a post, in both themes.
- With JavaScript off, and separately under `prefers-reduced-motion: reduce`, every section's heading, body and figure is visible at load (no element left at opacity 0); with motion allowed, a section below the fold starts hidden and is visible once scrolled into view.
- The site CSP's script hash matches `revealGateHash`, and the built `<head>` carries the gate script.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | L | apps/site/, package.json, bun.lock, vitest.config.ts, tsconfig.json, biome.json, DESIGN.md, docs/local-mode.md, docs/agents.md, .github/workflows/ | openchart/site, DESIGN.md, brand/README.md | apps/site/tests/build.test.ts, apps/site/e2e/ | opus | pending | | phase 1 test cases pass and the gate is green |

Lane 1/a runs inline in the landing worktree (one unit of mechanical work across interlocked files; splitting it would make every lane need every file). It is L, so it runs in this order with a commit after each: (1) spikes: `astro check` on TS6 without the hoisted linker, Biome over `.astro` files, and a Workers Builds dry run (`wrangler deploy --dry-run` with assets and a build-time variable); (2) copy and prune; (3) rebrand and `DESIGN.md` Site section; (4) tests and CI.

#### Lane a brief

- Goal: copy `openchart/site` to `apps/site`, delete what doesn't apply, rebrand it as OpenStudio, and get it building, tested and checked inside the workspace.
- Interface: `site` in `src/config.ts` gains `editorUrl` (`/app/`, Decision 1) and keeps the OpenChart shape otherwise. `docsAreas` and `blogTags` are replaced with OpenStudio's.
- Behavior: delete `src/pages/examples/`, `src/pages/tiles/`, `src/pages/fixtures/`, `src/components/gallery/`, `src/components/demo/` (unless a docs page needs `<Demo>`), `src/demos/`, `src/content/docs/*` (OpenChart catalog), `src/content/blog/*`, `src/lib/gallery*.ts`, `src/lib/demo/` (kept only if `<Demo>` is kept), every landing section directory except the shared parts listed in Contracts, and the Ladle link map in `repo-link-targets.ts`. Replace `public/brand/` and favicons from the repository's `brand/`. Keep the search, docs, blog, og, llms, analytics, consent and star code with OpenChart names changed. The repository for GitHub links is `steamfield/openstudio`.
- Entry points: `astro.config.mjs` (the `@datasets` alias goes), `src/config.ts`, `BaseLayout` (title, OG, analytics `site` value), `SiteHeader`/`SiteFooter`, `src/lib/og.ts` (card text and mark), `src/pages/llms*.ts`, `src/lib/repo-link-targets.ts`, `tests/build.test.ts` and `tests/deploy.test.mjs` (both reference OpenChart pages that go away), the root `vitest.config.ts` (a `site` project) and root `tsconfig.json` (exclude `apps/site`).
- Invalid inputs: a repository doc without `section` stays unpublished; a docs page with an unknown section, a duplicate page id or an unresolvable link fails the build naming the file; a post with an unknown tag fails the blog schema naming the valid ones.
- Mutations the tests must catch: a contributor doc (`docs/testing.md`) published by accident; a leftover OpenChart page or link (an `/examples/` link in the footer); an island hydrating outside `/`; analytics loading without a key.
- Decisions already made: the Assumptions above.
- Out of scope: the landing sections other than the hero shell and `run` (phase 2), new docs pages beyond an Introduction stub (phase 3), the deploy (phase 4).
- Done when: the phase 1 test cases pass, `bun run --cwd apps/site build` and `e2e` pass, and the editor's gate (`bun run lint && bun run typecheck && bun run test`) is still green.

### Phase 2: the landing sections

Demo: `/` shows the hero desk and all eight sections working, with static fallbacks when JavaScript is off.
Depends on: phase 1

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/site/src/components/landing/desk/, apps/site/src/components/landing/data/, apps/site/src/landing/desk.ts, apps/site/src/landing/data.ts | contracts, src/lib/studio-demo.ts | apps/site/src/components/landing/desk/desk.browser.test.tsx, apps/site/src/components/landing/data/data.browser.test.tsx | opus | pending | | desk and data tests pass |
| b | M | apps/site/src/components/landing/refine/, apps/site/src/components/landing/annotate/, apps/site/src/components/landing/tables/, apps/site/src/landing/refine.ts, apps/site/src/landing/annotate.ts, apps/site/src/landing/tables.ts | contracts, src/lib/studio-demo.ts | apps/site/src/components/landing/refine/refine.browser.test.tsx, apps/site/src/components/landing/annotate/annotate.browser.test.tsx, apps/site/src/components/landing/tables/tables.browser.test.tsx | opus | pending | | refine, annotate and tables tests pass |
| c | M | apps/site/src/components/landing/agents/, apps/site/src/landing/agents.ts | contracts, @steamfield/ui docs/API.md (agent-demo), packages/core/src/assistant/tools.ts | apps/site/src/components/landing/agents/agents.browser.test.tsx | opus | pending | | agents tests pass |
| d | M | apps/site/src/components/landing/themes/, apps/site/src/components/landing/publish/, apps/site/src/landing/themes.ts, apps/site/src/landing/publish.ts, apps/site/src/lib/studio-export.ts | contracts, openchart/site responsive and publish sections | apps/site/src/components/landing/themes/themes.browser.test.tsx, apps/site/src/components/landing/publish/publish.browser.test.tsx | opus | pending | | themes and publish tests pass |

(Scaffold: `ASSISTANT_LABEL_PREFIX` moved to `packages/core/src/assistant/` with apps/web importing it from there, `src/lib/studio-demo.ts` implemented, `copy.ts` with every heading, `index.astro` wiring every section, `site.islands` updated, the pointer player in `src/components/shared/demo-pointer/` with its test cases (see "Motion"), and the section tests. Each lane writes its sections' scripts and beats from the Motion table, and its tests include "the script's targets resolve" and "the end state equals the server render" for each section. Lanes pair sections that share one demo mechanism: theme redraw and width redraw both go through `specFor`. Full briefs are written during phase 1.)

Before phase 2 tags (Riley, 2026-12-03): once the page is built and every demo plays, dispatch `ce:devils-advocate` on the running page for a product and design review. It reads `ce:writer`'s forbidden patterns and checks every line of copy for AI slop, and it judges the page's UX in a real browser: layout, what information each section shows and whether it earns its place, how the demos animate and hand control to the reader, reduced motion, and the no-JavaScript render. Findings are triaged like a boundary review and fixed in `phase 2: product review fixes` before the tag.

### Phase 3: docs pages and the launch post

Demo: every page in the Docs table above renders, searches and exports to Markdown; the launch post is on `/blog/`.
Depends on: phase 1

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/site/src/content/docs/get-started/, apps/site/src/content/docs/editor/ | README.md, docs/authoring.md | apps/site/tests/docs-pages.ts | opus | pending | | every Guides page builds, links resolve |
| b | M | apps/site/src/content/docs/self-hosting/, apps/site/src/content/docs/chart-types/, apps/site/src/content/docs/operations/, apps/site/src/content/docs/project-format/, apps/site/src/components/docs/OperationList.astro, apps/site/src/components/docs/ChartTypeList.astro, apps/site/src/components/docs/ReferenceText.astro, apps/site/src/lib/studio-operations.ts, apps/site/src/lib/studio-chart-types.ts | docs/local-mode.md, packages/core/src/operations/ | apps/site/tests/docs-reference.test.ts | opus | pending | | Running and Reference pages build; the operation list matches the registry |
| c | S | apps/site/src/content/blog/ | plans/README.md | apps/site/src/content/blog-schema.test.ts | opus | pending | | the launch post passes the blog schema and Riley has read it |

### Phase 4: the editor moves to `/app/`, deploy, and the editor's link to the site

Demo: `wrangler dev` over the assembled directory serves the landing page at `/` and the editor at `/app/` with production headers; `/#/chart/<id>` lands on `/app/#/chart/<id>`; a chart saved before the move still opens; the editor's library shows an "About OpenStudio" link to `/`.
Depends on: phase 1, phase 2

Phase 4 edits the site's `_headers` and `BaseLayout`, which phase 2 also touches, so it waits for phase 2.

Scaffold (inline, before the lanes): the root `package.json` script `build:deploy` (builds the editor with base `/app/` and `VITE_STUDIO_SITE_URL=/`, builds the site, runs `scripts/assemble-deploy.ts`); the legacy-hash forwarder wired inline into `BaseLayout`'s `<head>` on `/` only; `wrangler.jsonc` with `assets.directory` on the assembled folder and `not_found_handling: "404-page"`.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | scripts/assemble-deploy.ts, scripts/assemble-deploy.test.ts, apps/site/public/_headers, apps/site/public/_redirects, apps/site/src/scripts/legacy-hash.ts, apps/web/public/_headers, apps/site/e2e/routes.spec.ts, README.md, AGENTS.md, docs/local-mode.md | apps/web/vite.config.ts, apps/web/src/opendata/connect.ts, README.md Deployment | scripts/assemble-deploy.test.ts, apps/site/e2e/routes.spec.ts | opus | pending | | `apps/site/public/_headers` gives `/app/*` `! X-Frame-Options` then `X-Frame-Options: SAMEORIGIN`, since the site's `/*` block sets `DENY` and also matches `/app/*`; under `wrangler dev` on the assembled directory: `/`, `/docs/`, `/blog/` and `/app/` answer with their own CSP; `/app/*` carries noindex; `/#/chart/x` and `/#/new/find?q=y` land on their `/app/` forms; both old callback paths 301 to their `/app/` paths with `?code=…&state=…` intact; an unknown path is a real 404; a chart written to IndexedDB at `/` opens at `/app/#/chart/<id>` |
| b | S | apps/web/src/library/ | DESIGN.md | apps/web/src/library/about-link.browser.test.tsx | sonnet | pending | | the library's "About OpenStudio" link points at `VITE_STUDIO_SITE_URL` when the build sets it (only `build:deploy` does), is absent otherwise (local mode and self-hosted static builds, where `/` is the editor), and the editor's full gate is green |

Pending user actions after merge (only Riley can do these): change the existing Worker's Workers Builds command to `bun run build:deploy` and add `PUBLIC_POSTHOG_KEY` as a build variable; add `https://studio.steamfield.io/app/opendata-callback.html` to the OpenData app's allowed callbacks before the deploy; add the site to the Steamfield product registry and privacy page; verify the domain in Search Console.

## Log

- 2026-12-03: plan drafted from the request and the OpenChart site; routing options checked against `wrangler.jsonc`, `apps/web/src/assistant/keys/vault.ts` and RFC 19.
- 2026-12-03: devil's-advocate critique (product and design first), 10 findings, each checked against the code; all held and are folded in:
  1. Self-hosting and shared-house-style claims outran what ships (RFC 12, 13, 15 are product plans only; themes are per browser; local mode is single-user on 127.0.0.1). Copy narrowed, a "Not yet" line added. The npm package and ghcr image don't resolve publicly (checked: npm not found, ghcr 401), which became Decision 2.
  2. Invented labels: agent steps are labelled "… (Claude Code)" (`docs/agents.md:64`), not "Claude: …"; the hero now uses the theme operation's real label. The in-browser assistant is now in the `agents` section; "AI-first" dropped from the lede.
  3. Tables, public-data search and annotations were shipped but missing: added as sections (`tables`, `annotate`, the `data` tab). The editor can't be iframed (`X-Frame-Options: SAMEORIGIN`), so each section deep-links into the editor. Docs gained "Where your charts are saved", Public data, Annotate and Tables.
  4. No design rulebook covered the site: the Assumptions now bind it to `DESIGN.md`'s rules, add a Site section to `DESIGN.md`, and generate tokens from `tokens.css`.
  5. Decision 1 costs completed (near-identical hosts, SEO and canonical, the PostHog cookie on `.steamfield.io`); the vault guard is `*.github.io`-only, noted under C.
  6. The OpenChart site is a Pages project, not a Worker: build-time `PUBLIC_POSTHOG_KEY` must be a Workers Builds build variable, with a failing test for a keyless production build.
  7. `astro check` on TS6 would type-check package sources and may need the hoisted linker: spiked first in phase 1, with a fallback.
  8. The `studio-demo.ts` seam is now specified in the scaffold and enforced by a site boundary test; charts draw through mount or the static renderer only, and openchart-react is dropped.
  9. Test-case gaps filled (gate order, page-text scoping, the `../apps/api` link, a 360px overflow case, the editor link's browser test).
  10. Lane 1/a resized to L and ordered spikes-first; phase 2 lanes regrouped by shared mechanism with tests and done-when filled; phase 4 now depends on phase 1 only.
- 2026-12-03: Riley: the editor is served from `/` today and must move to its own route. Decision 1 rewritten to the site at `/` and the editor at `/app/` on the same origin (keeps saved charts), with a host-wide `script-src 'self'`, bundled PostHog without external loading, the legacy hash forwarder, callback 301s and one assembled deploy directory. The separate-host option A is dropped; `app.studio.steamfield.io` stays as the alternative. Phase 4 lanes a and b rewritten to match.
- 2026-12-03: Riley asked for animated demos with a simulated pointer that clicks, types and makes charts animate, as on the OpenChart site; not in the mocks. Added the Motion section (shared pointer player in the phase 2 scaffold, beats per section, reduced-motion and no-side-effect rules, test cases), reusing the OpenChart site's GSAP gate, sequencer, scroll-driven resize frame and style scrub. Landing table headings updated to the deslopped canvas copy.
- 2026-12-03: Riley asked for a devil's-advocate product and design review of the landing page when it's ready (copy slop, layout, information, animation, interaction). Added as a gate before phase 2 tags; a first pass ran on the design canvas and the Motion spec before sign-off.
- 2026-12-03: Riley pointed at the framer-motion-style entrances on the other Steamfield sites and `@steamfield/ui`'s reveal suite. Added the Entrances part of Motion (roles per section, chart-frame rule, pointer waits for the entrance, CSP hash for the inline gate) and two phase 1 test cases.
- 2026-12-03: devil's-advocate product and design review of the canvas and Motion spec. Applied: a different sample chart per section (revenue only in hero and Annotate); the hero demo is now chart type, not themes, with Undo starting empty instead of showing a step nobody took; free and open source in the lede; publish says where the embed lives and how a fix reaches it, with Not yet: hosted publishing beside it; Tablet width added; scripted-session caption corrected; jargon and vague lines rewritten; outlined header button so one primary is in view; a closing Open the editor; board trimmed. Motion: no row-by-row typing, no theme scrub, no PNG beat, scroll stops driving publish width once touched, one Pause/Replay control everywhere, no cursor or autoplay on coarse pointers, chart mounts after its frame's entrance. Site section waives the axis rule's once-per-page limit. Kept: the left/right alternation (the OpenChart rhythm Riley asked for) and the agents section's two panes.
- 2026-12-03: Riley (canvas comment): the Annotate section should show the pointer clicking and positioning the annotation. Its beat now ends with a drag of the note, on the OpenChart callout-demo pattern.
- 2026-12-03: agents section redone per Riley's canvas comment. Two panes replaced by one assistant chat beside a live chart, five turns from a question to a finished chart, built on `@steamfield/ui`'s `AgentDemo` with turn jumps. Data is real (OpenData `eia/electricity-generation`, World, 2015–2024) and every chart and Undo label in the mock came from running the real operations. Theme dropped from the script because the assistant does not expose `theme.apply`; highlight is the style change instead.
- 2026-12-03: themes section per Riley's canvas comment: three distinct styles (editorial Broadsheet, a corporate custom theme, a playful neon custom theme) on a five-series stacked bar, so the difference reads at a glance. The population chart's bars had a fixed fill, which is why the themes looked alike.
- 2026-12-03: docs right rail dropped per Riley; page headings nest under the current page in the left nav, following decks/site.
- 2026-12-03: closing call to action moved out of `run` into its own `start` band with a picture of the editor's empty Data step, per Riley ("this is what upsells the user to try the actual app").
- 2026-12-03: hero beat extended per Riley: chart type there and back, a typed title edit, then a highlight, all real operations, about 14 s. The canvas stays static; the motion lives here.
- 2026-12-03: Riley signed off the design artifact and asked to build. Plan rows checked against the final canvas (headings, samples, hero desk, run tabs, start band, docs layout); stale lines fixed: the "Not yet" line lives only in `publish`, the hero desk lists Refine and Highlight, Agents and Themes use the OpenData electricity rows, and the run tab no longer types a command.
- 2026-12-03: second devil's-advocate plan critique (8 findings), each checked against the code; all held and are folded in: (1) the embed folder's assembly lives in `apps/web/src/editor/commands/embed-download.ts`, so `publish` downloads PNG, SVG and CSV made at build time from core's `imageSpec` and `shippedData` and shows the embed folder as a file list linking to the docs; (2) the site CSP hashes every inline script through Astro's CSP support, allows `'wasm-unsafe-eval'` for Pagefind, moves the legacy forwarder inline, and gains a no-violations Playwright check; (3) the agents demo's turn 1 is the reader's import, `ASSISTANT_LABEL_PREFIX` moves to core, the chart follows the controller's step index so backward jumps work, lane c goes to opus; (4) `runOperation` takes an `OperationContext` and returns refusals, islands show a refusal's message, `specFor` is `imageSpec` (the theme is in `spec.theme`); (5) the site's `.ts` is checked by the workspace `tsc` and `astro check` covers `.astro` only; (6) phase 4 depends on phase 2 and gets an inline scaffold for `build:deploy`, the forwarder and `wrangler.jsonc`; (7) phase 4 runs the editor's full gate; (8) callback redirects keep their query, the About link is driven by `VITE_STUDIO_SITE_URL`, its name is consistent, and the iframe rationale is corrected.
- 2026-12-03: phase 1 build findings. Astro's CSP doesn't hash `is:inline` scripts, so the theme script became a string hashed with the reveal gate in `src/scripts/inline/hashes.ts`. Shiki colors code with style attributes, which a hashed `style-src` blocks; the CSP allows `'unsafe-inline'` for style attributes only (`style-src-attr`). With CDN loading off, posthog-js sent no web vitals: the bundle now imports `posthog-js/dist/web-vitals` and turns attribution off (attribution is a second script). Tokens are pinned to `apps/web/src/styles/tokens.css` by `tokens.test.ts` instead of generated, which keeps one source with less build machinery. Biome runs from the root and skips `.astro` files, as the OpenChart site's did.
- 2026-12-03: phase 1 boundary review (opus), 5 findings, all held and fixed in `phase 1: boundary fixes`: the seam now admits only `@openstudio/core` and `@openstudio/mount` and the boundary test pins the runtime dependencies (six unused OpenChart-era packages dropped); a `site-browser` Vitest project (Chromium) for phase 2's island tests, whose Tests columns now name `*.browser.test.tsx`; one `UnknownSectionError` naming the file for an unknown section from either collection; plan text matched to the meta-tag CSP, phase 4 lane a told to reset `X-Frame-Options` on `/app/*`, and the `studio-demo.ts` interface moved to the phase 2 scaffold; the footer and run tab read `site.editorUrl`.
- 2026-12-03: phase 1 lane review (opus), 27 findings, all held; fixed: the search's active option lost its left accent rule; every inline `<style>` and script is hashed and the build test checks styles too (the `@layer` order stays inline because the built CSS drops it from global.css); `.env` values reach the CSP and production guard through `loadEnv`; Markdown exports and `llms-full.txt` carry absolute links; consent buttons share one outlined style; social cards draw the OpenStudio mark; `astro check` covers `.astro` only (34 files); the analytics spec asserts no CDN script and no CSP violation on a keyed build; a missing blog lead image fails the build; the host command clones first; OpenChart leftovers removed; the theme key is `openstudio.site.theme`; e2e queries by role; layout cases run in the mobile project and axe in desktop; `line-control`, `warning` and `danger` tokens pinned to the editor's; callouts use hairlines; 44px header controls on coarse pointers; DESIGN.md Site rows for links, the no-JS docs `<details>` menu and the search selection.
