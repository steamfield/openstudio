# Landing pages: telling OpenChart and OpenStudio apart

> **Status:** DRAFT, for iteration. Nothing here is decided. Revised 2026-12-05 after a devil's-advocate review of the product strategy (see Review notes). The OpenStudio proposals landed 2026-12-05; the OpenChart work has not started.
> **Author:** Riley Hilliard, drafted with Claude
> **Date:** 2026-12-05
> **Scope:** the landing page at `/` of openchart.steamfield.io (`~/Projects/openchart/site`) and of studio.steamfield.io (`apps/site` here). Most of the proposed work is in OpenChart. No library or editor changes.

## TL;DR

The two landing pages show the same kind of demo to the same reader. Three of OpenChart's ten sections mirror an OpenStudio demo, the page never says "library", its usage code is at the very bottom, and it has no link to OpenStudio. OpenChart's page should keep selling how its output looks, and add what a library page owes a developer: the short spec next to the chart, a note of what the engine did that the developer did not write, and install code in the second section. The link between the two products that is true today is that OpenStudio opens OpenChart JSON, so a chart an agent or a script wrote can be finished by hand. Both pages should say so. OpenStudio's page needs two lines of copy and no structural change.

## Problem

### Who

1. The developer who publishes charts other people read: in a newsroom, a report pipeline, a research site or a product's public pages. Wants to see the output, the code that makes it, and how much the defaults save. This is OpenChart's reader. Inside a team, someone who does not write code often judges the output first, so the charts still have to win by eye.
2. The coding agent, or the developer setting one up. Wants the schema, the validator and `llms.txt`. Also OpenChart's reader.
3. The person who makes charts and does not want to write code. This is OpenStudio's reader. When they land on OpenChart's site they need a way across.

### What

A developer landing on openchart.steamfield.io sees the install command and "from JSON" in the first screen, but no category noun and no usage code: the first sample showing how to call the library is 16,833px down an 18,410px page. In between, the page shows charts being switched, dragged and resized by hand, the same way OpenStudio's page shows its editor. A non-coder on the same site has no path to OpenStudio: no page links to it.

### Evidence

All of it is from reading the source of both pages and walking the live sites on 2026-12-05 at 1440x900 and 375x812. No analytics were used and no readers were interviewed. OpenChart's page already records `demo_interacted` by section, `install_copied` and `docs_link_clicked` (`site/src/lib/events.ts`), and both sites tag events with `site:`; the PostHog project reachable from the drafting session held tryopendata.ai only, so those numbers have not been read yet. OpenChart's earlier landing RFC also planned three think-aloud sessions that do not appear to have run. Reading the events and running a five-second test are phase 0 below.

The two outlines side by side:

| # | OpenChart section | Closest OpenStudio section | Same demo? |
|---|---|---|---|
| 1 | Hero: "Show the same data in four forms". Tabs switch the chart form, chips highlight a series. Spec is in a closed disclosure. | Hero desk: a list switches the chart type, checkboxes highlight a series. | Yes. Both components are named `HeroDesk`. |
| 2 | "Drag a callout to reposition it" | "Highlight a series and add notes": drag a note, the connector follows. | Yes. |
| 3 | "Update the chart as the reader scrolls" | none | No. OpenChart only. |
| 4 | "Animate the chart when the data changes" | none | No. OpenChart only. |
| 5 | "Use a built-in theme or define your own" | "Set your house style in a theme" | Same topic, different mechanism. |
| 6 | "Resize the chart from phone to full width": drag the frame's edge. | "Check it at phone width, then export": drag the preview's edge. | Yes. |
| 7 | "Export the chart and its screen-reader text" | Export half of "Check it at phone width, then export". | Partly. The alt text and data table are OpenChart only. |
| 8 | "Browse the chart types by purpose" | none | No. OpenChart only. |
| 9 | "Use a coding agent to write specs" | "Ask the assistant in the editor, or connect your own agent" | Same topic. Both stage a reporter asking for a chart. |
| 10 | "Install it for React, Vue, Svelte or plain JavaScript" | "Where to run OpenStudio" | No. |

