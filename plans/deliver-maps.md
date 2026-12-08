# Plan: 08 maps, choropleth and symbol

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.2.0/shared/scripts/plan_graph.py
Started: 2026-12-08. Timebox: none. Landing branch: deliver/maps.
Gate: the AGENTS.md full gate, then `rr vitest-ci` on the Linux host before any merge to main (time measured once at the phase 1 scaffold). Filtered tests: `bun run test -- <path>` (Vitest), `bun test apps/api/tests/<file>` (server). Typecheck: `bun run typecheck`.
Runner: plain commands for lanes; `rr vitest-ci` for the Linux gate.
Worktree setup: `bun install --frozen-lockfile`.
Lanes: `ce:builder` agents on opus or sonnet per the lane tables (user, 2026-12-08: the orchestrator plans, writes contracts, checks and merges; every implementation and test-writing step is delegated). Every lane reads AGENTS.md and `.claude/rules/testing.md` first and says so in its report; runs only its filtered tests, once per change; moves files only with `git mv`.

Spec: [08-maps.md](08-maps.md). Design: [technical/08-maps.md](technical/08-maps.md), which this plan follows section for section.

## Spec

An author picks Choropleth map or Symbol map in the gallery, picks a geography, and the editor matches a column of place names or codes to regions and shows what did and did not match. The project stores which geography and how to match, never the boundary file for a bundled set.

In scope:
- OpenChart 9.14.0.
- `packages/geography`: four bundled sets (world countries, US states, US counties, Europe countries) loaded on demand, and uploaded GeoJSON or TopoJSON.
- `project.geography` in format version 2: a source and a match. Bundled geometry is left out of the saved project and attached on open.
- Data checks: one pure list of what in the table stops or weakens a map (wrong shape, places in headers, several rows per place, text values, no match, the wrong geography, bad or swapped coordinates), each with a sentence and a fix, read by the tile, the picker, the Chart type tab and Refine (user, 2026-12-08).
- A matcher by name, code and alias, with two-column keys for counties, per-place assign and ignore, and a report of matched, unmatched, ambiguous and duplicate places.
- Gallery types `choropleth` and `symbolMap`, with tiles once the picker exists.
- Color: palette, continuous or stepped, class count, equal, quantile and custom breaks, a midpoint for diverging palettes, a histogram.
- Symbols from latitude and longitude or at region centers, with size, color and shape.
- Tooltips, legend, reader zoom; a Puerto Rico inset on the US sets.
- Docs pages with a walkthrough, and a Maps section on the landing page.

Out of scope: locator maps, geocoding, time-animated maps, cartograms, more bundled sets, region labels and callouts, moving the sample map off its inline `world-atlas` import.

Assumptions (override any of these):
- Boards come first for interface work (user, 2026-12-08). Phases 1 and 2 have no interface. Phase 3 does not start until Riley approves `MapGeography`, `MapMatch` and `MapColor`; phase 4 waits on `MapSymbols` and `MapUpload`.
- The Must list plus symbols at region centers, the diverging midpoint and the Puerto Rico inset (user, 2026-12-08).
- A new Maps section on the homepage, with a rendered sample sent before it lands (user, 2026-12-08).
- World boundaries are Natural Earth as `world-atlas` ships them (`countries-50m.json`), stated in the docs and the picker.
- Exports and embeds carry geometry; the saved project does not.
- The matched feature id is written to a prepared column named `Region id`. It reaches an embed's rows and nothing else: not Columns, not the CSV, not the Get the data picker.
- A map has no Columns roles, like the table. Its place and value columns are set in Refine.
- A downloaded `.studio.json` has no geometry and opens anywhere that has the catalog; the spec JSON dialog, images and embeds carry geometry.
- Uploads are refused over 10 MB.

Error model: the table in the RFC's "Errors" section. In short: a set that fails to load is a notice with Try again and never loses the chart; a saved `geography` this version cannot read is a `ProjectFormatError` with its sentence; rows that match nothing or match twice are reported, never refused and never guessed; operations refuse with `OperationRefusedError` sentences; an upload that cannot be used is an `ImportRefusedError`. A project whose boundaries are not attached is a valid state (the chart list, a failed load, the server): it parses, takes operations and saves. The canvas shows "The map's boundaries could not be loaded." with Try again; export and embed refuse with "Load the map's boundaries before exporting."; the server's picture fails with the first sentence as a tool error.

