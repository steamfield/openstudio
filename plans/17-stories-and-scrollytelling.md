# 17. Stories and scrollytelling

> **Status:** DRAFT
> **Author:** Riley Hilliard
> **Date:** 2026-11-27
> **Phase:** 3 (beyond Datawrapper)
> **Depends on:** 07 (annotations), 11 (embed runtime), 13 (publishing), 21 (story runtime verification)
> **Size:** L
> **Design boards:** none yet on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z). Add boards there before interface work starts.

## TL;DR

Let an author turn one chart into a sequence of steps, each with a caption and a change to the chart, and publish it as a slideshow or as a scrolling story. This is Flourish's signature feature and Datawrapper has no equivalent. OpenChart already ships a story runtime, so the work is the authoring experience.

## Problem

### Who

A reporter or analyst with a chart that needs explaining in stages: first the overall trend, then one line that breaks from it, then the moment something changed. Also presenters who want to walk a room through a chart.

### What

A chart in OpenStudio is a single frame. An author who wants to guide readers through it has to export several images or ask a developer to build a scrolling page.

### Evidence

- OpenStudio has no steps or sequences. The nearest thing is the "Preview through" slider, which reveals a time series up to a chosen date for the author only (`src/Workbench.tsx:115-141`, `:598-620`).
- OpenChart ships `@opendata-ai/openchart-vanilla/story` with `createChartStory`, `createScrollDriver`, and `StorySpec`, `StoryStep` and `StorySpecPatch` types. The editor uses none of it.
- Flourish stories are slide sequences across visualization states and are available on the free plan. Scrollytelling is limited to the quote-only Publisher plan and above.
- Datawrapper has no stories or scrollytelling.
- Custom scrollytelling is one of the most common requests newsroom developers get, and each one is a bespoke build (assumption from industry practice).

### Why now

It is Phase 3 because it is not needed to replace Datawrapper. It comes first in Phase 3 because the runtime exists, the embed and publishing pipeline exists, and it is the feature where OpenStudio can clearly pass both incumbents: Flourish gates scrollytelling to its top plans.

## Solution

### Jobs to be done

When my chart has more than one thing to say, I want to walk readers through it one point at a time, so they follow the argument instead of decoding the whole chart at once.

- **Functional:** Add steps, write captions, publish.
- **Emotional:** I can tell a story without a developer.

### Core experience

Any chart can become a story. In the editor, a "Story" strip appears along the bottom of the canvas with the chart's steps as thumbnails. The first step is the chart as it is.

To add a step the author presses "Add step", then changes the chart the way they normally would: highlight a series, add or remove an annotation, change the axis range, filter to some categories, or reveal the data up to a date. The step records what is different from the base chart. The author writes a caption for the step in a field beside the strip.

Clicking a thumbnail shows that step; a Play button runs through them with the transitions readers will see. Steps can be reordered, duplicated and deleted. A change made on the first step (a corrected title, a new color) flows to every step that did not override it.

In the Publish step the author chooses a format. Slideshow shows the chart with the caption and next and previous controls, and works in any embed. Scrolling story pins the chart while captions scroll past it, each one triggering its step; it is published as a standalone page and as an embed for CMSs that allow full-width blocks.

On a phone the scrolling story places captions over the lower part of the pinned chart. For readers who prefer reduced motion, steps switch without animation. Without scripts, readers see every step as a static image with its caption, in order.

#### Entry point

"Add story steps" in the canvas toolbar opens the Story strip. A chart that already has steps shows the strip whenever it is open.

#### Happy path

1. The author has a line chart of five countries. They press "Add step".
2. They highlight one country and add an annotation at its peak. Caption: "Portugal's rate fell fastest after 2015."
3. They add a third step, set the x axis to 2019 to 2024 and write a second caption.
4. They press Play and watch the three steps animate.
5. In Publish they choose Scrolling story, publish, and paste the embed.

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| A step refers to a series or column that was later removed | The step is flagged in the strip with what is missing | Edit or delete the step |
| A step changes something that cannot animate (a different chart type) | The step is allowed and marked "switches without transition" | Accept, or keep the type |
| New data arrives through live data and a step's annotation anchor no longer exists | The story is not republished; the owner is notified, as in RFC 14 | Fix the step |
| The CMS column is too narrow for a scrolling story | The embed falls back to the slideshow layout below a set width | None needed |

### What this is not

- Not a slide tool. No free-form layouts, images or text slides in v1.
- Not a page builder. A story is one chart with steps.
- Not video. Export to video or GIF is a Should.
- Not audio narration or timed autoplay.

## Research

### Competitive patterns

