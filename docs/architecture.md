# Architecture

OpenStudio is a browser-only app. Source lives in `src/`; the entry is `src/main.tsx`, which `index.html` loads.

## Folder map

| Folder | What lives there | May import |
| --- | --- | --- |
| `app/` | The app shell: `App`, `RecoveryBoundary`, `StoreProvider`, and `routes.ts` (the hash routes and the links built from them) | everything below except `test` |
| `core/` | Pure domain: project format, operations, recipe, evaluation, and `errors.ts` (`messageOf`). Runs with no browser | OpenChart packages and d3-dsv only |
| `store/` | Storage adapters behind `ChartStore` (IndexedDB and memory) | `core` |
| `charts/` | Chart services over the store: session, locks, backup, import, thumbnails, library events | `core`, `store`, `samples` |
| `library/` | The library and new-chart screens | `app`, `charts`, `store`, `core`, `samples`, `shared`, `ui` |
| `editor/` | The editor frame. `state/` holds reducers and selectors, `commands/` the commands that run operations, import, export and downloads, `canvas/` the preview. Components, `EditorProvider`, and the autosave, open-chart and shortcut modules sit at the root | `app`, `charts`, `store`, `core`, `samples`, `shared`, `ui`; `Shell.tsx` mounts the steps |
| `steps/` | The Data, Visualize and Publish steps; the root keeps only what several steps share | `editor`, plus what `editor` may import |
| `samples/` | Sample charts: `patterns.ts` and the datasets in `data/` | `core` |
| `shared/` | Small named modules used across features: `download.ts`, `ChartThumbnail.tsx`, `SheetPicker.tsx`. Never a utils or helpers file | `core`, `ui` |
| `ui/` | Design-system components | nothing of ours |
| `specimen/` | The design-system specimen page | `ui` |
| `styles/` | Tokens and app CSS; `design-rules.test.ts` checks DESIGN.md's rules over `src` | nothing |
| `test/` | Test infrastructure: render harness, store fakes, fixtures, and the `*-step.ts` and similar browser helpers | any source folder |

## Dependency direction

- `core` imports nothing of ours.
- `store` and `charts` import `core`; `charts` also imports `store`.
- `library` and `editor` import `app` (for `routes.ts`, `notices.ts` and `StoreProvider`), `charts`, `store`, `core`, `samples`, `shared` and `ui`.
- `steps` import `editor`; `editor/Shell.tsx` is the one place the editor mounts them.
- `app` wires the screens together and may import any of the above.
- Nothing imports `test` except tests.

## Tests

Node tests (`*.test.ts`) sit beside the module they test. Browser tests (`*.browser.test.tsx`) sit beside the screen they drive. See `docs/testing.md`.
