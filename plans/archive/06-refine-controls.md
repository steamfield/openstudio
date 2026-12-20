# 06. Refine: axes, colors, labels and sorting

> **Status:** DONE (2026-11-30): shipped with 07 through `plans/archive/sprint-refine-annotate.md`, phases tagged `ra-phase-1` to `ra-phase-10` and `ra-final`, merged to main. Editor phone layouts were dropped (laptop-only editor, README decision 2026-11-30). Follow-ups are in the sprint Log and the README's next-action column
> **Technical RFC:** [technical/06-refine-controls.md](technical/06-refine-controls.md) (reviewed 2026-11-29)
> **Execution plan:** not written yet; write it from the RFC under `ce:deliver` when work starts
> **Author:** Riley Hilliard
> **Date:** 2026-11-27
> **Phase:** 1 (core editor, no server)
> **Depends on:** 01 (controls), 02 (Refine tab), 05 (registry), 20 (operations), 21 (locale)
> **Size:** L
> **Design boards:** on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), each at `project/<Name>.dc.html` (local mirror `plans/design/mocks/<Name>.dc.html`): `Main` (Refine); `Selected` (Refine, axis selected on the chart); `RenderError` (Chart could not be drawn); `Phone` (Visualize on a phone); `Pickers` (Field and color pickers); `RefineHighlight` (Refine, a series selected on the chart and highlighted); `RefineBars` (Refine, stacked columns in a hand-set order); `RefineVariants` (Refine variants: dates, invalid range, donut, scatter, color notes).

## TL;DR

Give authors the styling controls they use on every chart: axis ranges and ticks, palettes and highlight colors, number and date formats, label placement, sorting, and legend position. Drive the Refine tab from a per-chart-type control list so each type shows only what applies to it.

## Problem

### Who

An author with a correct chart that does not yet look the way their publication's charts look.

### What

Authors cannot make routine adjustments (set the Y axis maximum, gray out all series but one, sort bars by value, put a unit after a number), so the output looks like a default and they cannot match house style.

### Evidence

What Refine-type controls exist today, all in `src/ChartControls.tsx`:

| Area | Today | Missing |
| --- | --- | --- |
| Axes | Field, title, show or hide, zero baseline | Min and max, tick count or interval, grid lines on or off, log scale, axis position, swap axes |
| Number format | Seven presets in a select (`:109-117`) | Decimals, prefix and suffix, multiply or divide, date formats |
| Color | "Color by" field, one native color input per series, up to 20 (`:337-355`) | Palettes, theme swatches, highlight one and mute the rest, color by value, one color for all |
| Labels | Density (auto, all, endpoints, none), endpoint labels on lines | Position, per-series on or off, value plus name |
| Sorting | Source, ascending or descending by category name (`:263-293`) | Sort by value, reverse, drag to reorder |
| Lines | Nothing (`seriesStyles` exists in specs but has no control) | Width, dashes, interpolation, point symbols |
| Bars | Nothing | Thickness, gap, stacked versus grouped versus percent |
| Legend | Nothing (`LegendConfig` exists in OpenChart: position, columns, show, exclude) | All of it |

Controls are 34 native selects and text inputs in nested `<details>`, which is the density and scanning problem RFC 01 describes.

### Why now

It follows the gallery directly. A catalog of 18 chart types with seven number formats and no axis range is not usable for publication.

## Solution

### Jobs to be done

When my chart is right but looks generic, I want to adjust how it reads without hunting, so it matches my publication.

- **Functional:** Find the control, change it, see the result at once.
- **Emotional:** Being in control of the details.

### Core experience

Refine shows four to six sections depending on chart type, in a fixed order: Axes, Colors, Labels, the type's own section (Lines, Bars, Slices), Sorting, Legend. Sections are open by default and short. A section a chart type does not use is not rendered.

Controls worth describing:

- Axis range: two number inputs showing the automatic value as placeholder text. Typing overrides it; clearing returns to automatic.
- Number format: a small builder with decimals, thousands separator, prefix, suffix and "show as percent", with a live example using a real value from the data. Separators and month names follow the chart's output locale (RFC 10).
- Colors: a palette picker offering the theme's palettes, then a row per series or category with a swatch. The swatch opens a picker showing theme colors first and a custom hex input second. "Highlight" mode sets one or more series to full color and the rest to the theme's muted gray.
- Sorting: a segmented control (as in data, by value, by name) plus a drag list for manual order.

Every change applies immediately and is one undo step.

#### Entry point

The Refine tab in Visualize, next to Chart type. Its sections are the ones the current chart type declares, so an author never sees a control that does nothing for their chart.

#### Happy path

1. The author opens Refine on a line chart with five series.
2. In Colors they choose Highlight and pick "Amazon". Four lines turn gray.
3. In Axes they type 700 as the Y maximum.
4. In Labels they add a `$` prefix and `bn` suffix; the example reads "$638bn".

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| Axis minimum above maximum | The field is marked invalid; the chart keeps the last valid range | Correct the value |
| Range cuts off data | A check in Publish: "3 points fall outside the Y axis" | Widen the range or accept |
| Low contrast between a custom color and the background | Inline note under the swatch with the ratio | Pick another color |
| More than 12 categories on a categorical palette | Note: "Colors repeat after 12. Consider highlighting a few." | Switch to Highlight |

### What this is not

