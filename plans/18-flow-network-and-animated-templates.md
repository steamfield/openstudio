# 18. Flow, race and seat charts

> **Status:** DRAFT
> **Author:** Riley Hilliard
> **Date:** 2026-11-27
> **Phase:** 3 (beyond Datawrapper)
> **Depends on:** 04 (data shapes), 05 (chart catalog), 08 (geography matcher and choropleth controls, for the tile map), 11 (export), 21 (treemap layout, static Sankey)
> **Size:** L
> **Design boards:** none yet on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z). Add boards there before interface work starts.

## TL;DR

Add the chart types people go to Flourish for: Sankey diagrams, bar chart races, treemaps, US tile maps and parliament charts, with network graphs next. OpenChart already renders all but the treemap, which is engine work tracked in RFC 21. They sit outside the standard chart model, so each needs its own data mapping and controls in the editor.

## Problem

### Who

An author with a story that standard charts tell badly: where a budget goes, how a ranking changed over twenty years, how seats are split after an election, how each US state compares without Texas dominating the map.

### What

These authors cannot make any of these in OpenStudio or in Datawrapper, so they use Flourish, and their organization ends up paying for and maintaining two chart tools.

### Evidence

- The editor accepts only standard charts, tables and maps: `SupportedSpec` is `ChartSpec` plus the table and map specs (`src/Preview.tsx:24-27`).
- OpenChart's `VizSpec` also includes `SankeySpec`, `RaceSpec`, `TileMapSpec`, `GraphSpec` and `BarListSpec`, with `createSankey`, `createRace`, `createTileMap` and `createGraph` in the vanilla package, a `parliament` mark, `createYouDrawIt`, and a GIF export module.
- Flourish's template list includes Sankey, bar chart race, line chart race, parliament, network, hierarchy, chord, radar and word cloud. The bar chart race is the template Flourish is best known for.
- Datawrapper offers none of Sankey, race, parliament or network. Its election donut is the nearest thing to a seat chart.
- OpenChart has no hierarchy layouts (treemap, sunburst, circle packing), chord diagrams, radar charts or word clouds. Those cannot be added in the editor alone. Hierarchy layouts are being added to OpenChart (RFC 21), treemap first.

### Why now

After Phases 1 and 2, OpenStudio covers Datawrapper's daily work. These types are what remains between "replaces Datawrapper" and "replaces Datawrapper and most of what we used Flourish for".

## Solution

### Jobs to be done

When my data is a flow, a ranking over time or a set of seats, I want the chart type that fits it, so I do not have to force it into bars.

- **Functional:** Pick the type, map columns, adjust.
- **Emotional:** It looks as good as the ones I have seen from larger newsrooms.

### Core experience

The chart gallery from RFC 05 gains a "More" group with five new tiles. Each behaves like any other chart type: the Data step shows what columns it needs, Refine shows controls for that type, and titles, themes, export, embed and publishing all work unchanged.

Sankey needs three columns: from, to and amount. Refine offers node order (automatic or manual by dragging nodes on the canvas), color by source, target or a fixed color, label position and value format. Rows that would create a loop are reported with the offending rows.

Bar chart race needs a category, a time column and a value. Data can be long or wide; "Stack columns" from RFC 04 converts wide tables. Refine offers how many bars to show, time per period, the large time label, value labels, and category colors or images. The canvas has play, pause and a scrubber, and readers get the same controls. Export adds GIF, and the static fallback shows the final frame.

US tile map needs a state column and a value. States are matched by name, postal code or FIPS code with the same match report as RFC 08. Refine shares the color scale controls from choropleth maps.

Parliament needs a party and a seat count. Refine offers party colors, order, the arc shape and whether to show a majority line with its label.

Treemap needs one or two category columns and a value. With two, the first groups the second. Refine offers color by group or by value, label content (name, value, share) and a minimum size below which labels are hidden. Negative values are reported, since area cannot show them.

A network graph needs two tables, nodes and links, which the Data step presents as two tabs. It is the first type that needs more than one table.

#### Entry point

A "More" group in the chart gallery (RFC 05). Fit hints point to these types when the data matches, for example two category columns and a number for Sankey.

#### Happy path

1. An author pastes three columns: department, program, budget.
2. In the gallery, Sankey is marked as a good fit because the data has two category columns and a number. They pick it.
3. The diagram appears. They drag one node up to reduce crossings and set color by source.
4. They add a title, publish and embed.

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| Sankey data contains a cycle | "These rows form a loop: A to B, B to A", with the rows highlighted in the grid | Remove or merge rows |
| Race data has gaps for some periods | Missing values are interpolated, with a notice saying how many; an option to treat them as zero | Choose the behavior |
| Tile map rows do not match a state | The match report from RFC 08 with per-row fixes | Fix names |
| Parliament seat counts are not whole numbers | The offending rows are listed | Fix the data |
| A race has more periods than can play in a reasonable time | A notice with the total duration and a suggestion to raise the speed or reduce periods | Adjust |

### What this is not

- Not sunburst, circle packing, chord, radar or word cloud. Treemap is the one hierarchy chart in scope; the rest wait for evidence that teams want them.
- Not Flourish's non-chart templates: quizzes, cards, photo sliders, countdowns.
- Not 3D. OpenChart has a 3D graph module; it is not planned for the editor.
- Not a custom template system.