Some overlap between a library and the product built on it is expected. The problem is that OpenChart's versions of rows 1, 2 and 6 do not say what is specific to a library: which lines the developer wrote and what the engine did without being told.

Other observations:

| # | Observation | Where |
|---|---|---|
| 1 | OpenChart's site has no link to OpenStudio in the header, the body or the footer. | live page, `site/src/config.ts` |
| 2 | OpenChart's README and `docs/workbench.md` link OpenStudio at `github.com/tryopendata/openstudio` and call it a GitHub Pages demo. The repo is `steamfield/openstudio` and the site is studio.steamfield.io. | `openchart/README.md:104`, `openchart/docs/workbench.md:3` |
| 3 | OpenChart's headline and lede never use the word "library". OpenStudio's headline says "editor". | `site/src/landing/copy.ts` |
| 4 | The two pages share a voice: imperative headings addressed to the visitor. That was deliberate, since OpenStudio's site was built to follow OpenChart's rhythm and voice (`plans/deliver-landing-site.md:43`). It leaves the two outlines reading as one kind of product. | both `copy.ts` files |
| 5 | OpenChart's section ledes narrate the demo ("The first chart plays GDP per person against life expectancy from 1960 to 2022 in 16 seconds. Pause it or drag to any year."). They do not say what the developer writes or what the library does for them. | `Motion.astro`, `Edit.astro`, `Responsive.astro` |
| 6 | The spec appears on OpenChart's page as closed "View the spec" disclosures (hero, motion), a short excerpt (edit), a one-line note per step (story) and a "What changed in the theme" disclosure (styles). The first full code sample is in the last section. | live page |
| 7 | OpenChart's page is 18,410px tall at 1440 and 21,681px at 375. OpenStudio's is 9,008px and 12,744px. Three OpenChart sections account for 10,094px: the scroll story (4,358), the theme scrub (2,959) and the chart wall (2,777). | measured live |
| 8 | OpenChart uses a different interaction in every section. OpenStudio uses one: a pointer that plays a short script in each section's desk, with Pause and an Undo label. | live pages |
| 9 | The agent session, the clearest thing OpenChart does that OpenStudio does not, starts 15,701px down. | measured live |
| 10 | OpenChart's page ends on a two-row facts table set off to the right with an empty left column. OpenStudio's ends on a full-width band with a large heading and one primary action. | live pages |
| 11 | OpenStudio's page never says that a chart is a portable OpenChart spec, though the editor imports OpenChart JSON as a new chart and a `.studio.json` file holds one. Its delivery plan calls "a chart is a document" the story of the page. | `apps/site/src/content/docs/editor/data.mdx:17`, `project-format/studio-json.mdx:41`, `plans/deliver-landing-site.md:86` |

Not verified: OpenStudio's hero was still blank four seconds after load at 375px in the embedded browser pane. The same pane showed the desktop entrance mid-animation, so this is probably the pane and not the page. Check on a real phone before treating it as a finding.

### Why now

OpenStudio's landing page merged on 2026-12-03, so there are now two pages to tell apart and a second product to link to. OpenChart's landing RFC (`openchart/plans/rfc-landing-world-class.md`) has mostly shipped: the edit, publish and playback sections came from it. Its status line still says REVIEW. Anything here that reverses it is reversing shipped work, which is why the larger moves below wait for evidence.

## Solution

### Jobs to be done

When I land on OpenChart looking for a charting library, I want to see a chart good enough to publish and the small amount of code behind it in the first two screens, so I can decide in a minute whether to install it.

- Functional: judge the output, read a spec, copy an install command, find the chart type I need.
- Emotional: "this was built by people who care how a published chart looks, and it will not make me fight it."

When my agent or my script has produced a chart and someone wants to adjust it by hand, I want to know where that happens, so I do not build an editor myself.

### Core experience

OpenStudio's page has one device that every section repeats: a pointer works the editor and an Undo label names each change. It says "a person or an agent does this by operating controls". Keep it as it is.