- Not themes. Fonts, default palettes and logo are RFC 10.
- Not annotations or text (RFC 07).
- Not arbitrary CSS or per-element styling. If a setting is not in OpenChart's spec, it is not a control.

## Research

### Competitive patterns

| Product | Approach | Strength | Weakness |
| --- | --- | --- | --- |
| Datawrapper | Refine tab with per-type sections; "customize colors" opens a per-series list; number format dropdown with custom entry; custom range inputs | Sections match the chart in front of you | Long scroll on complex types |
| Flourish | Settings accordion generated from the template's settings file, with a search box | Exhaustive | Twenty-plus collapsed groups; finding a setting takes a search |
| Figma | Inspector sections with compact rows, label left and control right | Dense and scannable | Assumes design vocabulary |

### User expectations

Authors expect the controls to be grouped by what they change on the chart, with sensible automatic values they can override and clear. They expect color picking to start from their theme. Flourish's generated accordion is a warning about what a schema-driven panel looks like with no curation, so section order and contents are curated per type.

## Scope

### Must have (v1)

- [ ] Control lists per chart type in the registry, rendered into fixed sections
- [ ] Axes: range, grid lines, title, show or hide, swap orientation where the type allows
- [ ] Number format builder; date format picker
- [ ] Palette picker, per-series and per-category color, single color, Highlight mode
- [ ] Every control calls a named operation from RFC 20, so the assistant and the API can make the same change
- [ ] Labels: show or hide, position, format
- [ ] Sorting by value and by name, reverse, manual order
- [ ] Stack mode for bars, columns and areas (grouped, stacked, percent)
- [ ] Line width and dash per series; legend position and visibility

### Should have

- [ ] Log scale, tick interval
- [ ] Color by numeric value with a sequential palette
- [ ] Bar thickness and gap; line interpolation and symbols
- [ ] Contrast notes on custom colors
- [ ] A note when a chart draws more marks than its type shows legibly (for example over about 300 bars or a few dozen lines), with the thresholds set per chart type and encoding. Datawrapper warns the same way. Added 2026-11-29 from the RFC 04 grid discussion; it may sit better in Publish checks or in OpenChart, which the RFC decides

### Won't have (this version)

- [ ] Conditional formatting rules ("red if below zero"). Useful, but it needs a rule builder.
- [ ] Per-point overrides. Highlight mode covers the common case, and one-off styling is hard to keep valid when the data changes.

## Success criteria

| Metric | Target | Measurement |
| --- | --- | --- |
| House-style match | A designer recreates three reference charts from a real publication with no JSON editing | Side-by-side review |
| Findability | 5 of 5 test users set a Y maximum and highlight one series in under 30 seconds each | Moderated test |
| Panel length | No chart type's Refine tab exceeds two screens at 900px height with all sections open | Screenshot test |
| Round trip | Every control reads back the value it wrote, including for specs imported as JSON | Unit test over the registry's get and set pairs |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
| --- | --- | --- |
| OpenChart's spec already has fields for every Must control | Medium | Check each against the 9.2.2 types during RFC 05's spike; file upstream issues for gaps |
| Highlight mode covers most of what authors want from custom colors | Medium | Count how often test users reach for it |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Control definitions become a large abstraction nobody can read | Medium | Medium | A control is four things: a section, a kind, a getter, and the operation it calls (RFC 20). No conditions language; a control that needs logic is a custom component |
| Controls overwrite settings authored in JSON | Medium | High | Setters spread existing objects, as the current handlers do (`src/ChartControls.tsx:214-217`); the round-trip test covers it |

## Open questions

- [ ] Which locales ship first? Locale-aware output depends on OpenChart honoring its locale argument, which is scheduled ahead of this spec (RFC 21). The list there is a starting guess.
- [ ] Does Highlight mode write explicit colors per series, or does OpenChart need a first-class "muted" series state?

## Handoff

### For technical planning

**Problem:** a handful of styling controls, in native widgets, for a growing catalog.
**Goal:** a curated Refine tab per chart type covering the adjustments authors make on every chart.
**Scope:** the Must have list above; the Won't have list is the boundary.
**Success criteria:** house-style match, findability, panel length, round trip (targets in the table above).

Where to start:

1. Extend the registry from RFC 05 with a `controls` list per type.
2. Break up `ChartControls` (`src/ChartControls.tsx:143-476`). Its inline handlers are the logic to keep; each becomes a getter and a named operation (RFC 20). `setEncoding` at `:153-169` holds the observation guard that must run on every encoding change.
3. Build the format builder to emit d3-format strings, replacing the `formats` list at `:109-117`. Keep showing an unrecognized format as "Custom", as `:131-133` does.
4. Keep `changeSeriesColor` and `seriesColors` in `src/series-style.ts`; the swatch rows call them. Their "one undo step per pick" behavior is covered by `e2e/color-history.spec.ts`.
5. Legend controls write `LegendConfig`; line controls write `seriesStyles`.

Technical constraints: Controls read and write the spec only; the editor never styles the chart outside it.

Dependencies: the color picker parts from RFC 01's headless library.

### For design (ce:design)

Experience qualities: fast, powerful.
Reference products: Datawrapper's Refine tab for grouping, Figma's inspector for row density.
Key interactions: the placeholder-as-automatic number input, the swatch popover, Highlight mode, the drag-to-reorder list.
