# Blog: ten search-led articles

Status: eight posts published 2026-12-07 with backdated weekly dates (2026-09-28 to 2026-11-30); posts 2 and 4 held as `draft: true`. See "Log" at the end.

Ten posts for `apps/site/src/content/blog/`, each aimed at a query people already type, each useful to someone who never opens the editor. The test for every post: a graphics reporter who will never use OpenStudio should still leave with something they can apply to their next chart. The product shows up where it is the honest answer, and its limits are stated in the section where they bite.

## Evidence and its limits

Search demand comes from Google autocomplete, ranking pages and the HN Algolia API, gathered on 2026-12-07. There are no search volumes and no Reddit or NICAR-L evidence. Each query below is tagged with where it came from: (ac) seen in Google autocomplete, (rank) inferred from what ranks, (guess) our own phrasing with no evidence yet. Treat the ranking of posts as judgment.

studio.steamfield.io launched this month and has almost no authority. Datawrapper Academy holds most "how to make X" slots, Flourish holds a few, data.europa.eu ranks across chart-design topics, and SaaS listicles hold "alternatives" and "AI chart". We won't outrank the Academy with a better static how-to. Each post below names the current top result and the one thing this page has that it lacks; if that line can't be delivered, the post is cut.

## Shared rules for every post

Voice. The sample is `introducing-openstudio.md`: first person where the author has a view, plain sentences, prices and limits with dates, no hype. Load `ce:writer` (Educator persona for every post, including the comparisons; Marketer only for post 1's "try it" section), `ce:structuring-articles` and `ai-slop-writing` before drafting. After drafting, a fresh reviewer agent runs the structural pass from `ai-slop-writing`. The forbidden list applies: no em dashes, no "not X but Y", no triple-example default, no recap closers, no opener that acknowledges the topic exists.

Openers vary. Each post opens on a concrete chart, number or decision, and no two adjacent posts open the same way. The planned lede is below; if it doesn't hold up once drafted, the fix is a better fact.

Endings. No post closes on the product. `BlogCta` already ends every post with "Open the editor", so the last paragraph ends on the reader's chart.

Product limits. Fold each limit into the section where the reader would hit it. No standalone "what OpenStudio doesn't do" section, and no generic "when not to use it" section unless the chart type really has a misuse worth its own heading (post 6 does).

Data. Every demo uses a real public dataset with a source line, chosen and verified at drafting time. Datasets named below are candidates. No invented numbers.

Prices. Competitor prices and plan limits carry the date checked and a link to the pricing page, and posts 1 and 2 are re-checked every three months with the `updated` field bumped.

Length. Long enough to answer the query completely, usually 1,200 to 2,000 words; posts 1 and 2 can run longer for their tables.

Frontmatter. `BaseLayout` renders `<title>` as "`title` | OpenStudio", 13 more characters, and Google cuts at about 600 px. Keep the post title near 50 characters with the query first. `description` 160 or fewer. `related` one to four docs page ids. Tags come from `blogTags` in `src/config.ts` (releases, newsrooms, agents, self-hosting); add one, `chart-design`, for posts 5 to 10.

Structured data. `BlogLayout` already emits BlogPosting and BreadcrumbList JSON-LD and an OG image per post. Add nothing else: HowTo rich results are retired and FAQ results are restricted, so no FAQ sections written for rich results.

Linking. Links run toward the commercial posts. Each how-to gets one in-context link to post 1 or 2, where the question of which tool to use actually comes up. Posts 1 and 2 link only to the how-tos that bear on picking a tool (3, 7, 9), and each link is added when that post ships, because the build test fails on links to posts that aren't built. Every post links to the docs page for the feature it uses.

## Demo infrastructure (its own lane, before post 3)

Blog posts can't hydrate islands today, and the work is bigger than a component.

1. Registry and build test. Add a `blog` kind to `src/demo/registry.ts`. In `apps/site/tests/build.test.ts`, change the "hydrates every landing demo on the landing page" filter, which currently treats every non-walkthrough as a landing demo, and add a blog version of the check that a page hydrates exactly the islands its MDX names (today it reads MDX only from `src/content/docs`).
2. Stylesheet. Load `@opendata-ai/openchart-vanilla/styles.css` only on posts that draw a chart, not in every `BlogLayout` render.
3. `LiveChart` island. A spec or sample project in, drawn with `useLiveChart`; an optional segmented control that switches type through the real `chartType.choose` operation; an optional width handle; a `staticSpecSvg` still as the no-JS view. Written under `.claude/rules/testing.md`.
4. Reused islands. Landing islands take no data props except PublishFrame, rely on their Astro wrappers for stills, and lay out by viewport queries rather than the 64rem blog column. Each reused one is checked by eye in the blog column at 1280 px before a post depends on it.

Decide per post whether a static figure does the job. A live demo earns its build cost only where the reader learns by changing something.

## Measurement

Verify studio.steamfield.io in Google Search Console before post 1 ships. Publish one post a week in the order below. At 8 and 12 weeks after each post, check impressions and average position for its target query. A post with under 100 impressions at 12 weeks gets its title and lede rewritten toward the query it is actually showing for; if it's still under after another 8 weeks, swap in a reserve.

## Before drafting any post

Search the target query once and read page one. If the results serve a different intent than the outline assumes (school math for "dot plot", classroom annotation for "annotate a graph", tool pages for "maker"), switch to the fallback query listed with that post before writing.

## The ten posts

### 1. An open-source alternative to Datawrapper and Flourish

- Slug: `open-source-datawrapper-alternative`
- Title: "Open-source Datawrapper alternative you can self-host" (53)
- Target: datawrapper open source alternative (ac). Secondary: datawrapper self hosted (ac), free datawrapper alternative (rank), flourish open source alternative (ac), flourish free alternative (ac).
- Intent: commercial. Reader: a graphics editor or newsroom developer who is paying for Datawrapper or Flourish, or can't put charts on the desk's own servers.
- Top result now and what it lacks: AlternativeTo's Datawrapper page, a user-voted list with no detail on self-hosting the editor vs. its output. This page has a checked table of real no-code editors on exactly that question.
- Structure: inverted pyramid, answer in the first paragraph.
- Lede: OpenStudio is a free, Apache-2.0 chart editor you can serve from your own domain as a static build, and its embeds need no server behind them. Each person's charts live in their own browser, with no shared library, accounts, maps or hosted publishing yet.
- Sections: what self-hosting means for each tool, the editor vs. its output (Datawrapper's self-hosted output is Enterprise-only; custom themes are $499 a month; both dated and linked). A table of real no-code editors: RAWGraphs (Apache-2.0, self-hostable, strong static SVG, no embeds, themes or tables), Quartz's Chartbuilder (archived, the old newsroom answer), Charticulator, Datawrapper, Flourish, Infogram or everviz, OpenStudio; columns for no-code editor, self-host editor, self-host output, embeds, shared library, license. Code libraries (Chart.js, ECharts, Vega-Lite) get one sentence: they're what you use when a developer builds each chart. What moving a desk over involves: themes, existing embeds, chart types you'd lose (maps, parliament charts, races) and losing shared folders. How to try it: the hosted editor, then the static build. Docker is mentioned only as a single-machine trial built from source, since no image is published.
- Demo: PublishFrame with a real chart, so the reader resizes the embed they'd host.
- Related: choose-how-to-run/compare, self-hosting/static-build, share/embed-on-your-site, get-started/what-openstudio-is. Tags: self-hosting, newsrooms.
- Risk: reads as an ad if the table is thin. The RAWGraphs row has to be fair, including where it beats OpenStudio.

### 2. Datawrapper vs. Flourish

- Slug: `datawrapper-vs-flourish`
- Title: "Datawrapper vs. Flourish for a small newsroom" (45)
- Target: datawrapper vs flourish (ac). Secondary: flourish vs datawrapper (ac), datawrapper free plan (rank), flourish free plan (rank).
- Intent: commercial. Reader: a one- or two-person desk picking between the two on a budget.
- Top result now and what it lacks: thin comparison pages (wmtips) built from feature lists. This page builds the same real dataset in both free plans and shows the actual exports and embeds side by side, with dates.
- Structure: inverted pyramid, table-led, written as a reporter's comparison. Verdict in the first paragraph: which fits which desk.
- Lede: the same chart made in both free plans on the same day, and what each let me download (Datawrapper: PNG; Flourish: no HTML download).
- Sections: the side-by-side build (real exports or screenshots of the published embeds, attributed and dated); a table checked on a stated date (free plan exports, embeds, branding cost, maps, live data, self-hosting, license); where Datawrapper is the better pick (maps, live-updating tables, the Academy, its WordPress oEmbed plugin); where Flourish is (animated stories, bar chart races, parliament charts); switching later without losing work. OpenStudio gets one short section after both, as the third option for desks that need SVG or self-hosted embeds on no budget.
- Demo: none live. The comparison images carry it.
- Related: get-started/what-openstudio-is, share/export-an-image, share/embed-on-your-site. Tags: newsrooms.
- Risk: Datawrapper's FAQ and pricing page disagree on what Pro includes today. Quote the pricing page, link both, date it.

### 3. Embed a responsive chart on your own site

- Slug: `embed-responsive-chart-on-your-site`
- Title: "How to embed a responsive chart on your site" (44)
- Target: responsive iframe chart (rank). Secondary: embed interactive chart wordpress (rank), responsive iframe (ac), self-hosted chart embed (guess).
- Intent: informational. Reader: a web producer with a chart from any tool and a CMS, whose embed crops on phones.
- Top result now and what it lacks: Datawrapper's responsive-iframe docs, which assume Datawrapper hosts the chart. This page explains the mechanism for any tool and what changes when you host the files yourself.
- Structure: Educator tutorial; the quick answer first.
- Lede: a fixed-height iframe that crops at 375 px and leaves a gap at 1,280 px, and the cause: an iframe can't size itself to its content, so the page has to be told the height.
- Sections: the two patterns. (a) A fixed-height iframe: works in any CMS, wrong at other widths. (b) An iframe plus a small host script that listens for height messages from the frame: right at every width, needs a CMS that allows one script tag. Working code for (b) in general terms. OpenStudio's own codes map onto these: Responsive is (b) via its loader and `openstudio:height` messages; Iframe is (a), measured once. CMSes that strip scripts and what to do there. Hosting the files yourself: what's in the folder and caching headers. Correcting a published chart: with OpenStudio today you replace the folder. A test at three widths.
- Demo: PublishFrame for the responsive case; a static figure of the cropped fixed-height iframe beside it. The procedure stays in the docs page; this post links to it instead of repeating its steps.
- Related: share/embed-on-your-site, self-hosting/static-build, share/export-an-image. Tags: self-hosting.

### 4. Make charts with Claude Code over MCP

- Slug: `make-charts-with-claude-code-mcp`
- Title: "Make charts with Claude Code and MCP, then edit them" (51)
- Target: mcp server chart (ac). Secondary: claude code charts (guess), csv to chart ai (ac), make graphs with claude (ac, second section only).
- Intent: informational. Reader: someone who already runs Claude Code, Codex or Cursor and has had an agent produce a PNG or matplotlib they couldn't finish.
- Top result now and what it lacks: AntV's mcp-server-chart directory listing, which returns a rendered image. This page shows an agent editing a chart file that a person can then open, adjust and undo.
- Structure: WSJ formula on one dataset, one agent session, one hand edit.
- Lede: the agent's chart is right except the axis label, and the only way to fix it is another prompt.
- Nut graf: every change the agent makes lands as a named Undo step in your open editor, and its next change reads your edits first, so the agent can draft and you can finish.
- Sections: MCP in two sentences; the three ways people make charts with AI (generated image, generated code, edits to a chart file) and what fixing each is like; setting up local mode and connecting Claude Code, linking the docs for commands and stating the limit (runs from a clone, no packaged build); a worked session with its real prompts, the Undo labels it produced (named for the client), and the `check_chart` phone report; what the MCP tools return to the model, stated in the body (prepared rows from `read_chart` and `compute_rows`, with identity and hidden columns withheld), which differs from the in-browser assistant's defaults. A short last section for claude.ai users: the in-browser assistant takes an Anthropic key, no clone.
- Demo: a static transcript of a real Claude Code session with its actual Undo labels. AgentsDemo shows the in-browser assistant, so it appears only in the last section, labeled as that.
- Related: agents/connect-an-agent, local-mode/overview, local-mode/security-model, assistant/ask-the-assistant. Tags: agents.
- Risk: setup changes fast. Carry an `updated` date and keep commands in the docs.

### 5. Dot plot vs. bar chart

- Slug: `dot-plot-vs-bar-chart`
- Title: "Dot plot vs. bar chart: when to switch" (38)
- Target: dot plot vs bar graph (ac). Secondary: lollipop chart vs bar chart (rank), cleveland dot plot (rank). Fallback if page one is school math: cleveland dot plot.
- Intent: informational. Reader: a reporter whose bars all look the same length.
- Top result now and what it lacks: Storytelling with Data's dot plot post, static images. This page lets the reader switch one dataset between bar, lollipop and dot and watch the axis change.
- Structure: Educator, opening on the failing chart rather than a rule.
- Lede: a real bar chart where every value sits between 70 and 85, and the same data as dots.
- Sections: bars encode length so their axis starts at zero, while dots encode position and don't have to, which is why the dot version can zoom in honestly; lollipops as bars with less ink, and when that's only style; two values per row (two dots, leading into post 6); sorting and labels.
- Demo: `LiveChart` with a bar / lollipop / dot toggle. This is where a live demo earns its cost. Candidate data: life expectancy by state, or approval by group from a public poll.
- Related: make-the-chart/choose-a-chart-type, chart-types/list, make-the-chart/axes-labels-sorting. Tags: chart-design.

### 6. How to make a dumbbell chart

- Slug: `how-to-make-a-dumbbell-chart`
- Title: "How to make a dumbbell chart (range plot)" (41)
- Target: how to make a dumbbell chart (rank). Secondary: dumbbell chart (ac), dumbbell chart maker (ac), range plot (rank).
- Intent: informational with a tool need. Reader: someone comparing two values per row across many rows.
- Top result now and what it lacks: Datawrapper's range plot guide, which teaches inside its tool. This page teaches the data shape and design choices for any tool and shows the grouped-bar version failing next to it.
- Structure: Educator; what it is and when it works in the first paragraph.
- Lede: a real gap across many rows (median pay by occupation for two groups, or turnout in two elections by state) as a grouped bar chart, then as a dumbbell.
- Sections: the data shape (one row per item, a start and an end column) and reshaping from long format; sorting by the gap, which needs a derived gap column first; color by direction, labeling only some ends; when a dumbbell misleads (few rows, heavy overlap). For each practice, the post says whether OpenStudio does it: its range type has axes, one color, label format and sorting, so color by direction is shown as a static figure.
- Demo: `LiveChart` with a grouped-bar / range toggle, after confirming `chartType.choose` builds both from one wide table. If it can't, two stills. The shape-your-data walkthrough for the reshape.
- Related: chart-types/list, add-data/shape-your-data, make-the-chart/axes-labels-sorting. Tags: chart-design.

### 7. Tables with bars, heatmaps and sparklines

- Slug: `tables-with-sparklines-and-heatmaps`
- Title: "When a table beats a chart: heatmaps and sparklines" (51)
- Target: heatmap table example (ac). Secondary: table with mini bar charts (rank), sparklines in a table (rank).
- Intent: informational. Reader: someone with 50 rows where every reader wants their own.
- Top result now and what it lacks: Datawrapper's heatmaps-for-tables post. This page covers which visual column answers which question, plus phone layout, on a lookup-shaped dataset the reader can search.
- Structure: Educator, opening on the reader's behavior: the first thing anyone does with a state or county table is look for their own row.
- Sections: lookup vs. comparison; which visual column for which question (bars for size, heatmap for pattern across columns, change for direction, sparkline for trend); building sparkline cells, which need a list per cell, with a spreadsheet formula from long-format data; phone layout (which columns to drop, a fixed first column); search and sort, where Datawrapper's live-updating tables are the thing OpenStudio lacks.
- Demo: the landing TablesDemo has fixed world-energy data nobody looks up, so it's not reused. Either extend `LiveChart` to table specs or use a static figure from a lookup-shaped dataset such as unemployment by state with a monthly series.
- Related: make-the-chart/tables, add-data/check-columns, add-data/shape-your-data. Tags: chart-design.

### 8. Colorblind-safe chart colors

- Slug: `colorblind-safe-chart-colors`
- Title: "Colorblind-safe chart colors: what to check" (43)
- Target: colorblind friendly chart colors (ac). Secondary: accessible colors for charts (ac), colorblind safe palette (rank), wcag contrast charts (guess).
- Intent: informational. Reader: someone who picked a palette and doesn't know if it works.
- Top result now and what it lacks: data.europa.eu and Datawrapper's colorblindness series, both strong and static. This page recolors a live chart under each deficiency with the same model the theme editor's flags use.
- Structure: Educator; the two checks first (can series be told apart under each deficiency; does each mark contrast 3:1 with the background), then the fix that works when a palette fails (direct labels).
- Lede: a red and green line chart, with the figures stated right: about 8% of men have some red-green deficiency, mostly milder forms where the colors get harder to tell apart; around 2% have the full form the simulation shows, where they merge.
- Sections: the deficiencies and which pairs collapse; contrast for marks vs. text (WCAG 1.4.11 3:1 for graphics, 1.4.3 for text); palettes that pass, with hex values and source; direct labels; what the theme editor's flags check (palette pairs under protanopia and deuteranopia, 3:1 against the background) and what they don't (tritanopia, and the series actually drawn).
- Demo: new: a toggle that recolors a `LiveChart`'s palette with OpenChart's `simulateColorBlindness`, so the page and the flags agree. Plus the use-a-theme walkthrough. If the toggle isn't built, swap in the house-style reserve.
- Related: style/make-your-house-theme, style/use-a-theme, make-the-chart/highlight-and-color. Tags: chart-design.

### 9. Charts that work on a phone

- Slug: `charts-that-work-on-phones`
- Title: "Making news charts that work on a phone" (39)
- Target: mobile data visualization (rank). Secondary: responsive charts mobile (guess), charts on small screens (guess).
- Intent: informational. Reader: a graphics reporter whose chart looked fine in the desktop preview.
- Top result now and what it lacks: CJR's "less is more" piece and data.europa.eu's responsiveness page, both static. This page has a width handle on the fixed charts.
- Structure: Educator, one problem per section.
- Lede: a naive chart at 360 px with colliding axis labels and a legend eating a third of the height, as a static image with its source named.
- Sections: what breaks first (axis labels, legends, notes, long category names) and the fix for each; vertical vs. horizontal bars; fewer ticks; direct labels instead of a legend; notes that thin out or move; testing at real widths. Each section says which fixes OpenStudio applies on its own (label thinning, note visibility) and which the author has to make.
- Demo: failures as static images, fixes in PublishFrame with its width handle.
- Related: share/export-an-image, make-the-chart/notes-and-text, make-the-chart/axes-labels-sorting. Tags: chart-design.

### 10. How to annotate a chart

- Slug: `how-to-annotate-a-chart`
- Title: "How to annotate a chart so readers get the point" (48)
- Target: chart annotation examples (rank). Secondary: how to annotate a graph (ac, if page one isn't classroom results), reference line on chart (guess).
- Intent: informational. Reader: someone whose chart is correct and still doesn't say anything.
- Top result now and what it lacks: PolicyViz's "three ways to annotate" post, static. This page lets the reader add a note and drag it.
- Structure: Educator, opening on a pair of stills of one real chart, bare and annotated.
- Sections: the headline as the first annotation (the finding, not the topic); notes on points vs. shaded ranges vs. reference lines, and which question each answers; how many is too many; placement that doesn't cover data, and what happens on a phone; source and note lines.
- Demo: the bare/annotated pair as stills from the post's own data, then AnnotateDemo on its fixed revenue data for the reader to try.
- Related: make-the-chart/notes-and-text, make-the-chart/highlight-and-color. Tags: chart-design.

## Reserves

- Newsroom chart style guide as a theme file (data visualization style guide, rank). Good commercial fit with the $499-a-month custom theme; overlaps posts 1 and 8. First reserve.
- Which chart type to use (best chart for comparison, ac). Strong demand, very strong incumbents. Only with a live chooser.
- Election results donut (election donut chart, ac). Seasonal; no seat chart, maps or live data.
- Slope chart (slope chart maker, ac). No slope type, so the post teaches a workaround.

Out of scope until the product has them: maps, bar chart races and animated charts, live charts from Google Sheets, free chart hosting with a link.

## Review changes

One devil's advocate pass on 2026-12-07. Its factual claims about the code were spot-checked (embed loader, Iframe code's fixed height, palette flag deficiencies, title suffix) and held. Changes made:

- Post 3 rewritten around the real embed mechanics: OpenStudio's Responsive code is an iframe resized by `openstudio:height` messages and its Iframe code is fixed-height; the CORS item was wrong and is gone.
- Post 1's lede now states there is no shared library or accounts; Docker is a from-source trial; the alternatives table compares real no-code editors (RAWGraphs, Chartbuilder, Charticulator and others) instead of code libraries; all "alternative" queries moved here from post 2.
- Post 4 retargeted from "make graphs with claude" to MCP and Claude Code readers who already have a client; the false "both can undo each other" claim is fixed; what MCP sends to the model is stated in the body; AgentsDemo is labeled as the in-browser assistant.
- Post 2 now shows real exports from both free plans instead of one OpenStudio chart, and is written as a reporter's comparison, not marketing.
- Post 6 retitled to lead with "dumbbell chart" and says which practices OpenStudio's range type can't do; post 8 corrects the colorblindness figures and uses OpenChart's own simulation so the demo matches the flags; post 9 shows failures as static images since OpenChart thins labels itself; post 7 drops the TablesDemo reuse and covers building sparkline cells.
- Added: query provenance tags, a "top result and what it lacks" line per post, Search Console and an 8- and 12-week review rule, a weekly cadence, a pre-draft SERP check with fallback queries, the title-suffix budget, a note that structured data is already handled, and a demo lane sized with the build-test changes.
- Reworked the linking plan so links point toward posts 1 and 2 and are added only once the target post ships, and removed the standalone limits sections and product closers that would make the posts read alike.

## Log

- 2026-12-07: blog figure components built (`apps/site/src/components/blog/demos/`: toggle, vision, width, still, embed-compare, AnnotateTry), with a `blog` kind in the demo registry and build-test checks.
- 2026-12-07: all ten posts drafted with real data, then edited by a separate lead editor agent that checked every figure in Chromium.
- 2026-12-07: OpenChart bugs found while drafting, filed upstream: tryopendata/openchart#180 (dot plot draws a scatter trend line), #181 (dot plot labels only every few categories), #182 (end-of-line labels overlap when wrapped names stack taller than the plot), #183 (`preserveEnd` end label drawn over the last tick at about 300 px; post 1 dropped `preserveEnd`). Post 5's Dots view works around #180 and #181 with `trendline: false` and explicit axis values.
- 2026-12-07: posts 2 and 4 held as drafts (links to post 2 removed from posts 1, 5 and 6); dates set one week apart in outline order, post 1 newest at 2026-11-30 (updated 2026-12-07 for its dated price checks), post 10 oldest at 2026-09-28, with the held posts keeping their slots. Post 7's sparklines switched to `domain: 'row'` because the shared 2.0 to 6.7 scale flattened every line.
- 2026-12-08: figures no longer reserve their tallest view (the stage follows the view on show; the width figure follows its frame), post 7's table sits on the reading column (`measure: 'prose'`), the post CTA button's text was drawn in its own fill color and is fixed, and the build tests' intermittent heap exhaustion is traced to happy-dom windows holding parsed pages (fixed in `apps/site/tests/build.test.ts`).
- Open: post 2 can't show the side-by-side free-plan build without Datawrapper and Flourish accounts; post 4's transcript comes from the real MCP server driven by a script, not a Claude Code session with an editor tab open.
