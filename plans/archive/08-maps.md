# 08. Maps: choropleth and symbol

> **Status:** Done 9 December 2026. [Technical RFC](technical/08-maps.md) · [Delivery and follow-ups](deliver-maps.md)
> **Author:** Riley Hilliard
> **Date:** 2026-11-27
> **Phase:** 2 (a desk can run on it), after 13
> **Depends on:** 02, 04 (data), 05 (gallery), and engine work in OpenChart: `plans/requests/datawrapper-grade-maps.md` in tryopendata/openchart (written 2026-12-08, seven asks; projections for regions outside the US, an unclassed color ramp and GeoJSON input block the Must have list)
> **Size:** L
> **Design boards:** [Five boards for geography, matching, color, symbols and uploads](technical/08-maps.md).

## TL;DR

Make maps something an author can start from a spreadsheet. Add a geography picker with bundled boundaries, match a data column to regions by name or code with a visible report, and offer two map types: choropleth and symbol. Locator maps are out of scope.

## Problem

### Who

A reporter with a table of values by country, state or county, which is one of the most common datasets in news.

### What

An author cannot create a map from their own data at all. The only routes to a map are the one built-in sample and importing a hand-written JSON spec that already contains the boundary geometry.

### Evidence

- `docs/authoring.md`: "Maps start from a supplied geography or imported map document; the editor does not fetch or infer a new geography from place names."
- There is no map entry in the chart type list (`src/composition.ts:12-21`).
- Map controls assume a map already exists: place identifier field, a free-text "Feature identifier", measure, palette, zoom (`src/TableMapControls.tsx:171-300`).
- The join report is good and worth keeping: it counts rows and shapes and lists unmatched and duplicate keys.
- OpenChart's map spec is ahead of the editor. `GeoMapSpec` supports a `points` layer with longitude, latitude, size and color, `callouts`, `insets`, `detailLayers`, time `playback`, and projections `albersUsa`, `mercator`, `equalEarth` and `identity`. There is also a `TileMapSpec` for US state tile grids.
- Datawrapper offers choropleth, symbol and locator maps with more than 4,000 basemaps and custom basemap upload. Flourish offers a projection map (regions or points, custom GeoJSON), a marker map and a 3D map.

### Why now

Maps are one of Datawrapper's three product pillars (charts, maps, tables). A catalog without them is visibly incomplete.

## Solution

### Jobs to be done

When my data is about places, I want to pick the map, match my place names and see the values colored in, so I can show where something is high or low.

- **Functional:** Choose geography, match, color.
- **Emotional:** Confidence that every row landed on the right place.

### Core experience

"Choropleth map" and "Symbol map" appear in the chart gallery under Tables and maps.

Choosing Choropleth asks for a geography from a short searchable list: World countries, US states, US counties, Europe countries, and "Upload boundaries" for GeoJSON or TopoJSON. The editor then picks the data column that best matches the geography's names or codes and shows a match report: "48 of 50 rows matched. 2 unmatched: 'Washington DC', 'Puerto Rico'." Each unmatched row has a picker to assign it to a region or to ignore it. Aliases are built in, so "USA", "United States" and "US" all match. US counties are matched by FIPS code, or by a county column together with a state column, because county names repeat (about thirty states have a Washington County). A county name on its own is never matched.

Refine for a choropleth has a color section built for maps: the value column, a palette, and a scale type (continuous, or stepped with a number of classes and a break method of equal, quantile or custom). A small histogram of the values sits under the scale so the author can see what the breaks do.

Choosing Symbol asks either for latitude and longitude columns or for a region column to place symbols at region centers, then a size column and an optional color column.

#### Entry point

Two tiles in the chart gallery, Choropleth map and Symbol map. The gallery's fit hints (RFC 05) apply to them as to any other type.

#### Happy path

1. The author has `State, Rate` data and picks Choropleth map.
2. They choose "US states". The editor matches on `State`: 51 of 51.
3. The map renders with a default sequential palette. The author switches to 5 quantile steps.
4. In Annotate they set the tooltip to show state name and rate with one decimal.

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| Rows do not match any region | The match report with a picker per unmatched row | Assign or ignore; unmatched rows stay uncolored, as today |
| Two rows match one region | "2 rows for Texas" with a choice of which to use, or sum, or average | Choose; becomes a recipe step |
| Uploaded boundaries have no usable id or name property | A property picker listing the file's properties with sample values | Choose one |
| Uploaded file is too large | Size, limit and a suggestion to simplify | Simplify and retry |
| Latitude and longitude out of range | The offending rows listed | Fix in the Data step |

### What this is not

- Not locator maps (street-level maps with markers on tile basemaps). They need a tile server or a third-party tile provider, which conflicts with easy self-hosting. A later RFC can address it.
- Not a boundary library of thousands of geographies. Five bundled sets plus upload.
- Not geocoding of street addresses.
- Not cartograms, hex maps or 3D.

## Research

### Competitive patterns

