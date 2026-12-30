# Architecture

OpenStudio is a Bun workspace. The browser editor's entry is `apps/web/src/main.tsx`,
loaded by `apps/web/index.html`. The root scripts build, check and test the workspaces.

## Workspaces

| Workspace | Holds | May import |
| --- | --- | --- |
| `apps/web` (`@openstudio/web`) | Editor, browser storage, UI, Vite config and browser tests | Packages by name, such as `@openstudio/core/project` and `@openstudio/mount` |
| `apps/site` (`@openstudio/site`) | Public site, documentation and landing demos, built with Astro | `@openstudio/core` and `@openstudio/mount` through `src/lib/studio-*.ts` and the generated operation reference in `src/pages/docs/reference/`; `@openstudio/geography` only through dynamic imports in `src/lib/studio-*.ts`; no other app. Test files and `src/test/network.ts` may use `@openstudio/test-network`. Tests, their support files, `src/test/` and `src/demo/test/` may import `@openstudio/core/test/generate/*` |
| `apps/api` (`@opendata-ai/openstudio`) | The local-mode server (RFC 16): Hono on `Bun.serve`, its guards, routes, file store, MCP endpoint ([MCP architecture](mcp-architecture.md)) and CLI; tests run under `bun test` | `@openstudio/library`, `@openstudio/core`, `@openstudio/assistant` and `@openstudio/fonts` by name, and `@openstudio/geography` only in `src/geography.ts` (loads and attaches map boundaries); nothing of `apps/`. `Bun.*` only in `src/main.ts` and `src/server.ts` |
| `packages/fonts` (`@openstudio/fonts`) | Bundled WOFF2 files and the font face manifest, shared by web and API | Nothing |
| `packages/assistant` (`@openstudio/assistant`) | The assistant loop, provider adapters and model evaluation | `@openstudio/core` and the provider SDKs; no React, no DOM globals outside `spike/`; nothing of `apps/` |
| `packages/test-network` (`@openstudio/test-network`) | Test-only: the MSW network wiring, the unhandled-request guard and request logs that every Vitest project faking HTTP uses ([testing](testing.md)) | MSW and Vitest; nothing of ours. Imported only by test and test-support files |
| `packages/library` (`@openstudio/library`) | The chart, project and theme store contracts shared by the editor and the server. `ChartStore.projects` owns filing independently of chart bodies and revisions. The store joins assignments to chart metadata on read. The shared contracts include `ChartStore` and `ThemeStore` types, store and theme errors, memory stores, theme record helpers, chart records and thumbnails, `chart-id`, `wire` (HTTP error mapping), `derive-meta`, `location` (server tag and store location), `http-store`, `events` (SSE format and reader), and the shared contract suite in `test/` | `@openstudio/core` and OpenChart; test files may also import MSW and `@openstudio/test-network`; no browser globals; nothing of `apps/` |
| `packages/geography` (`@openstudio/geography`) | The bundled geography catalog, the name tables, the loaders that read an atlas and write names onto its features, and the reader for uploaded boundary files | `@openstudio/core` for types, OpenChart core, world-atlas, us-atlas and topojson-client; nothing of `apps/`. Imported by `apps/web`, `apps/api`, `apps/site` and `packages/reader` (see "Map geography") |
| `packages/mount` (`@openstudio/mount`) | React-free chart, table and map mounting, reader lifecycle and image export | `@openstudio/core` and OpenChart; nothing of `apps/` |
| `packages/core` (`@openstudio/core`) | Pure domain in `src/` (`src/assistant/` holds what the model sees and may do, pure; `src/chart-link/` reads a chart out of a `#/open` link), sample charts in `samples/`, shared core test fixtures in `test/` | Nothing of ours outside this package; OpenChart core and engine, d3-dsv, @noble/hashes (a hash that doesn't need `await`); samples also world-atlas |
| `packages/embed` (`@openstudio/embed`) | Standalone embed runtime, classic iframe loader and separate build script | `@openstudio/mount`, `@openstudio/core` and OpenChart; nothing of `apps/` |
| `packages/reader` (`@opendata-ai/openstudio-reader`) | Reads a saved chart for a site build and exports the OpenChart version it uses | `@openstudio/core`, `@openstudio/geography` and OpenChart, with Node built-ins for the installed version and packaging |
| Repo root | Workspace manifest and catalog, shared TypeScript options, Vitest projects, Playwright, `e2e/` and QA scripts | Workspaces needed by tooling |

No app imports another app, and packages import no app. Nothing imports from `apps/`, except that the root `e2e/` suite may import the editor's test helpers in `apps/web/src/test/`. App code reaches core, samples and shared fixtures through
`@openstudio/core/<path>`; relative paths stay within a package. Core exports TypeScript
source and needs no build step. `APP_VERSION` reads `packages/core/package.json`.
Every workspace carries the root's version. `packages/core/src/assistant/` holds what the model sees and may do; it stays pure. Core tests may also import Vitest,
Ajv, Node built-ins, OpenChart's static renderer and its spec schema.

The reader's async `readChart` parses a saved project with `parseProject`. For
a bundled map it strips any carried geometry with `withoutBundledGeometry`,
loads the named set with `loadGeography` and attaches it with `attachGeography`.
It applies `embedDocument` to every project, then `drawnMap` to every published
map, including uploads. `bun run pack:reader` builds a Node ESM entry point
and a separate chunk per atlas. A site's declarations depend only on the
exact version of `@opendata-ai/openchart-core` used by the bundle.

## Folder map

The folders below are relative to `apps/web/src/`. Files may import within their own folder.
The root entry `main.tsx` imports `app/` and `styles/`; `vite-env.d.ts` declares Vite types.

`test/folder-boundary.test.ts` checks relative imports, including dynamic imports and re-exports,
against this table. It checks source folders and the named file exceptions; loading on demand is
verified separately. Files named `*.test.ts`, `*.test.tsx` or `*.test-support.ts(x)` may import any source folder.

| Folder | What lives there | May import |
| --- | --- | --- |
| `app/` | The app shell: `App`, `RecoveryBoundary`, `StoreProvider`, `routes.ts` (the hash routes and the links built from them), and `link-after-sign-in.ts` (puts a chart link held across sign-in back in the address) | everything below except `test`, including `themes` and `theme-editor` |
| `accounts/` | The accounts API client, its usage wire shape and guard, and the signed-in account hook | `app` (the store provider), `core`, `@openstudio/library` and `@openstudio/assistant` |
| `admin/` | Member and invite administration, assistant settings and usage, and server status | `accounts`, `app`, `assistant` (model labels and usage words), `library` (the top bar and account menu), `ui`, `@openstudio/library` and `@openstudio/assistant` |
| `store/` | Storage adapters behind `ChartStore` and `ThemeStore` (IndexedDB and memory); `open-store.ts` reads the server tag and selects the HTTP chart store for local mode; `folder-settings.ts` follows the served folder's `openstudio.json` and `folder-theme-store.ts` puts its theme in the theme store | `core` |
| `charts/` | Chart services over the store, including sessions, locks, project and batch actions, Undo, backup, import, thumbnails and library events. `store-words.ts` supplies location-specific copy and `events-stream.ts` shares one server events stream between tabs | `core`, `store`, `samples`, and `@openstudio/geography` (`geography.ts` loads and attaches map boundaries) |
| `themes/` | Theme services over the theme store: the list of built-in and stored themes, the default for new charts, save, import and fonts (RFC 10) | `core`, `store`; `charts` only for "Apply theme to all my charts" |
| `library/` | The library workspace, project controls, chart search, shared first-run and new-chart intake, the `#/open` screen for a chart in a link (`open-link.ts` is the editor's only caller of core's `chart-link/`), and public-data search screens, with shared chart creation and page-paste hooks | `app`, `charts`, `themes`, `store`, `core`, `samples`, `shared`, `ui`, `opendata`, `accounts` (account controls) and `assistant` (usage words) |
| `opendata/` | OpenData discovery (plan 24): the HTTP client, the find-data host tools, the dataset rows, detail and coverage bar, search state and connection hooks, and the table built from a query result | `core`, `shared`, `ui`, and `@openstudio/assistant`; the key vault in `assistant/keys/` on demand through dynamic imports, including the `connect-keys.ts` module that imports the vault statically; type imports may be static |
| `theme-editor/` | The theme editor screen at `#/themes` and its theme sheet (RFC 10) | `app`, `themes`, `store`, `core`, `samples`, `shared`, `ui`, `charts` (`library-events` for live chart counts and `store-words` for failure copy), and `@openstudio/mount` |
| `assistant/` | The AI assistant in the editor (RFC 19): the panel and its hooks, the key vault and OpenRouter sign-in in `keys/`. Loaded on demand through `LazySurface` | `app`, `charts`, `store`, `core`, `shared`, `ui`, `opendata`, `editor` (state, commands and change destinations), `accounts` (usage), and `@openstudio/assistant`; imported only by `editor/`, `steps/`, `library/`, `admin/` (model labels and usage words) and `opendata/` (the key vault only, loaded on demand). The `assistant/` and `opendata/` import cycle is intentional |
| `editor/` | The editor frame. `state/` holds reducers and selectors, `commands/` the commands that run operations, import, export and downloads, `canvas/` the preview. Components, `EditorProvider`, and the autosave, open-chart and shortcut modules sit at the root | `app`, `charts`, `themes`, `store`, `core`, `samples`, `shared`, `ui`, `opendata`, `assistant`, `accounts` (usage), and `@openstudio/mount`; only `Shell.tsx` imports `steps` to mount them |
| `steps/` | The Data, Visualize and Publish steps; the root keeps only what several steps share | `editor`, plus what `editor` may import; the Theme section also uses `theme-editor`'s import dialog; the map picker and Refine sections also use `@openstudio/geography` for the catalog, the name tables and the upload reader |
| `shared/` | Small named modules used across features: `download.ts`, `ChartThumbnail.tsx`, `SheetPicker.tsx`, `svg-data-url.ts`. Never a utils or helpers file | `core`, `ui`; `styles/brand-mark-motion.css` for the shared brand mark |
| `ui/` | Design-system components | nothing of ours |
| `specimen/` | The design-system specimen page, showing real components | `ui`, `shared`, and `steps/visualize/refine/map/ScaleHistogram` |
| `styles/` | Tokens and app CSS; `design-rules.test.ts` checks DESIGN.md over `apps/web/src` and `packages/core/{src,samples,test}`, excluding tests and fixture folders | nothing |
| `test/` | App test infrastructure: render harness, store fakes, app fixtures, and the `*-step.ts` and similar browser helpers | any source folder |

## Dependency direction

- `packages/core` imports nothing of ours outside its package; `core` and `samples` below refer to its package exports.
- `store` and `charts` import `core`; `charts` also imports `store`.
- `themes` imports `core` and `store`; it may import `charts` only for apply-to-all in phase 6.
- `library` and `editor` import `app` (for `routes.ts`, `notices.ts` and `StoreProvider`), `charts`, `themes`, `store`, `core`, `samples`, `shared` and `ui`.
- `steps` import `editor`; `editor/Shell.tsx` is the one place the editor mounts them.
- `app` wires the screens together and may import any of the above.
- Nothing imports `test` except tests and test infrastructure.

## Loading on demand

Split a surface most sessions never open, or a heavy dependency. React surfaces use
`React.lazy` through `app/LazySurface.tsx`, which composes Suspense with
`react-error-boundary`. Pass a stable, module-level import loader and the surface's
props:

```tsx
const loadPanel = () => import('../assistant/AssistantPanel');

// Render only while the panel is open.
<LazySurface load={loadPanel} props={{ onClose }} />
```

`LazySurface` shows quiet loading text (or the supplied `fallback`) and a local
Try again notice for an import failure. Retry makes a fresh `lazy()` from the
same loader because React caches a lazy component's rejection. A render bug in a
loaded surface still reaches the enclosing `RecoveryBoundary` or `RouteBoundary`.
The loader must stay stable across renders so the loaded surface keeps its state.

Non-React code uses a dynamic `import()` at the point of use, as in
`charts/xlsx.ts` for spreadsheet imports.
Prove the split with a Playwright chunk check against the built app: opening a
chart requests no assistant or SDK chunk, opening the panel requests its chunk,
and connecting requests only that provider's SDK chunk. Source-level imports
alone do not prove what the browser downloads.

`main.tsx` calls `installPreloadReload(window)` from `app/preload-reload.ts` to
recover a stale chunk after a deploy. The listener skips automatic reloads while
the browser is offline. Online, it records a timestamp in sessionStorage before
reloading and allows another reload only when that timestamp is older than 60
seconds. This prevents a reload loop while allowing recovery after a later deploy
in the same tab. If storage is unavailable, it avoids automatic navigation because
it cannot persist the guard. The listener leaves Vite's event uncanceled so failed
imports still reach the local error boundary and show the retry notice.

## OpenChart compatibility

Keep the three OpenChart packages on the same version in the workspace catalog. `project-format/validate-spec.ts` validates first and repairs a copy only when needed. Studio envelopes identify options that earlier Studio versions copied to a facet and then left behind during palette changes. A standalone spec requires an exact duplicate on another channel before Studio discards a rejected facet option. Unknown settings remain validation errors. The same checks apply to a JSON edit and to the inline document a reader opens.

The project version still describes Studio features such as maps and saved social layouts. Engine updates alone do not change it. Test upgrades against projects written by the previous engine, with the original inputs kept for comparison. Compare rows and authored settings separately from pixel output since engine defaults can change.

Table width belongs to the host or the static renderer options. Use the mounted layout for chart and map colors. For tables the mount resolves the theme and current mode. The embed packages the fonts from the resolved theme so an implicit headline font is also present when the reader has no connection.

## Map geography

A map names its boundaries and does not carry them. `project.geography` (`GeographyRef` in `packages/core/src/geography/types.ts`) holds a `source` and a `match`. The source is `bundled` with one of `world-countries`, `us-states`, `us-counties` and `europe-countries`, or `embedded` for an uploaded file. The match holds the place columns (one, or county then state), the places the author assigned to a region by hand and the places left off the map.

Import direction: core imports nothing of ours, so it holds the types, the matcher and the pure attach and strip functions (`packages/core/src/geography/`) and no data. `packages/geography` holds the data and the loaders and imports core for its types, `GeographyLoadError` and `featureIndex`. Only apps and the build-time reader import it. The site reaches `@openstudio/geography` only through `apps/site/src/lib/studio-map.ts` (the one `src/lib/studio-*.ts` file that imports it today), and only with `import()`, so no boundary data or loader code is in any page's initial requests. Four tests hold the lines: `packages/geography/src/geography-boundary.test.ts` (its own imports, no browser globals, and only the reader imports it among packages), `packages/core/src/core-boundary.test.ts` with the `noRestrictedImports` override in `biome.json` (core imports no `@openstudio/` package), `apps/api/biome-plugins/boundaries.grit`, probed by `apps/api/tests/boundaries/boundaries.test.ts` (in the server only `src/geography.ts` imports it), and `apps/site/src/site-boundary.test.ts`, which fails a static import in any `src/lib/studio-*.ts` file and any import of the package from anywhere else in the site. `packages/mount` and `packages/embed` never import it; they draw a spec that already has its boundaries. The folder rules inside `apps/web` are checked by `apps/web/src/test/folder-boundary.test.ts`.

Loading is lazy. `loadGeography(id)` in `packages/geography/src/load.ts` is the only module in the package that imports an atlas file (core's `samples/` import `world-atlas`' 110m file for the sample map), each behind its own `import()`, so every atlas is its own chunk and a chart that is not a map requests none. It writes each feature's name, codes and aliases onto its properties (`enrich.ts`) so core's matcher needs only `spec.geo.features`, and it keeps one load per id. A load that fails is not kept: it rejects with `GeographyLoadError` and the next call tries again. `loadNamesIndex(id)` loads a set's name table alone, for the checks that compare a column against another set.

Saving strips. `serializeProject` calls `withoutBundledGeometry`, which replaces a bundled map's `geo.features` with `UNATTACHED_TOPOLOGY` (a one-triangle placeholder, because OpenChart refuses an empty topology), drops the other keys bound to the geometry (`objectKey`, `fitObjectKey`, `detailLayers`, `insets`), removes the derived `Region id` values from rows, and drops the point rows a symbol map shares with the map. An attached and an unattached project save to the same text. An unattached project is a valid state: `parseProject` stays synchronous, the chart list, operations and saving all work on it, and `needsGeography(project)` names the set it waits for. Image export and the embed document refuse an unattached map with a sentence, and the canvas shows the load error with Try again.

Attaching puts the boundaries back. `attachGeography` sets the catalog's geometry, keeps the author's own `geo` settings, and prepares the rows again. In the editor `charts/geography.ts` (which imports the loader dynamically, so it stays out of the entry chunk) calls it when a chart opens (`attachOpened`, from `editor/open-chart.ts`) and when autosave takes an outside change, and after an edit once the set has loaded (`applyWithBoundaries` in `editor/commands/run-operation.ts`). A set that finishes loading later attaches through the `boundariesAttached` action, which adds no undo step; only `editor/autosave.ts` dispatches it, and `editor/commands/one-path.test.ts` enforces that. A control whose operation cannot run without a set that has not loaded goes through `runOperationWithBoundaries` in `editor/commands/boundary-press.ts`; `geographyNeededBy` in `packages/core/src/operations/geography-needs.ts` says which calls those are.

Rows match at prepare time. `withRegionKeys` writes the matched feature id of each row into the `Region id` column (`REGION_KEY_FIELD`), and the map's key encoding reads it. The column is recomputed on every prepare and never saved. It is not a column the author sees or publishes: `shippedData` returns the keys beside the rows as `regionKeys`, and only `embedDocument` writes them back onto the embed's rows.

Uploaded boundaries live in the project. An upload is the `embedded` source: `readUploadedBoundaries` in `packages/geography/src/uploaded.ts` reads a GeoJSON or TopoJSON file, refusing it with `UploadRefusedError` (a `kind` from `UPLOAD_REFUSAL_KINDS`: too large, not JSON, damaged, not boundaries, nested too deep, no shapes, no polygons, too many shapes, projected, no region names, or unreadable) when it cannot make a map. `map.uploadGeography` stores the shapes in `spec.geo` rebuilt from the keys a map draws with: their geometry, an `id` written from the property the author picked as `idField`, and at most five properties that could name a region (`keptFields` in `packages/core/src/geography/uploaded-shapes.ts`), so nothing else the file carries is saved or published. It picks the projection from the shapes' extent (`uploadProjection`). Moving a map onto an upload keeps the hand matches whose regions the new shapes still have and says which it dropped. `withoutBundledGeometry` never strips the shapes, so they count toward the project's 20 MB limit and travel with a downloaded `.studio.json`.

The server holds its own sets. `createApp` builds one `ServerGeography` (`createServerGeography` in `apps/api/src/geography.ts`) and each app instance keeps what it has loaded, which the MCP tools hand to operations as `OperationContext.geography`. The server never stores an attached project: the file store and `saveChart` strip before they write, and in accounts mode `Attribution.storeFor` hands every write to the file store's `put`, so a member's or an agent's map is stored the same way; a backup copies the stored files as they are. `attachedCopy` `attachedCopy` attaches a copy only for a picture or a report. A set that fails to load there is the tool error "The US states boundaries could not be loaded on the server. Retry the call; the chart was not changed."

## An agent's path to a chart folder

An agent's client runs `openstudio mcp <folder>` (`apps/api/src/stdio/`). It lists the tools itself, so listing starts nothing. On a tool call it finds the folder in the client's current checkout, asks `background/` for that folder's server, and forwards the call to its `/mcp`. A `dataFile` is read there and never reaches the server.

`apps/api/src/background/` finds a server by `.openstudio/server.json`, trusts it only when its health probe names the same folder, and otherwise starts one detached. The folder lock decides who wins when two commands start one at once. A server an agent started stops after 30 idle minutes; attached commands send a beat each minute. Everything here that touches the process comes in through `ServerProcesses`, which `main.ts` builds.

## Tests

Node tests (`*.test.ts`) sit beside the module they test. Browser tests (`*.browser.test.tsx`) sit beside the screen they drive. See `docs/testing.md`.

## Hosting published charts

An accounts server can publish on its own. The CLI validates the optional storage and
cache settings before opening the database. In `apps/api/src/main.ts`, `localServices`
selects disk or a path-style S3 bucket, then optionally adds cache invalidation with
`withCachePurge`. R2 is a shortcut for the endpoint and region of the same S3 adapter.

The publication service works through `PublishStorage` in `apps/api/src/publish/storage.ts`.
It owns versioning, quota, rollback and cleanup for both destinations. The disk reader
serves only recorded public keys under `/p/`. A bucket has a separate reader origin
and keeps serving when the editor stops. The optional demo router is independent of
that choice. See [Hosting published charts](../deploy/publishing/README.md).
