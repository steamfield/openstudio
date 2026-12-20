# Plan: 08 maps, choropleth and symbol

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.2.0/shared/scripts/plan_graph.py
Started: 2026-12-08. Done: 2026-12-09, merged to main. Timebox: none. Landing branch: deliver/maps.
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
- Tooltips, legend, reader zoom. The Puerto Rico inset on the US sets is deferred (tryopendata/openchart#184; see Follow-ups).
- Docs pages with a walkthrough, and a Maps section on the landing page.

Out of scope: locator maps, geocoding, time-animated maps, cartograms, more bundled sets, region labels and callouts, moving the sample map off its inline `world-atlas` import.

Assumptions (override any of these):
- Boards come first for interface work (user, 2026-12-08). Phases 1 and 2 have no interface. Phase 3 does not start until Riley approves `MapGeography`, `MapMatch` and `MapColor`; phase 4 waits on `MapSymbols` and `MapUpload`.
- The Must list plus symbols at region centers, the diverging midpoint and the Puerto Rico inset (user, 2026-12-08). The inset is deferred: OpenChart throws on short charts with an authored inset (Follow-ups).
- A new Maps section on the homepage, with a rendered sample sent before it lands (user, 2026-12-08).
- World boundaries are Natural Earth as `world-atlas` ships them (`countries-50m.json`), stated in the docs and the picker.
- Exports and embeds carry geometry; the saved project does not.
- The matched feature id is written to a prepared column named `Region id`. It reaches an embed's rows and nothing else: not Columns, not the CSV, not the Get the data picker.
- A map has no Columns roles, like the table. Its place and value columns are set in Refine.
- A downloaded `.studio.json` has no geometry and opens anywhere that has the catalog; the spec JSON dialog, images and embeds carry geometry.
- Uploads are refused over 10 MB.

Error model: the table in the RFC's "Errors" section. In short: a set that fails to load is a notice with Try again and never loses the chart; a saved `geography` this version cannot read is a `ProjectFormatError` with its sentence; rows that match nothing or match twice are reported, never refused and never guessed; operations refuse with `OperationRefusedError` sentences; an upload that cannot be used is an `ImportRefusedError`. A project whose boundaries are not attached is a valid state (the chart list, a failed load, the server): it parses, takes operations and saves. The canvas shows "The US states boundaries could not be loaded. Check the connection and try again." with Try again; export and embed refuse with "This map's boundaries have not loaded, so it cannot be exported. Press Try again on the map, then export."; the server's picture fails with the first sentence as a tool error.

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

Phase 5 scaffold (types and signatures; the uploaded source is phase 1's `embedded` kind, unchanged):

```ts
// packages/geography/src/uploaded.ts
export const MAX_UPLOAD_BYTES = 10_000_000; export const MAX_UPLOAD_SHAPES = 10_000; export const PROPERTY_SAMPLES = 3;
export interface IdPropertyCandidate { property: string; samples: string[]; shapes: number; distinct: number; constant: boolean; unique: boolean; repeated: { value: string; shapes: number }[] }
export interface UploadedSet { objectKey?: string; shapes: number; candidates: IdPropertyCandidate[] }
export type ProjectionGuess = 'equalEarth' | 'albersUsa' | 'conicEqualArea';
export interface UploadedBoundaries { fileName: string; name: string; bytes: number; format: 'geojson' | 'topojson'; features: unknown; sets: UploadedSet[]; projection: ProjectionGuess }
export const UPLOAD_REFUSAL_KINDS = ['not-built', 'too-large', 'not-json', 'not-boundaries', 'empty', 'no-polygons', 'too-many-shapes', 'projected', 'no-region-names'] as const;
export const UPLOAD_REFUSALS: Record<UploadRefusalKind, (...details) => { title: string; detail: string }>; // final sentences
export class UploadRefusedError extends ImportRefusedError { kind: UploadRefusalKind; text: { title; detail } }
export function fileSizeText(bytes: number): string;                          // "860 KB", "46.2 MB"
export function readUploadedBoundaries(text: string, fileName: string): Result<UploadedBoundaries>; // stub: 'not-built'
// packages/core/src/operations/map-upload.ts (stubs; `mapUploadOperations` registered, empty)
export interface UploadGeographyCall { type: 'choropleth' | 'symbolMap'; name: string; features: unknown; objectKey?: string; idField: string }
export interface SetRegionNamesCall { field: string }
uploadGeographyOperation  // 'map.uploadGeography': "Change the map to {name}" | "Change chart type to Choropleth map"
setRegionNamesOperation   // 'map.setRegionNames': "Match regions by their {field} field"
// packages/core/src/operations/map-readers.ts (stubs; `mapReaderOperations` registered, empty)
export interface SetMapTooltipCall { fields: string[] }        // 'map.setTooltip': "Show A, B and C in map tooltips" | "Use the default map tooltip"
export interface SetMapKeysCall { size?: boolean; color?: boolean } // 'map.setKeys': "Show the size key" … "Hide the color key"
// apps/web/src/steps/visualize/chart-type/
GeographyPickerProps += { type?: 'choropleth' | 'symbolMap'; onUpload?: () => void }  // title per type; Upload row drawn when onUpload is given
UploadBoundariesProps { isOpen; project; type; onBack(); onClose() }                  // UploadBoundaries.tsx, stub
UploadedSetRowProps { project }                                                         // UploadedSetRow.tsx, stub ("In this chart" row and replace warning)
// apps/web/src/steps/visualize/refine/map/
SymbolsSectionProps, ReadersSectionProps { project; operations }                        // stubs
```

An uploaded map saves `spec.geo` as `{ features: <file as given>, idField: <picked field>, objectKey?: <TopoJSON object> }` and `geography: { source: { kind: 'embedded', name: <file name without extension> }, match }`; `withoutBundledGeometry` keeps its shapes and drops only `Region id`; `needsGeography` is undefined, so prepare, the editor and `createServerGeography().attachedCopy` load nothing. `featureIndex` matches a custom `geo.idField` value as a name as well as a code. Refine section `readers` (`map.setZoom`) follows `symbols` on both map types; Match shows on a symbol map only while it is keyed on regions.

## Phases

### Phase 1: a map's geography, matching and saved form (MVP)

Demo: `bun run test -- packages/geography/test/choropleth-end-to-end.test.ts`, which builds a choropleth project by hand over a `State, Rate` table with `geography` naming `us-states`, loads and attaches the set, prepares the rows, compiles the spec with no unmatched keys, serializes it with no geometry and reads it back to the same map. Then `bun packages/geography/test/render-sample.ts <path>` writes its SVG for a look.

Scaffold: 6bdc0884
Tag: deliver-maps-phase-1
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
- [c] `loadGeography('us-states')` returns 56 features (50 states, DC, five territories), `albersUsa`, no inset (changed at landing; see Log), `keyParts: 1`, and each feature has `name`, the FIPS and postal code in `codes`, and aliases.
- [c] `loadGeography('world-countries')` returns `equalEarth` and every feature has a name and, where ISO assigns them, alpha-2, alpha-3 and numeric codes.
- [c] A second `loadGeography` call for the same id returns the same object, also when two calls overlap. (A failed import rejecting and the next call trying again is covered in phase 5; see Follow-ups.)
- [c] `enrich` does not change the topology passed in.
- [c] Every id in the names tables exists in its atlas file, and every atlas feature with an id has a names row (the whole difference list is asserted empty).
- [c] No alias normalizes to the name, code or alias of a different feature in the same set.
- [c] `loadGeography` for `us-counties` or `europe-countries` rejects with "That geography is not available yet." until phase 2.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/geography/reference.ts, packages/core/src/geography/attach.ts, packages/core/src/project-format/fields.ts, packages/core/src/project.ts, packages/core/src/project-format/parse.test.ts, packages/core/src/geography/reference-regressions.test.ts | contracts, packages/core/src/project-format/parse.ts, packages/core/src/project-format/data-origin.ts | packages/core/src/geography/reference.test.ts | opus | merged | deliver/maps-1a | reference tests pass |
| b | M | packages/core/src/geography/feature-index.ts, packages/core/src/geography/match.ts, packages/core/src/geography/prepare.ts, packages/core/src/prepare-spec.ts, packages/core/src/shipped-data.ts, packages/core/src/embed-document.ts, packages/core/src/chart-types/build-base.ts, packages/core/src/geography/match-regressions.test.ts | contracts, packages/core/src/chart-types/assign.ts | packages/core/src/geography/match.test.ts, packages/core/src/geography/prepare.test.ts, packages/core/src/geography/shipped-keys.test.ts | opus | merged | deliver/maps-1b | match, prepare and shipped-keys tests pass |
| c | M | packages/geography/src/catalog.ts, packages/geography/src/load.ts, packages/geography/src/enrich.ts, packages/geography/src/names/, packages/geography/test/render-sample.ts, packages/geography/src/load-regressions.test.ts | contracts, /Users/riley/Projects/openchart/docs/maps.md | packages/geography/src/load.test.ts, packages/geography/src/enrich.test.ts | opus | merged | deliver/maps-1c | load and enrich tests pass |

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

Scaffold: ad2b408d
Tag: deliver-maps-phase-2

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/chart-types/maps.ts, packages/core/src/chart-types/types.ts, packages/core/src/chart-types/metadata.ts, packages/core/src/chart-types/registry.ts, packages/core/src/chart-types/derive.ts, packages/core/src/chart-type.ts, packages/core/src/operations/chart-type.ts, packages/core/src/operations/chart-type.test.ts, packages/core/src/operations/columns.ts, packages/core/src/operations/source-reading.ts, packages/core/src/chart-types/maps.test.ts, packages/core/src/chart-types/registry.test.ts, apps/site/src/lib/studio-chart-types.ts, apps/web/src/library/ChartThumb.browser.test.tsx, apps/web/src/shared/ChartThumbnail.tsx, apps/web/src/library/ChartThumb.tsx, packages/core/src/chart-types/maps-regressions.test.ts | contracts, packages/core/src/chart-types/table.ts, packages/core/src/chart-types/carry-over.ts | packages/core/src/chart-types/maps.test.ts | opus | merged | deliver/maps-2a | |
| b | M | packages/core/src/operations/map.ts, packages/core/src/operations/registry.ts, packages/core/src/geography/color-scale.ts, packages/core/src/assistant/tool-specs/, packages/core/src/operations/map-regressions.test.ts, packages/core/src/rename-column.ts, packages/core/src/operations/source-columns.ts, packages/core/src/operations/refine-table-map.ts, packages/core/src/operations/map-input.ts, packages/core/src/project.ts, packages/core/src/geography/types.ts, packages/core/src/assistant/call-ref.test.ts, apps/web/src/steps/visualize/change-section.ts, apps/web/src/steps/visualize/change-section.test.ts, packages/core/src/geography/match-columns-regressions.test.ts | contracts | packages/core/src/operations/map.test.ts, packages/core/src/geography/color-scale.test.ts | opus | merged | deliver/maps-2b | |
| e | M | packages/core/src/geography/data-checks.ts, packages/core/src/geography/data-checks/, packages/core/src/geography/match.ts, packages/core/src/geography/match-regressions.test.ts, packages/core/src/geography/data-checks-regressions.test.ts | contracts, packages/core/src/geography/match.ts | packages/core/src/geography/data-checks.test.ts | opus | merged | deliver/maps-2e | |
| c | M | packages/geography/src/europe.ts, packages/geography/src/counties.ts, packages/geography/src/catalog.ts, packages/geography/src/load.ts, packages/geography/src/names/, packages/geography/src/names-index.ts, packages/geography/src/arc-subset.ts, packages/geography/src/load.test.ts, packages/geography/src/load-regressions.test.ts, packages/geography/src/enrich.test.ts, packages/geography/src/sets-regressions.test.ts | contracts | packages/geography/src/europe.test.ts, packages/geography/src/counties.test.ts, packages/geography/src/names-index.test.ts, packages/geography/test/match-rate.test.ts | opus | merged | deliver/maps-2c | |
| d | M | apps/web/src/charts/geography.ts, apps/web/src/charts/chart-session.ts, apps/web/src/editor/open-chart.ts, apps/web/src/charts/import-projects.ts, apps/web/src/library/new-chart-import.ts, apps/web/src/editor/autosave.ts, apps/web/src/editor/commands/run-operation.ts, apps/web/src/editor/commands/image-export.ts, apps/web/src/editor/commands/downloads.ts, apps/web/src/editor/canvas/Preview.tsx, apps/web/src/charts/geography-regressions.browser.test.tsx | contracts | apps/web/src/charts/geography.browser.test.tsx | opus | merged | | |

The phase's scaffold moves `keyedOnRegions` and `isUnattached` into one module that imports neither `prepare.ts` nor `feature-index.ts` (ending the import cycle the phase 1 fixes left) and adds: the optional third `build` parameter; stubs `choroplethBehavior` (`chart-types/maps.ts`), `mapOperations` (`operations/map.ts`, an empty list registered in `operations/registry.ts`), `readColorScale` and `writeColorScale` (`geography/color-scale.ts`), `mapDataChecks` (`geography/data-checks.ts`) with its `MapDataIssue` type, `loadNamesIndex` (`packages/geography/src/names-index.ts`), and in the editor `loadedGeography`, `ensureGeography` and `attachOpened` (`apps/web/src/charts/geography.ts`); `@openstudio/geography` in `apps/web/package.json`; and each lane's tests, written by sonnet test lanes from the list below.

```ts
// geography/color-scale.ts
export type ColorScaleModel =
  | { mode: 'continuous'; midpoint?: number }
  | { mode: 'stepped'; method: 'equal' | 'quantile'; classes: number; midpoint?: number }
  | { mode: 'stepped'; method: 'custom'; breaks: number[] };
export function readColorScale(map: GeoMapSpec): ColorScaleModel | undefined; // undefined for a text measure
export function writeColorScale(map: GeoMapSpec, model: ColorScaleModel): GeoMapSpec;
// geography/data-checks.ts
export interface MapDataIssue {
  code: MapDataIssueCode; severity: 'blocks' | 'warns'; message: string; columns: string[];
  fixes: { kind: 'go-to-data' | 'choose-columns' | 'change-geography' | 'combine-rows' | 'swap-coordinates' | 'open-match-report'; geography?: BundledGeographyId; column?: string }[]; // recommended first
}
export function mapDataChecks(input: { rows: readonly DataRow[]; fields: FieldTypes; kind: 'choropleth' | 'symbolMap'; geography?: { name: string; index: FeatureIndex; keyParts: 1 | 2 }; match?: GeographyMatch; others?: { id: BundledGeographyId; name: string; index: FeatureIndex }[] }): MapDataIssue[];
// apps/web/src/charts/geography.ts
export function loadedGeography(id: BundledGeographyId): LoadedGeography | undefined;        // the lookup OPERATION_CONTEXT hands to operations
export function ensureGeography(id: BundledGeographyId): Promise<LoadedGeography>;           // loads once, remembers it for loadedGeography
export function attachOpened(project: StudioProject): Promise<StudioProject>;                 // attached, or the same unattached project when the load fails
```

Test cases:
- [a] `chartTypeDef('choropleth')` exists with group "Tables and maps", no roles, and is in no `GALLERY_GROUPS` entry yet; `registry.test.ts` pins 20 ids and the map's refine sections.
- [a] `fits` refuses a profile with fewer than two columns: "A map needs a column of places and a column of values."
- [a] `chartType.choose` with `{ type: 'choropleth', geography: 'us-states' }` on a `State, Rate` table, with the set in the context, gives: the loaded `geo`, `encoding.key` on `Region id`, `encoding.color` on `Rate` typed quantitative, `project.geography` with the bundled source and `match.columns: ['State']`, every prepared row keyed, no `sourceKey` of `Region id`, and the undo label "Change chart type to Choropleth map". The whole spec apart from `geo.features` is asserted.
- [a] With no column matching the set, it still builds, with `match.columns` set to the first text column and every key null.
- [a] The value is the first numeric column that is not a match column; with none, the first other column as a categorical color.
- [a] It keeps chrome, theme, tooltip and `a11y` from the chart it replaces.
- [a] It refuses with "Choose a geography for the map." when neither the input nor the project names one, and refuses with "The US states boundaries are not loaded, so this change cannot run. Try again." when the context has not loaded the named set (changed by the lane review: on the server and for the assistant an unloaded set is an expected state).
- [a] An unknown geography id is an `OperationInputError` naming `geography`; a geography on a non-map type is ignored.
- [a] Choosing a bar chart from a choropleth drops `project.geography` and leaves no `Region id` in the rows, fields or encoding.
- [a] Choosing choropleth again with a different geography on a choropleth changes the geography (it does not return the project unchanged).
- [a] `deriveChartType`: `choropleth` for a map keyed on `Region id` with no points; `map` for a map keyed on anything else; unchanged for charts and tables.
- [a] `chartType.applyFirstSuggestion` never picks a map.
- [b] Each operation in the RFC's table except `chartType.choose` and `map.setSymbols`: its effect on the whole `geography` or `scale`, its refusals with the exact sentence, and its exact undo label.
- [b] `map.setGeography` to another loaded set keeps the value column and color scale, picks match columns again with `suggestMatchColumns`, drops `assign` and `ignore`, and re-keys the rows.
- [b] `map.setMatchColumns` re-keys the rows (a row keyed "48" under State is null under a column of numbers); two columns on a `keyParts: 1` set is refused.
- [b] `map.ignorePlace` takes a list of places; one place labels "Leave “Puerto Rico” off the map" and several "Leave 46 places off the map".
- [b] `map.assignRegion` and `map.ignorePlace` show in the next prepare's keys; un-ignoring restores the key; assigning to an id the set lacks is refused: "That region is not in US states."
- [b] `map.setMeasure` to the match column or to `Region id` is refused.
- [b] `writeColorScale` then `readColorScale` round-trips each model; the spec written is: continuous `scale.type: 'linear'`; stepped equal `quantize` with `classes` colors; stepped quantile `quantile` with `classes` colors; custom `threshold` with `domain` the breaks; a midpoint sets `domainMid`.
- [b] `map.setColorScale` refuses: a text measure ("Choose a numeric map measure to set its color scale."), classes outside 2 to 9, breaks not strictly ascending ("Put the breaks in ascending order."), a midpoint on a sequential palette, a midpoint with custom breaks.
- [b] Every result of `writeColorScale` passes `validateSpec` and compiles with the legend kind it implies (gradient for continuous, swatches for stepped).
- [b] The assistant's refine tool group lists the new operations with their input schemas (`refine-group.test.ts` updated: the whole list).
- [b] Every new operation works on an unattached project except `map.setGeography`, `map.assignRegion` (they need the set) which refuse with "The US states boundaries are not loaded, so this change cannot run. Try again."
- [c] `loadGeography('us-counties')`: 3,200-odd features from `counties-10m.json` (the whole sorted id list is compared with the atlas), `keyParts: 2`, each with its name, five-digit FIPS in `codes`, `parent` the state FIPS and `parentTerms` the state's name, codes and aliases from `US_STATE_NAMES`; a states detail layer; `albersUsa` with no inset (tryopendata/openchart#184), compiling at 320 by 260.
- [c] The counties index resolves `("Washington County", "Oregon")`, `("Washington", "OR")` and `("Washington County", "41")` to `41067`, and `("Washington County")` alone to nothing. "County", "Parish", "Borough", "Census Area", "Municipio" and "city" suffixes match with or without the suffix.
- [c] `loadGeography('europe-countries')`: the listed European countries and no others (the whole sorted id list), Kosovo present with a stable id and names row, `conicEqualArea`, a `fitObjectKey` object that leaves out Russia, and no polygon part outside 25°W to 45°E and 34°N to 72°N except Russia's (French Guiana, Réunion, Svalbard's exclusion stated either way).
- [c] The Europe topology compiles at 640 by 360 with every feature's centroid inside the frame except Russia's, and no `NULL_PROJECTION` warning.
- [c] The five world features with no atlas id get ids and names rows; the names and atlas difference lists stay empty.
- [c] `match-rate.test.ts`: ten fixture tables (world by name, world by ISO3, world mixed with typos, states by name, states by postal code, states by AP abbreviation, counties by FIPS, counties by FIPS as numbers, counties by name and state, Europe by name with diacritics) each match at least 95% of rows, and every matched row's feature is the expected one (the whole expected key list per fixture).
- [d] Opening a saved bundled map from the library draws it; the canvas shows the map's regions and no notice.
- [d] With the set's load failing, the chart opens, the canvas shows "The US states boundaries could not be loaded. Check the connection and try again." with Try again, a title edit still saves, and Try again after the load recovers draws the map.
- [d] Importing a `.studio.json` with a bundled geography attaches it; importing one with an unknown geography id shows "This map uses a geography this version does not have."
- [d] Autosave of an attached bundled map writes text whose `spec.geo.features` is the placeholder (read back from the store).
- [d] In local mode, an outside change to a bundled map's file attaches before `outsideChartChanged` is dispatched, and stays one undo step.
- [d] Image export and embed download of an unattached map refuse with "This map's boundaries have not loaded, so it cannot be exported. Press Try again on the map, then export." and write no file.
- [d] `runOperation` of `chartType.choose` with a geography loads the set first, then applies as one undo step; undo returns the table.
- [d] Opening a chart that is not a map requests no geography module (asserted in the browser test by the loader never being called; the chunk check is phase 5's Playwright case).
- [e] One case per row of the RFC's "Data checks" table: the issue's whole object (code, severity, message, columns, fixes in order), on a table that triggers it. `several-rows-per-place` offers keep-one-value, Sum and Average; `no-place-column` offers choose-columns then change-geography.
- [e] A column of five-digit numbers that match county FIPS codes is found as the place column; no check uses a column's field type to rule it out.
- [e] A table that triggers nothing returns `[]`; several issues come back in the table's order.
- [e] `places-in-headers` needs three matching headers, not two; `several-rows-per-place` names the column that varies within a place (Year) and offers `combine-rows`.
- [e] `other-geography` names the better set only when it matches at least twice as many rows as the chosen one.
- [e] `value-is-text` fires for "4.2%" and "1,204" cells and not for genuine categories.
- [e] `coordinates-swapped` fires for latitude values over 90 with longitudes under 90, and `coordinates-out-of-range` lists the row numbers.
- [e] Without a `geography` (before the pick) only the shape checks run: `too-few-columns`, `no-value-column`, `no-coordinates`.
- [c] `loadNamesIndex(id)` returns an index whose lookups equal the loaded set's `featureIndex` for every name, code and alias in the table, and imports no atlas file (asserted by the module's own imports in a source-level check).

#### Lane a brief

- Goal: make Choropleth map a chart type that `chartType.choose` builds from a table and a loaded geography.
- Interface: `choroplethBehavior` in `chart-types/maps.ts`, whose `build` takes the scaffold's third parameter `BuildContext { geography?: LoadedGeography }`, passed from `chartType.choose` and from `buildColumnAssignment` at `operations/columns.ts:142`; `'choropleth'` in `GalleryTypeId`, `CHART_TYPE_METADATA` (no roles), `BEHAVIORS`, `CHART_TYPE_LABELS`, and not in `GALLERY_GROUPS`; `chartType.choose` reads an optional `geography` input, takes the set from `context.geography`, and for a map type builds, sets `project.geography` and runs `prepareProject`; `deriveType` per the cases.
- Behavior: every [a] case.
- Entry points: `chartType.choose`, `chartType.applyFirstSuggestion`, `suggestChartTypes`, `carryOver`, `deriveChartType` on open and in `updateSpec`, the early return at `operations/chart-type.ts:41`, and every `Record<GalleryTypeId, …>` or `Record<ChartTypeId, …>` the typecheck flags (`apps/site/src/lib/studio-chart-types.ts`, `apps/web/src/library/ChartThumb.browser.test.tsx` are known and owned; report any other).
- Invalid inputs: the [a] refusals; a map type chosen on a project with no rows.
- Mutations: `project.geography` left behind after switching to bars; `encoding.key` on the place column; `deriveType` returning `choropleth` for a legacy map; the label reading "Change chart type to Map"; `sourceKey` left as `Region id`.
- Decisions already made: maps have no Columns roles. The tile is not listed until phase 4. `symbolMap` arrives in phase 3.
- Out of scope: any operation in `operations/map.ts`, anything in `apps/web` beyond the two flagged files.
- Done when: `bun run test -- packages/core/src/chart-types packages/core/src/operations/chart-type.test.ts` and `bun run typecheck` pass.
- Review: `lane`, because it adds an input to an operation the assistant and MCP expose.

#### Lane b brief

- Goal: the operations that change a map's geography, match and color scale, and the scale model Refine edits.
- Interface: `mapOperations` in `operations/map.ts` (`map.setGeography`, `map.setMatchColumns`, `map.assignRegion`, `map.ignorePlace`, `map.setColorScale`), registered in `operations/registry.ts`; `readColorScale` and `writeColorScale`; the assistant tool specs under `assistant/tool-specs/`.
- Behavior: every [b] case, and the RFC's operations table for inputs, refusals and labels.
- Entry points: every operation through `applyOperation` (it validates and prepares); `map.setMeasure` and `map.setPalette` in `refine-table-map.ts`, which you read but do not own (a palette change must keep the scale model: check it does, and report if it does not); `one-path.test.ts`'s rule that every registered operation name appears in an `operations/*.test.ts`.
- Invalid inputs: the [b] refusals; `breaks` with one value; `classes` not an integer; `assign` for a place not in the rows (allowed, it applies when the place appears).
- Mutations: `setGeography` keeps `assign` from the old set; `setMatchColumns` does not re-key; custom breaks written as `quantize`; `domainMid` left behind when the midpoint is cleared; a label without the place's quotes.
- Decisions already made: equal steps use OpenChart's `quantize` (round breaks), not breaks computed here. Sum and Average for duplicate places are the existing summary step, not a new operation.
- Out of scope: `map.setSymbols` (phase 3), any interface.
- Done when: `bun run test -- packages/core/src/operations/map.test.ts packages/core/src/geography/color-scale.test.ts packages/core/src/assistant apps/web/src/editor/commands/one-path.test.ts` and `bun run typecheck` pass.

Column operations and the match (phase 1 review, finding 2): `renameColumn` (`packages/core/src/rename-column.ts`) rewrites every reference to a column except `geography.match.columns`, and `refuseIfChartReads` (`operations/source-columns.ts`) checks only the chart's own columns, which for a keyed map is `Region id`. Renaming, deleting or hiding the place column therefore succeeds and nulls every key. Rename must rename inside `match.columns`. Delete and hide must refuse a column in `match.columns` with "The map matches places on <column>. Choose another place column first." Tests in `geography/match-columns-regressions.test.ts`, through the real operations on an attached matched map: after a rename the keys are unchanged and `match.columns` names the new column; delete and hide are refused with that sentence and the project is unchanged; each test's undo label is asserted. Mutations: skip the rename inside `match.columns`; drop the refusal.

#### Lane c brief

- Goal: US counties and Europe countries, and ids for the world features the atlas leaves without one.
- Interface: `loadGeography` for the two sets, with `europeGeo(world, names)` in `europe.ts` (filter, part trimming, fit object) and `countyNames(atlas, states)` and `countiesGeo(atlas, states)` in `counties.ts` (parent states, the detail layer) as pure modules `load.ts` calls; `loadNamesIndex(id)` in `names-index.ts`, which gives a set's `FeatureIndex` from its names table alone. County names are a committed table `names/us-counties.ts` generated from `counties-10m.json` by a script kept beside it, so the names index imports no atlas; a regression test compares the table with `countyNames` over the atlas.
- Behavior: every [c] case. Counties take their names from `counties-10m.json`'s own `properties.name` and their parent from the first two FIPS digits; `parentTerms` (added in the phase 1 review fixes, read by `parentMatches`) holds the state's name, codes and aliases from `US_STATE_NAMES`. Europe is `countries-50m.json` filtered to the UN geoscheme's Europe plus Cyprus, Turkey, Georgia, Armenia and Azerbaijan, and Kosovo.
- Entry points: `loadGeography`, `catalog.ts`'s `available` flags, `enrich` if idless features need it (say what changed).
- Invalid inputs: a county FIPS given as a number loses its leading zero ("1001" for Autauga) and still matches; a county row whose state is a postal code, a name or a FIPS.
- Mutations: Russia included in the fit object; French Guiana drawn; a county matched by name alone; Kosovo missing; a suffix stripped from "Charles City County" down to "Charles".
- Decisions already made: Russia is drawn and runs off the frame; if `fitObjectKey` does not clip it at the viewport, cut its geometry at 60°E and say so.
- Out of scope: more sets, uploads.
- Done when: `bun run test -- packages/geography` and `bun run typecheck` pass.

#### Lane d brief

- Goal: the editor attaches a bundled map's boundaries wherever a project enters it, hands loaded sets to operations, and says so when a set will not load.
- Interface: `loadedGeography`, `ensureGeography`, `attachOpened` in `apps/web/src/charts/geography.ts`; `OPERATION_CONTEXT.geography` in `run-operation.ts`; an awaited `ensureGeography` before an operation whose input names a geography.
- Behavior: every [d] case.
- Entry points, found by grep and each one covered or named out of scope: `readChart` at `charts/chart-session.ts:39`, `:116` and `:224`; `chartOpened` in `editor/open-chart.ts:58`; `parseProject` in `charts/import-projects.ts:67` and `library/new-chart-import.ts:51`; `outsideChartChanged`'s caller in `editor/autosave.ts`; `imported` in the reducer's callers; `withImage` in `editor/commands/image-export.ts`; `embedDocument`'s callers in `editor/commands/downloads.ts` and `embed-download.ts`; `Preview.tsx`'s mount and update; `applyAssistantCall` and `runOperations` in `run-operation.ts`; legacy migration and bootstrap (which never hold a bundled map: confirm and say so).
- Invalid inputs: a load that rejects; a load that resolves after the author has opened a different chart (the result is dropped, not applied to the wrong chart). (Every catalog set loads once lane c lands, so the catalog's `available` flag and the "not available yet" refusal are removed there; there is no unavailable-set case.)
- Mutations: attach skipped on import; the notice shown for a non-map chart; export proceeding on an unattached map; a late load attaching to the chart opened after it; the operation applied before the set finishes loading.
- Decisions already made: unattached is a valid state the author can keep editing in. `embedDocument` already throws `ProjectFormatError("This map's boundaries have not loaded, so it cannot be exported. Press Try again on the map, then export.")` for an unattached map, so the embed download only has to show it; `imageSpec` does not refuse (the server picture, the embed runtime and the site demos call it), so image export refuses in `image-export.ts`. Per-chart editor state added here is reset in `chartOpened` and `imported` and decided for `outsideChartChanged`, per AGENTS.md.
- Out of scope: the picker, Refine, the server.
- Done when: `bun run test -- apps/web/src/charts/geography.browser.test.tsx` and the browser tests beside each owned file, and `bun run typecheck`, pass.

#### Lane e brief

- Goal: one pure list of what in a table stops or weakens a map, each with its sentence and fix.
- Interface: `mapDataChecks`, `MapDataIssue`, `MapDataFix`, `MapDataCheckInput` and `FieldTypes` in `geography/data-checks.ts`, as the scaffold wrote them: `several-rows-per-place` offers `keep-one-value` then `combine-rows` with `summary: 'sum'` and `summary: 'mean'`; `midpoint-outside-data` offers `use-median`; the input carries optional `measure` and `midpoint`.
- Behavior: every [e] case; sentences from the RFC's "Data checks" table, with the set, column and counts filled in.
- Entry points: none in the editor yet; phases 4 and 5 call it.
- Invalid inputs: no rows (only `too-few-columns` or nothing); a match naming a missing column; rows with every place empty.
- Mutations: `places-in-headers` firing on two headers; `other-geography` firing on a tie; `value-is-text` firing on categories; severity `blocks` on `partly-matched`.
- Decisions already made: thresholds are the ones in the cases. Checks never throw.
- Out of scope: any interface, any operation.
- Done when: `bun run test -- packages/core/src/geography/data-checks.test.ts` and `bun run typecheck` pass.

### Binding for every lane from phase 3 on

Added 2026-12-08 on the user's instruction ("make sure that the UX of some of these controls is intuitive and well designed. Use the ce:design skill ... Also, use the ce:handling-errors skill"). Each lane's brief carries these, each builder reads the two skill files and confirms it in its "Read:" line, and each phase review checks them.

Errors (`ce:handling-errors`, with AGENTS.md's typed-refusal invariant taking precedence):
- A failure a user, a saved file, an uploaded file or an MCP caller can cause is a typed refusal with a defined message, never a bare `Error` or a crash; an unexpected state shows the fixed sentence and logs once, at the boundary that handles it.
- A message names the failing thing with its real value (the column, the place text, the row numbers, the file name with its size and the limit), says why, and says what to do next. Interface copy stays near 100 characters and uses the author's words: no "feature", "topology", "object key", "unattached" or "context" in a sentence an author reads. A message an MCP caller reads lists the valid values when the set is fixed.
- A load that can fail in transit (a geography chunk, a file read) is retryable from where the failure shows, and a failed attempt is never cached.
- No empty catch, no catch-all that hides a programming error, no `undefined` or `false` standing in for a reason.
- Every new typed refusal is added to each refusal list AGENTS.md names, with a test through the surface that shows it.

Controls (`ce:design`, with `DESIGN.md` taking precedence and the boards as the layout):
- A map control that does what an existing editor control does reuses that component and behaves like it.
- The control type fits the value: segmented for two to four exclusive choices, number fields with units for exact values, a searchable combobox for a long list of regions, a slider only beside its number field.
- The current state is readable without opening anything, the likely choice is the default, and the consequence shows on the map or in a count, not only in help text.
- A disabled control says why, next to it. A bulk or replacing action says what it removes and that Undo restores it.
- Every problem state is a sentence plus the fix as the nearest button, takes no room when it is not showing, and each UI lane's builder renders its screens and looks at them beside the board before reporting, saying what it compared.

### Phase 3: the server and symbol maps in the domain

Demo: `bun test apps/api/tests/mcp/map.test.ts` makes a choropleth through the MCP `write` tool and gets a picture back; a core test builds a symbol map from `City, Lat, Lon, Visits`.
Depends on: phase 2

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/geography.ts, apps/api/src/mcp/, apps/api/src/routes/, apps/api/src/file-store/file-store.ts, apps/api/docs/mcp.md, apps/api/tests/mcp/map-regressions.test.ts | contracts | apps/api/tests/mcp/map.test.ts | opus | merged | | |
| b | M | packages/core/src/chart-types/symbol-map.ts, packages/core/src/chart-types/types.ts, packages/core/src/chart-types/metadata.ts, packages/core/src/chart-types/registry.ts, packages/core/src/chart-types/derive.ts, packages/core/src/chart-type.ts, packages/core/src/chart-type.test.ts, packages/core/src/operations/chart-type.ts, packages/core/src/operations/chart-type.test.ts, packages/core/src/geography/predicates.ts, packages/core/src/geography/prepare.ts, packages/core/src/operations/map.ts, packages/core/src/operations/map-input.ts, packages/core/src/operations/source-reading.ts, packages/core/src/assistant/tool-specs/, packages/core/src/assistant/call-ref.test.ts, packages/core/test/fixtures/refine-projects.ts, packages/core/src/refine/round-trip.test.ts, apps/site/src/lib/studio-chart-types.ts, apps/site/src/demo/editor-look/TypeGrid.tsx, apps/web/src/shared/ChartThumbnail.tsx, apps/web/src/library/ChartThumb.tsx, apps/web/src/library/ChartThumb.browser.test.tsx, packages/core/src/chart-types/registry.test.ts, packages/core/src/chart-types/symbol-map-regressions.test.ts | contracts | packages/core/src/chart-types/symbol-map.test.ts | opus | merged | | |

(Lane a is `review: lane`: it changes what the MCP tools do with a map.)

The phase's scaffold adds: `apps/api/src/geography.ts` with `serverGeography: GeographyLookup` (a lookup over sets loaded so far), `ensureServerGeography(id): Promise<LoadedGeography>` and `attachedCopy(project): Promise<StudioProject>` (the project attached for a picture, or the same project when it has no bundled geography), stubs; `@openstudio/geography` in `apps/api/package.json` and whatever `apps/api/biome-plugins/boundaries.grit` and `docs/architecture.md` need to allow it; `symbolMapBehavior` in `chart-types/symbol-map.ts` (not registered); `map.setSymbols` not yet in `mapOperations`; and each lane's tests from the list below.

Test cases:
- [a] MCP `create_chart` accepts an optional `geography` for `type: 'choropleth'` and, over a `State, Rate` table, returns a chart whose saved file has the placeholder topology, `geography` naming `us-states` with `match.columns: ['State']`, no `Region id` in saved rows, and a picture result (SVG) in which the regions are drawn (assert region count and that Texas's fill differs from a no-data region's).
- [a] `change_chart` with `chartType.choose {type:'choropleth', geography:'us-counties'}` on a FIPS table loads the set on the server first and succeeds; with no `geography` it returns the typed refusal "Choose a geography for the map."; with an unknown id the input error listing the four ids.
- [a] `change_chart` with `map.setGeography`, `map.assignRegion` (which need the set) load it first; `map.setColorScale` works without loading anything.
- [a] `render_chart` and the `write` result picture of a saved bundled map attach a copy and draw it; the stored file is unchanged byte for byte afterwards (read back and compared).
- [a] The inspect tools' report for a map (`inspect-tools.ts`) is built from the attached copy: it reports the match (matched, unmatched and ambiguous counts) and no "unmatched data keys" for rows the matcher keyed.
- [a] `list_chart_types` lists Choropleth map with a note that it needs `geography`, and the tool description names the four ids; `create_chart`'s schema, `list_chart_types` and the registry agree (one test over all three).
- [a] `saveChart` (`chart-target.ts`) and the file store's write (`file-store.ts:500`) never write bundled geometry or `Region id` values: a project handed to either while attached is written in saved form (the whole written text equals `serializeProject` of it).
- [a] The HTTP chart routes accept the stripped text a client sends for a bundled map and return it unchanged; a body carrying bundled geometry for a bundled `geography` is written stripped.
- [a] A geography load that fails on the server is the tool error "The US states boundaries could not be loaded on the server. Retry the call; the chart was not changed." (typed, in `thrownFailure`'s list), and the chart file is not written by a failed change.
- [a] `deriveMeta` over an unattached bundled map gives the type label "Choropleth map" and a title, with no load.
- [b] `chartTypeDef('symbolMap')` exists ("Symbol map", group "Tables and maps", no roles, in no `GALLERY_GROUPS` entry yet); the registry pins 21 ids.
- [b] `chartType.choose {type:'symbolMap', geography:'us-states'}` on `City, Lat, Lon, Visits` builds: the loaded `geo` as the base with no `encoding.color`, a points layer with `longitude` on Lon, `latitude` on Lat, size on Visits (the first numeric column that is not a coordinate), and the exact undo label "Change chart type to Symbol map". Whole spec apart from `geo.features` asserted.
- [b] Coordinate columns are found by name (lat/latitude, lon/lng/long/longitude, any case); with none and a place column, symbols are placed on regions: `points.feature` on `Region id`, `project.geography.match` set, rows keyed by prepare.
- [b] `map.setSymbols {place:'regions'}` moves a coordinate symbol map to region centers (label "Place symbols on regions") and `{place:'coordinates'}` back (label "Place symbols by coordinates"), refusing with a sentence when the table lacks what the target needs; `shape` sets `points.shape`; not a symbol map refuses "This setting applies to symbol maps, and this chart is a ${label}. Choose Symbol map first."
- [b] `map.setSymbols` also takes `sizeField` (a numeric column, or `null` for one size; a text column is refused with "Population is read as text. Read it as a number to size by it."), `radius: [min, max]` (px, 1 to 60, min below max), `color` (`{ fill }` or `{ field, palette? }`) and `opacity` (0.05 to 1), each with its own label ("Size symbols by Population", "Give symbols one size", "Set symbol radius to 3 to 20 px", "Color symbols by Region", "Give symbols one color", "Set symbol opacity to 85%", "Draw symbols as squares"); one call with several fields is one undo step labelled by the first in that order. The `MapSymbols` board's Symbols section is the list of controls these serve. Default opacity is 0.85.
- [b] The `value-is-text` data check names the channel: "to color by it" for a choropleth's measure, "to size by it" for a symbol map's size column (the board's sentence). A symbol map whose size column is text draws at one size.
- [b] `deriveChartType`: `symbolMap` for a map with a points layer placed by coordinates or keyed on `Region id` and no region color; `choropleth` and `map` unchanged.
- [b] `keyedOnRegions` (or a sibling predicate) covers `points.feature` on `Region id`, so region-placed symbol maps get the column written, hidden from columns and CSV, shipped as `regionKeys` and stripped from saved rows exactly as a choropleth's (one case per rule, through the public functions).
- [b] Switching symbol map to choropleth and back keeps `project.geography` and its match; switching to bars drops both and leaves no `Region id`.
- [b] A real imported table (`newChartFromText`) keeps `sourceFields`, `sourceKey`, chrome, theme and watermark through a choose to symbol map and on to bars.

#### Lane a brief

- Goal: the server can make, change, draw and store a map without ever holding or writing bundled boundaries.
- Interface: `serverGeography`, `ensureServerGeography`, `attachedCopy` in `apps/api/src/geography.ts`; the MCP operation context's `geography`; `create_chart`'s `geography` field.
- Behavior: every [a] case.
- Entry points: every place the server builds an `OperationContext`; `saveChart` and the HTTP chart routes' writes; `render.ts`'s SVG and PNG paths and `results.ts`'s `write` picture; `inspect-tools.ts`; `deriveMeta`'s callers; the events stream if it serializes a project. Find them by grep and cover or name each.
- Invalid inputs: an unknown id; a geography on a non-map type (ignored); a load that rejects; a body with a bundled `geography` and embedded geometry for a different set.
- Mutations: the attached copy stored; `Region id` values written; the picture drawn from the unattached project; the load awaited after the operation runs; the failure reported as the fixed sentence.
- Decisions already made: the server never keeps an attached project. An unloaded set is the typed refusal "The US states boundaries are not loaded, so this change cannot run. Try again." in core, so the server loads before applying and a caller never sees it unless the load failed.
- Out of scope: symbol maps (lane b), uploads through MCP.
- Done when: `(cd apps/api && bun test tests/mcp/map.test.ts tests/mcp/map-regressions.test.ts)` and `bun run test:server` and `bun run typecheck` pass.
- Review: `lane`.

#### Lane b brief

- Goal: Symbol map is a chart type built from coordinates or from places, with the operation that moves between the two.
- Interface: `symbolMapBehavior`; `'symbolMap'` in the type lists (not in `GALLERY_GROUPS`); `map.setSymbols` in `mapOperations` with its assistant tool spec; `deriveType`.
- Behavior: every [b] case. Follow `chart-types/maps.ts` and `operations/chart-type.ts` as lane 2/a left them (fields and chrome carried, `assignment` ignored for map types, repeat choose unchanged).
- Entry points: the same list as phase 2 lane a's brief, plus `operations/source-reading.ts`'s `chartReads` (coordinate columns and the size column are columns the map reads), `rename-column.ts` and `source-columns.ts` (renaming, deleting or hiding a coordinate or size column), every `Record<GalleryTypeId, …>` the typecheck flags (report any outside your Owns), `refine-projects.ts`-style fixtures that build every type.
- Invalid inputs: latitude and longitude as text; one coordinate column without the other; no numeric column for size (symbols draw at one size).
- Mutations: longitude and latitude swapped; region color left on a symbol map; `Region id` not stripped from saved rows for a region-placed symbol map; the label reading "Change chart type to Map".
- Out of scope: any interface; data checks (they exist and already take `kind: 'symbolMap'`).
- Done when: `bun run test -- packages/core` and `bun run typecheck` pass.

### Phase 4: choropleth interface

Demo: in the editor, paste `State, Rate`, choose Choropleth map, pick US states, fix an unmatched row, switch to 5 steps with equal counts.
Depends on: phase 2

Built to boards `MapGeography`, `MapMatch` and `MapColor` as drawn (user, 2026-12-08: ship when production ready; no changes requested). The boards are the spec for layout, wording and states: each screen on a board is at least one browser test, and a sentence on a board that differs from one pinned in `operations/map-regressions.test.ts` or the data checks loses to the pinned one (report the difference).

The phase's scaffold: `apps/web/src/steps/visualize/refine/MapRefine.tsx` becomes a shell that, for a choropleth, renders one stub per section (`map/GeographySection.tsx`, `map/MatchSection.tsx`, `map/ColorSection.tsx`, each a stub returning its heading) and keeps today's controls for a legacy map; `choropleth` declares its refine sections in core metadata so `refineOf` returns them (`packages/core/src/chart-types/metadata.ts`, `registry.test.ts`, `refine/round-trip.test.ts`'s map case); `apps/web/src/steps/visualize/chart-type/GeographyPicker.tsx` (stub dialog); a hook `useMapData(project)` in `apps/web/src/steps/visualize/refine/map/use-map-data.ts` that returns `{ report: MatchReport | undefined, issues: MapDataIssue[], geography: LoadedGeography | undefined }` from the real `matchRegions`, `mapDataChecks` and `loadedGeography` (implemented in the scaffold, with its own browser-free test, because lanes a, b and c all read it); and each lane's tests.

Test cases:
- [a] The Chart type tab shows Choropleth map under Tables and maps (`GALLERY_GROUPS`), with the dimming rule of the other tiles: dimmed with its reason when the table has fewer than two columns.
- [a] Choosing the tile with no geography opens the picker: the four sets by name with their source line, a search field that filters by name, US states preselected for a table whose place column matches it best (the set with the most matched rows), and the place column it found named in the dialog.
- [a] Confirming the picker runs one `chartType.choose` with the geography: the map draws, the undo label is "Change chart type to Choropleth map", one Undo returns the table.
- [a] Each data check the `MapGeography` board draws appears in the picker with its exact sentence and fix button, and the button does what it says: `no-place-column` (choose columns), `other-geography` (switches the chosen set), `places-in-headers` (go to Data), `too-few-columns` on the tile.
- [a] A set that fails to load shows the notice with Try again in the picker, and Cancel leaves the chart as it was.
- [a] Escape and Cancel close the picker with no change and return focus to the tile; the dialog is a React Aria modal with its accessible name.
- [a] `e2e/specimen.spec.ts` and `ChartTypeTab.browser.test.tsx` pin the gallery with the new tile.
- [b] Refine on a choropleth shows a Geography section: the set's name, Change (opens the picker and runs `map.setGeography`, label "Change the map to World countries"), and the place column select (runs `map.setMatchColumns`, label "Match map places by State"); a two-part set shows two selects, county then state.
- [b] The Match section shows the report as the board draws it: the matched count sentence, then unmatched, ambiguous and duplicate places as lists with each row's count.
- [b] An unmatched place has a region select (searchable by name) that runs `map.assignRegion` with the label "Match “Washington DC” to District of Columbia", and a Leave off the map action that runs `map.ignorePlace`; "Leave all N off the map" ignores every unmatched place in one undo step with the label "Leave 46 places off the map".
- [b] An ignored place is listed under a collapsed "Left off the map" group with Put back (label "Put “Texas” back on the map").
- [b] An ambiguous place lists its candidates by name and assigns the chosen one.
- [b] Duplicate places show the Sum and Average buttons, which add the existing summary step (one undo step, the existing recipe operation's label), after which the duplicates list is gone.
- [b] `county-needs-state`, `partly-matched` and `several-rows-per-place` show their exact sentences and fixes where the `MapMatch` board draws them; a fully matched map shows the one-line matched sentence and no lists.
- [b] The Match section on an unattached map whose set failed to load shows "The US states boundaries could not be loaded. Check the connection and try again." with Try again and no report.
- [b] A popover or select opened from a list row never covers that row's own heading (the `MapMatch` board's corrected layout), asserted by element geometry in one test.
- [c] The Color section shows the measure select (runs `map.setMeasure`), the palette select, and the scale control: Continuous or Steps; for Steps the method (Equal, Quantile, Custom) and the number of steps (2 to 9); each choice runs `map.setColorScale` with the labels pinned in `map-regressions.test.ts`.
- [c] The scale histogram draws the measure's distribution with the class breaks as markers, and for Custom the breaks are editable number fields that commit on blur or Enter; breaks out of order show "Put the breaks in ascending order." under the fields and commit nothing.
- [c] A diverging palette shows the midpoint field; setting it runs `map.setColorScale` with the midpoint; `midpoint-outside-data` shows its sentence with the Use the median fix; a sequential palette hides the midpoint field.
- [c] A text measure shows the categorical legend as the board draws it and hides the scale control; `value-is-text` shows its sentence with the Go to Data fix.
- [c] Changing the palette keeps the step count; changing Steps to Continuous and back restores the default step count, not a stale one.
- [c] The histogram is listed in `DESIGN.md` as a component with its tokens and on the specimen page, and the design-rules check passes.
- [c] The legend on the canvas matches the scale: a gradient for Continuous, one swatch per class for Steps.

#### Lane a brief

- Goal: an author can pick Choropleth map and a geography from the Chart type tab and get a drawn map or a sentence saying what to fix.
- Interface: the tile in `GALLERY_GROUPS`; `GeographyPicker` (dialog); the tile's wiring in `TypeGallery.tsx`.
- Behavior: every [a] case; layout and wording from `MapGeography.dc.html`.
- Entry points: the tile press, the keyboard path through the gallery, Suggestions (never offers a map), the assistant's suggestion chips if they list types, `e2e/docs-demo-labels.spec.ts` (an editor change that fails it updates the demo in the same lane; say if it did).
- Invalid inputs: a table with no rows; a table whose only columns are numeric; a load that fails; pressing Confirm twice.
- Mutations: the picker confirming without the geography in the operation input; the tile undimmed for a one-column table; the notice shown but Try again not reloading; focus lost on close.
- Decisions already made: the picker ranks sets with `loadNamesIndex`, never by loading atlases; the set loads on Confirm.
- Out of scope: upload (phase 5 adds the entry), the Symbol map tile (phase 5).
- Done when: the browser tests beside the owned files and `bun run typecheck` pass.

#### Lane b brief

- Goal: an author can see which places matched and fix the ones that did not, from Refine.
- Interface: `GeographySection`, `MatchSection`.
- Behavior: every [b] case; layout and wording from `MapMatch.dc.html`.
- Entry points: every control runs its operation through `runOperation`; the sections re-read `useMapData` after undo, redo, a data edit and an outside change.
- Invalid inputs: 3,000 unmatched places (the list virtualizes or caps with "and N more" as the board draws; say which); a place that is the empty string; a set with one feature.
- Mutations: Leave all off as N undo steps; the assign select listing ignored regions as unavailable; the duplicates list still shown after Sum; a stale report after undo.
- Out of scope: Color, Symbols, upload.
- Done when: the browser tests beside the owned files and `bun run typecheck` pass.

#### Lane c brief

- Goal: an author can choose how values become colors and see the distribution the choice cuts.
- Interface: `ColorSection`, `ScaleHistogram` (a new DESIGN.md component).
- Behavior: every [c] case; layout and wording from `MapColor.dc.html`.
- Entry points: `readColorScale` for the control's state on every render (never local state that can go stale after undo); the existing palette control if one is reused; the legend.
- Invalid inputs: a measure with one distinct value; all values null; a custom break typed as text; nine steps on a seven-stop palette.
- Mutations: the control showing Steps after undo to Continuous; a break committed on every keystroke; the histogram drawn from unfiltered rows; the midpoint field shown on a sequential palette.
- Out of scope: Match, Symbols.
- Done when: the browser tests beside the owned files, the design-rules check and `bun run typecheck` pass.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/steps/visualize/chart-type/TypeGallery.tsx, apps/web/src/steps/visualize/chart-type/GeographyPicker.tsx, apps/web/src/steps/visualize/chart-type/ChartTypeTab.browser.test.tsx, e2e/specimen.spec.ts, apps/web/src/steps/visualize/chart-type/geography-picker-regressions.browser.test.tsx | contracts, plans/design/mocks/MapGeography.dc.html | apps/web/src/steps/visualize/chart-type/GeographyPicker.browser.test.tsx | opus | merged | | |
| b | M | apps/web/src/steps/visualize/refine/map/GeographySection.tsx, apps/web/src/steps/visualize/refine/map/MatchSection.tsx, apps/web/src/steps/visualize/change-section.ts, apps/web/src/steps/visualize/change-section.test.ts, apps/web/src/steps/visualize/refine/map/match-regressions.browser.test.tsx | contracts, plans/design/mocks/MapMatch.dc.html | apps/web/src/steps/visualize/refine/map/MatchSection.browser.test.tsx | opus | merged | | |
| c | M | apps/web/src/steps/visualize/refine/map/ColorSection.tsx, apps/web/src/steps/visualize/refine/map/ScaleHistogram.tsx, DESIGN.md, apps/web/src/steps/visualize/refine/map/color-regressions.browser.test.tsx | contracts, plans/design/mocks/MapColor.dc.html | apps/web/src/steps/visualize/refine/map/ColorSection.browser.test.tsx | opus | merged | | |

### Phase 5: symbol map interface, boundary upload and the boundary cases

Demo: a `City, Lat, Lon, Visits` table becomes a symbol map; a GeoJSON file of wards uploads, its name property is picked and rows match.
Depends on: phase 3, phase 4

Built to boards `MapSymbols` and `MapUpload` as drawn (go-ahead logged 2026-12-08). The boards are the spec for layout, wording and states; core's pinned sentences win over a board's (report the difference). The "Binding for every lane from phase 3 on" section applies.

The phase's scaffold: the `symbolMap` tile in `GALLERY_GROUPS` (core metadata and the gallery pins); `SymbolsSection.tsx` and `ReadersSection.tsx` stubs wired into `MapRefine.tsx` for the sections `refineOf` returns for a symbol map (Geography, Match on regions only, Symbols, Readers) and Readers for a choropleth; `packages/geography/src/uploaded.ts` with its types and a stub `readUploadedBoundaries(text, fileName): Result<UploadedBoundaries>`; `UploadBoundaries.tsx` stub and the picker's Upload row opening it; the `GeographyRef` `uploaded` source kind checked in `parseProject` if phase 1 did not already; each lane's tests.

Test cases:
- [a] Chart type shows a Symbol map tile under Tables and maps, dimmed with core's `fits` sentence when the table has neither coordinate columns nor a place column; choosing it opens the picker titled "Choose a map for the symbols" and confirming runs one `chartType.choose` (label "Change chart type to Symbol map", one Undo returns the previous chart).
- [a] A `City, Lat, Lon, Visits` table lands placed by coordinates with symbols sized by the first other number column; a `State, Visits` table lands on regions; the Symbols section's Place control ("By coordinates" / "On regions") runs `map.setSymbols` with labels "Place symbols on regions" and "Place symbols by coordinates", and the Latitude and Longitude selects appear only for coordinates.
- [a] Size: "One size" or a number column (labels "Give symbols one size", "Size symbols by Visits"); the radius range fields (1 to 60 px, min below max) commit on blur or Enter with "Set symbol radius to 4 to 24 px" and show core's refusal as is; the range is hidden for one size.
- [a] Color: "One color" (no color field until tryopendata/openchart#195) or a column with its palette (labels "Give symbols one color", "Color symbols by Region"); a category column hides the palette and says why with core's sentence.
- [a] Shape (circle, square, diamond, triangle, spike) and opacity (5 to 100%) each run `map.setSymbols` with their labels; controls read state from the spec on every render and are right after undo, redo and an outside change.
- [a] Every coordinate data check shows in the Symbols section with its exact sentence and fix: missing columns, text coordinates, out of range, swapped, `coordinates-missing` (warning and the blocking form). Region-placed and partly matched shows one notice with "Open the match report", which opens the Match section.
- [a] The Readers section (choropleth and symbol map) has "Let readers zoom" (`map.setZoom`) and the tooltip and label controls the board draws, each with its undo label.
- [a] `map.setSymbols` leaves `PENDING_CONTROLS`, with its hand-editable rows; the assistant's change marks land on Symbols.
- [b] `readUploadedBoundaries` accepts GeoJSON (FeatureCollection, a single Feature, a bare geometry collection) and TopoJSON (one object, or several with a choice), and returns features, candidate id properties with three sample values each and whether each is constant or unique, and the projection guess; every refusal is an `ImportRefusedError` sentence saying what to change: over 10 MB (with the file's size), not JSON, JSON that is neither format, no polygons, no usable id property, projected coordinates (not longitude and latitude), more than the feature cap, an empty collection.
- [b] The picker's "Upload boundaries" row opens the upload dialog: choose or drop a file, see its name, size and feature count, pick the id property from a radio list with samples and match counts against the table's place column (constant properties disabled with the reason), "Change file", and the primary "Use these boundaries"; duplicate feature names warn and do not block.
- [b] Confirming runs one operation (label from the board) that stores the boundaries in the project; the map draws, saves, reopens and embeds with them (uploaded geometry is stored, unlike a bundled set); one Undo returns the previous chart.
- [b] Replacing an upload keeps hand matches whose ids still exist and lists the ones dropped; switching from an upload to a bundled set asks nothing and is one undo step.
- [b] The Geography section names an uploaded set "Your boundaries" with the file name, and Match works on it as on a bundled set.
- [c] Playwright, each naming its boundary in the test title's comment: Try again after a blocked geography chunk recovers and draws; a load resolving after another chart opened is dropped; an attach landing during an assistant reply does not stop it; an attach landing during an in-flight save ends Saved with one write; closing a chart forgets its waiting presses; the loader retries after one failed import; the geography chunks are separate files not in the entry chunk; a choropleth and a symbol map survive a real reload; a map embed page draws and its CSV download has the right columns and never `Region id`.
- [c] Mount and embed browser regressions: choropleth and both symbol placements through `mountVisualization` (update in place, dark mode, selection survives update), and image export of each.

#### Lane a brief

- Goal: an author can make a symbol map and control how its symbols are placed, sized, colored and shaped, and what readers can do with a map.
- Interface: the tile, `SymbolsSection`, `ReadersSection`.
- Behavior: every [a] case; layout and wording from `MapSymbols.dc.html`.
- Entry points: `runOperationWithBoundaries` for every press (`place: 'regions'` needs the set); `useMapData` for checks; `readSymbols` (or the equivalent reader in core) on every render.
- Invalid inputs: a radius typed as text or reversed; a size column that is text; a table that loses its Lat column after the map exists; zero valid coordinates.
- Mutations: Lat and Lon selects swapped; the radius committed on every keystroke; a stale control after undo; the Match section shown for a coordinate map.
- Decisions already made: no one-color picker; five shapes in a select; coordinate checks live in Symbols; the same selected-row treatment as the picker.
- Out of scope: upload, Playwright.
- Done when: the browser tests beside the owned files, both hand-editable files, design-rules and `bun run typecheck` pass.

#### Lane b brief

- Goal: an author with their own boundary file can map on it, or learns in one sentence why the file cannot be used.
- Interface: `readUploadedBoundaries` in `packages/geography`, the upload operation in core, `UploadBoundaries` dialog.
- Behavior: every [b] case; layout and wording from `MapUpload.dc.html`.
- Entry points: the picker's Upload row; the Geography section's Change; a saved project with uploaded boundaries opened cold; the server and MCP reading such a file (it must draw without loading any bundled set); the embed.
- Invalid inputs: every refusal in the [b] list, each from a real file fixture under `packages/geography/test/fixtures/uploads/`; a 9.9 MB file (accepted, parsed off the main thread or chunked so the dialog stays responsive: measure and report); a file with 20,000 features; Windows line endings and a BOM.
- Mutations: the size cap checked after parsing; a constant property selectable; the upload stored by reference; a refusal shown as the fixed sentence.
- Decisions already made: 10 MB cap; geometry is stored in the project file as given (no simplification in this phase); ids are the chosen property's values as strings.
- Out of scope: simplifying geometry, more formats (shapefile, KML).
- Done when: the geography project, the browser tests beside the owned files, `bun run test:server` and `bun run typecheck` pass.

#### Lane c brief

- Goal: the boundary cases that need a real page load, a real chunk request or a real download are covered once each.
- Behavior: every [c] case, per `docs/testing.md`'s Playwright keep list; each case names its boundary.
- Decisions already made: block or hold chunk requests with `page.route`; no sleeps.
- Done when: the new specs pass three times in a row on the Linux rr host and `bun run typecheck` passes.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/web/src/steps/visualize/refine/map/SymbolsSection.tsx, apps/web/src/steps/visualize/refine/map/ReadersSection.tsx, apps/web/src/steps/visualize/refine/map/symbols-regressions.browser.test.tsx | contracts, plans/design/mocks/MapSymbols.dc.html | apps/web/src/steps/visualize/refine/map/SymbolsSection.browser.test.tsx | opus | merged | | |
| b | M | packages/geography/src/uploaded.ts, apps/web/src/steps/visualize/chart-type/UploadBoundaries.tsx, apps/web/src/steps/visualize/chart-type/upload-regressions.browser.test.tsx | contracts, plans/design/mocks/MapUpload.dc.html | packages/geography/src/uploaded.test.ts, apps/web/src/steps/visualize/chart-type/UploadBoundaries.browser.test.tsx | opus | merged | | |
| c | S | e2e/maps.spec.ts, e2e/embed.spec.ts, packages/mount/src/map-regressions.browser.test.ts, packages/embed/src/map-regressions.browser.test.ts | contracts, docs/testing.md | | sonnet | merged | | |

### Phase 6: docs and the homepage

Demo: `/docs/make-the-chart/maps/` plays its walkthrough; the landing page has a Maps section with a live choropleth.
Depends on: phase 5

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/site/src/content/docs/make-the-chart/maps.mdx, apps/site/src/docs-demos/make-the-chart/maps/, apps/site/src/content/docs/make-the-chart/choose-a-chart-type.mdx, apps/site/src/content/docs/chart-types/list.mdx, apps/site/src/content/docs/project-format/studio-json.mdx, apps/site/src/content/docs/operations/list.mdx | .claude/rules/ux-polish.md, apps/site/src/content/docs/make-the-chart/tables.mdx | | opus | merged | | |
| b | M | apps/site/src/components/landing/maps/, apps/site/src/pages/index.astro, apps/site/src/landing/copy.ts | .claude/rules/ux-polish.md, apps/site/src/components/landing/tables/Tables.astro | | opus | merged | | |
| c | S | docs/authoring.md, docs/agents.md, docs/architecture.md, NOTICE, AGENTS.md | plans/archive/technical/08-maps.md | | sonnet | merged | | |

## Log

- 2026-12-09: done. Shard-fix lane merged with main (1e32911a). The five Linux shard failures on df805aad had three causes. The histogram's left-out-labels case passed on macOS only by 0.2 px of glyph advance; it now starts from custom breaks that touch at any advance. The maps walkthrough drew the US states map for six states the island only measures on every mount, and contract case 3 mounted three islands and landed nine seeks in one 15 s budget; the walkthrough's live map now keeps its mounted spec until the island has measured (`useChartSpec` in `use-make-a-map.tsx`), and case 3 is two cases per chapter (with motion, and under reduced motion), each asserting what the one case did. The hero desk full play stalled on OpenChart's first module load under load; main's preload (f45d5b48) fixes it and came in with the merge. Gate on 1e32911a: lint, typecheck, site check, server, e2e, site e2e, assemble, deploy build, routes, and `rr vitest-ci` six of six shards (11,697 tests). Docker suite last run on df805aad, 15 of 15. Tags `deliver-maps-phase-5` and `deliver-maps-phase-6`. Merged to main.
- 2026-12-09: last fix lane merged (4321501a) and main merged again (df805aad, three load-dependent test fixes). The six Linux shard failures on 5eb98e9e had two causes. The histogram labels were laid out from a 7.2 px per character estimate and Linux Chromium draws IBM Plex Mono at 7 px; labels are now measured in the font they are drawn in (`use-text-width.ts`) and the test asserts the drawn gaps. The five timeouts came from an overloaded host (another session's `vitest-ci` overlapped the run; every test in it ran 3 to 5 times slower; branch and main time the same files within 1%), and two of them also had a test race: a step link pressed before a sample's new chart was saved kept the old chart open, so `openSample` in `apps/web/src/test/visualize-step.ts` now waits for the new chart's route. Shards 1 and 2 then ran green five times in a row. Product fixes from the docs audit: places are counted one way everywhere through `placeCount` in core (distinct places, so the picker, Match and the upload fields agree); a choropleth of a table with coordinates always offers Make a symbol map (`has-coordinates`); the picker preselects the set the column headers name; `county-needs-state` replaces `no-place-column`; the symbol picker offers Swap latitude and longitude; a file is "damaged" only when it starts as JSON, and other text is refused as not JSON with its first line quoted; the drawn map's description groups digits; `shownMapWarnings` drops the engine's wrong unmatched warning for a duplicated key and corrects its no-data count. Docs tables no longer use tabular figures (Schibsted Grotesk's tabular commas are a full figure wide).
- 2026-12-09: docs audit merged (3f99a022): every claim on the maps docs page checked in the running editor; 48 true, 13 corrected, 1 removed, 8 checked against code only.
- 2026-12-09: main merged into the branch (0ea75b65, 194 commits, nine conflicts, RFC 12 accounts mode): `Attribution.storeFor` delegates to the file store's `put`, so an attributed save strips bundled boundaries and writes version 3; `apps/api/tests/attribution/maps.test.ts` covers it.
- 2026-12-09: final review (opus) returned needs-fixes; all blockers fixed and merged (13862c16): a project with `geography` saves as `version: 3` so an older client refuses it instead of misreading it; the server writes boundaries on one line and measures its 20 MB limit on compact text (an upload over about 4.6 MB could not be saved in local mode); the symbol size domain starts at 0 with a default radius of 0 to 20, so areas are proportional; published choropleth data carries the place columns; rows left off the map do not ship.
- 2026-12-09: phase 6 merged: the maps docs page and walkthrough (af15b69f), the homepage Maps section (a2702cd2), repo docs (c809065b, 7d952041). Seven product fixes found while writing the docs merged as d3f72704.
- 2026-12-09: phase 5 lanes a and b merged (ca9710b9, 8d54e0d6), then the phase 5 review fixes (1914e6c7) and three Linux gate failures fixed in the tests (05c19823). Site request-holding tests wait for interception to be live (5eb98e9e): Chromium's `Fetch.enable` could let a request through before the hold was installed, on main too (4 of 40 under load, 40 of 40 after).

- 2026-12-09: phase 5 scaffold (07060259), lane c boundary cases and their follow-up merged (5218e170). Two product bugs found by the boundary tests and fixed: every map embed was drawn at its fallback image's scaled height, so a choropleth embed at 320 px failed with the engine's 'Insufficient space' message and showed the fallback (the embed stage is now `height:auto`, sized by width as charts are); clicking a choropleth region never pinned it, because the engine's hover handler re-raises the region every frame so the click lands on the group (the mount stops the repeat mouseenter and the press focus; upstream issue text at `scratchpad/upstream/hover-raise/ISSUE.md`, not filed, snippet not run standalone). The two Playwright cases that could not fail are deleted; closing a chart forgetting its presses is covered in `boundary-press.browser.test.tsx`. An upload is the existing `embedded` source. Engine bug to file: TopoJSON with a custom idField and no geometry ids draws every region with the last row. For the phase 5 fix lane: embed symbols are labelled 0, 1, 2 (shipped point rows carry no key); the editor's pinned evidence for a region lists `Region id`; at 320 px the symbol size key is drawn over the map; clicking a region no longer focuses it.

- 2026-12-08: phases 3 and 4 tagged on acd90bb2. Phase 4 review fixes landed in four lanes (core, picker, Refine sections, leftovers): the scale is written from rows with a region; near matches are their own call with stricter rules; `suggestMatchColumns` returns the County and State pair; the picker ranks with it; custom breaks in a grid; county options name their state; undo labels name the step; one load notice (the canvas's). Gate: `rr vitest-ci` six shards green on Linux (10,772 tests), lint, typecheck, server, Playwright green; site e2e, assemble, deploy build and routes green on the head before the last small lane. Open: equal counts with a midpoint is still the engine's quantile over every row (caption says so; upstream issue to file); pending and chart-changed press states are tested at function level only.

- 2026-12-08: full gate on efa4921a: nine steps green, Vitest 6 timeouts of 10,693. Causes found and fixed (dcc6202a): the Match section drew a second copy of the load notice and Try again beside the canvas's, so five tests' queries matched two elements (product wrong: Match now shows 'Not loaded' and 'The match report appears once the boundaries load.'); a `GridList` test resolved a row while the specimen's Combobox, which now opens on focus, hid the page from role queries (test fixed; the open-on-focus behavior itself is going away in the Refine fix lane). The Number of steps field and summary show the asked count; an old rounded scale gets a 'Cut exact ranges' button. Phase 4 review (opus, by eye in the browser plus code): 22 findings, 8 blocking, report at `scratchpad/review4/REPORT.md`. Three fix lanes: core (left-off rows out of the scale, near matches out of `matchRegions` and stricter, undo labels), picker (rank with `suggestMatchColumns`, County and State, hover), Refine sections (the rest). A dev-server crash on the Data step ('process is not defined' from the Virtualizer) is being checked against main by the picker lane.

- 2026-12-08: lane 4/c merged (efa4921a): Color section, `ScaleHistogram`, equal ranges as threshold breaks (`geography/equal-ranges.ts`), continuous default, `carryColorScale` on a measure change, custom breaks capped at 8, equal ranges and custom refuse a midpoint, selected-option treatment changed across shared components, entrance animation off in `packages/mount/src/map.ts` for maps drawn in views. `value-is-text` shows in Match only. `PENDING_CONTROLS` holds only `map.setSymbols`. Filed tryopendata/openchart#197 (quantize draws fewer classes than colors; verified here: 4 colors, 3 bins; 7, 5) and #198 (views entrance ends black; from the lane's browser repro, not rerun by the orchestrator). Full gate for phases 3 and 4 and the phase 4 review (code plus a by-eye pass in the browser) started.

- 2026-12-08: phase 3 review fixes merged (A to I, then the projection-gap rule by id after lane 4/b's `displayName` broke the name comparison). New in core: `regionKeyMatch(project)`, `pointKeyOnlyLabels`, `shipped-map-columns.ts`, `operations/chart-type-map.ts`, `operations/row-identity.ts`, `render-report/map-warnings.ts` (`shownMapWarnings(map, warnings, geography, { joinOnly })`), `geography/projection-gaps.ts`, data check `coordinates-missing`. A region-placed symbol map that also has coordinate columns returns from a choropleth placed by coordinates with its match kept. Lane 4/c done but conflicting with later merges; it is resolving, adding the entrance-flash guard in the mount path (OpenChart skips the fill variable on maps with views) and fixing two design-rules failures.

- 2026-12-08: lane 4/b merged (8cf86089): Geography and Match sections, `change-section.ts` routing through `refineOf`, county `displayName`, `FeatureIndex.codes` and `named(parent)`, near matches in the match report (`near-matches.ts`, `edit-distance.ts`: distance at most 2 and at most a third of the name, up to two candidates) shown as 'Use {region}' buttons, option ranking (`ui/option-rank.ts`: starts-with, word-starts-with, contains), `Combobox` opens on click or focus with `shouldFlip={false}`. Given file 22 of 22, core 5654, typecheck clean after merge. Four map tools back in the editor's assistant; `PENDING_CONTROLS` now holds `map.setColorScale` (lane 4/c removes it) and `map.setSymbols` (phase 5).

- 2026-12-08: phase 3 review returned needs-fixes, 14 findings, all probed. Two block the tag: `pointsShareMapRows` inferred sharing from key values alone (a plain map with its own point rows saved as `points.data: []` and could not reopen), and the label key picked any distinct text column, which then published it (an Email column shipped and could not be hidden). The rest: coordinate symbol map to choropleth and back landed on regions with no symbols; unmatched places on a region-placed symbol map raised no warning; projection noise on every US map; blank coordinates silent; context listed columns and rows twice; whole-number columns (Rank, Age) read as state codes. One opus fix lane dispatched for all of them (A to I) so phase 5 builds on fixed core. Lane 4/c sent back: two captures showed the map colored wrong, and equal ranges drew fewer steps than asked (decision: core computes equal-range breaks and writes them as a threshold scale; `readColorScale` reports equal ranges only while the breaks still equal the computed ones; `map.setMeasure` keeps the scale kind, method and count).

- 2026-12-08: phase 3 integration merged (0b108b40): server 828 of 828, core 5643, embed, mount and chart-type browser tests 139, typecheck clean. Symbol maps over MCP need a `geography` even with coordinates (the base map; no default set, a wrong guess would put a US city map on the world). `points.key` is set to a unique name column so point marks get real aria-labels, and that column now ships in published data: the phase 3 review is asked to check it against the withheld-column policies. `settingsWithoutRows` shows `"features":"bundled: us-states"`. Phase 3 review dispatched. The phase 3 tag waits for the combined gate with phase 4, because lanes 4/b and 4/c have merged tests that fail until their sections exist.

- 2026-12-08: lane 4/a merged (be3df673): Choropleth tile, `GeographyPicker` split into `geography-ranking.ts`, `GeographySetList.tsx`, `geography-picker-notices.tsx`, `use-picker-sets.ts`. `runOperationWithBoundaries(deps, call, { signal?, alsoApply? })`: `signal` drops a waiting press (Cancel, Escape, close), `alsoApply` batches further calls into one undo step. Selected row: panel fill, weight 600, trailing check column; hover is text color only (faint: revisit in the phase 4 design pass with lane 4/c's `DESIGN.md` option-row change); focus is the inset ring. Shared `Dialog` has no size option, so the picker is 440 px. Core 5641, chart-type browser tests 85, typecheck green after merge.

- 2026-12-08: lane 3/a merged (26254005) after its lane review (14 findings applied; the blocking one was a regression in `suggestMatchColumns`: columns now rank by rows matched, then distinct regions, and text wins only within a 5% near-tie). Server suite at merge: 817 of 821, the 4 failures being `symbolMap` reaching the MCP type enum and listing. Phase 3 integration lane dispatched (sonnet): symbol map over MCP, one `shownMapWarnings` rule, `settingsWithoutRows` shows a bundled set by name, point aria-labels. Lane 4/a built and sent back after its captures were viewed: hover vs selected, check placement, one undo step for choose plus column, Cancel drops a pending load, file split.

- 2026-12-08: lane 3/b merged (2de0a6b3): symbol map core, `map.setSymbols` (`color: 'one' | { field, palette? }`), saved form writes `points.data: []` for shared rows and prepare refills it, embeds ship the basemap shape (`data: []`, rows on the points), `chartColumns` includes point channels, `shownMapWarnings` in `render-report/table-map.ts` drops the two join warnings on a symbol map not keyed on `Region id`. Core 5631 green, typecheck clean. Repros verified on 9.14.0 and filed: tryopendata/openchart#194 (join warnings on a points map), #195 (no single point color), #196 (opacity default 0.65 documented, 0.85 applied). Lane 3/a's review returned needs-fixes (a regression in `suggestMatchColumns` on numeric FIPS beside county names, plus 13 others); the lane is applying them.
- Phase 3 integration, before the tag: export `shownMapWarnings` from core's index and call it from `joinReport` in `apps/web/src/steps/visualize/refine/table-map-options.ts` (it filters with its own regex today); reconcile `list_chart_types` and the `create_chart` description for `symbolMap` (a coordinate-placed symbol map needs no geography); point marks have aria-labels "0" and "1" in the embed (check whether OpenChart offers a label field, else file).

- 2026-12-08: phase 3 first handbacks. Lane 3/a (server): built, five follow-ups done, server suite 812 green, in lane review. It found and fixed a core bug: `suggestMatchColumns` chose a numeric value column over a text place column. Lane 3/b (symbol map): built, sent back with eight follow-ups. Engine facts that change the design: OpenChart 9.14 has no constant point color, so `map.setSymbols` takes `color: 'one'` (the theme's color) or `{ field, palette? }` and the Symbols section has no color field for one color until the engine has it; a points layer needs its own `data`, so rows are duplicated in memory and must not be in the saved file twice; a coordinate-placed symbol map raises the engine's unmatched-keys warning on every draw, to be avoided by spec shape or dropped for that case; default point opacity is 0.85 at runtime though the types say 0.65. Three upstream reports to file from the lane's repros. Five point shapes, so Shape stays a select. Phase 4: pressing Steps defaults to 5 steps with equal counts; the choropleth build writes its continuous scale explicitly so the control and the map agree.

- 2026-12-08: scaffold for phases 3 and 4 merged (642e9651). Stubs: `apps/api/src/geography.ts`, `symbolMapBehavior`, `SetSymbolsInput` (type only), `GeographyPicker`, the three Refine sections. Implemented: `useMapData` and `mapDataOf`, `boundaryStatus`, `MAP_DRAW_FAILURE_MESSAGE`, choropleth's refine sections in core. Lane 4/b also owns `change-section.ts`: assistant change marks for `map.*` on a choropleth must land on the Geography, Match and Color sections. `useMapData` passes no other sets, so `other-geography` comes from the picker (lane 4/a) only. A server test failed once on a first run for two different agents and passed on reruns; it is being tracked down, not rerun past.

- 2026-12-08: phase 2 review fixes merged (8dce93ec), all 14 code items applied; 6,934 core, geography, assistant and web-node tests and 1,298 filtered web tests pass. New in core: `geographyNeededBy(project, call)` (which calls must wait for a set), `attachHistory`, `isAttachedCopy`, `moveToGeography` (a set change takes the catalog's settings). The loader is behind a dynamic import; the built entry chunk holds none of it. Phase 4 controls call `runOperationWithBoundaries` and need no catch.

- 2026-12-08: phase 2 gate green on 17739843, all ten steps of the AGENTS.md gate (Vitest 692 files, 10,337 tests; site e2e on a free port). Tagged `deliver-maps-phase-2`. The review fixes land on top as `phase 2: review fixes`.

- 2026-12-08: phase 2 review (opus) on the phase's whole diff: 16 findings, all accepted, in fix lane `deliver/maps-2-review-fixes`. One blocks main: an assistant edit or awaited press on a map whose boundaries failed to load was refused, though an unattached project must take operations; only calls that need the set wait for it. Others: an attach stopped an assistant reply in flight and could cause a second autosave write; two catch-alls reported bugs as connection problems; Try again did nothing when the set was loaded but the attach failed; pending presses were keyed per editor, not per chart; the loader and names tables were pulled into the editor's entry chunk; attach overwrote an author's own `geo` settings (rule now: the catalog supplies only geometry-bound keys and fills other settings only when the project has none; a set change replaces the old set's defaults). Decision recorded: `choropleth` stays in the editor assistant's type list (shared schema with MCP); phase 4 adds its tile before this ships, and the candidates path awaits the load. Checked and sound: every library write strips boundaries and `Region id`; a late load cannot attach to another chart; `boundariesAttached` changes nothing but attachment.

- 2026-12-08: lane 2/d merged (315ceb46) and an integration lane reconciled the three merges (63911bfd): one source for each map sentence, tests follow the input-check wording. Decision: the five map tools (and `choropleth` in the assistant's type list, if it can be narrowed there) stay out of the in-editor assistant until phase 4 adds their controls, because the hand-editable table requires a visible control for every assistant tool; phase 4 lanes a, b and c each remove their names from the holding list in the commit that adds the control row. MCP keeps all of them. The assistant's repeat stop stays as it is: refusals that differ by received value run to the six-refusal cap, which existing loop tests already pin.

- 2026-12-08: error-fix lane merged (32fb3ccd): all 31 findings plus the two design additions, 5,675 core, geography and library tests passing. Quoted sentences above the Log are updated to the new text (the set name varies). Still to do after lane 2/d merges, in one small lane: `readOneOf` now ends `; received "x".`, which breaks five `packages/assistant` loop tests and three cases in `apps/site/src/demo/state/use-demo-project.browser.test.tsx`; three constants in `apps/web/src/charts/geography.browser.test.tsx`; the canvas notice shows `GeographyLoadError`'s message. The assistant loop's same-message-twice stop is now per value, so differing bad values stop only at the six-refusal cap: check that is acceptable in the phase review.

- 2026-12-08: design review of all five boards' controls (opus, `ce:design` under `DESIGN.md`), three render-and-look rounds, checked by the orchestrator on four crops and merged. The boards as now drawn are the spec, and these override earlier wording in the phase 4 and 5 cases: the picker selects a row and confirms with a primary button named for the set ("Use US states"), each row shows its match count, and a picker that cannot work disables the primary with the reason beside it; Geography's fields are "Map of" and "Places"; an unmatched place has a Combobox and a "Leave off" button (accessible name "Leave {place} off the map"), with "Leave all N off the map" after the list and a "Left off the map" disclosure with Put back; an ambiguous place offers full-width "Use {region}" buttons; duplicate rows show their values beside Sum and Average; Color's scale is "Continuous / Steps", the method is "Split by: Equal ranges / Equal counts / Custom", the count field is "Steps", and custom "Breaks at" fields sit under the histogram; a disabled Color key says why; "Let readers zoom"; upload words are shape, field and set of boundaries, the file row has "Change file", and a TopoJSON's sets are a radio list like the names list. Undo labels follow the control words: "Color the map in 5 steps with equal counts", "Color the map in 4 steps with equal ranges", "Color the map in 4 custom steps". `DESIGN.md`'s option row and Combobox mark the selected option with a leading accent rule, which the user's rule forbids: phase 4 lane c (which owns `DESIGN.md`) changes that row to panel fill, weight 600 and a check, and fixes any component that draws the rule.

- 2026-12-08: error-handling audit (opus, `ce:handling-errors`) of the merged map code and every map sentence: 31 findings, all accepted and sent to a fix lane (`deliver/maps-errors`, packages only). Structural: the names index cached a failed load forever; a failed geography load was an untyped rejection (now `GeographyLoadError`, shown as is, retryable); two programming errors in `attach.ts` and `maps.ts` were thrown as author-facing refusals; a table with no rows was refused with the wrong cause. The rest are sentences that now name the column, set, rows or value and the next step. Sentences pinned in `apps/web` wait for lane 2/d to merge, then a small web lane updates them. Board copy follows the same changes (no "feature" in author copy).

- 2026-12-08: lane 2/d first handback (35c4a215): 8 of 10 given tests and 7 regressions pass. Sent back with widened Owns (`steps/publish/EmbedSection.tsx`, `steps/publish/useImageMeasurement.ts`, `editor/state/state.ts`, `packages/assistant` loop and tool execution) and four decisions: Publish shows the export refusal once and never crashes on an unattached map; nothing draws the placeholder triangle; a press that names an unloaded set awaits the load and applies as one undo step (no "Load the map's boundaries first." to a person); Try again and a finished background load attach in place through a reducer action that adds no undo step, keeps history and does not dirty the chart.

- 2026-12-08: boards `MapSymbols` (12 screens) and `MapUpload` (15 screens) drawn, checked by eye in three rounds by the designer and once by the orchestrator, and merged; `MapMatch`'s popover no longer covers its heading. Decisions the boards made, now binding for phases 3 and 5: a symbol map's Refine is Geography, Match (region centers only), Symbols, Readers, with symbol color inside Symbols; `map.setSymbols` grows to carry size column, radius range, color and opacity; coordinate checks show in the Symbols section; region centers partly matched shows one notice with Open the match report; uploads cap at 10 MB (the RFC's figure); the uploaded id is a radio list of properties with samples and match counts, constant properties disabled; duplicate feature names warn and do not block; three more upload refusals (not JSON, no usable id, projected coordinates); replacing an upload with a bundled set warns in the picker and drops hand matches, undo restores. The board's city populations were typed from memory: no shipped fixture or doc may reuse them without checking.

- Lane 2/a merged after its lane review (opus) and one fix commit. The review's blocking finding: the choropleth build dropped `spec.fields`, so choosing a map lost the author's column types and row identity (the tests started from a project no real import produces; they now start from `newChartFromText`). Also fixed: rereading the source (header row, transpose) re-keys a choropleth and refuses only when a column the map reads is lost; an unloaded set is the typed refusal "Load the map's boundaries first."; a map type ignores `assignment`, so a repeat choose never resets the match. Accepted choices: the build keeps chrome, theme, watermark and animation; a thumbnail sketch of four regions in `fillOpacity` steps, mirrored in the site's `TypeGrid`.
- Lane 2/c merged on my own check (76 geography tests, typecheck, biome; it reworded one comment line in its given `names-index.test.ts` that the boundary scanner read as an import). All four sets load, so the catalog's `available` flag and the "not available yet" refusal were removed as dead code. Accepted choices: the five idless world features take Natural Earth ADM0_A3 codes as ids (SOL, KOS, CYN, IOA, KAS), the same in the world and Europe sets; county suffixes are aliases derived from the FIPS code; a bare "Fairfax" in Virginia is ambiguous; Europe drops overseas parts and keeps Russia out of the fit; `subsetArcs` trims Europe from about 725 KB to 174 KB. Serialized `geo` sizes: world 769 KB, US states 117 KB, US counties 1,337 KB, Europe 174 KB.
- Lane 2/b merged on my own check (62 given tests, its regressions, typecheck, biome). It chose the refusal sentences and undo labels the RFC left open and pinned each in `operations/map-regressions.test.ts`; the interface phases take them from there. Accepted choices: `map.assignRegion` takes the place off the ignore list; `map.setGeography` refuses a legacy map not keyed on `Region id`; `map.setPalette` redraws a stepped scale's class colors and refuses a non-diverging palette while a midpoint is set; rename follows the place column and delete and hide refuse it. The follow-up that `newProject` or `updateSpec` leave `sourceKey: 'Region id'` was wrong (they never do for a map); a test now pins that.
- 2026-12-08, user: "when this is production ready, commit, merge, clean up, push to deploy". The run no longer stops to ask for the merge: after the final review and the Linux `rr vitest-ci` gate it merges to main in the primary checkout, pushes, checks CI on that SHA and the live deploy, and removes the worktrees. Taken also as the go-ahead to build phases 4 and 5 to the boards as drawn (no changes were requested), with `MapSymbols` and `MapUpload` drawn and checked by eye before their lanes.
- Lane 2/e merged on my own check (139 geography tests, typecheck, biome; one authorized edit to its given test for a singular count). The test lane pinned the open choices, all accepted: eight checks block and five warn; `places-in-headers` drops `no-place-column` and `coordinates-swapped` drops `coordinates-out-of-range` (`SUPPRESSED_BY`); out-of-range row numbers are in the sentence; counts agree in number ("0 of 1 place"). It also fixed a phase 1 crash: `cellText` in `match.ts` threw on an object cell from a JSON import, and now reads it as the empty place.
- Phase 1 review (opus), five findings, all held. Fixed in `phase 1: review fixes`: saved text never carries `Region id` values (a matched map's file flipped between real keys and nulls on each attached/unattached save, and the test that should have caught it had the keys in its source rows); `RegionProperties.parentTerms` lets a county resolve by its state's name or code; `loadGeography` refuses an unavailable set with `ProjectFormatError`; `isUnattached` is one export and `embedDocument` refuses an unattached map. `imageSpec` is left alone because the server picture, the embed runtime and the site demos also call it, so image export's refusal goes in `image-export.ts` (phase 2 lane d). Finding 2 (column rename, delete and hide against `match.columns`) is phase 2 lane b's.
- Lane 1/b merged after its lane review (opus) and one fix commit. The review's blocking finding: the feature index resolved ids as `item.id ?? properties[idField]`, the reverse of OpenChart's join, so a custom `idField` matched nothing; the index now resolves ids as `joinDataToFeatures` does and a scaffold test that asserted the wrong id was corrected. Also fixed: `Region id` is written and hidden on one predicate (`keyedOnRegions`), and a step that writes `Region id` has a refusal test. Accepted choices: a two-column place is labeled "County, State"; ignore is checked before assign; a whitespace-only cell is the place ""; `suggestMatchColumns` returns at most one column. Seven existing tests broken by the 9.14.0 bump (empty topology now refused at validation) were fixed in a separate test-only merge.
- Lane 1/c merged on my own check (24 filtered tests, typecheck, check-lane ok). Accepted choices: which sets load is read from `LOADERS` and pinned to the catalog flag by a regression test; a refused id is never cached; `enrich` throws `TypeError` for a missing or non-collection object; an atlas name that differs from the table's stays as an alias.
- Lane 1/a merged after its lane review (opus): no blocking findings, all five mutations caught. Accepted choices: unknown keys are refused inside `source` and `match` too; `attachGeography` refuses an embedded map, a map naming no geography and a loaded set with no id; an unset `zoom` or `focus` stays unset after attach. One scaffold test fixture was wrong (a default parameter made "no geography" bundled) and was fixed on the landing branch.

- 2026-12-08: boards `MapGeography`, `MapMatch` and `MapColor` drawn with validation states and sent to Riley; phase 4 still waits for the yes. The designer's gaps are in the RFC now: plural fixes, `midpoint-outside-data`, a list input on `map.ignorePlace`, candidate labels, FIPS columns read as numbers, the histogram as a DESIGN.md component.
- 2026-12-08, user: the boards and the build get validation states that guide the author when the data cannot make a map. Added the RFC's "Data checks" section and phase 2 lane e; the phase 4 and 5 interface lanes render its issues.
- Plan critique (opus devil's-advocate, 2026-12-08), eight findings, all checked against the code and applied: (1) an empty topology fails `validateSpec`, so the unattached marker is a one-triangle placeholder that validates (probed on 9.14.0); (2) `deriveChartType` sees only the spec, so the type rule keys on `Region id`, and maps declare no Columns roles; (3) the choropleth type needed lane b's keys and broke files outside its lane, so it moved to phase 2 with those files in its Owns, and the tiles wait for the picker; (4) `Region id` is kept out of the column profile and published columns and reaches embeds through `regionKeys`; (5) unattached is a valid state with a sentence per surface; (6) the file store's direct write is phase 3 lane a's; (7) phase 1 lane b, phase 2 lane a and phase 3 lane a are `review: lane`; (8) a downloaded project has no geometry, and the RFC says which exports do.

## Follow-ups

- Landed 2026-12-09 with OpenChart 9.15.1: every map draw is one OpenChart pass again; `describeDrawnRegions` and `drawn-description.ts` are gone because the engine's description counts the drawn regions (#204). The alt text now reads "3142 regions" as the engine writes it, without digit grouping. The maps walkthrough still redraws its end state once per mount, and has no test of its draw count.
- Filed upstream 2026-12-09 with repros verified on OpenChart 9.14.0 and 9.14.1: tryopendata/openchart#200 (hover re-appends a region every pointer event, so no click is dispatched), #201 (TopoJSON geometries with no id ignore `geo.idField`), #202 (size key drawn over regions when no corner is free), #203 (no way to hide the color key and keep the size key), #204 (alt text counts regions the projection does not draw), #205 (a duplicated key is also reported unmatched), #206 (color classes computed from every data row, matched or not). Not filed, deliberate in the engine: the size key shows 4 to 18 px when the radius range spans under 14 px, and no size key for a negative size domain.
- Landed 2026-12-09 with OpenChart 9.15.1: #200 (the mount's `holdHoveredRegion` is gone; a click pins a region on its own), #204 (above), #205 (`shownMapWarnings` no longer corrects the duplicate counts), #206 (Refine's breaks are read from the rows that join a region, and the "steps are cut from every row, including N rows not on the map" caption is gone). Still open on our side: #201 (`uploaded-shapes.ts` still writes ids; harmless), #202 (`withSizeKeyClear` stays), #203 (`map.setKeys` still shows and hides both keys together; 9.15's `legend: null` is unused), and `scale-rows.ts` still writes ends and breaks from the colored rows, which 9.15 no longer needs.
- Not verified in this run: the in-editor assistant on a map (needs a key); accounts mode by hand (covered by `apps/api/tests/attribution/maps.test.ts` only); eight docs claims checked against code, not the editor; the catalog's `license: 'Public domain'` on the Census sets; the homepage map's BLS figures.
- Known limits, accepted for now: the MCP picture has a size cap (4,000 shapes or 4 MB on a write, 10,000 or 10 MB for `render_chart`) and no worker; a county map's first draw takes about 2.4 s and Continuous to Steps about 0.55 s; the editor entry chunk is 2.97 MB; geography chunks under `/app/assets/` are not immutable-cached (deliberate, see `_headers`); the size and color keys share one switch; a map's tooltip cannot be turned off.
- The symbol picker does not offer the swap when a symbol map already stands on its coordinates (Refine handles it); the report line "Map: 3142 regions" and, since OpenChart 9.15.1, the map's alt text are not digit-grouped; `data-waiting.browser.test.tsx` has the click-then-navigate pattern `openSample` fixed elsewhere and was not shown to race.
- `apps/api/tests/events/events.test.ts` "a backup-rename save spanning the coalesce window" timed out once on a watcher barrier under machine load and passed 8 of 8 alone; cause not proven.

- Phase 4 fix lane: the Number of steps field and the header summary show the asked count; the caption alone states what is drawn (today a midpoint split shows 6 after typing 5).
- Equal counts with ties cannot collapse its legend without storing the asked step count; leave as is.

- Filed as tryopendata/openchart#197 and #198 (was: file upstream once verified): quantize draws fewer classes than colors (4 colors, 3 classes; 7, 5; 9, 8); maps with `layout.views` flash black or gray on entrance because the views path never sets `--oc-feature-fill`. Landed 2026-12-09 with OpenChart 9.15.1: the mount's views guard (`withSafeEntrance`) is gone and a map in views plays its entrance; an older equal-range scale with its own colors now draws the steps asked for, so its "The map draws N steps" caption and Cut exact ranges show only for a scale with no colors of its own. `equal-ranges.ts` stays: saved maps hold its threshold breaks and Refine reads equal ranges from them.
- RFC 08's data-checks table needs the `coordinates-missing` row (phase 6 docs pass).

- Phase 4 design pass, by eye: the picker's hover is too faint; tabbing through Not matched rows opens every region list as it takes focus (open on click or typing, not on keyboard focus); the near-match 'Use Pennsylvania' button is full width and reads heavier than the picker beside it; core's partly-matched sentence prints '3003' without a thousands separator while the section meta prints '3,003'; `feature-index.ts` is 253 lines.
- 'Washington DC' gets no near match and the matcher has no such alias for District of Columbia: add common aliases to the names table.

- `NULL_PROJECTION` ("5 feature(s) project to null") shows on every US-states map because the territories do not project in albersUsa; decide with the phase 3 review whether bundled sets drop it.
- `list_chart_types` says only "Needs geography" for choropleth, not the columns it needs (a place column and a value).

- A table with columns and no rows dims the map tile with the too-few-columns sentence: `profileColumns` (`packages/core/src/chart-types/assign.ts:30`) reads columns from rows through `visibleFields` (`composition.ts:8`), so every chart type's `fits` sees zero columns. Fix for all types at once, not in the map lane.
- `other-geography` (`place-checks.ts:58`) compares on `suggestMatchColumns` and falls back to its own `closestColumn`; check a Year column no longer fires it now that suggestion ranks by distinct regions.

- Filed as tryopendata/openchart#194, #195, #196 (was: file upstream from lane 3/b's repros): a points layer cannot be given one explicit fill; a base map with a points layer and no data join warns about unmatched keys; `points.opacity` default is documented as 0.65 and applied as 0.85. Phase 5's Symbols section adds the one-color picker when the first lands. All three landed in OpenChart 9.15.1 (2026-12-09); a `points.color` of `{ value }` now reads as no color column everywhere (`pointColorChannel`), and the one-color picker is still to do. `ROW_JOIN_WARNINGS` stays: 9.15 no longer raises `UNMATCHED_DATA_KEYS` or `UNMATCHED_FEATURES` for a map with no region color, but the row-identity key can still raise the other three.

- Phase 5 Playwright (boundary: a held or aborted geography chunk): an attach landing during a reply does not stop it; an attach landing during an in-flight save ends Saved with one write; closing a chart forgets its waiting presses.
- Phase 4 lane b: an unexpected attach or load failure shows "This change could not be applied. Reload the page and try again." on the canvas, which is wrong when nothing was changed (the chart was only opened). Give that state its own sentence ("The map could not be drawn. Reload the page and try again.") from one constant.
- An in-editor import of a bundled map does not start its load until the next operation or open; check in the phase 4 demo that an imported map draws without a further press, and fix in lane a if not.

- `packages/geography/src/catalog.ts` takes each set's display name from `BUNDLED_GEOGRAPHY_NAMES` in core once lanes 2/b and 2/c have both merged (one source for the names in undo labels and the picker).

- Phase 5 Playwright (boundary: a real chunk request that can be aborted and released): Try again after a failed geography load recovers and draws the map; a load that resolves after another chart was opened is dropped. Vitest browser mode cannot un-fail a dynamic import, so lane 2/d's test file fails the world atlas by mocking the `world-atlas` data file (third-party data, not an app module) in its last three cases only.

- `reference.ts`, `prepare.ts` and `feature-index.ts` import each other in a cycle since the phase 1 review fixes (`keyedOnRegions` and `isUnattached`). Nothing runs at module load, so it is harmless; phase 2's scaffold moves both predicates beside the constants they read.

- OpenChart 9.14.0 throws `GEO_INSET_SPACE` when an authored inset does not fit (640x360, 375x300, 320x260 with a 120 px Puerto Rico inset), where a responsive chart should drop or shrink the inset. The bundled US states ship without the inset for now. Filed as https://github.com/tryopendata/openchart/issues/184; the opt-in "Show Puerto Rico" control waits on it.

- packages/core/src/geography/reference-regressions.test.ts:64-114 repeats two save cases and one attach refusal that reference.test.ts now covers; trim to one case per rule.
- packages/core/src/geography/attach.ts:31 repeats `bundledId` from reference.ts:94; export it and call it.

- `newProject` over a map spec keyed on `Region id` sets `sourceKey` to `Region id`, a column the source lacks. Phase 2 lane a's choose path must not leave that `sourceKey`, with a test.
- The broken-step path (`lastGoodRows`) writing keys has no scaffold test; lane 1/b covers it in its regressions file.

- world-atlas 50m has five features with no id (Kosovo, Somaliland, N. Cyprus, Indian Ocean Ter., Siachen Glacier), so no row can join them. Phase 2 lane c gives Kosovo and the others a stable id in `enrich` (Kosovo matters for the Europe set) and adds their names rows.
- The loader's retry after a failed import has no test: a node test cannot fail an atlas import without faking a module. Cover it in the phase 5 Playwright lane by blocking the chunk request once.