| Product | Approach | Strength | Weakness |
| --- | --- | --- | --- |
| Flourish | Stories: slides that capture a visualization's state, with animated transitions between them, across several visualizations; scrollytelling from a story on higher plans | The transitions are the product's signature | Scrollytelling is on quote-only plans; authoring is slide-by-slide with no shared base |
| Datawrapper | None | n/a | n/a |
| Scrollama and bespoke newsroom builds | A developer wires scroll position to chart states | Any design is possible | A developer for every story |
| Keynote "Magic Move" | Duplicate a slide, change it, the tool animates the difference | The simplest authoring model there is | Not data-aware |

### User expectations

Authors who know Flourish expect "capture this state as a slide". The model worth exceeding it with is the one from presentation tools: a step is the difference from the base, so fixing the base fixes every step. Readers expect scrolling stories to pin the chart and to work on a phone.

## Scope

### Must have (v1)

- [ ] Story strip with add, reorder, duplicate and delete
- [ ] Steps that record highlight, annotations, axis range, category filter and time cutoff as differences from the base chart
- [ ] Caption per step
- [ ] Play preview with the reader's transitions
- [ ] Slideshow output in the embed and standalone page
- [ ] Scrolling story output as a standalone page and embed, with a phone layout
- [ ] Reduced-motion and no-script fallbacks
- [ ] Stories for line, bar, column, area and scatter charts

### Should have

- [ ] Stories for maps (zoom to a region per step)
- [ ] A step that switches to a second chart from the library
- [ ] Export as GIF or video
- [ ] Presenter mode: full screen with keyboard control

### Won't have (this version)

- [ ] Text-only or image slides. That is a presentation tool; a story here is a chart with steps.
- [ ] Audio, autoplay timing, branching. Each needs its own authoring interface and none serves the core job.
- [ ] Multi-column story layouts. One pinned chart with scrolling captions is the layout readers already know.

## Success criteria

| Metric | Target | Measurement |
| --- | --- | --- |
| Authoring time | A three-step story from an existing chart in under 5 minutes | Timed task |
| No developer | 4 of 5 test authors publish a scrolling story and embed it in a test page without help | Moderated test |
| Reader performance | Step transitions hold 50 frames per second on a mid-range phone for a 5-series line chart | Device test |
| Robust base edits | Changing the base chart's title or theme updates every step with no step needing repair | e2e test |
| Fallbacks | With scripts off, all steps and captions are readable in order | e2e test |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
| --- | --- | --- |
| OpenChart's story runtime supports the step changes listed under Must | Medium | Build one story by hand with `createChartStory` for each change type before designing the strip |
| Authors understand "a step is a difference from the base" | Medium | Prototype test with five authors; the fallback is full snapshots per step |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Scrolling embeds break inside CMS templates (sticky positioning inside iframes and overflow containers) | High | High | Standalone page is the primary scrolly output; the embed requires the script variant and falls back to slideshow |
| Steps silently go stale when the chart changes | Medium | High | Validate every step on each save and flag broken ones in the strip and in the publish checks |
| Scope grows toward a presentation tool | Medium | Medium | Hold to one chart with steps; second-chart steps are the only extension considered |

## Open questions

- [ ] Does a story live inside a chart project, or is it its own library item that references charts? Inside the chart is simpler and matches v1 scope; a separate item is needed once stories span charts.
- [ ] Should captions support links and emphasis, or plain text only?

## Handoff

### For technical planning

**Problem:** charts are single frames.
**Goal:** step-based stories authored in the editor and published as slideshow or scrolling story through the existing pipeline.
**Scope:** the Must have list above; the Won't have list is the boundary.
**Success criteria:** authoring time, no developer, reader performance, robust base edits, fallbacks (targets in the table above).

Where to start:

1. Read the `StorySpec`, `StoryStep` and `StorySpecPatch` types in `@opendata-ai/openchart-vanilla/story` and build a three-step story by hand to learn what patches animate.
2. Add an optional `story` section to the project envelope holding steps as patches against the base spec. Derive the patch for a step by diffing the edited spec against the base.
3. Add an "editing step N" mode to the editor state so the existing controls write to the step's patch instead of the base.
4. Extend the embed runtime from RFC 11 with a story entry that loads `createChartStory`, and a scroll entry using `createScrollDriver`, each loaded only for stories.
5. Replace the "Preview through" slider with the time cutoff step change.

Technical constraints: story code must not add weight to ordinary chart embeds.

Dependencies: OpenChart's story module, annotations from RFC 07, the embed runtime from RFC 11, and publishing from RFC 13 for hosted stories.

### For design (ce:design)

Experience qualities: effortless, powerful.
Reference products: Keynote's Magic Move for the authoring model, Flourish stories for transitions, The Pudding and Reuters Graphics for scrolling layouts.
Key interactions: adding a step, the indication of which step is being edited, Play, and the phone layout of the scrolling story.
