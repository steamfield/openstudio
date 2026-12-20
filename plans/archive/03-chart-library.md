# 03. Local chart library

> **Status:** DONE (2026-11-28), merged to main with the operations sprint (`plans/archive/sprint-operations-library.md`, tags `ops-phase-4` to `ops-phase-6`); final review fixes merged 2026-11-29
> **Technical RFC:** none; the technical design is in the execution plan
> **Execution plan:** [sprint-operations-library.md](sprint-operations-library.md) (done)
> **Author:** Riley Hilliard
> **Date:** 2026-11-27
> **Phase:** 1 (core editor, no server)
> **Depends on:** 02 (routes and shell)
> **Size:** M
> **Design boards:** on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), each at `project/<Name>.dc.html` (local mirror `plans/design/mocks/<Name>.dc.html`): `Library` (Library); `NewChart` (New chart, no data yet); `StorageFull` (Browser storage full); `DocMenu` (Document menu).

## TL;DR

Let an author keep many charts instead of one. Add a library screen backed by IndexedDB, with create, open, duplicate, rename, delete and search, behind a storage interface that the self-hosted server (RFC 12) implements later. This is the smallest change that turns the demo into something a person can return to.

## Problem

### Who

Anyone who makes more than one chart. In a newsroom that is everyone: an author returns to last week's chart to update it, or duplicates a house-style chart as a starting point.

### What

An author who starts a second chart loses the first unless they remembered to download a project file, so OpenStudio cannot be anyone's working tool.

### Evidence

- The app stores exactly one draft under one `localStorage` key (`src/drafts.ts:3`).
- Choosing a sample or importing data replaces the current document (`src/Workbench.tsx:331-339`, `:238-286`). Undo is the only way back, and undo history does not survive a reload (`docs/authoring.md`).
- `localStorage` holds about 5 MB per origin, while imports accept 5 MB and projects 20 MB. The README already warns that "a successful import does not guarantee the draft can be saved."
- Datawrapper opens on an archive of your charts; Flourish opens on a projects page. Both treat the list as the home screen.

### Why now

RFC 02 needs a home screen for its routes. The storage interface designed here is also the contract the server will implement, so getting it right before the server exists avoids a migration.

## Solution

### Jobs to be done

When I come back to OpenStudio, I want to see my charts and open the one I need, so I can update or reuse it.

- **Functional:** List, find, open, copy.
- **Emotional:** Confidence that work I did last week still exists.

### Core experience

The library is the app's home. It lists charts as rows with a thumbnail, title, chart type and last-edited time, newest first. Search filters by title as the author types. Each row has a menu: Open, Duplicate, Rename, Download project, Delete. Delete moves the chart to a trash list that empties after 30 days.

A header strip states where the charts live: "Stored in this browser. Back up to keep them safe." with a "Back up all" action that downloads one zip of project files. That sentence changes when a server is connected.

#### Entry point

Opening the app. The brand mark in the top bar always returns here.

#### Happy path

1. The author opens the app and sees six charts.
2. They type "unemployment" and the list narrows to one.
3. They choose Duplicate, and the copy opens in the editor titled "Copy of ...".
4. They replace the data, and the copy saves itself. The original is untouched.

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| Storage quota exceeded | Save state "Not saved: this browser is out of space" with the chart's size and the library total | Download the project, delete old charts |
| A stored chart cannot be parsed | The row is marked "Needs recovery" and is not opened in the editor | Download the raw file; existing recovery behavior in `src/drafts.ts` applies per chart |
| Storage unavailable (private browsing) | Library shows "This browser is not keeping charts. Download projects to save your work." | Use project files |
| Existing single draft found on first run | It appears as the first library item | None needed |

### What this is not

- Not sync, accounts or sharing. Those need the server (RFC 12) and teams (RFC 15).
- Not version history. Undo within a session stays; named versions arrive with publishing (RFC 13).
- Not a folder tree to manage. One level of folders is a Should; search and sort by date cover a personal library of tens of charts.

## Research

### Competitive patterns

