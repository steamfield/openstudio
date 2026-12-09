# RFC 08 technical design: choropleth and symbol maps

> **Status:** REVIEWED (2026-12-08, devil's-advocate against the code: eight findings, all folded in). Built through phase 5; "As built" notes below mark where the code differs, and the "As built" section lists them together (2026-12-09).
> **Product plan:** [08 Maps: choropleth and symbol](../08-maps.md)
> **Execution plan:** [deliver-maps.md](../deliver-maps.md)
> **Design boards:** none yet. Three are drawn before any interface lane starts and approved by Riley: `MapGeography` (the Choropleth and Symbol tiles and the geography picker), `MapMatch` (Refine's match report with a fix per unmatched row and the duplicate choice) and `MapColor` (Refine's color section: continuous or stepped, classes, break method, midpoint, histogram). `MapSymbols` and `MapUpload` follow before phase 5. Each goes on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z) as `project/<Name>.dc.html` with a mirror in `plans/design/mocks/`.
> **Depends on:** 02, 04, 05 (done). OpenChart 9.14.0, which shipped all seven asks of `plans/requests/datawrapper-grade-maps.md` in tryopendata/openchart.
> **Written against:** main at b21fb1de, OpenChart 9.14.0

## Summary

A map stops being a hand-written spec with its boundary file inside. The project names a geography (`geography.source`) and how its rows match regions (`geography.match`); a new `packages/geography` loads the boundaries on demand, and a pure matcher in core turns place names and codes into the feature ids OpenChart joins on. Choropleth map and Symbol map become gallery types. A saved project with a bundled geography carries no geometry; exports and embeds still carry it.

## Current state

- A map is a whole `GeoMapSpec` in `project.spec` with the TopoJSON inline at `spec.geo.features`. The one way to get one is the sample (`packages/core/samples/patterns.ts:190-220`, `world-atlas/countries-110m.json`) or importing a spec. `prepareSpec` only replaces `data` and `fields` for a map (`packages/core/src/prepare-spec.ts:66-83`).
- `ChartTypeId` is `GalleryTypeId | 'map' | 'custom'` (`packages/core/src/chart-type.ts:7`). `map` has no registry entry, so `chartType.choose` refuses it with "Choose a chart type from the gallery." (`operations/chart-type.ts:40`). `GALLERY_GROUPS` already has a "Tables and maps" group holding only `table` (`chart-types/metadata.ts:328`), and `registry.test.ts:21` pins 19 ids.
- `StudioProjectV2.geography?: Reserved` is set aside for this RFC (`project-format/types.ts:104`) and checked only to be a plain object (`project-format/fields.ts:6`).
- Refine for a map is one section (`apps/web/src/steps/visualize/refine/MapRefine.tsx`): place identifier, a free-text feature identifier, measure, number format, palette, reader zoom and a join report that reads `compileGeoMap` warnings (`table-map-options.ts:83`). Six operations back it (`operations/refine-table-map.ts`).
- Every caller that draws or exports reads `project.spec` synchronously: the preview (`editor/canvas/Preview.tsx:67`), image export (`editor/commands/image-export.ts:60`), the embed document (`packages/core/src/embed-document.ts:96`), the MCP picture (`apps/api/src/mcp/render.ts`) and the render report (`render-report/table-map.ts:35`). `parseProject` is synchronous and has about fifteen call sites across `apps/web`, `apps/api` and `packages/library`.
- Core may import only OpenChart and d3-dsv and may not call `fetch` (`packages/core/src/core-boundary.test.ts:12-30`). `world-atlas` 2.0.2 is in the catalog; `us-atlas` is not a dependency.
- The embed drops `encoding.key` when its field is not a shipped column (`embed-document.ts:109`), and `e2e/embed.spec.ts:206` pins the embed's file set and gzip sizes.

## Design

### Modules and boundaries