## Contracts (scaffold commit)

    packages/geography/                       new workspace, @openstudio/geography; imports @openstudio/core types, world-atlas, us-atlas, topojson-client
      src/catalog.ts                          the bundled entries (id, name, source line, license, key parts); no geometry
      src/load.ts                             loadGeography(id): Promise<LoadedGeography>; the only module that imports atlas files; caches per id
      src/enrich.ts                           writes RegionProperties onto a topology's features; pure
      src/names/world.ts                      country codes and aliases keyed by ISO numeric id; data only
      src/names/us.ts                         state names, postal codes, abbreviations keyed by FIPS; data only
    packages/core/src/geography/
      types.ts                                the types below; written in the scaffold, owned by no lane
      reference.ts                            checkGeography, withoutBundledGeometry, needsGeography; pure
      attach.ts                               attachGeography(project, loaded): sets the geometry and prepares the rows again
      feature-index.ts                        featureIndex(geo): the lookup the matcher reads, memoized per features object
      match.ts                                matchRegions and suggestMatchColumns; pure
      prepare.ts                              withRegionKeys(rows, match, geo): rows with the Region id column

```ts
// packages/core/src/geography/types.ts
export const BUNDLED_GEOGRAPHY_IDS = ['world-countries', 'us-states', 'us-counties', 'europe-countries'] as const;
export type BundledGeographyId = (typeof BUNDLED_GEOGRAPHY_IDS)[number];
export const REGION_KEY_FIELD = 'Region id';
/** Stands in for bundled boundaries in a saved project. It validates and compiles; an empty topology does not. */
export const UNATTACHED_TOPOLOGY = {
  type: 'Topology',
  objects: { unattached: { type: 'GeometryCollection', geometries: [{ type: 'Polygon', id: '-', arcs: [[0]] }] } },
  arcs: [[[0, 0], [1, 0], [0, 1], [0, 0]]],
} as const;

export interface GeographyMatch { columns: string[]; assign?: Record<string, string>; ignore?: string[] }
export interface GeographyRef {
  source: { kind: 'bundled'; id: BundledGeographyId } | { kind: 'embedded'; name?: string };
  match?: GeographyMatch;
}
/** What enrich writes on every feature's properties, and what an upload's picked property becomes. */
export interface RegionProperties { name: string; codes: string[]; aliases: string[]; parent?: string }
/** A geography ready to draw: OpenChart's geo settings with enriched features. */
export interface LoadedGeography { id?: BundledGeographyId; name: string; geo: GeoMapSpec['geo']; keyParts: 1 | 2 }
export type GeographyLookup = (id: BundledGeographyId) => LoadedGeography | undefined;

export interface MatchReport {
  regions: number;
  matched: { place: string; featureId: string; rows: number }[];
  unmatched: { place: string; rows: number }[];
  ambiguous: { place: string; candidates: string[] }[];
  duplicates: { featureId: string; name: string; rows: number }[];
  ignored: string[];
}
```

Signatures stubbed in the scaffold: `checkGeography(value: unknown): GeographyRef`, `withoutBundledGeometry(project): StudioProject`, `needsGeography(project): BundledGeographyId | undefined`, `attachGeography(project, loaded): StudioProject`, `featureIndex(geo): FeatureIndex`, `matchRegions(rows, match, index): { keys: (string | null)[]; report: MatchReport }`, `suggestMatchColumns(rows, columns, index): string[]`, `withRegionKeys(rows, match, geo): DataRow[]`, `loadGeography(id): Promise<LoadedGeography>`, `enrich(topology, objectKey, names): Topology`. `ShippedData` gains `regionKeys?: (string | null)[]`, parallel to `rows`. `OperationContext` gains optional `geography?: GeographyLookup`. `StudioProjectV2.geography` becomes `GeographyRef`. Phase 2's scaffold adds the optional third `build` parameter `{ geography?: LoadedGeography }`.