## Research

### Competitive patterns

| Product | Approach | Strength | Weakness |
| --- | --- | --- | --- |
| Flourish | Each template has its own data sheet layout and its own long settings list | Very wide range; the race and Sankey templates are the best known anywhere | Every template feels like a different product; settings are a long uncurated list |
| Datawrapper | None of these types | n/a | Authors need a second tool |
| RAWGraphs | Sankey, alluvial and others with drag-to-map columns | Free, clear column mapping | Static SVG only, no publishing, no interactivity |
| SankeyMATIC | Text-based Sankey builder | Fast for one job | One chart type |

### User expectations

Authors arriving from Flourish expect the race to play in the editor and to export as video or GIF. They expect Sankey nodes to be draggable. The place to exceed Flourish is consistency: these types use the same steps, the same text fields, the same themes and the same publish flow as every other chart, with a short curated control list instead of a settings dump.

## Scope

### Must have (v1)

- [ ] Sankey with node dragging, color modes and cycle detection
- [ ] Bar chart race with playback controls for author and reader, and a final-frame fallback
- [ ] US tile map sharing choropleth controls
- [ ] Parliament chart with majority line
- [ ] Treemap with one level of grouping, once OpenChart has the layout (RFC 21)
- [ ] Gallery fit hints for each new type
- [ ] Titles, themes, export, embed and publishing working for all five; Sankey needs static rendering from RFC 21 for its fallback image

### Should have

- [ ] Network graph, with the two-table Data step
- [ ] GIF export for races
- [ ] Line chart race
- [ ] Time-animated maps, using OpenChart's map playback (deferred here from RFC 08)
- [ ] "You draw it" charts, where the reader guesses a line before the data is revealed
- [ ] Images or flags on race bars

### Won't have (this version)

- [ ] Sunburst, circle packing, chord, radar, word cloud. No evidence of demand yet; treemap comes first.
- [ ] 3D graphs. They are hard to read and hard to make accessible; the 2D network comes first.
- [ ] Quiz, cards and other non-chart templates. They are content formats, and this is a chart tool.

## Success criteria

| Metric | Target | Measurement |
| --- | --- | --- |
| Time to first chart | Each of the five types from pasted data to a correct render in under 2 minutes | Timed task per type |
| Consistency | No new type introduces a step, text field or publish option that standard charts lack | Design review against DESIGN.md |
| Race playback | 20 bars over 50 periods holds 50 frames per second on a mid-range laptop and plays correctly in the embed | Performance test |
| Flourish replacement | 3 of 3 pilot teams that hold a Flourish subscription for these types can reproduce their last five such charts | Pilot review |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
| --- | --- | --- |
| OpenChart's Sankey, race, tile map and parliament renderers are production quality | Medium | Build one of each from real published examples before committing the scope |
| These five cover most of what teams use Flourish for | Low | Ask pilot teams to list their last 20 Flourish projects by template |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Each non-standard spec bypasses editor features built for `ChartSpec` (annotations, design checks, direct editing) | High | Medium | List per type which features apply; hide the rest instead of half-supporting them |
| The two-table model for networks complicates the project file and the grid | Medium | Medium | Networks are a Should; design the envelope for named tables in version 2 so it does not change again |
| The treemap's engine work is not ready when the rest of this spec is | Medium | Low | The other four types ship without it; the tile appears when the engine release lands |
| GIF export is slow or large | Medium | Low | Offer it with a size and duration estimate before rendering |

## Open questions

- [ ] Should a race be a chart type, or a playback option on a bar chart with a time column? OpenChart has both `RaceSpec` and `PlaybackConfig`.

## Handoff

### For technical planning

**Problem:** the editor accepts three spec families; OpenChart renders eight.
**Goal:** five more chart families authored through the same steps, registry and publish pipeline.
**Scope:** the Must have list above; the Won't have list is the boundary.
**Success criteria:** time to first chart, consistency, race playback, flourish replacement (targets in the table above).

Where to start:

1. Widen `SupportedSpec` and `isSupported` (moved out of `src/Preview.tsx` by RFC 05) and add `createSankey`, `createRace` and `createTileMap` to the shared mount module from RFC 11.
2. Add registry entries (RFC 05) for each type with its column roles, fit rule and control list. The registry is where a type declares which editor features apply to it.
3. Build each type's column mapping on the Values and role model from RFC 05, and reuse the geography matcher from RFC 08 for the tile map.
4. Extend the embed runtime with lazy entries per type, and use `renderRaceStaticSVG` for the race fallback.
5. For networks, add named tables to the project envelope.

Technical constraints: new types must not increase the size of the standard chart embed.

Dependencies: OpenChart's Sankey, race and tile map renderers, the registry from RFC 05, the matcher from RFC 08, and envelope version 2 from RFC 04.

### For design (ce:design)

Experience qualities: obvious, powerful.
Reference products: Flourish's race and Sankey templates for output quality, RAWGraphs for column mapping.
Key interactions: dragging Sankey nodes, race playback and scrubbing, the two-tab data view for networks.