`packages/geography` (`@openstudio/geography`) is new. It may import `@openstudio/core` for types, `world-atlas`, `us-atlas` and `topojson-client`; nothing imports it except `apps/web`, `apps/api` and `apps/site`. It holds what core cannot: data and loading.

    packages/geography/src/
      catalog.ts          the four bundled entries: id, name, source and license line, key kinds; no geometry
      load.ts             loadGeography(id): one dynamic import() per entry, cached; the only module that imports atlas files
      enrich.ts           writes name, codes and aliases onto each feature's properties; pure
      names/world.ts      ISO 3166 alpha-2, alpha-3, numeric and common aliases per country
      names/us.ts         state names, postal codes, AP abbreviations, FIPS; county FIPS comes from the file
      europe.ts           filters world countries to Europe, drops overseas parts, adds the fit object; pure
      uploaded.ts         reads an uploaded GeoJSON or TopoJSON file into a LoadedGeography; refusals

`packages/core/src/geography/` is new and pure.

      types.ts            GeographyRef, GeographyMatch, LoadedGeography, GeographyLookup, BundledGeographyId
      reference.ts        checks the saved field, strips bundled geometry on serialize, attaches it on load
      index.ts            builds the match index from a topology's enriched properties; memoized per topology
      match.ts            matchRegions(rows, match, index): matched, unmatched, ambiguous and duplicate lists
      prepare.ts          writes the region key column onto prepared rows from the match
      color-scale.ts      the Refine scale model (continuous or stepped, classes, method, breaks, midpoint) to and from `scale`
      data-checks.ts      mapDataChecks(rows, fields, index, kind): what in the data stops or weakens a map, each with its fix
    packages/core/src/chart-types/maps.ts     the choropleth and symbol map behaviors
    packages/core/src/operations/map.ts       the new map operations

As built, the files differ in the list above: core has no `index.ts` (the matcher's index is `featureIndex` in `feature-index.ts`), and `data-checks.ts` hands its checks to `data-checks/place-checks.ts`, `value-checks.ts` and `coordinate-checks.ts`. Core also has `attach.ts`, `predicates.ts`, `near-matches.ts`, `equal-ranges.ts`, `projection-gaps.ts` and `wording.ts`. `packages/geography/src` has `counties.ts`, `names-index.ts` (`loadNamesIndex`), `arc-subset.ts` and the upload reader split across `uploaded.ts` and `upload-*.ts`. The server's per-app loader is `apps/api/src/geography.ts`; `apps/site` imports no geography.

The index comes from the geometry itself: `enrich.ts` puts `name`, `codes` and `aliases` on every feature's `properties` when a bundled set loads, and an uploaded file has the one property the author picked. So core's matcher needs only `spec.geo.features`, and a bundled set and an upload go through one path.

### Project format and operations

`geography` gets a real shape inside format version 2.

```ts
type GeographyRef = {
  source: { kind: 'bundled'; id: BundledGeographyId } | { kind: 'embedded'; name?: string };
  match?: {
    columns: string[];                 // one column, or county then state
    assign?: Record<string, string>;   // a row's place text to a feature id, set by the author
    ignore?: string[];                 // place texts the author chose to leave off the map
  };
};
type BundledGeographyId = 'world-countries' | 'us-states' | 'us-counties' | 'europe-countries';
```

A map with no `geography` is what it is today: geometry embedded, joined on exact ids. `embedded` is the same thing with a match, which is what an upload produces.

`serializeProject` replaces the geometry of a `bundled` project with `UNATTACHED_TOPOLOGY`, a one-triangle topology whose only object is named `unattached`, and drops `geo.detailLayers`, so the saved text and a downloaded `.studio.json` have no boundaries. An empty topology cannot be the marker: OpenChart's `validateSpec` refuses one ("geo.features requires a TopoJSON Topology or GeoJSON boundaries"), and `parseEnvelope` (`project-format/parse.ts:123`), every operation (`operations/apply.ts:68`) and `deriveMeta` (`packages/library/src/derive-meta.ts:35`) validate. The placeholder validates and compiles in 9.14.0 with the rest of `geo` left in place (checked 2026-12-08).

As built, the saved form also drops the other keys bound to the geometry (`objectKey`, `fitObjectKey`, `detailLayers`, `insets`); attach restores them from the catalog and keeps every other `geo` setting the project has, and a move to another set (`moveToGeography`) replaces the old set's settings and keeps only `zoom` and `focus`. A symbol map's points are saved with `data: []` when they draw the map's own rows.

So a project can be unattached, and that is a valid state, not a bug: `parseProject` stays synchronous, the chart list and `deriveMeta` read it, operations run on it, and saving it again writes the same text. `needsGeography(project)` returns the bundled id while the placeholder is in place, and `attachGeography(project, loaded)` in `attach.ts` puts the catalog's `geo` back (keeping the project's own `zoom` and `focus`) and prepares the rows again. What each surface does while unattached:

- The editor loads and attaches before `chartOpened`, on import, and when `editor/autosave.ts` takes an outside change. If the load fails the chart opens unattached, the canvas shows the `GeographyLoadError` message ("The US states boundaries could not be loaded. Check the connection and try again.") with Try again in place of the preview, and editing and autosave keep working.
- Image export, the embed document and the embed download refuse with "This map's boundaries have not loaded, so it cannot be exported. Press Try again on the map, then export."
- The server never keeps an attached project. Its MCP render and report attach a copy for the picture; a failed load is the tool error "The US states boundaries could not be loaded on the server. Retry the call; the chart was not changed." The file store writes parsed bodies with `JSON.stringify` (`apps/api/src/file-store/file-store.ts:500`), which is correct for the stripped text clients send; `saveChart` strips before it writes.

Rows match at prepare time, so a data edit can never leave a stale join. `withPreparedRows` calls `prepare.ts`, which writes the matched feature id of each row into the column `Region id` (the constant `REGION_KEY_FIELD`), and `encoding.key` or `points.feature` reads it. As built, the saved `spec.data` does not carry those values: `withoutBundledGeometry` removes them from every matched map, bundled or embedded, so the saved text is the same whether the boundaries are attached or not. They are recomputed on every prepare and never read back. `Region id` is an internal column with one rule: it is in the rows an embed draws from and nowhere else. `rowKeyOf` (`chart-types/build-base.ts:77`) returns it for a map keyed on it, which keeps it out of `profileColumns`, Columns, suggestions and a switch to another type. `shippedData` keeps treating it as the key, so it is not a published column, not in the CSV, the Get the data picker or the publish sentence, and returns the keys beside the rows as `regionKeys`; `embedDocument` writes them back onto the embed's rows. A source column already called `Region id` is refused at match time with a sentence.

`OperationContext` gains `geography(id): LoadedGeography | undefined` (optional as built). The editor and the server load a set before they run an operation that names it; `geographyNeededBy` (`operations/geography-needs.ts`) says which calls need one, and every other call runs on a map whose boundaries are not attached. In the editor a press goes through `runOperationWithBoundaries`.

| Operation | Input | Refuses | Label |
| --- | --- | --- | --- |
| `chartType.choose` (changed) | adds `geography?` | a map type with no geography in the input or the project: "Choose a geography for the map: set “geography” to world-countries, us-states, us-counties or europe-countries."; a table with no rows: "This table has no rows. A map needs a row for each place and its value." | "Change chart type to Choropleth map" |
| `map.setGeography` | `{ id }` or `{ upload: LoadedGeography }` | not a map; a set the context has not loaded | "Change the map to US states" |
| `map.setMatchColumns` | `{ columns }` | a column not in the data; two columns on a set without two-part keys | "Match map places by State" |
| `map.assignRegion` | `{ place, featureId }` | a feature id not in the geography | "Match “Washington DC” to District of Columbia" |
| `map.ignorePlace` | `{ places, ignored }` | none | "Leave “Puerto Rico” off the map", or "Leave 46 places off the map" |
| `map.setMeasure` (exists) | `{ field }` | the match column or `Region id` | "Set the map measure to Rate" |
| `map.setColorScale` | `{ mode, classes?, method?, breaks?, midpoint? }` | a non-numeric measure; breaks out of order; a midpoint on a sequential palette | "Color the map in 5 steps with equal counts" (quantile), "Color the map in 4 steps with equal ranges" (equal), "Color the map in 4 custom steps" (breaks plus one), "Color the map on a continuous scale" |
| `map.setSymbols` | `{ place: 'coordinates' \| 'regions', shape? }` | not a symbol map | "Place symbols on regions" |

