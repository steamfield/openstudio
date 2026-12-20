# 32. Library and projects

> **Status:** Done 19 December 2026. [All three phases and final browser and Docker checks](delivery.md) are complete. Published badges and sharing belong to plans 13, 28 and 15.
> **Author:** Riley Hilliard
> **Date:** 2026-12-19
> **Phase:** 2 (a desk can run on it)
> **Depends on:** none to start. "Published" states wait on 13 and 28; sharing projects waits on 15
> **Size:** M (phase 1), M (phase 2)
> **Design boards:** the [library mock canvas](https://claude.ai/artifact/UJqNKPt44MzLL8QzMDVhxR), mirrored with JPGs and a text description of every screen in [mocks/](mocks/README.md). Board names below (Main, FirstRun, DragToProject, …) are the canvas's

Headings follow the repo's sentence case (as in plan 15) rather than the template's title case; the sections are the template's, in its order.

## TL;DR

Replace the library's single running list with a workspace built for hundreds of charts: projects that group the charts for one story, a search that finds a chart by anything the author remembers about it, filters and saved sort, multi-select with bulk actions, and a Trash that shows the 30 days of deletions the store already keeps. It is for reporters and graphics editors whose library has outgrown a scroll, and it comes now because local mode, accounts and the MCP tools all make libraries grow faster than one person clicking New chart.

## Problem

### Who

A reporter or data journalist who makes 5 to 20 charts a week, often several for one story, and returns to them for weeks: a correction, a data refresh, a follow-up piece. By their second year they have 300 to 1,000 charts, most of them finished and a few dozen in play at any time.

A graphics editor on a small desk who looks after the house's charts as a body of work: which are live, which are drafts nobody finished, which use the old theme.

An agent working through the MCP endpoint, which can write ten charts in a session and gives each a reasonable title the author never typed.

### What

A reporter struggles to find and organize charts once their library passes a screen or two, because the library is one list sorted by edit time with a title-only search and one action menu per row. The result is that they recreate charts they already made, lose track of which drafts belong to which story, and cannot clean up: deleting twenty abandoned drafts is twenty menus and twenty confirmations.

### Evidence

- The library today (`apps/web/src/library/LibraryScreen.tsx`) is a `max-w-5xl` list of `ChartRow`s, newest edit first, with "Search by title" as its only tool. Every action (Open, Duplicate, Edit chart title, Copy link, Download project, Delete chart) is per row. There is no grouping, no filter, no selection.
- Deleted charts are kept for 30 days (`DELETION_RETENTION_MS` in `apps/web/src/charts/bootstrap.ts`, `deletedAt` on `ChartMeta`), but the only way back is the Undo notice that appears once, right after the delete. After that the chart is unreachable for 30 days and then purged.
- Titles collide often enough that the library already appends a short ID when two charts share a title (`title-collisions.ts`). That is a symptom of a list with nothing but titles to tell charts apart.
- Datawrapper, the reference most of our users know, has folders, team folders and search, and its dashboard still opens on "Recently edited by me", eight truncated cards per screen. Its archive view is the only place a large library is workable, and people who use it daily describe it as the part they avoid (from the user's own account, screenshot attached to this plan's request; validate with two more newsroom users).
- In local mode charts are plain files in one `charts/` folder, and agents writing through MCP add charts without opening the library. Libraries grow without the author ever scrolling past them.

### Why now

Phase 1 made making a chart fast; the library did not change while the rate of making went up (paste-to-chart, OpenData import, the assistant, MCP). Plan 15 needs a folder concept to share, and plan 13 needs somewhere to show what is live. Building projects first gives both a home rather than bolting folders onto a flat list twice.

## Solution

### Jobs to be done

When I start reporting a story, I want one place that holds every chart for it, so I can work on the set together and hand it to my editor as a set.

- **Functional:** Group charts by story; open, add, move and export them as a group.
- **Emotional:** My work is under control; nothing for this story is lost somewhere in a list of 600.

When I remember a chart only vaguely ("the enrollment one, a line chart, sometime in October"), I want to find it in seconds, so I reuse it instead of rebuilding it.

- **Functional:** Search across title, description, notes, source and column names; narrow by type, status, project and date.
- **Emotional:** Confident that if I made it, I can find it.

When my library has accumulated drafts and duplicates, I want to clean up many charts at once and know I can undo it, so housekeeping takes a minute and not an afternoon.

- **Functional:** Select many, act once, restore from Trash.
- **Emotional:** Safe; nothing is gone until 30 days pass.

### Core experience

The library becomes a two-column workspace under the existing top bar. A left rail, 240px, lists the places a chart can be: All charts (and, in accounts mode, Created by me), then the projects, then Examples and Trash at the foot. Projects are listed alphabetically and never reorder when a chart is added, so a project stays where the eye left it. Past about 15 projects a "Filter projects" box appears above the list, the list scrolls between the pinned top and foot, and archived projects collapse into one "Archived projects" row (AccountsMode board, with 38). The rest of the window is the current place: its serif title, a toolbar (search, filters, sort, view), and the charts.

A project is a named group with an optional one-line note ("Runs Sunday. Data from TEA, Dec 4 pull."). A chart is in at most one project or in none. Single membership is deliberate: it is how a reporter thinks about a story and it makes "move" mean one thing. Charts in no project are a filter value (Project: No project), not a place in the rail, so there is no Unfiled pile to curate. Cross-cutting views (every map, every draft from last month) come from filters, not a second filing system.

Membership is library metadata, not part of the chart. It lives in the store beside `ChartMeta` (a `projectId` and a `projects` record in IndexedDB and on the server; `.openstudio/projects.json` in local mode, which keeps its flat `charts/` folder). Moving a chart never rewrites its body, so it does not bump `updatedAt`, `revision` or `updatedBy`: Last edited keeps meaning edited, and damaged and newer charts move like any other. A downloaded chart file carries no project; a library backup carries the projects file alongside.

In accounts mode the library is already shared by the whole workspace, so a project is too. Each project records who made it and a `visibility` that v1 always writes as `workspace`, so plan 15 can add private projects without a migration. Anyone who can edit charts can move charts into or out of any project; the project's creator and admins can rename, archive or delete it. Created by me sits under All charts in the rail so a member of a 30-person desk can see their own work without filtering.

The default view is a dense list, because at hundreds of charts scanning titles and dates beats scanning pictures. Each row is a 64 by 40 thumbnail, the title with its type under it, the project, the status, the edit time (and editor in accounts mode), and the row's More button. A Grid view (thumbnails at 4 to 5 per row, the same information under each) is one toggle away and is remembered per place, so a project of eight charts can be a visual board while All charts stays a list.

Search is one field that filters the current place as you type and searches title, description, notes, source line, byline, column names and project name. Matches show which field matched in a caption under the title ("Column: enrollment_rate"). Filters sit beside it as menu buttons: Type, Status (Draft, Waiting for data, Published, Unpublished changes, once 13 lands), Edited (Today, Past 7 days, Past 30 days, Past 12 months, Older than 30 days, a range), Theme, and Person in accounts mode. An active filter becomes a removable token on its own row under the toolbar, and "Clear filters" resets them all. There is one sort control everywhere, a "Sort:" menu at the toolbar's right (Last edited, Created, Title, and Best match while a search is typed, when it becomes the default); column headings don't sort, so there is never a second, competing sort. Trash's sort offers Recently deleted instead of Last edited. While the one-time backfill (see Scope) is still reading older charts, title search works at once and a quiet line at the foot of the list says "Reading older charts so search can cover their notes and columns: 212 of 612 done. Titles are already searchable." (SearchNoMatch board).

Cmd K (Ctrl K) opens a quick switcher from anywhere in the app, library or editor: type a few letters, arrow to a chart or project, Enter. It is the fastest path for the author who knows what they want.

Selection: each row has a checkbox that appears on hover and focus and stays once anything is selected. Shift-click selects a range, Cmd A selects everything that matches the current search and filters. When one or more charts are selected, the toolbar swaps for a selection bar: "12 selected", Move to project, Download, Delete, and Clear. Duplicate stays in the row menu; nobody duplicates forty charts. The selection bar's buttons are secondary, so a project page's New chart keeps the one primary button. A move writes metadata only, so it needs no autosave lock and also moves the chart open in another tab (the store's `put` must keep `projectId` when that tab next saves). Delete does need it: a chart open in another tab is skipped and named in the result notice (RowStates board). Bulk actions report in one notice with one Undo ("Moved 12 charts to Texas schools. Undo").

Moving: Move to project opens a picker with search and "New project" at its foot. Rows, or the whole selection, can also be dragged onto a project in the rail: the project under the cursor takes the panel fill with a 2px accent rule along its foot, the drag label says what will happen ("Move 2 charts to Housing costs"), and the same Undo notice follows (DragToProject board). Archived projects aren't drop targets. Drag is a shortcut; the picker stays the keyboard path.

A project page is the same list scoped to the project. Its header is three lines: the serif title with the project's More menu beside it (Rename, Edit note, Download project charts, Archive project, Delete project), the note, and one muted line of facts ("Made by you · 3 published, 4 drafts, 1 waiting for data"). There is no second New chart button: the top bar's New chart, the screen's one primary button, carries the open project to the existing `#/new` screen, so a chart started from a project page is born inside it (Cmd K offers "New chart in Texas schools" too). Undo notices on the library are a small toast at the foot of the page, not a band above the title. The editor's top bar shows the project before the chart title ("Texas schools / Enrollment falls in urban districts"), and the project name is a link back. Finishing a story is Archive: the project leaves the rail's active list and collapses under "Archived" at its foot, and its charts leave All charts' default view so a 40-chart story does not clog the list for ever. They come back with the Project filter's "Include archived" and always appear in Cmd K, which searches everything. Unarchive puts the project back.

Trash lists deleted charts with "Deleted 3 days ago" and "Removed for good in 27 days" (in the warning color in the last week), with Restore and Delete now shown on the row under the pointer and in bulk. Empty trash asks once: "7 charts will be removed for good. This cannot be undone." with "Remove 7 charts" (Dialogs board), the one confirmation dialog in the library, because it is the one action Undo can't reverse. A restored chart goes back to its project if the project still exists, otherwise to no project. Membership survives deletion because it is kept in the store, not in the chart's path.

#### First run and empty places

Today a new author lands on a library that holds one seeded chart ("revenue-sample", written by `seedSample` in `apps/web/src/charts/bootstrap.ts`) and a New chart button that leads to a second screen, `#/new`, where the real starting points are: the paste-or-drop box, Find public data and the sample tiles. The first screen says nothing about how to start, and the seeded chart sits in the list as if the author had made it.

In the new library, while All charts holds no chart outside Examples, it is the starting surface itself; there is no second screen to find. The trigger is that plain count, so it is the same whether the library is new, emptied by deletes, a fresh local folder, or a server workspace (where another member's charts mean the library is not empty, and a new member lands on the list). Under the serif title "Make your first chart" sit three ways in, in the order most people use them: a paste-or-drop area ("Paste a table or drop a CSV, Excel or JSON file"), which works the moment the page is open, as on `#/new` (`use-page-paste.ts` is mounted only on `NewChartScreen` and `FindDataScreen` today, so the library mounts it too, and only while this surface shows); Find public data, as today's card; and a row of examples drawn with the existing sample tiles, each opening a finished chart the author can take apart. One line under them says where charts are stored and that nothing leaves the browser. The rail is already there but quiet: All charts, Trash, and a "New project" text button, so the shape of the place is visible before it fills.

This surface is the same component as `#/new`, drawn in place; `#/new` stays as the full screen New chart opens, so the docs walkthroughs and `e2e/docs-demo-labels.spec.ts` keep their path. Examples open as real charts marked as examples, listed under Examples in the rail and left out of All charts, the project counts and the filing metric, so they never mix with the author's work and can be cleared at once. New installs stop seeding `revenue-sample` into the list and offer it as an example instead; an existing library keeps its seeded chart where it is, since the author may have edited it. A server workspace never gets an example seeded; a member who opens one gets their own copy. Once All charts holds a chart, it becomes the list and the starting points live behind New chart and in the empty states below.

Every place that can be empty says what it is and offers the one action that fills it. An empty project: "No charts in Texas schools yet", a sentence saying New chart starts a chart here, and "Move charts here", which opens the picker over All charts. Its "Add a note" is a text button that edits the note in place. Trash: "Nothing deleted in the last 30 days." A search with no match is covered under Error states. These are a serif line, a sentence and a button. The empty project board also carries a small hairline sketch above the line, two chart frames and a dashed empty one, drawn from the thumbnails' own marks, at Riley's request on the canvas. It conflicts with DESIGN.md's Do not row on illustrations; see Open questions.

The storage line ("Stored in this browser", or the folder path in local mode, or the server name) and Back up all move from the head of the page to the rail's foot, where they stay visible without taking the first 150px of every visit.

#### Entry point

The library stays at the app root (`#/`), reached from the mark in the top bar and from closing a chart. A chart opened from a project returns to that project when the author goes back. Cmd K reaches any chart or project from any screen.

#### Happy path

1. A new author opens OpenStudio, opens an example to see how a finished chart is built, comes back, pastes their own table into the same page and lands in the editor with a chart.
1. A reporter starts a story: New project, types "Texas schools", adds the note "Runs Sunday".
2. On the empty project page they press New chart; the chart opens in the editor with "Texas schools" in the top bar, and closing it returns to the project, where the chart now sits.
3. They search All charts for "enrollment", see three older charts matching on a column name, select two, and press Move to project, then Texas schools.
4. The project now holds three charts. They switch it to Grid to see the set as their editor will.
5. After publication they Archive the project. A week later a correction comes in; Cmd K, "enroll", Enter opens the chart directly.
6. Later they filter All charts to Status: Draft, Edited: older than 30 days, select all 40, and Delete. One notice, one Undo. Two weeks after that they find one they needed in Trash and Restore it.

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| Search and filters match nothing | "No charts match "enrolment" in All charts." with the active filters listed | Clear filters, or Search everywhere when scoped to a project |
| A bulk delete includes the chart open in another tab | That chart is skipped and named in the result notice (moves don't need the lock and include it) | Close it there and repeat |
| Bulk action partly fails (a chart locked in another tab, a save refused by the server) | One notice: "Moved 10 of 12 charts. 2 are open in another tab: …" with the titles | Retry for the two; the ten stay moved, Undo reverts only those |
| A project name already exists | The name field's error: "A project named Texas schools already exists." | Edit the name |
| Delete project | A dialog: "Delete Texas schools?" with "Keep its 8 charts, in no project" (default) or "Move its charts to Trash", naming any chart open elsewhere that will be left out | Undo in the notice; charts recoverable from Trash for 30 days |
| A damaged or newer chart is selected for a bulk action | Moves and deletes like any chart (both touch metadata only); Download gives its raw file, as today | None needed |
| Local mode: a chart file is added to `charts/` outside the app (an agent, a git pull) | It appears in All charts with no project | Move it |
| Storage full while moving | The existing storage-full notice | Back up and delete, as today |

### What this is NOT

- Not tags. One chart, one project, plus filters. Tags are reconsidered once projects have been used (see Won't have).
- Not nested projects. A flat list scales to the dozens of active stories a desk runs; nesting adds a tree to manage and a second meaning to "move".
- Not sharing or permissions beyond what accounts mode already does: in a server workspace every project is workspace-visible, as every chart already is. Plan 15 adds private projects and roles on the `visibility` field this plan writes.
- Not publishing. Status shows Published and Unpublished changes once plan 13 provides them; until then Status offers Draft and Waiting for data.
- Not a dashboard of view counts or "latest improvements". The library is a place to work, not a feed.

## Research

### Competitive patterns

| Product | Approach | Strength | Weakness |
| --- | --- | --- | --- |
| Datawrapper | Dashboard of recent cards, plus an Archive with nested folders, team folders and title search | Familiar to most of our users; folders per team | The dashboard shows eight truncated titles per screen; the archive is a separate place; bulk move is drag-only; search is title-only |
| Flourish | Projects grid with folders, thumbnails first | Visual recognition of a chart | Thumbnails only, no dense list; poor past a hundred items |
| Figma | Projects in a sidebar, files as thumbnails or list, Recents, Cmd K | Projects map to a team's work; quick switcher | Projects live inside teams, which is overhead for one person |
| Google Drive | Folders, list or grid, rich search with chips (type, people, date), multi-select bar, Trash with 30 days | Search chips and the selection bar are widely understood | Folders nest without limit; files in many places confuse people |
| Linear | Views as saved filters, keyboard-first, Cmd K | Filtering is fast and composable | Built for issues, not visual artifacts |
| Observable | Notebooks in collections, list with thumbnails | Collections as light grouping | Collections are many-to-many, which makes "where is it" ambiguous |

### User expectations

People coming from Datawrapper expect folders, a thumbnail per chart and a title search; we meet those and call folders "projects", the word reporters already use for a story's set of graphics (Flourish and Figma use it too). From Drive they expect search chips, a selection bar and a Trash with a timer; we copy those patterns closely, since novelty costs learning and these work. We break from all of them in three places: search covers the chart's content and columns, not just its title; the list is the default because the job is finding, not browsing; and a project is visible inside the editor so the set of charts stays the unit of work while editing one of them.

## Scope

### Must have (v1)

- [ ] First run: All charts is the starting surface (paste or drop, Find public data, examples) until the author's first own chart; examples and the seeded sample open into an Examples project
- [ ] Empty states for a project, Trash, Examples and a search with no match, each with the one action that fills it
- [ ] Left rail with All charts (Created by me in accounts mode), projects with counts, Examples, Trash, and the storage line with Back up all at its foot
- [ ] Projects: create, rename, note, delete (keep or trash charts), one project per chart, kept as store metadata so a move is not an edit
- [ ] Move to project from the row menu, the selection bar, and drag onto the rail
- [ ] New chart inside a project; project shown and linked in the editor top bar; returning lands in the project
- [ ] Search across title, description, notes, source, byline, column names and project name, with the matched field shown
- [ ] Filters: Project (including No project), Type, Status, Edited; Person in accounts mode; removable tokens and Clear filters
- [ ] Sort: one "Sort:" menu, Last edited (default), Created, Title, and Best match while searching
- [ ] Multi-select (checkbox, Shift range, Cmd A over matches) and the selection bar: Move, Download, Delete, Clear
- [ ] One result notice with Undo for every bulk action, naming any charts that were skipped
- [ ] Trash view: Restore and Delete now, per row and in bulk, with time left; Empty trash with one confirmation
- [ ] Keeps the list usable at 1,000 charts: rows render in a window, search answers in under 100ms from metadata, after a one-time backfill that reads each existing body once to add its description, notes, source, byline and column names to its meta
- [ ] Projects in all three stores: IndexedDB, the local file store (`.openstudio/projects.json`, `charts/` stays flat) and the server, under a shared project-store contract
- [ ] The MCP `write` tool takes an optional project name, and `list` reports each chart's project

### Should have (v1 if time, otherwise v1.1)

- [ ] Grid view, remembered per place on this device
- [ ] Cmd K quick switcher across library and editor
- [ ] Archive and unarchive a project
- [ ] Theme filter (charts still on an old theme), once plan 10's theme ids are on every row
- [ ] Download a project as one archive (the existing backup format, scoped)

### Won't have (this version)

- [ ] Tags or many-to-many collections: one filing system first; revisit if users ask for a chart in two stories
- [ ] Nested projects: flat until a desk's project count makes the rail unworkable
- [ ] Projects as subfolders of `charts/` in local mode: needs recursive scanning and watching, cross-folder id rules and folder-name rules; revisit if local-mode users ask to see projects in their file manager
- [ ] Private projects: the `visibility` field is written now; plan 15 adds the private value
- [ ] Bulk Duplicate: stays a row action
- [ ] Saved searches or smart folders: filters are fast enough to retype; revisit with usage data
- [ ] Sharing, roles and shared projects: plan 15
- [ ] Published state and republish-all: plans 13 and 28, then 15's republish after a theme change
- [ ] Search inside data values: column names are in metadata; values need bodies and an index, which is a separate cost

## Success criteria

| Metric | Target | Measurement |
| --- | --- | --- |
| First chart from a new author | 80% of new authors who reach the library make or open a chart within 2 minutes | Moderated test with 5 first-time users; on the demo, time from first load to first chart save in the opt-in report |
| Time to open a known chart from the library, at 300 charts | Median under 5 seconds | Moderated test with 5 users on a seeded 300-chart library, against today's library as baseline |
| Charts filed into a project after 4 weeks of use | 60% of charts created by a person in that period (examples and agent-written charts excluded) | Count of `projectId` on charts created after release, in the opt-in usage report on the hosted demo |
| Searches that end in an open | 70% of searches lead to opening a chart within 15 seconds | Same opt-in report |
| Cleanup effort | Deleting 20 drafts takes under 30 seconds and 4 presses | Moderated test, counted |
| Restores | Any Trash restores at all in the first month | Same opt-in report; zero means Trash is invisible or unneeded |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
| --- | --- | --- |
| Reporters think of a story's charts as one group and want one place for them | High | Datawrapper's folders and Flourish's projects are used that way; confirm in the 5 moderated sessions |
| One project per chart is enough | Medium | Ask the 5 users for a chart that belonged to two stories; if most have one, plan tags |
| A list beats a grid as the default at scale | Medium | Test both on the 300-chart library; the toggle makes this a Type 2 decision |
| Search over metadata (no data values) finds most charts | Medium | In the sessions, log what each user typed and whether it was in metadata |
| Local mode users accept projects that live in `.openstudio/projects.json` rather than folders | Medium | Ask two local-mode users; subfolders are in Won't have |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| A chart file copied out of a local folder loses its project | M | L | Expected: a project is how this library files the chart, not part of the chart; the library backup keeps it |
| Accounts mode: a member reorganizes or deletes a project others rely on | M | M | Only the creator and admins can rename, archive or delete; moving a chart out is one Undo; deleting keeps the charts |
| Projects become a second dumping ground (one "Misc" project with 400 charts) | M | L | "No project" is a filter value, so charts can stay unfiled without a Misc project; filters still work inside a project |
| Bulk delete removes the wrong charts | L | H | Selection count is always visible, delete goes to Trash, one Undo restores the whole batch |
| Search at 1,000 charts is slow in IndexedDB | L | M | Search reads `ChartMeta` already in memory; description, notes and columns are added to meta at save time, not read from bodies |
| Cmd K conflicts with a browser or OS shortcut | L | L | Use the platform's usual binding, also reachable from a top-bar button |

## Open questions

- [ ] Decided after review: membership is store metadata (not the chart body, not a subfolder), and the MCP `write` tool takes an optional project. Riley may overrule either before the RFC.
- [x] Does the editor's top bar have room for "Project / Title" at 1024px beside the steps, the save state and the panel buttons? Yes: the EditorCrumb board draws the real bar at 1376 and 1024px; the project name truncates first and the title keeps at least 160px.
- [ ] Keep the empty-project sketch? If yes, DESIGN.md's Do not row "an illustration or empty-state artwork" gets a narrow exception (a hairline sketch built from chart thumbnail marks, on empty states only), and the first-run surface should decide whether it uses one too. Riley.
- [ ] Should plan 15's Core experience be rewritten now to say its folders are these projects, or when 15 gets its RFC? Riley.

## Handoff

### For technical planning

**Problem:** A reporter struggles to find and organize charts once their library passes a screen or two, because the library is one list sorted by edit time with a title-only search and one action menu per row.

**Goal:** A library that stays fast to search, group and clean up at 1,000 charts, with projects as the unit a reporter works in, shown in the editor too.

**Scope:** The Must have list above, bounded by Won't have: no tags, no nesting, no sharing, no publish state until 13.

**Success criteria:** The table above; the 5-second open at 300 charts is the one that decides it.

Technical constraints: `ChartMeta` gains `projectId` (written by a move without bumping `updatedAt`, `revision` or `updatedBy`) and the searchable text (description, notes, source, byline, column names) at save time so list and search never read bodies; existing records get it from a one-time backfill. Every store implements projects under the shared contracts (`describeChartStore`, plus a new project-store contract). Library writes stay in the files AGENTS.md names. In local mode projects live in `.openstudio/projects.json`, which an index rebuild must not discard, and a change to it is relayed by the events stream. The saved project format does not change.

Dependencies: plan 13 for Published and Unpublished changes; plan 15 builds sharing on top of projects; the MCP tools (plan 16 phase 3) learn projects in the same delivery.

### For design (ce:design)

Experience qualities: Fast (finding a chart in seconds), Safe (every bulk action undoable, deletions recoverable), Obvious (no instructions; the rail and the selection bar explain themselves). Fast and Safe pull against each other on bulk delete; Safe wins by sending deletes to Trash without a confirmation dialog, and Undo replaces the dialog.

Reference products: Drive's search chips, selection bar and Trash; Figma's project rail and Cmd K; Linear's filter tokens and keyboard flow. Not Datawrapper's dashboard cards.

Key interactions: the first-run starting surface (paste or drop, public data, examples); the rail as the map of places; search with filter tokens; the selection bar replacing the toolbar; Move to project picker and drag to rail; the project shown in the editor top bar; Trash with time left; Cmd K.
