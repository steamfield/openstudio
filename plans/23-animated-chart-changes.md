# 23. Animated chart changes

> **Status:** Plan only (2026-12-01). The OpenStudio side is done: assistant replies fade in and the changed inspector section flashes. Everything below is OpenChart work.
> **Author:** Riley Hilliard
> **Date:** 2026-12-01
> **Depends on:** nothing in OpenStudio. Lands as OpenChart releases, tracked with the other engine items in [21](21-openchart-engine-work.md).
> **Size:** M in OpenChart

## TL;DR

When the assistant (or the author) changes a chart, the reader should see what moved. OpenChart already tweens marks on a data update. Everything else about a chart, such as its title, colors, axes, annotations, legend and chart type, swaps in a single frame. This plan adds transitions for those parts to OpenChart's `animation.update` phase, so the editor preview, the embed and anyone using OpenChart directly get them from the spec. OpenStudio adds no animation of its own to the chart: DESIGN.md rule 6 keeps chart motion in the engine.

## Problem

An assistant reply can change five things at once. The "What changed" list names them, but the chart itself jumps, so the author has to compare before and after from memory. The same jump happens on undo and redo and on every inspector edit. In the editor, a jump reads as "something changed somewhere". A transition shows what changed and where.

An overlay in OpenStudio that crossfades a snapshot of the old chart was considered and rejected. It can't follow canvas-rendered marks, maps or tables. It breaks when the paper resizes. It would differ from the embed and the exported image. And it is the editor drawing over the chart, which plans 21 and DESIGN.md rule out.

## What OpenChart does today (9.7.1)

- `AnimationSpec` on the spec has `enter`, `update` and `exit` phases, presets, springs and stagger.
- `update` tweens marks that share an identity key across a data change, up to `maxMarks` (500 by default for charts).
- `exit` fades removed marks. `enter` plays on first render, triggered on mount or when the chart scrolls into view.
- Export and server rendering never animate.

## What to add

Each item extends `update` and follows the spec's `animation` setting, including `false` and reduced motion.

| Item | Behavior |
| --- | --- |
| Text crossfade | Title, subtitle, notes, source and axis titles crossfade when their text changes, with no layout jump when their height changes |
| Color tween | Mark fills and strokes interpolate when the palette, a color field mapping or a highlight changes, the way positions do on a data update |
| Axis transition | Ticks and gridlines move to their new scale positions; new ticks fade in and dropped ones fade out |
| Legend transition | Entries that stay move to their new places; added and removed entries fade |
| Annotation transition | Notes, ranges and reference lines move with the scale; edited text crossfades; added ones fade in |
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

Nothing to build. Once a release ships, upgrade OpenChart and check that assistant changes, undo and redo animate in the preview. The preview already passes the spec's `animation` through `mountVisualization`.