As built, the operations differ from this table in these ways. `map.setGeography` takes only `{ id }`; an upload is `map.uploadGeography` (`{ type, name, features, objectKey?, idField }`, label "Change the map to {name}" or "Change chart type to Choropleth map") and `map.setRegionNames` (`{ field }`, "Match regions by their {field} field") picks the property that names uploaded regions. `map.setSymbols` carries more than `place` and `shape`: `sizeField`, `radius`, `color` (`'one'` or `{ field, palette? }`, since OpenChart cannot give points one explicit color) and `opacity`. `map.setTooltip` and `map.setKeys` (size and color keys) back the Readers section. `chart-types/metadata.ts` lists the map operations per Refine section: Geography (`map.setGeography`, `map.setMatchColumns`), Match (`map.assignRegion`, `map.ignorePlace`), Color (`map.setMeasure`, `map.setPalette`, `map.setColorScale`), Symbols (`map.setSymbols`) and Readers (`map.setTooltip`, `map.setKeys`, `map.setZoom`). Equal ranges are computed in core and written as a threshold scale with explicit breaks, not as OpenChart's `quantize`. The upload operations have no assistant tool spec, so neither the in-editor assistant nor MCP agents are offered them.

`map.setPlaceIdentifier` and `map.setFeatureIdentifier` stay for maps with no `geography`. Two rows for one region are listed by the match report, and its Sum and Average buttons add a summary step through the existing recipe operation (`SummaryOp`, `recipe/types.ts:43`).

Choropleth map (`choropleth`) and Symbol map (`symbolMap`) join `GalleryTypeId`, `CHART_TYPE_METADATA`, `BEHAVIORS` and `CHART_TYPE_LABELS` in phase 2, and `GALLERY_GROUPS` only when the picker exists, so no tile appears that can only refuse. Like the table, they declare no Columns roles: `readAssignment` returns nothing for a map (`chart-types/assign.ts:135`) and the match columns live outside the spec, so the place and value columns are set in Refine through `map.setMatchColumns` and `map.setMeasure`. `ChartTypeBehavior.build` takes a third argument, `{ geography?: LoadedGeography }`, and the choose operation sets `project.geography`, picks the match columns with `suggestMatchColumns` and the first other numeric column as the value, then prepares the rows. `deriveChartType` reads only the spec (`chart-type.ts:40`, about forty callers), so the rule is in the spec: a map whose `encoding.key.field` is `Region id` is `choropleth`, a map with a points layer whose `points.key` or `points.feature` field is `Region id` is `symbolMap`, and any other map is `map`. `chartType.choose` returns early when the type is unchanged (`operations/chart-type.ts:41`); a choose that names a different geography goes to `map.setGeography` instead.

### Data checks

An author whose table is the wrong shape for a map is told what to change, before and after they pick a geography. `mapDataChecks` is pure and returns a list of issues, each with a `code`, a `severity` (`blocks` when no map can be drawn, `warns` when one can), a sentence, the columns it concerns and the `fixes` the interface turns into buttons, the first being the one it recommends. The tile's dimmed reason, the picker, the Chart type tab and Refine's Match section all read this one list, so they never disagree.