OpenChart's page should repeat a different one: the spec, short, next to what the engine did with it. Where the spec is small it is shown open. The lede or markers on the chart then name what the developer did not write: the label that moved out of a collision, the callout that became a numbered note at phone width, the alt text, the data table. The argument is "you wrote this little, and the library did the rest", which is also why OpenChart needs no GUI for fine-tuning.

The first draft proposed a spec diff in every section. The review showed that half the sections have no diff to show (responsive uses one spec, publish is about output files, the wall is 24 specs), and that a diff says "you wrote these lines" when the point is how few there are.

The chart stays the largest thing in every section. The earlier RFC's rule that charts lead still holds, because the output is what sets OpenChart apart from Recharts or ECharts.

#### Entry point

Search results, GitHub, npm, the links in OpenStudio's hero and footer, and agent-written code that imports the package. Many readers arrive on a docs page and never see `/`, so the link to OpenStudio has to be in the site navigation and not only on the landing page.

#### Happy path

1. A developer lands on OpenChart. The first screen shows the headline, a lede that opens "OpenChart is a TypeScript charting library", the install command, and the chart at its current size with the changed lines of its spec open under it.
2. They switch the form or the highlighted series and see a few lines of the spec change with the chart.
3. The second section is the install code for their framework, about ten lines, next to the chart it draws.
4. The following sections each show something the engine did for them, with the editorial demos high on the page.
5. They copy the install command or open the docs.

For the reader who wants to adjust a chart by hand: the agents section says OpenStudio opens the same JSON, and the header and footer carry the link.

#### Error states

| Situation | Reader sees | Recovery |
|---|---|---|
| Non-coder lands anywhere on OpenChart's site | "OpenStudio" in the navigation and footer | One click to OpenStudio |
| Developer lands on OpenStudio wanting a library | "Built on OpenChart" in the hero, plus a line in the run section | One click to OpenChart |
| OpenStudio user has an OpenChart spec of a type the gallery lacks | The portability line; the docs already say it draws as a Custom chart and can still be annotated | Import the JSON |
| JavaScript is off | Both pages already render static SVG; the spec text is in the HTML too | None needed |

### Proposed OpenChart page

The order below is the proposal to test, not a decision. Rows marked "now" need no evidence. Rows marked "after phase 0" reverse shipped work and wait for the section numbers.

| # | Section | Change from today | When |
|---|---|---|---|
| 1 | Hero. Same h1. Lede opens "OpenChart is a TypeScript charting library." | Chart keeps its width. Spec open under it by default, collapsed to the changed lines with "Show full spec". `SpecPane` already has that mode below 700px (`SpecPane.tsx:95-136`); use it at every width. | now |
| 2 | "Install it and pass it a spec" | Moved from last to second. | after phase 0 |
| 3 | "A spec an agent can write and a validator can check" | Moved up from ninth. Lede says what the validator returns, without the reporter role-play. Ends on the OpenStudio bridge line. | lede and line now; move after phase 0 |
| 4 | Scroll story | Stays whole. Lede says each step is a small patch to one spec. | lede now |
| 5 | "One spec lays out at every width" | Lede names what the engine does (thins ticks, turns a callout into a numbered note). | lede now |
| 6 | "Render to SVG, PNG or GIF, with alt text and a data table" | Add that the same spec renders on a server or in CI without a browser (9.10.0). Keep the screen-reader panel. | now |
| 7 | Themes | Show the theme object next to the chart. Tabs in place of the 2,959px scroll scrub only if the numbers show the scrub is not used. | lede now; scrub after phase 0 |
| 8 | Motion | Unchanged apart from the lede. Merging it with the story is dropped unless the numbers argue for it. | lede now |
| 9 | "Charts report every edit to your code" | The drag-a-callout section, reweighted toward the `onEdit` transaction, the handler code, Undo and persistence (see below). Placement after the output sections is a proposal; it could sit higher. | now |
| 10 | Chart wall | Stays last among the demos, as the reference section. The hero's "See the chart types" link already jumps to it. | none |
| close | Closing band like OpenStudio's: one heading, the install command, "Read the docs". Bundle and license in one line. | Replaces the facts table. | after phase 0 |