The scaffold also holds: the bump to 9.14.0 with the one type fix; `us-atlas` and `topojson-client` in the catalog and lockfile; the new workspace's `package.json`, its Vitest project and its row in `docs/architecture.md` and the boundary tests; and `packages/geography/test/choropleth-end-to-end.test.ts`, owned by no lane, which passes only when all three lanes have landed.

## Phases

### Phase 1: a map's geography, matching and saved form (MVP)

Demo: `bun run test -- packages/geography/test/choropleth-end-to-end.test.ts`, which builds a choropleth project by hand over a `State, Rate` table with `geography` naming `us-states`, loads and attaches the set, prepares the rows, compiles the spec with no unmatched keys, serializes it with no geometry and reads it back to the same map. Then `bun packages/geography/test/render-sample.ts <path>` writes its SVG for a look.

Test cases (written by test lanes from this list; `[x]` names the implementation lane):
- [a] A bundled project serializes with `spec.geo.features` equal to `UNATTACHED_TOPOLOGY`, no `geo.detailLayers`, and every other field unchanged, including the `Region id` values in `spec.data`; an embedded project and a map with no `geography` serialize with their geometry.
- [a] Serializing does not change the project passed in (its features are still attached afterwards).
- [a] `parseProject` reads a serialized bundled project without throwing; `needsGeography` returns its id; after `attachGeography` it returns undefined and the spec deep-equals the one before serializing.
- [a] Serializing an unattached project gives the same text as serializing it attached.
- [a] `needsGeography` is undefined for a chart, a table, a map with no `geography`, an embedded map, and a bundled map whose saved text still has real geometry.
- [a] `attachGeography` keeps the project's `geo.zoom` and `geo.focus` and takes everything else in `geo` from the loaded set.
- [a] `attachGeography` with a loaded set whose id differs from the project's, or on a chart or table project, throws `ProjectFormatError`.
- [a] `checkGeography` refuses, each with a sentence naming the field: a non-object, a missing `source`, an unknown `kind`, an unknown bundled id ("This map uses a geography this version does not have."), `match.columns` empty or not text, more than two columns, `assign` with a non-text value, `ignore` not a text list, an unknown key inside `geography`.
- [a] Unknown top-level project keys still round-trip.
- [a] A project over 20 MB only because of bundled geometry serializes, since the geometry is not written.
- [a] `applyOperation` of `map.setZoom` on an unattached project succeeds and leaves it unattached.
- [b] Names match ignoring case, surrounding space, repeated space, diacritics and punctuation ("côte d'ivoire", "Cote dIvoire").
- [b] Codes match ignoring case; a numeric code matches with or without leading zeros ("6" and "06" for California) and a number cell matches like its text.
- [b] Aliases match ("USA", "United States", "US").
- [b] A place that normalizes to two features is ambiguous, lists both candidates and gets a null key.
- [b] `assign` wins over automatic matching, for a place that would match and one that would not; an `assign` to a feature id the index lacks is reported as unmatched.
- [b] An ignored place gets a null key and appears in `ignored`, not `unmatched`.
- [b] Two rows on one feature are both keyed and the feature appears once in `duplicates` with `rows: 2`.
- [b] Empty and null place cells are unmatched under the place `""` and counted once.
- [b] Two columns: a county and a state resolve through `parent`; the same county name in two states gives two different features; a county with no state value is unmatched, never guessed.
- [b] Two columns on an index with no `parent` values matches nothing and reports every place unmatched.
- [b] `matched`, `unmatched`, `ambiguous` and `duplicates` are in first-seen row order, asserted as whole lists.
- [b] `suggestMatchColumns` picks the column with the most matches, prefers a text column on a tie, and returns `[]` when no column matches more than half its rows.
- [b] `featureIndex` returns the same object for the same `geo.features` and a new one for a different object; for `UNATTACHED_TOPOLOGY` it matches nothing.
- [b] `prepareSpec` on a map with a match writes `Region id` on every row; after a recipe filter the remaining rows keep correct keys; after a source cell changes from "Texas" to "Texsa" its key becomes null (it was "48" before).
- [b] `prepareSpec` on an unattached project writes null keys and does not throw; on a map with no `geography` it returns rows unchanged.
- [b] A source column named `Region id` on a map with a match is refused with `ProjectFormatError` "Rename the Region id column before matching places."
- [b] `profileColumns` over a keyed map's spec does not list `Region id`.
- [b] `shippedData` for a keyed map has no `Region id` in `columns`, `rows`, `offerableColumns` or the CSV, and its `regionKeys` equal the prepared keys in row order; for a chart `regionKeys` is undefined and everything else is unchanged.
- [b] `embedDocument` for a keyed map writes `Region id` onto each shipped row and keeps `encoding.key`, with `published.columns` set to the value column only; the embed's rows hold exactly the published columns plus `Region id`.
- [c] `loadGeography('us-states')` returns 56 features (50 states, DC, five territories), `albersUsa`, a Mercator inset for feature `72`, `keyParts: 1`, and each feature has `name`, the FIPS and postal code in `codes`, and aliases.
- [c] `loadGeography('world-countries')` returns `equalEarth` and every feature has a name and, where ISO assigns them, alpha-2, alpha-3 and numeric codes.
- [c] A second `loadGeography` call for the same id returns the same object, also when two calls overlap. (A failed import rejecting and the next call trying again is covered in phase 5; see Follow-ups.)
- [c] `enrich` does not change the topology passed in.
- [c] Every id in the names tables exists in its atlas file, and every atlas feature with an id has a names row (the whole difference list is asserted empty).
- [c] No alias normalizes to the name, code or alias of a different feature in the same set.
- [c] `loadGeography` for `us-counties` or `europe-countries` rejects with "That geography is not available yet." until phase 2.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/geography/reference.ts, packages/core/src/geography/attach.ts, packages/core/src/project-format/fields.ts, packages/core/src/project.ts, packages/core/src/project-format/parse.test.ts, packages/core/src/geography/reference-regressions.test.ts | contracts, packages/core/src/project-format/parse.ts, packages/core/src/project-format/data-origin.ts | packages/core/src/geography/reference.test.ts | opus | pending | | reference tests pass |
| b | M | packages/core/src/geography/feature-index.ts, packages/core/src/geography/match.ts, packages/core/src/geography/prepare.ts, packages/core/src/prepare-spec.ts, packages/core/src/shipped-data.ts, packages/core/src/embed-document.ts, packages/core/src/chart-types/build-base.ts, packages/core/src/geography/match-regressions.test.ts | contracts, packages/core/src/chart-types/assign.ts | packages/core/src/geography/match.test.ts, packages/core/src/geography/prepare.test.ts, packages/core/src/geography/shipped-keys.test.ts | opus | pending | | match, prepare and shipped-keys tests pass |
| c | M | packages/geography/src/catalog.ts, packages/geography/src/load.ts, packages/geography/src/enrich.ts, packages/geography/src/names/, packages/geography/test/render-sample.ts, packages/geography/src/load-regressions.test.ts | contracts, /Users/riley/Projects/openchart/docs/maps.md | packages/geography/src/load.test.ts, packages/geography/src/enrich.test.ts | opus | pending | | load and enrich tests pass |

