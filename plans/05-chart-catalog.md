# 05. Chart type gallery and catalog

> **Status:** DONE (2026-11-30). Merged to main and pushed (`catalog-phase-1` to `catalog-phase-5`, `catalog-final`); see [sprint-chart-catalog.md](sprint-chart-catalog.md). Follow-ups land on `fix/catalog-follow-ups` (see that plan's Log)
> **Technical RFC:** [technical/05-chart-catalog.md](technical/05-chart-catalog.md) (reviewed 2026-11-29)
> **Execution plan:** [sprint-chart-catalog.md](sprint-chart-catalog.md) (critiqued, not started)
> **Author:** Riley Hilliard
> **Date:** 2026-11-27
> **Phase:** 1 (core editor, no server)
> **Depends on:** 02 (Chart type tab), 04 (multi-column series), 20 (chart type in the project)
> **Size:** L
> **Design boards:** on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), each at `project/<Name>.dc.html` (local mirror `plans/design/mocks/<Name>.dc.html`): `NoData` (Visualize before any data); `ChartType` (Chart type, suggestions in a row); `ChartTypeTags` (Chart type, suggestions as tags); `Phone` (Visualize on a phone); `Pickers` (Field and color pickers); `DataRecipe` (Data, a recipe step broken after a replace); `ColumnsValues` (Chart type, five series and the Values picker open); `ColumnsRoles` (Columns roles, repeated categories and tile focus); `PhoneSheets` (Chart type, Annotate and Publish on a phone).

## TL;DR

Replace the eight "compositions" in a dropdown with a visual gallery of named chart types that covers Datawrapper's catalog. Most of the work is editor surface: OpenChart already renders pies, waffles, beeswarms, calendars, parliaments, bar lists and layered charts that the editor never offers.

## Problem

### Who

An author who knows the chart they want by name ("stacked bar", "donut", "dot plot") and looks for it in a list.

### What

Authors cannot make common chart types, and cannot find the ones that exist, so they go back to Datawrapper for anything beyond a basic line or bar.

### Evidence

- The editor offers Bars, Lines, Area, Scatter, Lollipop, Interval, Histogram and Table, in a `<select>` inside a collapsed section (`src/composition.ts:12-21`, `src/ChartControls.tsx:42-58`).
- There is no pie or donut, no stacked bar or stacked column option, and no explicit bar versus column choice. Orientation follows from which field is on X.
- Datawrapper lists 23 chart types: area, arrow plot, bar, bullet bars, column, donut, dot plot, dual axis, election donut, grouped bars, grouped column, line, multiple columns, multiple donuts, multiple lines, multiple pies, pie, range plot, scatter, split bars, stacked bars, stacked column and waterfall.
- OpenChart 9.2.2 defines marks `bar`, `line`, `area`, `point`, `circle`, `arc`, `text`, `rule`, `tick`, `rect`, `lollipop`, `beeswarm`, `range`, `errorbar`, `waffle`, `calendar`, `parliament`, `histogram` and `density`, plus `LayerSpec`, `BarListSpec` and facets. `isSupported` in `src/Preview.tsx:25` admits only single-mark charts, tables and maps.

Coverage of Datawrapper's 23 today, counting generously: bar, line, area, scatter, range plot, and grouped bars by way of a series field. About 6 of 23.

### Why now

Chart type is the first Visualize tab in RFC 02. An eight-item gallery would make the new frame look empty.

## Solution

### Jobs to be done

When I know what kind of chart I need, I want to pick it by picture and have my columns land in the right places, so I see my data in that shape immediately.

- **Functional:** Pick, auto-assign, adjust.
- **Emotional:** No fear of picking wrong, since switching is free.

### Core experience

The Chart type tab shows a grid of tiles with a small drawing and a name, grouped as Bars, Columns, Lines and areas, Parts of a whole, Distribution, Correlation, and Tables and maps. Above the grid, "Suggested for your data" shows up to three tiles. Suggestions come from the shape of the data alone (how many date, category and number columns it has), so they need nothing from the author. One optional field above them, "What do you want to show?", narrows the suggestions with choices such as change over time, comparison, share of a whole or relationship. When the assistant is set up (RFC 19), the same field accepts a request in plain words.