| Product | Approach | Strength | Weakness |
| --- | --- | --- | --- |
| Datawrapper | Archive with folders, search, and filters by type and status | Scales to thousands of charts per team | Folder management is heavier than a solo author needs |
| Flourish | Projects grid with folders and large thumbnails | Thumbnails make charts recognizable | Grid shows fewer items per screen than a list |
| Excalidraw | One local scene by default, library and cloud as add-ons | Honest about local storage | Users lose work when they clear site data |

### User expectations

Authors expect thumbnails, search and duplicate. They also assume their work is safe, which a browser-only store cannot promise. The library has to say so plainly instead of hiding it.

## Scope

### Must have (v1)

- [ ] `ChartStore` interface: list, get, put, delete, with metadata separate from project bodies
- [ ] IndexedDB implementation and a one-time migration of the existing `localStorage` draft and recovery copies
- [ ] Library screen: list, search, new, open, duplicate, rename, delete with trash
- [ ] Thumbnails generated on save
- [ ] Per-chart autosave replacing the single draft session
- [ ] "Back up all" as a zip of `.studio.json` files, and import of one or many project files
- [ ] A request for persistent storage via `navigator.storage.persist()`

### Should have

- [ ] Folders
- [ ] Sort by title and by type
- [ ] Storage usage display from `navigator.storage.estimate()`

### Won't have (this version)

- [ ] Cross-device sync. Server feature.
- [ ] Tags. Folders and search first; add tags only if folders prove too rigid.

## Success criteria

| Metric | Target | Measurement |
| --- | --- | --- |
| No silent loss | Starting a new chart never changes an existing one | e2e test: create two charts, reload, both intact |
| Capacity | 200 charts of 1 MB each list in under 200 ms | Unit benchmark on the store with metadata index |
| Migration | An existing draft from 0.1.0 appears in the library after upgrade | e2e test seeded with the old key |
| Return use | In the moderated test, 5 of 5 users find and reopen a chart made earlier in the session | Moderated test |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
| --- | --- | --- |
| IndexedDB quota is large enough for a personal library | High | Browsers grant a share of disk, far above 5 MB; show usage so authors can see it |
| A list beats a grid for finding charts | Medium | Mock both in RFC 02's artifact |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Safari deletes script-written storage after seven days without a visit | High on Safari | High | Request persistence, show the backup strip, and say so in the docs; the server removes the problem |
| Migration corrupts or drops the old draft | Low | High | Copy, verify by parsing, and only then mark migrated; never delete the old key in the same release |
| Two tabs edit the same chart | Medium | Medium | Use a `BroadcastChannel` lock: the second tab opens read-only with a "Take over" button |

## Open questions

- [ ] Should the trash be Must or Should? A delete with a five-second undo toast is cheaper and may be enough.
- [ ] Thumbnail format: static SVG string or a small PNG blob?

## Handoff

### For technical planning

**Problem:** one draft, in a 5 MB store, replaced by any new document.
**Goal:** many charts, each autosaved, listed on a home screen, behind an interface the server can implement.
**Scope:** the Must have list above; the Won't have list is the boundary.
**Success criteria:** no silent loss, capacity, migration, return use (targets in the table above).

Where to start:

1. Define `ChartStore` in a new `src/store/` module. Keep metadata (`id`, `title`, `kind`, `updatedAt`, `bytes`, `thumbnail`) in one object store and project bodies in another, so listing never loads bodies.
2. Generalize `createDraftSession` in `src/drafts.ts`. Its guard against overwriting an unreadable draft is worth keeping; make it per chart id. The unit tests in `src/__tests__/drafts.test.ts` describe the behavior to preserve.
3. Replace the autosave effect at `src/Workbench.tsx:188-210` with a save through the store, keyed by the route's chart id.
4. Generate thumbnails with `renderStaticSVG` from `@opendata-ai/openchart-vanilla/static`, which renders without a DOM mount. Tables need a fallback icon, since they have no image export today.
5. Serialization stays `serializeProject` and `parseProject` in `src/project.ts`. The 20 MB project limit applies per chart.

Technical constraints: Browser storage only; the library must survive two open tabs and tolerate the browser evicting its storage.

Dependencies: a small IndexedDB wrapper and a zip writer for backup.

### For design (ce:design)

Experience qualities: safe, fast.
Reference products: Datawrapper's archive for the list, Linear's issue list for row density.
Key interactions: search as you type, the row menu, the backup strip, the save state in the editor.