The drag-a-callout section stays (decided 2026-12-05). It is the page's evidence that an OpenChart chart is interactive and reports what happens to it, which a developer cannot learn from a static render. Its demo changes weight: today the drag is the subject and one spec line is the readout. The subject becomes the callback.

- The heading and lede say what the library does: a chart in edit mode reports each change to `onEdit` as one transaction, and the developer's code decides whether to apply it and where to save it.
- Beside the chart, in place of the lone offset line, an event log shows the transaction each gesture produces (`set /annotations/0/offset`), as the edit-mode docs demo already does (`site/src/content/docs/behavior/edit-mode.mdx`).
- Under the log, the handler: the eight or so lines from that docs page that call `applyEditTransaction`, keep the inverse and call `chart.update`.
- An Undo button that runs the inverse, and a reload that keeps the edit, so the reader sees the change was persisted by the page's code and not by the library.
- A second gesture next to the drag, rewriting the title in place, so the section reads as "edits" and not "move a label".
- One sentence naming the other callbacks (`onMarkClick`, `onMarkHover`, `onLegendToggle`) with a link to the interaction docs.

This also separates it from OpenStudio's annotate section. OpenStudio shows a person placing a note with the editor's controls. OpenChart shows what the developer's code receives when a reader does that. The section can end with one plain sentence that OpenStudio saves note drags through this callback (`packages/mount/src/index.ts:33`), which is accurate and is not a call to action. The first draft's "Build your own editor on it" headline stays withdrawn: the pitch is interactivity with callbacks, not an editor toolkit.

Length: the target at 1440 is under 14,000px without cutting the story. Opening spec panes makes the phone page longer, so the phone page (21,681px today) must not grow; where a pane would add height at 375px it stays collapsed.

### UX polish: closing the gap to OpenStudio's page

The sections above fix what OpenChart's page says. This one covers how it behaves, which is where OpenStudio's page is ahead.

What OpenStudio's page does that OpenChart's does not, from the walkthrough:

| # | OpenStudio | OpenChart today |
|---|---|---|
| 1 | Every demo plays itself once when it scrolls into view, so a reader who only scrolls still sees the product work. It never plays by itself on a touch screen or under reduced motion (`demo-pointer/use-demo-pointer.ts`). | Most demos sit still until the reader acts. The hero has no autoplay by decision (`plans/sprint-hero-demo.md`), the agent session waits for Play, the update demo waits for a button, export waits for a click. Only the callout drag and the responsive frame run by themselves. |
| 2 | One Pause and Replay control, in the same corner of every demo. | A different control set in each section, in different places. |
| 3 | Each demo names its result in words (the Undo label). | The result is the chart; the reader works out what changed. |
| 4 | Sections are 822 to 1,298px tall: one idea, about one screen. | Sections run from 816 to 4,358px. Two are pinned scroll sequences. |
| 5 | The server render is the script's end state and stills reserve the height, so nothing shifts when the demo goes live. | Already true: static SVG pairs are drawn at the live size. No gap. |
| 6 | The hero entrance is staged: headline words, lede, buttons, then the desk, and the demo waits for it. | Headline, lede and links rise in sequence; the figure opts out of the reveal. Close enough. |
| 7 | The page ends on a full-width band with one action. | Ends on a two-row table. |

The first row is the largest gap, and closing it reverses a stated principle. OpenChart's landing RFC lists "no autoplay" among its motion rules (`rfc-landing-world-class.md:105`), with an exception for demos that run once and yield to the reader's first input. OpenStudio's page plays every demo once under that same exception and is the better page for it. Decided 2026-12-05: OpenChart drops "no autoplay" and adopts OpenStudio's rule for every section, the hero included. A demo plays once when it enters view, stops for good at the reader's first input, has Pause and Replay, and does nothing under reduced motion or on a coarse pointer.