Picking a tile assigns columns automatically: the first date or text column as the category, numeric columns as values. Above the gallery, a "Columns" section shows the assignment (order settled in the technical RFC's Open decisions, item 1) as labeled pickers (Labels, Values, Group by) that the author can change. Values accepts several columns, which is how wide data becomes several series without the author reshaping anything.

A tile whose requirements are not met is dimmed. Its tooltip says what is missing: "Needs two numeric columns."

Switching type keeps the title, description, source, colors assigned to named series, and any annotation whose anchors still exist on the new axes.

#### Entry point

The Chart type tab is the first tab of Visualize and opens the first time a chart has data. Changing the type later happens in the same tab; chart type selection lives nowhere else in the editor.

#### Happy path

1. The author arrives from the Data step with a year column and five numeric columns.
2. "Line chart" is suggested first and already selected; the canvas shows five lines.
3. The author clicks "Stacked area". The canvas updates and series colors carry over.
4. The author removes one column from Values.

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| Type needs columns the data lacks | Dimmed tile with the reason | Pick another, or return to Data |
| Several rows share a category and series | A notice on the canvas: "12 categories repeat. Sum them, average them, or show a table" with one-click fixes | Choose one; it becomes a recipe step (RFC 04) |
| Too many categories for the type (a pie with 40 slices) | The chart renders, and a check appears in Publish | Group small values into "Other" |

### What this is not

- Not maps (RFC 08), tables (RFC 09) or Flourish-style templates such as sankey and race (RFC 18).
- Not per-type styling controls. Those are RFC 06.
- Not user-defined chart types or a template SDK.

## Research

### Competitive patterns

| Product | Approach | Strength | Weakness |
| --- | --- | --- | --- |
| Datawrapper | Icon grid of 23 types in the first Visualize tab; switching keeps data and text | Switching is instant and safe | Stacked, grouped and split variants are separate types, which makes the grid long |
| Flourish | Template chosen before data; one "Line, bar, pie" template has a chart type setting with a dozen modes | One template covers many shapes | Type switch is a dropdown in a settings group, easy to miss |
| Google Sheets | Dropdown with icons and a "Suggested" section | Suggestions help novices | Poor defaults |

### User expectations

Authors expect a picture grid, expect variants like "stacked" to be findable by name, and expect switching not to lose work. Follow Datawrapper: each named variant gets its own tile, even though several share one mark underneath.

## Scope

### Must have (v1)

- [ ] Chart type registry: each entry declares its requirements, column roles, a build function and a thumbnail
- [ ] Gallery UI with groups, suggestions, dimmed tiles with reasons, and keyboard navigation
- [ ] Columns section with a multi-column Values role
- [ ] Types: bar, stacked bar, grouped bar, split bars, column, stacked column, grouped column, line, area, stacked area, pie, donut, scatter (with optional size for bubbles), dot plot, range plot, lollipop, histogram, table
- [ ] Small multiples toggle for line, column, pie and donut (covers multiple lines, columns, pies and donuts)
- [ ] Type switching that keeps text, series colors and compatible annotations

### Should have

- [ ] Arrow plot, bullet bars, waterfall, dual axis, election donut, as each is verified or built in OpenChart (RFC 21)
- [ ] Beeswarm, waffle, calendar heatmap, bar list, density
- [ ] "Group small values into Other"

### Won't have (this version)

- [ ] Treemap. It arrives with RFC 18 once OpenChart has the layout (RFC 21).
- [ ] Sunburst, radar, chord, word cloud. OpenChart has no mark for them and no team has asked.
- [ ] Combination charts built by hand from layers. Dual axis covers the common case.

## Success criteria

| Metric | Target | Measurement |
| --- | --- | --- |
| Catalog parity | 18 of Datawrapper's 23 chart types can be built from a CSV with no JSON editing; 23 of 23 after the Should list | One fixture and one e2e smoke test per type |
| Auto-assignment | For 15 of 20 fixture datasets, the first suggestion renders a sensible chart with no column changes | Fixture review |
| Switch safety | Title, description, source and series colors survive every switch between types in the same group | Unit test over the registry |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
| --- | --- | --- |
| OpenChart can express all Must types with existing marks, stacking and facets | Medium | A two-day spike writing one spec per type against 9.2.2 before any UI work |
| Waterfall, dual axis, arrow plot, bullet bars and election donut need engine work or `LayerSpec` | Medium | The same spike records which; engine changes are tracked upstream in OpenChart |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| The registry turns into a second chart grammar | Medium | High | Entries only build ordinary `VizSpec` objects; the project saves only the chosen `chartType` id (RFC 20), never registry contents |
| Suggestions need a question that the deleted Suggest tab used to supply (`recommendCompositions` requires a `DesignQuestion`) | High | Medium | Derive a default question from the shape of the data; the optional field above the gallery overrides it |
| Auto-assignment guesses badly and authors blame the tool | Medium | Medium | Always show the Columns section; never hide the assignment |
| 25 tiles overwhelm | Low | Medium | Groups plus the suggested row; test in mocks |

## Open questions

- [ ] Are hand-drawn thumbnails better than thumbnails rendered by OpenChart from tiny sample data? Rendered ones never drift from the engine. Hand-drawn ones read better at 60px.
- [ ] Does the existing rule that repeated observations are never silently summed (`assertCompositionObservations`) stay a hard error, or become the one-click fix described above? Recommendation: the one-click fix, which keeps the rule and removes the dead end.

## Handoff

### For technical planning

**Problem:** 6 of 23 common chart types, chosen from a hidden dropdown.
**Goal:** a gallery covering Datawrapper's catalog, built on specs OpenChart already renders.
**Scope:** the Must have list above; the Won't have list is the boundary.
**Success criteria:** catalog parity, auto-assignment, switch safety (targets in the table above).

Where to start:

1. Run the spike: one hand-written `VizSpec` per target type, rendered in a test page. Record gaps as OpenChart issues.
2. Create `src/charts/registry.ts`. `compositionNames` and `compose()` in `src/composition.ts` are the seed; each branch of `compose` becomes a registry entry. Keep `assertCompositionObservations` as the shared guard.
3. Implement the multi-column Values role as a `FoldTransform` step in the recipe from RFC 04, so the chart still sees long data. Mark the step as owned by Columns (RFC 20), so it is edited here and cannot be deleted from the Data step.
4. Widen `SupportedSpec` and `isSupported` in `src/Preview.tsx:24-27` to include `LayerSpec` and `BarListSpec`, and mount them with `createChart` and `createBarList`. Move both out of `Preview.tsx` into a module with no React import, since `src/project.ts` depends on them.
5. Replace `CompositionControl` (`src/ChartControls.tsx:23-108`) with the gallery and Columns section. `src/PatternThumbnail.tsx` shows the current thumbnail approach.

Technical constraints: Every type is expressed as an OpenChart spec that the installed version validates; the editor adds no rendering of its own.

Dependencies: none new.

### For design (ce:design)

Experience qualities: obvious, safe.
Reference products: Datawrapper's chart type grid.
Key interactions: tile selection, the dimmed-tile tooltip, the Values multi-picker.