| Product | Approach | Strength | Weakness |
| --- | --- | --- | --- |
| Datawrapper | Pick map type, search 4,000+ basemaps, paste data, a "Match" step reporting unmatched rows with fixes; color scale editor with steps and a value histogram | The match step makes joins trustworthy; the basemap library is the deepest anywhere | Library depth is hard to replicate |
| Flourish | Projection map template with regions and points sheets; GeoJSON upload for custom regions | Regions and points on one map | Region matching is by exact id in the sheet |
| Felt, Mapbox | Full mapping tools | Powerful | Not chart tools; wrong audience |

### User expectations

Authors expect a match step that names what failed. Datawrapper set that expectation and OpenStudio's existing join report is already close. Authors do not expect to supply geometry themselves for common geographies.

## Scope

### Must have (v1)

- [ ] Choropleth and Symbol map tiles in the gallery
- [ ] Geography picker: World countries, US states, US counties, Europe countries; boundaries loaded on demand
- [ ] Upload of GeoJSON or TopoJSON with a property picker
- [ ] Automatic key matching by name and code with aliases, including two-column keys such as state plus county; match report with per-row fixes
- [ ] Choropleth color: palette, continuous or stepped, class count, equal, quantile and custom breaks, value histogram
- [ ] Symbol map from latitude and longitude, with size and color columns
- [ ] Tooltips, legend, reader zoom toggle
- [ ] Projects reference bundled geographies by id instead of embedding geometry

### Should have

- [ ] Symbols at region centers
- [ ] Region labels and callouts; insets for Alaska and Hawaii where the projection does not handle them
- [ ] Diverging palettes with a midpoint
- [ ] More bundled sets driven by requests (Canada provinces, UK local authorities, Germany states)

### Won't have (this version)

- [ ] Locator maps. They need a tile basemap stack, which is a product in itself.
- [ ] Time-animated maps. OpenChart has map playback; it belongs with RFC 18.

## Success criteria

| Metric | Target | Measurement |
| --- | --- | --- |
| Time to first map | Under 2 minutes from a two-column CSV of US states for 4 of 5 first-time users | Moderated test |
| Match rate | 95% of rows auto-match across 10 fixture datasets using common names and codes for the bundled sets, including a US county fixture keyed by FIPS and one keyed by state and county name | Fixture suite |
| Honest joins | No row is ever colored on the wrong region; unmatched and duplicate rows are always listed | Unit tests on the matcher, extending the current join report tests |
| Load cost | The app's initial bundle does not grow; each geography loads only when chosen | Bundle size check in CI |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
| --- | --- | --- |
| Five bundled geographies cover most first maps for an English-language audience | Medium | Ask early users which geography they needed and could not find |
| The four available projections are enough for the bundled sets | Wrong (checked 2026-12-08 against OpenChart 9.13.0) | Europe countries has only Mercator, and a regional topology with no projection named defaults to `albersUsa` and draws nothing. Ask 1 of the OpenChart request adds conic and azimuthal projections |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Embedding geometry in every project makes files huge (US counties is several hundred KB) and hits the 20 MB limit and browser storage | High | Medium | Store a geography id in the project and inject geometry at render and export time; uploaded boundaries are stored once per project |
| Name matching mismatches silently (Georgia the country and the state; Washington County in thirty states) | Medium | High | Matching is scoped to the chosen geography; counties need a code or a state column; ambiguous matches are listed, never guessed |
| Boundary data licensing and disputed borders | Medium | Medium | Use Natural Earth and US Census sources, record the source and license in `NOTICE`, and show the boundary source in the picker |

## Open questions

- [ ] Which world boundary set and which treatment of disputed territories? Natural Earth has known positions here; state the choice in the docs.
- [ ] Should exported JSON embed geometry (portable, large) or reference it (small, needs the catalog)? Recommendation: embed on export, reference in the project.

## Handoff

### For technical planning

**Problem:** maps cannot be started from data.
**Goal:** a spreadsheet of places becomes a correct choropleth or symbol map in a few steps.
**Scope:** the Must have list above; the Won't have list is the boundary.
**Success criteria:** time to first map, match rate, honest joins, load cost (targets in the table above).

Where to start:

1. Add a geography catalog module: id, name, source, key properties, alias table and a lazy `import()` of the TopoJSON. `world-atlas` is already a dependency (`src/patterns.ts:2`); `us-atlas` is its sibling for states and counties.
2. Write the matcher as a pure function from (rows, column, geography) to matched, unmatched and duplicate lists. The current report in `MapControls` reads warnings from `compileGeoMap` (`src/TableMapControls.tsx:279-298`); keep that as the final check.
3. Register the two map types in RFC 05's registry, building a `GeoMapSpec` with `geo.features`, `geo.idField`, `geo.projection` and either `encoding.color` or a `points` layer.
4. Add a geography reference to the project envelope (version 2, shared with RFC 04) and resolve it wherever the spec is rendered or exported.
5. Replace the free-text "Feature identifier" input at `src/TableMapControls.tsx:198-208` with the property picker.

Technical constraints: Geography files load on demand and stay out of the main bundle; everything works in the browser-only build.

Dependencies: boundary data packages.

### For design (ce:design)

Experience qualities: transparent, safe.
Reference products: Datawrapper's match step and color scale editor.
Key interactions: the geography picker, the match report with fixes, the stepped scale with histogram.
