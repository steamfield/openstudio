# Architecture

OpenStudio is a Bun workspace. The browser editor's entry is `apps/web/src/main.tsx`,
loaded by `apps/web/index.html`. The root scripts build, check and test the workspaces.

## Workspaces

| Workspace | Holds | May import |
| --- | --- | --- |
| `apps/web` (`@openstudio/web`) | Editor, browser storage, UI, Vite config and browser tests | Packages by name, such as `@openstudio/core/project` and `@openstudio/mount` |
| `apps/api` (`@opendata-ai/openstudio`) | The local-mode server (RFC 16): Hono on `Bun.serve`, its guards, routes, file store, MCP endpoint ([MCP architecture](mcp-architecture.md)) and CLI; tests run under `bun test` | `@openstudio/library`, `@openstudio/core` and `@openstudio/fonts` by name, and `@openstudio/geography` only in `src/geography.ts` (loads and attaches map boundaries); nothing of `apps/`. `Bun.*` only in `src/main.ts` and `src/server.ts` |
| `packages/fonts` (`@openstudio/fonts`) | Bundled WOFF2 files and the font face manifest, shared by web and API | Nothing |
| `packages/assistant` (`@openstudio/assistant`) | The assistant loop, provider adapters and model evaluation | `@openstudio/core` and the provider SDKs; no React, no DOM globals outside `spike/`; nothing of `apps/` |
| `packages/library` (`@openstudio/library`) | The chart store contract shared by the editor and the server: `ChartStore` types, store errors, the memory store, chart records and thumbnails, `chart-id`, `wire` (HTTP error mapping), `derive-meta`, `location` (server tag and store location), `http-store`, `events` (SSE format and reader), and the shared contract suite in `test/` | `@openstudio/core` and OpenChart; no browser globals; nothing of `apps/` |
| `packages/geography` (`@openstudio/geography`) | The bundled geography catalog, the name tables and the loaders that attach them to boundaries | `@openstudio/core` for types, OpenChart core, world-atlas, us-atlas and topojson-client; nothing of `apps/`. Imported only by apps |
| `packages/mount` (`@openstudio/mount`) | React-free chart, table and map mounting, reader lifecycle and image export | `@openstudio/core` and OpenChart; nothing of `apps/` |
| `packages/core` (`@openstudio/core`) | Pure domain in `src/` (`src/assistant/` holds what the model sees and may do, pure), sample charts in `samples/`, shared core test fixtures in `test/` | Nothing of ours outside this package; OpenChart core and engine, d3-dsv; samples also world-atlas |
| `packages/embed` (`@openstudio/embed`) | Standalone embed runtime, classic iframe loader and separate build script | `@openstudio/mount`, `@openstudio/core` and OpenChart; nothing of `apps/` |
| Repo root | Workspace manifest and catalog, shared TypeScript options, Vitest projects, Playwright, `e2e/` and QA scripts | Workspaces needed by tooling |

No app imports another app, and packages import no app. Nothing imports from `apps/`, except that the root `e2e/` suite may import the editor's test helpers in `apps/web/src/test/`. App code reaches core, samples and shared fixtures through
`@openstudio/core/<path>`; relative paths stay within a package. Core exports TypeScript
source and needs no build step. `APP_VERSION` reads `packages/core/package.json`.
Every workspace carries the root's version. `packages/core/src/assistant/` holds what the model sees and may do; it stays pure. Core tests may also import Vitest,
Ajv, Node built-ins and OpenChart's static renderer.

## Folder map

The folders below are relative to `apps/web/src/`.

| Folder | What lives there | May import |
| --- | --- | --- |
| `app/` | The app shell: `App`, `RecoveryBoundary`, `StoreProvider`, and `routes.ts` (the hash routes and the links built from them) | everything below except `test`, including `themes` and `theme-editor` |
| `store/` | Storage adapters behind `ChartStore` and `ThemeStore` (IndexedDB and memory); `open-store.ts` reads the server tag and selects the HTTP chart store for local mode | `core` |
| `charts/` | Chart services over the store: session, locks, backup, import, thumbnails, library events; `store-words.ts` supplies location-specific copy and `events-stream.ts` shares one server events stream between tabs | `core`, `store`, `samples`, and `@openstudio/geography` (`geography.ts` loads and attaches map boundaries) |
| `themes/` | Theme services over the theme store: the list of built-in and stored themes, the default for new charts, save, import and fonts (RFC 10) | `core`, `store`; `charts` only for "Apply theme to all my charts" |
| `library/` | The library, new-chart intake and public-data search screens, with shared chart creation and page-paste hooks | `app`, `charts`, `themes`, `store`, `core`, `samples`, `shared`, `ui`, `opendata` |
| `opendata/` | OpenData discovery (plan 24): the HTTP client, the find-data host tools, the dataset rows, detail and coverage bar, search state and connection hooks, and the table built from a query result | `core`, `shared`, `ui`, and `@openstudio/assistant`; the key vault in `assistant/keys/` only through a dynamic import |
| `theme-editor/` | The theme editor screen at `#/themes` and its theme sheet (RFC 10) | `app`, `themes`, `store`, `core`, `samples`, `shared`, `ui`, and `@openstudio/mount` |
| `assistant/` | The AI assistant in the editor (RFC 19): the panel and its hooks, the key vault and OpenRouter sign-in in `keys/`. Loaded on demand through `LazySurface` | `app`, `charts`, `store`, `core`, `shared`, `ui`, `opendata`, and `@openstudio/assistant`; imported only by `editor/`, `steps/`, `library/` and `opendata/` (the key vault only, through a dynamic import). The `assistant/` and `opendata/` import cycle is intentional |
| `editor/` | The editor frame. `state/` holds reducers and selectors, `commands/` the commands that run operations, import, export and downloads, `canvas/` the preview. Components, `EditorProvider`, and the autosave, open-chart and shortcut modules sit at the root | `app`, `charts`, `themes`, `store`, `core`, `samples`, `shared`, `ui`, `opendata`, and `@openstudio/mount`; `Shell.tsx` mounts the steps |
| `steps/` | The Data, Visualize and Publish steps; the root keeps only what several steps share | `editor`, plus what `editor` may import; the Theme section also uses `theme-editor`'s import dialog |
| `shared/` | Small named modules used across features: `download.ts`, `ChartThumbnail.tsx`, `SheetPicker.tsx`. Never a utils or helpers file | `core`, `ui` |
| `ui/` | Design-system components | nothing of ours |
| `specimen/` | The design-system specimen page | `ui` |
| `styles/` | Tokens and app CSS; `design-rules.test.ts` checks DESIGN.md over `apps/web/src` and `packages/core/{src,samples,test}`, excluding tests and fixture folders | nothing |
| `test/` | App test infrastructure: render harness, store fakes, app fixtures, and the `*-step.ts` and similar browser helpers | any source folder |

## Dependency direction

- `packages/core` imports nothing of ours outside its package; `core` and `samples` below refer to its package exports.
- `store` and `charts` import `core`; `charts` also imports `store`.
- `themes` imports `core` and `store`; it may import `charts` only for apply-to-all in phase 6.
- `library` and `editor` import `app` (for `routes.ts`, `notices.ts` and `StoreProvider`), `charts`, `themes`, `store`, `core`, `samples`, `shared` and `ui`.
- `steps` import `editor`; `editor/Shell.tsx` is the one place the editor mounts them.
- `app` wires the screens together and may import any of the above.
- Nothing imports `test` except tests.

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

## Tests

Node tests (`*.test.ts`) sit beside the module they test. Browser tests (`*.browser.test.tsx`) sit beside the screen they drive. See `docs/testing.md`.