What plays should differ from OpenStudio, or the two pages will look alike again. OpenStudio's player moves a cursor over editor controls. OpenChart's should change the spec and let the chart respond: a line of JSON is rewritten or added, it is marked as changed, and the chart animates to match with the library's own transition. No cursor, except in the edit-callback section, where a reader's gesture is the subject.

| Section | What plays once in view | Ends on |
|---|---|---|
| Hero | The highlighted series changes from Coal to Gas in the spec lines under the chart, and the chart follows. One change, then it hands over. | The reader's controls, live |
| Install | Nothing. Code and a chart. | n/a |
| Agents | The transcript plays without waiting for Play: request, spec, the validator's rejection, the fix, the chart. | The finished chart, with Replay |
| Scroll story | Unchanged; the scroll drives it. | n/a |
| Responsive | Unchanged; the frame already follows the scroll until dragged. A width readout names what the engine changed at each stop ("callout became note 1"). | Reader's drag |
| Publish | The export buttons run once in turn and the status line names each file; the alt text is marked as generated. | Buttons live |
| Themes | The theme name in the spec changes through the built-ins and the chart restyles. Replaces the pinned scrub if phase 0 supports dropping it. | Tabs live |
| Motion | Playback runs once; then the update demo adds one month by itself. | Controls live |
| Edit callbacks | A cursor drags the callout once; the transaction appears in the log and the handler's lines light up as they run. | Reader's drag, Undo live |
| Chart wall | Unchanged; tiles already have an entrance. | n/a |

Shared pieces that make this one system instead of ten:

- One demo control (Pause, Replay) in the same position in every figure frame, and one status line that says in words what just changed.
- One spec panel component, as in the core experience above.
- A height budget of about 1,300px per section at 1440, the scroll story excepted.
- The player. OpenStudio's script player (`apps/site/src/components/shared/demo-pointer`) already handles play-once, pause, reduced motion, coarse pointers and a held clock for tests. Both sites already share `@steamfield/ui`. Moving the player there and giving it a "spec edit" step beside its click and type steps is likely cheaper than writing a second one. Not checked: how much of it assumes a visible cursor.

Build one section first. The agents section is the cheapest, since its script and end state exist, and it only needs to start by itself. Look at it on the live page before doing the rest.

### Cross-links

| From | Where | Says | For |
|---|---|---|---|
| OpenChart | Header navigation and footer | "OpenStudio" | Reaches every page, docs included |
| OpenChart | End of the agents section | "Want a person to finish what the agent drew? OpenStudio opens the same JSON." | The agent builder. True today through file import. |
| OpenChart | README and `docs/workbench.md` | Correct repo and site URLs | Fixes a stale link |
| OpenChart | Hero, under the two links | "Not writing code? OpenStudio is the editor built on OpenChart." | Only if referrers show non-coders arrive at `/` |
| OpenStudio | Hero license line and footer (exist) | "built on OpenChart" | Keep |
| OpenStudio | Agents section; landed 2026-12-05 | "Every chart is an OpenChart spec. Import one your code or agent wrote and finish it here, or download the project and take the JSON with you." | States the product's own claim and is the link |
| OpenStudio | Run section, one line under the tabs; landed 2026-12-05 | "Rendering charts from your own code? OpenChart is the library OpenStudio draws with." | The developer |

Withdrawn from the first draft: a line on OpenStudio pointing to OpenChart for maps, sankeys and scroll stories, and a line in OpenStudio's agents section saying an agent can use OpenChart without the editor. The first sends a non-coder to a code library, advertises gaps the landing plan chose not to mention (`plans/deliver-landing-site.md:23`), and goes stale as specs 08, 17 and 18 land. The second argues against the product in the section that sells its MCP endpoint.

### What this is NOT

- Not a redesign of OpenStudio's page. Two lines of copy and their links.
- Not a new visual language for OpenChart.
- Not a move away from editorial quality. The charts and the data stories stay; the copy stops assuming the reader works on a news desk.
- Not a pitch for OpenChart as an editor toolkit. The edit section shows callbacks a developer persists, not controls.
- Not a playground. An editable spec in the hero belongs to the playground RFC.
- Not new library or editor features.

