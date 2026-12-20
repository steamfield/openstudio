# 17. Stories and scrollytelling

> **Status:** DRAFT, aligned with [timed sequences](archive/29-timed-chart-sequences.md) on 2026-12-14
> **Author:** Riley Hilliard
> **Date:** 2026-11-27
> **Phase:** 3 (beyond Datawrapper)
> **Depends on:** 07 (annotations), 11 (embed runtime), 13 (publishing), 21 (story runtime verification), 29 (shared step model and editor)
> **Size:** L
> **Design boards:** none yet on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z). Add boards there before interface work starts.

## TL;DR

Let readers move through a chart with Next, Previous or scroll. Each step has a caption and a target view. [Plan 29](archive/29-timed-chart-sequences.md) supplies the shared steps and timed playback. This plan adds reader navigation, captions and page layout. [Plan 23](23-animated-chart-changes.md) covers how OpenChart animates ordinary updates.

## Problem

### Who

A reporter or analyst with a chart that needs explaining in stages: first the overall trend, then one line that breaks from it, then the moment something changed. Also presenters who want to walk a room through a chart.

### What

A chart in OpenStudio is a single frame. An author who wants to guide readers through it has to export several images or ask a developer to build a scrolling page.

### Evidence

- The editor has Replay and “Preview through year” in [CanvasToolbar](../apps/web/src/editor/CanvasToolbar.tsx). Neither saves a reader journey.
- OpenChart 9.17.0 ships `createChartStory` and `createScrollDriver`. Its story patches accumulate. A later step that omits an earlier override would inherit it, so the shared base-relative views need an adapter or a new driver.
- [Flourish](https://helpcenter.flourish.studio/hc/en-us/articles/8761559998351-Creating-a-story) demonstrates the duplicate-and-edit pattern. Demand for a scrolling format here still needs testing.

### Why now

Timed charts give authors a way to save the views. A reporter can use those same views to let readers set their own pace. Prototype the reading experience alongside 29 and ship it once the common editor and embed path work.

## Solution

### Jobs to be done

When my chart has more than one thing to say, I want to walk readers through it one point at a time, so they follow the argument instead of decoding the whole chart at once.

- **Functional:** Add steps, write captions, publish.
- **Emotional:** I can tell a story without a developer.

### Core experience

On a supported chart, open **Steps** below the canvas. Choose **Slideshow** or **Scrolling story**. Start with the settled intro, then add, duplicate, reorder or delete steps as in [29](archive/29-timed-chart-sequences.md). Write captions beside the selected view. Editing **Base chart** changes every view that follows the edited setting.

Story formats extend the available view controls with highlight, category filters and a reveal through a date. Each step stores typed differences from the base. Copy the preceding view when adding a step. Selecting an existing step always shows the same target, including after a jump backwards.

Use Next and Previous to preview a slideshow and scroll to preview the pinned page. Changing formats retains the same IDs, captions and timing. Timed mode ignores captions for navigation. Reader-driven formats ignore start times and use the destination transition duration. Flag incompatible steps before switching formats.

In the Publish step the author chooses a format. Slideshow shows the chart with the caption and next and previous controls, and works in any embed. Scrolling story pins the chart while captions scroll past it, each one triggering its step; it is published as a standalone page and as an embed for CMSs that allow full-width blocks.

On a phone the scrolling story places captions over the lower part of the pinned chart. For readers who prefer reduced motion, steps switch without animation. Without scripts, readers see every step as a static image with its caption, in order.

#### Entry point

Use **Steps** in the canvas toolbar. The same strip opens for a timed chart and a story. Format determines whether the inspector offers timing, captions or both.

#### Happy path

1. The author has a line chart of five countries. They press "Add step".
2. They highlight one country and add an annotation at its peak. Caption: "Portugal's rate fell fastest after 2015."
3. They add a third step, set the x axis to 2019 to 2024 and write a second caption.
4. They preview all three views, then go back to check the second caption.
5. In Publish they choose Scrolling story, publish, and paste the embed.

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| A step refers to a series or column that was later removed | The step is flagged in the strip with what is missing | Edit or delete the step |
| A story-only step cannot play in Timed | The step names the unsupported change | Keep this format or edit the step before switching |
| New data arrives through live data and a step's annotation anchor no longer exists | The story is not republished; the owner is notified, as in RFC 14 | Fix the step |
| The CMS column is too narrow for a scrolling story | The embed falls back to the slideshow layout below a set width | None needed |

### What this is not

- Not a slide tool. No free-form layouts, images or text slides in v1.
- Not a page builder. A story is one chart with steps.
- Not video. Export to video or GIF is a Should.
- Audio narration is deferred. Timed playback belongs to [29](archive/29-timed-chart-sequences.md).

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

- [ ] Shared Steps strip from 29 with a caption field and format choice
- [ ] Steps that record highlight, annotations, axis range, category filter and time cutoff as differences from the base chart
- [ ] Caption per step
- [ ] Preview with the reader's navigation and transitions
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
- [ ] Audio or branching. Timed playback uses the driver in 29.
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
| Authors understand which settings follow the base | Medium | Prototype the shared inspector with five authors and test a base edit after reordering |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Scrolling embeds break inside CMS templates (sticky positioning inside iframes and overflow containers) | High | High | Standalone page is the primary scrolly output; the embed requires the script variant and falls back to slideshow |
| Steps silently go stale when the chart changes | Medium | High | Validate every step on each save and flag broken ones in the strip and in the publish checks |
| Scope grows toward a presentation tool | Medium | Medium | Hold to one chart with steps; second-chart steps are the only extension considered |

## Open questions

- [ ] Should captions support links and emphasis, or plain text only?

## Handoff

### For technical planning

**Problem:** charts are single frames.
**Goal:** step-based stories authored in the editor and published as slideshow or scrolling story through the existing pipeline.
**Scope:** the Must have list above; the Won't have list is the boundary.
**Success criteria:** authoring time, no developer, reader performance, robust base edits, fallbacks (targets in the table above).

Start with the shared `project.sequence` in [29](archive/29-timed-chart-sequences.md). Keep the existing reserved `story` array opaque. Add captions keyed to the reserved `intro` ID and subsequent step IDs and extend the view schema with the story controls. Let the same operations, inspector and assistant edit them.

The [division of work in 29](archive/29-timed-chart-sequences.md#where-the-work-belongs) also applies here. Studio owns the captions and page layout. Map the index from `createScrollDriver` to the stable step ID and let OpenChart resolve and draw that view. Verify jumps in both directions against the resolved target, especially when a previous view hid a series. Never pass base-relative overrides straight to cumulative `StoryStep.spec`. Load reader navigation and pinned layout only for story output. Keep the temporary preview year separate from a saved time cutoff.

Technical constraints: story code must not add weight to ordinary chart embeds.

Use the shared model and editor in 29, OpenChart’s story module, annotations from 07, the embed runtime from 11 and publishing from 13 for hosted stories.

### For design (ce:design)

Experience qualities: effortless, powerful.
Reference products: Keynote's Magic Move for the authoring model, Flourish stories for transitions, The Pudding and Reuters Graphics for scrolling layouts.
Key interactions: adding a step, the indication of which step is being edited, reader navigation, and the phone layout of the scrolling story.