| Code | Severity | When | Sentence | Fix |
| --- | --- | --- | --- | --- |
| `too-few-columns` | blocks | Fewer than two columns, or columns and no rows | "A map needs a column of places and a column of values.", or "This table has no rows. A map needs a row for each place and its value." | Go to Data |
| `no-place-column` | blocks | No column matches more than half its rows in the chosen set | "No column matches US states. The closest is Name, with 3 of 51 rows matched.", or, when the closest matches no row, "No column matches US states. Choose the column with your places, or another map." | Choose the column, or choose another geography |
| `other-geography` | warns | A column matches another bundled set at least twice as well as the chosen one | "State looks like US states, not World countries: 50 of 51 rows match US states and 2 match World countries." | Change geography |
| `places-in-headers` | blocks | Three or more column names match places | "12 column headers are places, like Texas and Ohio. Stack those columns to give each place a row." | Go to Data on the first such column, with the stack step named |
| `several-rows-per-place` | warns | More than half the matched places have more than one row | "Each place has several rows, one for each Year. Keep one Year or combine them." (without a varying column: "Each place has several rows. Combine them into one row each.") | Filter to one value, Sum or Average |
| `county-needs-state` | blocks | County names with no state column and no FIPS codes | "Counties like “Washington County” are in 2 states. Add a state column, or use 5-digit county codes (FIPS).", or, when every repeated name is within one state, "“Baltimore” matches 2 counties in one state. Use 5-digit county codes (FIPS)." | Choose a state column |
| `value-is-text` | blocks | The value column is text and most cells parse as numbers | "Rate is read as text, with cells like “n/a”. Read it as a number to color by it." ("to size by it" on a symbol map) | Go to Data, on that column |
| `no-value-column` | blocks | No numeric or category column besides the place column | "Add a column of values to color the map by." | Go to Data |
| `no-coordinates` | blocks | Symbol map with neither two coordinate columns nor a place column | "A symbol map needs columns named Latitude and Longitude (or Lat and Lon), or a column of places." | Choose columns |
| `coordinates-missing` | warns, or blocks when no row has both | Rows with no number in the latitude or longitude column, which OpenChart leaves off the map | "2 rows have no Longitude and are not drawn: rows 3 and 7.", or, when no row is left, "No row has a number in both Latitude and Longitude, so no symbol is drawn. Fill them in, or choose the columns to place symbols by." | Go to Data, and Choose columns when none is left |
| `coordinates-out-of-range` | warns | Latitude beyond 90 or longitude beyond 180 in some rows | "4 rows have coordinates off the map: rows 3, 4, 6 and 7. Latitude must be within ±90 and Longitude within ±180." (five rows listed, then a count) | Go to Data |
| `coordinates-swapped` | blocks | Latitude out of range while longitude would fit as latitude, in most rows | "Lat and Lon look swapped: 3 of 4 rows have a Lat beyond ±90. Swap the two columns." | Swap them |
| `partly-matched` | warns | Some places unmatched or ambiguous | "48 of 50 places matched." | Open the match report |
| `midpoint-outside-data` | warns | A diverging midpoint above or below every value | "The midpoint 8 is above every Rate value (1 to 5). Use the median, or a midpoint in that range." | Use the median |

As built, `coordinates-missing` is the row the first draft lacked, and two checks give way to a sharper one: `places-in-headers` drops `no-place-column`, and `coordinates-swapped` drops `coordinates-out-of-range` (`SUPPRESSED_BY` in `data-checks.ts`). Coordinate columns are found by name: `lat` or `latitude`, and `lon`, `lng`, `long` or `longitude`. The code is the authority for the sentences; the column above shows their shape.

The boards settle four things the table alone does not. Post-pick guidance shows inside the picker dialog before it closes, since the pick is not applied yet and Cancel is an honest way out. A place that matches two regions lists each candidate with its kind and code ("Baltimore city, 24510"). A long report groups by kind (matches two regions, not matched), shows a few rows with "Show N more" and a Find a place field, and `map.ignorePlace` takes a list so the rest can be ignored at once. A column of numbers can be a place column (FIPS codes), so no check reads a column's type to decide that.

The other-geography check needs every set's names without its boundaries, so `packages/geography` exports `loadNamesIndex(id)`, which loads a set's name table alone (a few kilobytes) and returns a `FeatureIndex`.

### Engine work

None. OpenChart 9.14.0 has what the Must list needs: `GeoMapProjectionSpec` with `conicEqualArea` and the object form; `scale.type` of `linear`, `quantize`, `quantile` and `threshold` with `domainMid`; GeoJSON in `geo.features` and `toMapTopology`; `points.feature` and `points.shape`; `geo.insets` for Puerto Rico; `fitObjectKey`. The bump breaks one line: `points.longitude` is optional now (`packages/core/src/assistant/context-regressions.test.ts:142`). Authored `linear`, `sqrt` and `pow` map color scales used to be classed and now draw a ramp; the sample map sets no scale type, so it is unchanged.

