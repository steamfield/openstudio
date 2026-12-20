# 23. Animated chart changes

> **Status:** Partly implemented in OpenChart. Baseline checked at 9.17.0 on 2026-12-14.
> **Author:** Riley Hilliard
> **Date:** 2026-12-01
> **Depends on:** nothing in OpenStudio. Lands as OpenChart releases, tracked with the other engine items in [21](21-openchart-engine-work.md).
> **Size:** M in OpenChart

## TL;DR

When an author or assistant edits a chart, animate the change so the author can follow it. This plan covers a single update, including undo and redo. [Timed sequences](archive/29-timed-chart-sequences.md) and [reader-driven stories](17-stories-and-scrollytelling.md) reuse the engine's transition work. They own their own navigation and timing. Ordinary edits never create steps.

## Problem

An assistant reply can change five things at once. The "What changed" list names them. When a part still jumps, the author has to compare before and after from memory. Undo, redo and inspector edits need the same visual continuity.

An overlay in OpenStudio that crossfades a snapshot of the old chart was considered and rejected. It can't follow canvas-rendered marks, maps or tables. It breaks when the paper resizes. It would differ from the embed and the exported image. And it is the editor drawing over the chart, which plans 21 and DESIGN.md rule out.

## What OpenChart does today (9.17.0)

- `AnimationSpec` has enter, update and exit phases, presets, springs and stagger. Eligibility depends on the spec, layout, motion preferences and mark budget. The default update cap is 500 in SVG and 20,000 in canvas mode.
- In `packages/vanilla/src/transition/`, `gate.ts` checks geometry, color and annotation changes. `chrome-tweens.ts` builds color, axis tick, gridline and annotation tweens. Added annotations fade in. Removed annotations disappear immediately. Verify each case below against this baseline before scheduling work.
- `beginManualUpdate` can step an eligible transition. [Plan 29](archive/29-timed-chart-sequences.md) needs repeatable sampling in both directions, including entry and exit. Implement shared fixes once upstream. Ordinary updates keep the exit delay in `updateTimeline`. Only [authored sequences](archive/29-timed-chart-sequences.md#what-works-today) must fit every exit inside the duration the author chose.
- Static images and server pictures are settled renders. OpenChart also has separate animated export APIs.

## Target behavior and remaining verification

For each item, verify what already works and extend `update` where needed. Respect `animation: false` and reduced motion. The timed line chart needs keyed lines, synchronized axes and fading annotations. Text changes, legend reflow, mark-type changes and chart resizing can ship independently.

| Item | Behavior |
| --- | --- |
| Text crossfade | Title, subtitle, notes, source and axis titles crossfade when their text changes, with no layout jump when their height changes |
| Color tween | Mark fills and strokes interpolate when the palette, a color field mapping or a highlight changes, the way positions do on a data update |
| Axis transition | Ticks and gridlines move to their new scale positions; new ticks fade in and dropped ones fade out |
| Legend transition | Entries that stay move to their new places; added and removed entries fade |
| Annotation transition | Notes, ranges and reference lines move with the scale; edited text crossfades; added ones fade in and removed ones fade out |
| Mark-type change | A change of mark type (bar to line) crossfades the two renders, since there is no shared geometry to tween |
| Size change | When the chart's height changes, the frame tweens to the new height instead of jumping |

## Success criteria

| Criterion | Measure |
| --- | --- |
| Changes are visible | Each item above has a fixture in OpenChart's visual tests showing a mid-transition frame |
| One picture | The end frame equals a fresh render of the new spec, in every output |
| Off means off | `animation: false` and reduced motion swap instantly, with no intermediate frames |
| Budget | A 500-mark chart's update stays at 60fps on the reference low-end device |

## For OpenStudio

For ordinary edits, once a release ships, upgrade OpenChart and check that assistant changes, undo and redo animate in the preview. The preview already passes the spec's `animation` through `mountVisualization`.