Test-writing lanes run first, on sonnet, one per implementation lane, each owning that lane's Tests files and writing one test per case above; they land and their SHA becomes the phase scaffold.

#### Lane a brief

- Goal: give `project.geography` a checked shape and make a bundled map save without its boundaries and get them back on open.
- Interface: `checkGeography`, `withoutBundledGeometry`, `needsGeography` in `geography/reference.ts`; `attachGeography` in `geography/attach.ts`; `serializeProject` in `project.ts` calls `withoutBundledGeometry`; `checkProjectExtensions` in `fields.ts` calls `checkGeography` and `geography` leaves `RESERVED_OBJECTS`.
- Behavior: every [a] case above. `withoutBundledGeometry` returns the project itself when the source is not bundled or the spec is not a map; otherwise a copy whose `geo.features` is `UNATTACHED_TOPOLOGY` and whose `geo.detailLayers` is gone. `needsGeography` is the bundled id when `geo.features` has an object named `unattached`. `attachGeography` sets `spec.geo` from `loaded.geo`, keeps the project's own `geo.zoom` and `geo.focus`, then runs `prepareProject(project, project.recipe)`.
- Entry points: `serializeProject` (grep for every writer of project text and name in your report each one that bypasses it; `apps/api/src/file-store/file-store.ts:500` is known and is phase 3's), `parseProject` and `parseEnvelope` (both must accept the stripped text unchanged; if either refuses it, report that instead of editing validation).
- Invalid inputs: the `checkGeography` list above; `attachGeography` on a chart or table project.
- Mutations: strip mutates the input project; strip also replaces an embedded map's geometry; `needsGeography` returns the id for an attached project; `attachGeography` skips the re-prepare; `attachGeography` overwrites the project's `zoom`.
- Decisions already made: `parseProject` stays synchronous. Unattached is a valid state and its marker is `UNATTACHED_TOPOLOGY`, not a flag on the project and not an empty topology (OpenChart refuses that).
- Existing tests that change: `project-format/parse.test.ts` uses `geography: { id: 'world-110m' }` and reserved-object cases for `geography`; move them to the real shape and keep everything else they assert.
- Out of scope: loading (lane c), any caller in `apps/`, the matcher. The tests use a `geography` with no `match`, since lane b owns matching at prepare time.
- Done when: `bun run test -- packages/core/src/geography/reference.test.ts` and `bun run typecheck` pass.
- Review: `lane`, because it changes the saved-file format.

#### Lane b brief

- Goal: turn place names and codes into feature ids, with a report, write them onto a map's prepared rows, and get them into an embed's rows without publishing them.
- Interface: `featureIndex`, `matchRegions`, `suggestMatchColumns`, `withRegionKeys` as stubbed; `withPreparedRows` in `prepare-spec.ts` calls `withRegionKeys` for a map whose project has `geography.match`; `rowKeyOf` in `build-base.ts` returns `REGION_KEY_FIELD` for a map keyed on it; `shippedData` returns `regionKeys`; `shippedSpec` in `embed-document.ts` writes them onto the shipped rows.
- Behavior: every [b] case above. Normalizing a name: NFKD, drop combining marks, lowercase, drop every character that is not a letter, digit or space, collapse spaces, trim. Codes compare lowercase; an all-digit code compares as a number as well. The index reads `properties.name`, `codes`, `aliases` and `parent`, and falls back to the feature id and `properties[geo.idField]` for a topology that was never enriched.
- Entry points: `prepareSpec` and `checkedPreparedSpec` (both through `withPreparedRows`), the broken-step path that returns `lastGoodRows` (keys are written there too), `checkVisualization` (it must treat `Region id` as available), `shippedData` (`shipped-data.ts:140-190`: the key is already left out of `prepared` for a map; keep that and add `regionKeys`), `shippedSpec` (`embed-document.ts:96-112`: today it deletes `encoding.key` when the key is not a shipped column), and `profileColumns` in `chart-types/assign.ts`, which you read but do not own: it must stop offering `Region id` through `rowKeyOf` alone.
- Invalid inputs: `match.columns` naming a column the rows lack gives every row a null key and reports each place unmatched; a GeoJSON `geo.features` (not a topology) is indexed from its features; `UNATTACHED_TOPOLOGY` gives an index that matches nothing.
- Mutations: diacritics not stripped; an ambiguous place keyed to its first candidate; keys written once and not recomputed after a recipe filter reorders rows; `assign` applied after automatic matching instead of before; `Region id` listed in `shippedData().columns`; `regionKeys` taken from unfiltered rows so they misalign with `rows`.
- Decisions already made: matching happens at prepare time from settings. `Region id` reaches an embed's rows and nothing else.
- Out of scope: alias data (lane c), fuzzy matching or edit distance, operations, the choropleth chart type.
- Done when: `bun run test -- packages/core/src/geography/match.test.ts packages/core/src/geography/prepare.test.ts packages/core/src/geography/shipped-keys.test.ts packages/core/src/embed-document.test.ts packages/core/src/shipped-data.test.ts` and `bun run typecheck` pass.
- Review: `lane`, because it changes what leaves with every embed.

#### Lane c brief

- Goal: a package that loads US states and world countries on demand, enriched so core's matcher can read them.
- Interface: `GEOGRAPHIES` in `catalog.ts` (one entry per `BundledGeographyId` with `name`, `source`, `license`, `keyParts`, `available`), `loadGeography(id)` in `load.ts`, `enrich(topology, objectKey, names)` in `enrich.ts`, names tables in `names/world.ts` and `names/us.ts`.
- Behavior: every [c] case above. US states: `us-atlas/states-10m.json`, object `states`, `projection: 'albersUsa'`, the Puerto Rico inset from `docs/maps.md` "Puerto Rico and other US territories". World: `world-atlas/countries-50m.json`, object `countries`, `projection: 'equalEarth'`. `idField` stays `'id'`. `test/render-sample.ts` builds the end-to-end test's project and writes its static SVG to the path given as its first argument.
- Entry points: `loadGeography` is the only loader; each atlas file is behind its own `import()` so a bundler splits it.
- Invalid inputs: an id outside `BUNDLED_GEOGRAPHY_IDS` rejects with a `TypeError`; an atlas feature with no id is skipped by `enrich` and named in the difference-list test.
- Mutations: both atlas files imported statically; the cache keeps a rejected promise; an alias shared by two countries; `enrich` writing onto the imported module's object.
- Decisions already made: codes and aliases come from ISO 3166-1 and US Census names; no geometry or names in core.
- Out of scope: counties, Europe, uploads, any React.
- Done when: `bun run test -- packages/geography/src` and `bun run typecheck` pass.

### Phase 2: the choropleth type, map operations, the remaining sets, and the editor opening a map

Demo: import the end-to-end project file in the editor (`bun run dev`) and the map draws; the saved file has no geometry; a core test runs `chartType.choose` with `{ type: 'choropleth', geography: 'us-counties' }` over a FIPS table.
Depends on: phase 1

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/chart-types/maps.ts, packages/core/src/chart-types/types.ts, packages/core/src/chart-types/metadata.ts, packages/core/src/chart-types/registry.ts, packages/core/src/chart-types/derive.ts, packages/core/src/chart-type.ts, packages/core/src/operations/chart-type.ts, packages/core/src/chart-types/registry.test.ts, apps/site/src/lib/studio-chart-types.ts, apps/web/src/library/ChartThumb.browser.test.tsx, packages/core/src/chart-types/maps-regressions.test.ts | contracts, packages/core/src/chart-types/table.ts, packages/core/src/chart-types/carry-over.ts | packages/core/src/chart-types/maps.test.ts | opus | pending | | |
| b | M | packages/core/src/operations/map.ts, packages/core/src/operations/registry.ts, packages/core/src/geography/color-scale.ts, packages/core/src/assistant/tool-specs/, packages/core/src/operations/map-regressions.test.ts | contracts, packages/core/src/operations/refine-table-map.ts | packages/core/src/operations/map.test.ts, packages/core/src/geography/color-scale.test.ts | opus | pending | | |
| e | M | packages/core/src/geography/data-checks.ts, packages/geography/src/names-index.ts, packages/core/src/geography/data-checks-regressions.test.ts | contracts, packages/core/src/geography/match.ts | packages/core/src/geography/data-checks.test.ts, packages/geography/src/names-index.test.ts | opus | pending | | |
| c | M | packages/geography/src/europe.ts, packages/geography/src/counties.ts, packages/geography/src/catalog.ts, packages/geography/src/load.ts, packages/geography/src/names/, packages/geography/src/sets-regressions.test.ts | contracts | packages/geography/src/europe.test.ts, packages/geography/src/counties.test.ts, packages/geography/test/match-rate.test.ts | opus | pending | | |
| d | M | apps/web/src/charts/geography.ts, apps/web/src/charts/chart-session.ts, apps/web/src/charts/import-projects.ts, apps/web/src/library/new-chart-import.ts, apps/web/src/editor/autosave.ts, apps/web/src/editor/commands/run-operation.ts, apps/web/src/editor/commands/image-export.ts, apps/web/src/editor/commands/downloads.ts, apps/web/src/editor/canvas/Preview.tsx, apps/web/src/charts/geography-regressions.browser.test.tsx | contracts | apps/web/src/charts/geography.browser.test.tsx | opus | pending | | |

(Test cases and briefs written during phase 1. Lane a is `review: lane`: it adds an input to `chartType.choose`, which the assistant and MCP expose.)

### Phase 3: the server and symbol maps in the domain

Demo: `bun test apps/api/tests/mcp/map.test.ts` makes a choropleth through the MCP `write` tool and gets a picture back; a core test builds a symbol map from `City, Lat, Lon, Visits`.
Depends on: phase 2

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/geography.ts, apps/api/src/mcp/render.ts, apps/api/src/mcp/chart-target.ts, apps/api/src/mcp/results.ts, apps/api/src/mcp/inspect-tools.ts, apps/api/src/file-store/file-store.ts, apps/api/tests/mcp/map-regressions.test.ts | contracts | apps/api/tests/mcp/map.test.ts | opus | pending | | |
| b | M | packages/core/src/chart-types/symbol-map.ts, packages/core/src/chart-types/metadata.ts, packages/core/src/chart-types/registry.ts, packages/core/src/chart-types/derive.ts, packages/core/src/geography/prepare.ts, packages/core/src/operations/map.ts, packages/core/src/chart-types/registry.test.ts, packages/core/src/chart-types/symbol-map-regressions.test.ts | contracts | packages/core/src/chart-types/symbol-map.test.ts | opus | pending | | |

(Lane a is `review: lane`: it changes what the MCP tools do with a map.)

### Phase 4: choropleth interface

Demo: in the editor, paste `State, Rate`, choose Choropleth map, pick US states, fix an unmatched row, switch to 5 quantile steps.
Depends on: phase 2

Held until Riley approves boards `MapGeography`, `MapMatch` and `MapColor`. Its scaffold makes `MapRefine.tsx` a shell that renders one stub per section, so lanes b and c share no file. Lane a adds the tiles to `GALLERY_GROUPS`.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/steps/visualize/chart-type/TypeGallery.tsx, apps/web/src/steps/visualize/chart-type/GeographyPicker.tsx, apps/web/src/shared/ChartThumbnail.tsx, apps/web/src/steps/visualize/chart-type/ChartTypeTab.browser.test.tsx, e2e/specimen.spec.ts, apps/web/src/steps/visualize/chart-type/geography-picker-regressions.browser.test.tsx | contracts, plans/design/mocks/MapGeography.dc.html | apps/web/src/steps/visualize/chart-type/GeographyPicker.browser.test.tsx | opus | pending | | |
| b | M | apps/web/src/steps/visualize/refine/map/GeographySection.tsx, apps/web/src/steps/visualize/refine/map/MatchSection.tsx, apps/web/src/steps/visualize/refine/map/match-regressions.browser.test.tsx | contracts, plans/design/mocks/MapMatch.dc.html | apps/web/src/steps/visualize/refine/map/MatchSection.browser.test.tsx | opus | pending | | |
| c | M | apps/web/src/steps/visualize/refine/map/ColorSection.tsx, apps/web/src/steps/visualize/refine/map/ScaleHistogram.tsx, apps/web/src/steps/visualize/refine/map/color-regressions.browser.test.tsx | contracts, plans/design/mocks/MapColor.dc.html | apps/web/src/steps/visualize/refine/map/ColorSection.browser.test.tsx | opus | pending | | |

### Phase 5: symbol map interface, boundary upload and the boundary cases

Demo: a `City, Lat, Lon, Visits` table becomes a symbol map; a GeoJSON file of wards uploads, its name property is picked and rows match.
Depends on: phase 3, phase 4

Held until Riley approves boards `MapSymbols` and `MapUpload`.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/steps/visualize/refine/map/SymbolsSection.tsx, apps/web/src/steps/visualize/refine/map/ReadersSection.tsx, apps/web/src/steps/visualize/refine/map/symbols-regressions.browser.test.tsx | contracts, plans/design/mocks/MapSymbols.dc.html | apps/web/src/steps/visualize/refine/map/SymbolsSection.browser.test.tsx | opus | pending | | |
| b | M | packages/geography/src/uploaded.ts, apps/web/src/steps/visualize/chart-type/UploadBoundaries.tsx, apps/web/src/steps/visualize/chart-type/upload-regressions.browser.test.tsx | contracts, plans/design/mocks/MapUpload.dc.html | packages/geography/src/uploaded.test.ts, apps/web/src/steps/visualize/chart-type/UploadBoundaries.browser.test.tsx | opus | pending | | |
| c | S | e2e/maps.spec.ts, e2e/embed.spec.ts, packages/mount/src/map-regressions.browser.test.ts, packages/embed/src/map-regressions.browser.test.ts | contracts, docs/testing.md | | sonnet | pending | | |

### Phase 6: docs and the homepage

Demo: `/docs/make-the-chart/maps/` plays its walkthrough; the landing page has a Maps section with a live choropleth.
Depends on: phase 5

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/site/src/content/docs/make-the-chart/maps.mdx, apps/site/src/docs-demos/make-the-chart/maps/, apps/site/src/content/docs/make-the-chart/choose-a-chart-type.mdx, apps/site/src/content/docs/chart-types/list.mdx, apps/site/src/content/docs/project-format/studio-json.mdx, apps/site/src/content/docs/operations/list.mdx | .claude/rules/ux-polish.md, apps/site/src/content/docs/make-the-chart/tables.mdx | | opus | pending | | |
| b | M | apps/site/src/components/landing/maps/, apps/site/src/pages/index.astro, apps/site/src/landing/copy.ts | .claude/rules/ux-polish.md, apps/site/src/components/landing/tables/Tables.astro | | opus | pending | | |
| c | S | docs/authoring.md, docs/agents.md, docs/architecture.md, NOTICE, AGENTS.md | plans/technical/08-maps.md | | sonnet | pending | | |

## Log

- 2026-12-08, user: the boards and the build get validation states that guide the author when the data cannot make a map. Added the RFC's "Data checks" section and phase 2 lane e; the phase 4 and 5 interface lanes render its issues.
- Plan critique (opus devil's-advocate, 2026-12-08), eight findings, all checked against the code and applied: (1) an empty topology fails `validateSpec`, so the unattached marker is a one-triangle placeholder that validates (probed on 9.14.0); (2) `deriveChartType` sees only the spec, so the type rule keys on `Region id`, and maps declare no Columns roles; (3) the choropleth type needed lane b's keys and broke files outside its lane, so it moved to phase 2 with those files in its Owns, and the tiles wait for the picker; (4) `Region id` is kept out of the column profile and published columns and reaches embeds through `regionKeys`; (5) unattached is a valid state with a sentence per surface; (6) the file store's direct write is phase 3 lane a's; (7) phase 1 lane b, phase 2 lane a and phase 3 lane a are `review: lane`; (8) a downloaded project has no geometry, and the RFC says which exports do.

## Follow-ups

- `newProject` over a map spec keyed on `Region id` sets `sourceKey` to `Region id`, a column the source lacks. Phase 2 lane a's choose path must not leave that `sourceKey`, with a test.
- The broken-step path (`lastGoodRows`) writing keys has no scaffold test; lane 1/b covers it in its regressions file.

- world-atlas 50m has five features with no id (Kosovo, Somaliland, N. Cyprus, Indian Ocean Ter., Siachen Glacier), so no row can join them. Phase 2 lane c gives Kosovo and the others a stable id in `enrich` (Kosovo matters for the Europe set) and adds their names rows.
- The loader's retry after a failed import has no test: a node test cannot fail an atlas import without faking a module. Cover it in the phase 5 Playwright lane by blocking the chunk request once.