Each catalog entry fixes its own `geo` settings. US states and counties use `albersUsa`, and counties add the states object as a detail layer. They ship with no Puerto Rico inset: OpenChart 9.14.0 throws `GEO_INSET_SPACE` when an authored inset does not fit a short chart (tryopendata/openchart#184), so Puerto Rico's rows match and it is not drawn until the engine fits or drops insets. World uses `equalEarth` on `countries-50m.json`. Europe is `countries-50m.json` filtered to a country list, with parts outside a Europe window dropped (French Guiana), an explicit `conicEqualArea`, and a second topology object without Russia named as `fitObjectKey` so the fit ignores it.

### Interface

Follows DESIGN.md and the three boards, drawn and rendered 2026-12-08 (`plans/design/mocks/MapGeography.dc.html`, `MapMatch.dc.html`, `MapColor.dc.html`, generated by `plans/design/build_map_boards.py`). The scale histogram is a new component: it goes into DESIGN.md and the specimen page in the lane that builds it. Every board draws the data checks that can occur on its surface, with the sentence and the fix button, beside its happy path. The Chart type tab gains two tiles under Tables and maps; choosing one with no geography opens the picker (a searchable list of the four sets with their sources, and Upload boundaries). `MapRefine` becomes sections: Geography (the set, a Change button, the match columns), Match (the report and its fixes), Color (the scale and histogram), Symbols (symbol maps only) and Readers (tooltips, legend, zoom). The free-text feature identifier becomes a property picker.

### Errors

| Failure | Kind | Surface |
| --- | --- | --- |
| A bundled set fails to load (offline, stale chunk) | Standing condition, `GeographyLoadError` from `loadGeography`, never cached | A notice in the picker, on the canvas and in the Match section with Try again: "The US states boundaries could not be loaded. Check the connection and try again."; the chart stays open with its rows. On the server, the tool error "The US states boundaries could not be loaded on the server. Retry the call; the chart was not changed." |
| An operation names a set the context lacks | Unexpected | The fixed sentence, logged |
| A drawing or export path is given an unattached project | Expected refusal | The canvas notice with Try again; "This map's boundaries have not loaded, so it cannot be exported. Press Try again on the map, then export." on export and embed; the tool error on the server |
| `attachGeography` is given a set whose id is not the project's, or a project that is not a map | Unexpected, a plain `Error` | The fixed sentence, logged; the chart stays unattached |
| A saved `geography` with an unknown id or a wrong shape | Expected refusal, `ProjectFormatError` | The open or import message: "This map uses the geography “moon-craters”, which this version does not have. Update OpenStudio to open it." (the id cut to 40 characters) |
| Rows match no region, or match two | Standing condition | The match report, never a refusal |
| A county name with no state column | Standing condition (the `county-needs-state` data check), never an `OperationRefusedError` | "Counties like “Washington County” are in 2 states. Add a state column, or use 5-digit county codes (FIPS)." |
| An upload that is not GeoJSON or TopoJSON, has no polygons, or is over 10 MB | Expected refusal, `ImportRefusedError` (as built its subclass `UploadRefusedError`, with a `kind` from `UPLOAD_REFUSAL_KINDS`: not-json, not-boundaries, empty, no-polygons, too-large, too-many-shapes at 10,000, projected, no-region-names) | The upload dialog, with the size and limit when that is the cause |
| Latitude or longitude out of range | Standing condition | The match report lists the rows |

The refusal lists named in AGENTS.md's invariant get every new typed refusal.

## Testing

Node tests in core cover the matcher (ten fixture datasets for the 95% target, the Georgia and Washington County cases, two-column keys, assign and ignore), the format round trip (a bundled project serializes with no geometry and reads back; an unknown id is refused), each operation with its exact undo label, and the scale model. `packages/geography` gets node tests for enrichment, the Europe filter and upload refusals. Browser tests drive tile, picker, match fixes and the color section through `renderStudio`, and one in `packages/mount` and `packages/embed` draws a choropleth and a symbol map through `mountVisualization`. Playwright keeps three boundary cases: a reload reopens a bundled map and draws it; opening a non-map chart requests no geography chunk; an uploaded boundary file goes through a real file chooser. `e2e/embed.spec.ts`'s budget is updated if the embed's files change.

## Phases

1. The domain under a map, with no interface. Bump to 9.14.0. The `geography` field, strip and attach, the matcher, the region key in prepared rows and embeds, `packages/geography` with US states and world. At the end, a project naming `us-states` over `State, Rate` rows prepares, compiles with every row matched, saves with no geometry and reads back.
2. The choropleth type, the map operations, counties and Europe, and the editor attaching geometry on open. At the end, importing that project file in the editor draws the map and saving it writes no geometry.
3. The server and symbol maps in the domain: MCP render and `write` for maps, the `symbolMap` type. Runs beside phase 4.
4. Choropleth interface, after the boards are approved: tiles, picker, the Geography, Match and Color sections.
5. Symbol map interface, boundary upload and the Playwright boundary cases.
6. Docs and the homepage: "Make a map" with a walkthrough, the chart type and project format pages, `docs/authoring.md` and `docs/agents.md`, `NOTICE`, and a Maps section on the landing page.

## As built

Where the code differs from the design above, the code is right. Collected in one place:

- Saved projects never carry `Region id` values, and a bundled map's saved `geo` loses `objectKey`, `fitObjectKey`, `detailLayers` and `insets` as well as its features (see Project format and operations).
- The upload path is `map.uploadGeography` and `map.setRegionNames`, not a form of `map.setGeography`, and an uploaded map keeps its geometry in the project. Uploads also refuse more than 10,000 shapes.
- `map.setSymbols`, `map.setTooltip` and `map.setKeys` carry the symbol and reader settings the boards added; equal ranges are core-computed threshold breaks.
- The match report has near matches (`near-matches.ts`: a likely typo or variant, up to two, shown in Match as "Use {region}" buttons); `matchRegions` itself never guesses them.
- `geographyNeededBy`, `runOperationWithBoundaries` and the `boundariesAttached` action carry the unattached state through the editor. The load failure reads "The US states boundaries could not be loaded. Check the connection and try again." in the editor and "The US states boundaries could not be loaded on the server. Retry the call; the chart was not changed." over MCP.
- The data-check table has the `coordinates-missing` row and a severity for every row.
- Over MCP a symbol map needs a `geography` even when placed by coordinates (it is the base map), and `read_chart` shows a bundled map's settings with `"features":"bundled: <id>"`.
- Still deferred as the RFC says: the Puerto Rico inset on the US sets (tryopendata/openchart#184).
- The open decisions all went the default way: Natural Earth's de facto borders, spec JSON and exports carrying geometry, a 10 MB upload limit.

## Alternatives considered

Keeping geometry out of memory and injecting it at the mount was rejected: about ten synchronous callers read `project.spec`, and validation and the render report need the geometry too. Making `parseProject` asynchronous so a project is never without its geometry was rejected for its fifteen call sites and because listing charts would load county boundaries. Storing the matcher's output instead of its settings was rejected because a data edit would leave it stale. Alias tables in core were rejected because they would join the main bundle.

## Risks

- An unattached project that reaches a drawing path draws a triangle, not an error. Each drawing and export caller checks `needsGeography`, and a test per caller gives it an unattached project and expects its sentence.
- US counties is about 840 KB of TopoJSON, cloned before every OpenChart call. Measure the preview update in phase 2; if it is slow, the mount clones everything except `geo.features`.
- Europe depends on `fitObjectKey` clipping Russia at the viewport. If it overflows instead, Russia's geometry is cut at 60°E in `europe.ts`.
- Name data is where wrong maps come from. The tables are generated from ISO 3166 and Census sources and reviewed row by row in the lane review.

## Open decisions

- World boundaries are Natural Earth as `world-atlas` ships them, with its de facto borders, stated in the docs page and in the picker's source line. Default: accept.
- The spec JSON in the editor's JSON dialog, image exports and embeds carry geometry. The saved project and a downloaded `.studio.json` do not, and open anywhere that has the catalog. Default: accept.
- Upload limit of 10 MB before conversion. Default: accept.