## Research

### Competitive patterns

From each product's landing page text, fetched 2026-12-05.

| Product | Kind | What the first screen does | Worth copying | Not worth copying |
|---|---|---|---|---|
| Vega-Lite | Spec library | A chart with its JSON spec beside it, a "Next step" control that changes both, and "Open in Vega Editor" on the example. | Code in the first screen; a link from a library example into an editor. | Giving the spec equal room. Vega-Lite's output is not what sells it; OpenChart's is. |
| tldraw SDK | Library with a sibling app | Headline names the category ("Infinite Canvas SDK for React"), then an install command and a twelve-line code sample. The consumer app is a separate site. | Category noun up top; a clean split between SDK site and app site. | Logo wall, which we cannot honestly fill. |
| Observable Plot | Library | Page title: "The JavaScript library for exploratory data visualization". | Saying "library" in the title. | n/a (only part of the page text was readable) |
| Datawrapper | Editor app | "Create better charts, maps, and tables with ease", "Start creating", "no account needed", then editor features, themes and responsive preview. | Already matched by OpenStudio's page. | n/a |

### User expectations

Developers expect a library's page to say it is a library and to show code early. People choosing an editor expect "open it, no account" and a view of the editor working, which OpenStudio's page gives them.

## Scope

### Phase 0, before anything that reverses shipped work

- [ ] Find the PostHog project both sites report to and read `demo_interacted` by section, `install_copied` and `docs_link_clicked` per landing visit, and referrers to `/`. Dropped 2026-12-07: there are no analytics to read.
- [ ] Run a five-second test of the current OpenChart hero with five people, as a baseline.

### Must have (v1, safe now)

- [x] OpenChart: lede says it is a library. Done 2026-12-07.
- [x] OpenChart: OpenStudio in the header navigation and footer. Done 2026-12-07.
- [x] OpenChart: hero spec open under the chart, collapsed to changed lines. Done 2026-12-07. Shipped as a short fixed excerpt at 700px and wider; the full spec stays in the closed disclosure.
- [x] OpenChart: every section lede rewritten to say what the developer writes and what the engine did. Done 2026-12-07.
- [x] OpenChart: the OpenStudio bridge line at the end of the agents section; the reporter role-play dropped from its lede. Done 2026-12-07.
- [x] OpenChart: server and CI rendering named in the publish section. Done 2026-12-07.
- [x] OpenChart: the callout section reweighted toward `onEdit`: transaction log, handler code, Undo, and an edit that survives a reload. Done 2026-12-07. Includes in-place title editing.
- [x] OpenChart: README and `docs/workbench.md` point at the right OpenStudio repo and site. Done 2026-12-07.
- [x] OpenStudio: the portability line and the run-section developer line. Done 2026-12-05.

### Should have (polish, one section first)

- [x] OpenChart: replace "no autoplay" with OpenStudio's rule (decided 2026-12-05): once in view, yields to first input, Pause and Replay, off under reduced motion and on coarse pointers. Update `rfc-landing-world-class.md:105` and the hero's contract comment and e2e check ("no autoplay/advancing") to match. Done 2026-12-07. Shipped without the coarse-pointer gate, matching what OpenStudio does today.
- [x] OpenChart: the agents session plays by itself, as the sample to review. Done 2026-12-07.
- [x] OpenChart: the remaining self-playing demos per the polish table, driven by spec changes. Done 2026-12-07. Scoped to the hero, motion and edit sections on the copied OpenStudio player.
- [ ] OpenChart: one demo control, one status line and one spec panel across sections. Decided against 2026-12-07; the demo control is shared through the copied player.
- [ ] OpenChart: a height budget of about 1,300px per section, the scroll story excepted. Not done; the page keeps its total height caps.

### Should have (after phase 0)

- [x] OpenChart: install second, agents third, per the table above. Done 2026-12-07.
- [x] OpenChart: closing band in place of the facts table. Done 2026-12-07.
- [ ] OpenChart: theme scrub replaced by tabs, if unused. Decided against 2026-12-07: the scrub stays.
- [ ] OpenChart: the hero line to OpenStudio, if non-coders arrive at `/`. Decided against 2026-12-07: the nav and footer carry the link.
- [ ] Both: an analytics event for cross-site link clicks. Dropped 2026-12-07 with the analytics pass.

### Won't have (this version)

- [ ] A spec-by-URL route in OpenStudio for "Open this example in OpenStudio". There is no such route in `apps/web/src/app/routes.ts`. The copy-only version (download the JSON, drop it on New chart) is the agents-section line above.
- [ ] An editable spec in OpenChart's hero. That is the playground RFC.
- [ ] A shared header or product switcher across the two sites.
- [ ] Any change to OpenStudio's section order, demos or headline.
- [ ] Merging OpenChart's motion and story sections.

## Success criteria

| Metric | Target | Measurement |
|---|---|---|
| A new reader can say OpenChart is a library and what it is for | 5 of 5 in a five-second test, against the phase 0 baseline | Show the hero to five people who have seen neither site |
| Depth of the first usage code on OpenChart | Inside the first 2,000px at 1440 (today 16,833px) | Measure the built page |
| OpenChart page length | Under 14,000px at 1440 (today 18,410px); no taller than today at 375 | Measure the built page |
| Install copies and docs clicks per landing visit | Up from the phase 0 baseline | `install_copied`, `docs_link_clicked` over pageviews |
| Cross-site clicks | Any; today OpenChart to OpenStudio is zero by construction | New event on both sites |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
|---|---|---|
| OpenChart's reader is a developer who publishes charts, with someone judging the output by eye | Medium | Referrers and the five-second test |
| A few open lines of spec under the hero chart help and do not crowd it | Medium | Five-second test before and after; check the phone layout |
| Readers want the bridge to OpenStudio at the agents section | Low. No data. | Cross-site click event |
| Showing the `onEdit` transaction and handler makes the callout section read as a library capability and not an editor feature | Medium | Five-second test on that section; `demo_interacted` for `edit` |

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Positioning drifts toward dashboards, where OpenChart's editorial chrome counts for least | M | H | Keep story, responsive and publish high; name "charts other people read" in the lede |
| Cross-links bend OpenChart toward serving OpenStudio | L | M | One contextual line, navigation and footer; no sibling CTA in the hero or the close by default |
| OpenStudio's developer line reads as a limitation | L | L | Phrase it as a second way to use the same engine |
| The reorder breaks OpenChart's build and e2e tests that pin section order and anchors | H | L | `LANDING_SECTION_IDS`, `tests/build.test.ts` and the landing specs change in the same commit |

## Open questions

- [ ] Where does the edit-callback section sit? It is second today. Proposed: after the output sections, before the chart wall.
- [ ] Does OpenChart keep any newsroom staging (the reporter in the agent session, the article around the export chart)? Recommendation: keep the data stories and the article setting, drop the reporter.
- [ ] Is this a revision of `openchart/plans/rfc-landing-world-class.md` or a separate plan? Its status line should be updated either way, since most of it shipped.
- [ ] Is an OpenStudio `.theme.json` usable as an OpenChart theme? If so the two theme sections can link to each other.
- [ ] Does the script player move into `@steamfield/ui` for both sites, or does OpenChart get its own?
- [ ] Which PostHog project do the two landing sites report to?
- [ ] Are five people available for the five-second test, and does the think-aloud plan from the earlier RFC still stand?

## Decisions

| Date | Decision |
|---|---|
| 2026-12-05 | The drag-a-callout section stays on OpenChart's page, reweighted to show interactive edits and the callbacks a developer uses to persist them. |
| 2026-12-05 | OpenChart drops its "no autoplay" rule for OpenStudio's play-once rule, in every section. What plays is a spec change the chart responds to, not a cursor on controls, except in the edit-callback section. |

## Review notes

A devil's-advocate review of the first draft on 2026-12-05 checked its claims against both repos. What changed:

| # | Finding | Decision |
|---|---|---|
| 1 | The draft overstated the problem: the install command and "from JSON" are already in the first screen. | Accepted. Problem statement narrowed to the missing category noun and the late usage code. |
| 2 | The earlier RFC has mostly shipped, so "supersede" means reversing shipped work. | Accepted. Larger moves now wait for phase 0. |
| 3 | The light and dark mismatch was a stored toggle choice, not a default. | Accepted and confirmed in the browser (`openstudio.site.theme` was set). Removed. |
| 4 | OpenStudio already imports OpenChart JSON; the draft missed it. | Accepted. It is now the main cross-link in both directions. |
| 5 | Spec beside the hero chart shrinks the thing readers judge. | Accepted. Spec goes under the chart, collapsed to changed lines. |
| 6 | A spec diff in every section does not fit half the sections and sells the wrong thing. | Accepted. The device is now the short spec next to what the engine did. |
| 7 | Re-aiming at "the developer" drops the earlier RFC's reason for winning by eye. | Accepted in part. The reader is the developer who publishes charts; the non-coder is still OpenStudio's reader. |
| 8 | "Build your own editor on it" pitches a rare use case and overclaims. | Accepted for the headline. The review also suggested cutting the section; Riley decided on 2026-12-05 to keep it, reweighted to show interactive edits and the callbacks a developer uses to persist them. |
| 9 | Two OpenStudio lines pointed readers away or advertised gaps. | Accepted. Withdrawn and replaced by the portability line. |
| 10 | Moving the chart wall up repeats what the earlier RFC fixed; demoting the story contradicts calling it the strongest demo. | Accepted. Wall stays last; story stays whole and high. |
| 11 | The hero line to OpenStudio should be a navigation link first. | Accepted in part. Navigation and footer now; the hero line waits for referrer data. |
| 12 | The evidence baseline is cheap and should come first. | Accepted. Phase 0. |

## Handoff

### For technical planning

The OpenChart work has its own technical plan, written 2026-12-05: `/Users/riley/Projects/openchart/plans/landing-library-positioning-and-polish.md` (that repository does not track `plans/`, so it exists only on this machine).

**Problem:** OpenChart's landing page never says it is a library, shows its usage code last, mirrors three OpenStudio demos without saying what is library-specific, and has no path to OpenStudio.
**Goal:** a developer sees a chart, its short spec and what the engine did in the first screen; either site says that OpenStudio opens OpenChart JSON.
**Scope:** the must-have list. No library or editor changes; OpenStudio gets two lines of copy.
**Success criteria:** five-second test passes; cross-site clicks recorded; after phase 0, first usage code inside 2,000px.

Technical constraints: OpenChart's section order is pinned by `LANDING_SECTION_IDS` in `site/src/landing/copy.ts`, by `tests/build.test.ts` and by the landing e2e specs, and each section's doc comment states a contract those tests rely on. `e2e/landing-fold.spec.ts` checks what the hero shows above the fold, so opening the spec pane touches it. OpenStudio's headings and run tabs are in `apps/site/src/landing/copy.ts` and its build test checks the page against them.
Dependencies: none between the two repos. The OpenStudio lines can land on their own.

Phases, each shippable alone:

0. Read the events, run the five-second test.
1. Copy, links, the hero spec pane and the reweighted edit-callback section on OpenChart; two lines on OpenStudio; the README fix.
2. Self-playing demos: the agents section as a sample, then the rest once that is approved.
3. Whatever of the reorder, the closing band and the theme tabs the phase 0 numbers support.

### For design (ce:design)

Experience qualities: obvious (it is a library, and here is how little you write), transparent (each section names what the engine did), and the chart is always the largest thing on screen.
Reference products: tldraw for the SDK and app split, Vega-Lite for code in the first screen, OpenStudio's own page for section length, one repeated device and the closing band.
Key interactions: the hero's form and highlight controls updating the changed spec lines under the chart; markers or lede text naming what the engine did in the responsive, story and publish sections; the transaction log, handler and Undo beside the editable chart; the OpenStudio line at the end of the agents section.
