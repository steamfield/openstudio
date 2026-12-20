# Library and projects: mocks

These are the design mocks for [plan 32](../proposal.md). The live copy is the Claude design canvas [Library and projects](https://claude.ai/artifact/UJqNKPt44MzLL8QzMDVhxR). This folder mirrors it so that tools and models without canvas access can read the mocks:

- `renders/` holds one JPG per screen at 1440 × 900 CSS px, rendered at 2× (2880 × 1800). EditorCrumb is 1440 × 520.
- `boards/` holds the HTML of each screen (`<Name>.dc.html`) with the shared `library.css`, the editor's `shell.css` and the OpenStudio design-system bundle, fonts and tokens under `ds/`. Every board opens directly in a browser. The `support.js` there is a stub that stands in for the canvas runtime.
- `source/` holds the generator. `build.py` and `boards2.py` write every board, and `shoot.mjs` renders them. From the repo root, run `python3 plans/archive/32-library-and-projects/mocks/source/build.py`, then `node plans/archive/32-library-and-projects/mocks/source/shoot.mjs plans/archive/32-library-and-projects/mocks/boards plans/archive/32-library-and-projects/mocks/renders`.
- `boards/canvas.json` is the canvas's index: board positions, titles and the two sticky notes.

The rest of this file describes every screen in words: what it is for, how it is laid out, what it says and what each control does. Read it alongside the matching JPG. If a board and this text disagree, the board is right and this file is stale.

## Shared frame

Every library screen is 1440 × 900 and drawn with the OpenStudio design system (`DESIGN.md` at the repo root). That means ink rules and hairlines instead of cards or shadows on panels, square corners (2px radius), Newsreader for serif headings, Schibsted Grotesk for everything else, IBM Plex Mono for counts and data, and a single accent (teal) used for the one primary button on a screen and for drop and focus rules. Selection and hover use a light panel fill, and the selected item's label goes to weight 600. Nothing marks selection with a rule down its left edge.

The top bar is 48px tall with an ink rule along its foot. From left to right it holds the OpenStudio mark and wordmark, then, pushed right, a search field reading "Find a chart or project" with a ⌘K key hint (it opens the quick switcher), then the screen's one primary button, "New chart". On a project page New chart starts the chart inside that project. In accounts mode the signed-in member's name and a caret come last ("Riley H.").

The left rail is 240px wide with an ink rule on its right. It has three parts:

1. Pinned top: "All charts" with its count in mono (612), plus "Created by me" in accounts mode.
2. Projects: a "Projects" label with a "New project" text button on the same line, then each project with its chart count, in alphabetical order, then a muted "Archived projects" row with its count. Past about 15 projects a "Filter projects" box sits above the list and the list scrolls on its own (AccountsMode).
3. Pinned foot: "Examples" and "Trash" with counts, then the storage block. In browser mode that is "Stored in this browser. Last backed up 12 days ago." with "Back up all" and "Import" buttons. In accounts mode it is the server's name and address.

The current place in the rail takes the panel fill and weight 600.

The main area has 32px padding. It shows the place's serif title (28px), an optional line under it, a toolbar, then the charts. The toolbar holds the search field ("Search titles, notes, sources and columns") and the filter menu buttons (Project, Type, Status, Edited, plus "Edited by" in accounts mode). On the right sit the result count ("612 charts", or "4 of 612 charts" when filtered), one "Sort: Last edited" menu, and a List/Grid toggle. An ink rule closes the toolbar. Active filters show as removable tokens on their own row under it, followed by a "Clear filters" text button. Column headings never sort; the Sort menu is the only sort control.

In the list, each row has a checkbox (shown on hover, focus, or once anything is selected), a 72 × 44 thumbnail, the title with the chart type under it, then the project ("No project" muted when there is none), the status badge, "Edited …" and a "…" row menu. The badges follow DESIGN.md: a hollow square for Draft and Waiting for data, a filled square for Published, and a warning-colored filled square with warning text for Unpublished changes. Published and Unpublished changes depend on plan 13 (publishing); until it ships, Status offers only Draft and Waiting for data.

In the grid there are five columns of cards. Each card has the thumbnail, a title clamped to two lines, the type on the left with the badge on the right, and "Edited …" under that.

Undo notices appear as a toast at the bottom left of the main area: a paper box with an ink border holding the sentence, an "Undo" button and a close "×".

## Screens

### Main: All charts

This is the library at scale, 612 charts. The rail lists seven projects (City budget 15, Election 2026 34, Heat and drought 9, Housing costs 12, Texas schools 8, Transit ridership 6, Weekly jobs report 52) and "Archived projects 14". The main area has the title "All charts", the toolbar with nothing active, "612 charts", "Sort: Last edited" and List selected. It shows twelve rows sorted by last edit, from "Enrollment fell fastest in the biggest urban districts" (Line chart, Texas schools, Draft, Edited 12 minutes ago) down to "Bus ridership recovered to 84% of 2019" (Line chart, Transit ridership, Published, Edited 2 weeks ago). One row has "No project" ("Copy of Payrolls added 142,000 jobs in November").

### FirstRun: Library, first run

When All charts holds no chart outside Examples, the library itself is the starting surface. The top bar has no New chart button here, because this whole screen is the new-chart surface. The rail shows only All charts, the Projects label with "New project" and the hint "A project holds the charts for one story.", then Examples, Trash and the storage block.

The main area is titled "Make your first chart", with the line "Start from your own table, search public data, or open an example to see how one is put together." Under it are two blocks side by side:

- On the left, a dashed paste-or-drop area. Its serif heading is "Paste a table or drop a file", then "Copy cells from a spreadsheet and paste them anywhere on this page.", then a monospace textarea showing sample CSV as placeholder. Under the textarea are "Choose a file", format chips (CSV, XLSX, JSON), "Up to 5 MB and 20,000 rows" and a disabled "Create chart".
- On the right, a public-data card topped by a four-color rule. It reads "No data yet?" and "via OpenData", then "Search tables from the Census Bureau, BLS, the Fed and other agencies, and start a chart from one.", then a search field ("School enrollment, rent, rainfall") and "Find public data".

Below the two blocks, the heading "Examples" with "Each opens as a finished chart under Examples, apart from your own charts." leads to four tiles, each with a thumbnail, a name and a one-line description: "A trend over time", "A ranking", "Places on a map" and "A table to search". The page ends with "Charts are saved in this browser as you work. Nothing is sent anywhere until you publish. Moving from another browser? Import a backup."

### Search: Search and filters

This screen shows All charts searched for "enrollment" with three tokens active: "Type: Line chart", "Edited: Past 12 months" and "Include archived". The count reads "4 of 612 charts", the Sort menu has switched to "Sort: Best match", and the Project, Type and Edited buttons look active. The Edited menu is open, listing Any time, Today, Past 7 days, Past 30 days, Past 12 months (checked), Older than 30 days, then a rule and "Choose dates".

The four results highlight the match in accent wash, and a caption names the field that matched when it isn't the title: "Column: enrollment_share", or "Notes: “Enrollment from TEA PEIMS fall snapshot”". The last result is in an archived project, shown as "Archived: Back to school 2025". A line under the list reads "Searching titles, descriptions, notes, sources, bylines, column names and project names."

### SearchNoMatch: Search with no match

This is the Texas schools project page searched for "enrolment" (a misspelling) with "Status: Published" active, giving "0 of 8 charts" and "Sort: Best match". It uses the project header described under Project. In place of results it shows "No charts match “enrolment” in Texas schools", then "Searched titles, notes, sources, bylines and column names, with Status: Published.", then two buttons: "Clear filters" and "Search all charts". A quiet line at the foot of the list, behind three small dots, reads "Reading older charts so search can cover their notes and columns: 212 of 612 done. Titles are already searchable." That line appears only while the one-time search backfill runs.

### Selection: Bulk selection

Four charts are selected on All charts. Selected rows take the panel fill, and the header checkbox shows the mixed state. The toolbar is replaced by a selection bar holding a checked box, "4 selected", secondary buttons "Move to project", "Download" and "Delete", and a "Clear selection" text button. A muted hint on the right says "Shift-click selects a range. ⌘A selects all 612. Archived projects are not offered."

The Move to project picker is open under its button. It has a search field holding "tex", then matching projects with counts ("Texas schools 8", "Austin textbook costs 3", the match highlighted), then a rule, then "New project named “tex”" and "Remove from their projects", then a footer reading "Enter moves · Esc closes". Archived projects never appear in the picker.

### DragToProject: Drag to a project

Two charts are selected and being dragged. In the rail, the project under the pointer, "Housing costs", takes the panel fill and a 2px accent rule along its foot. A drag label with an ink border follows the pointer and reads "Move 2 charts to Housing costs". Dropping moves the charts and shows the same Undo toast as the picker. Archived projects aren't drop targets. Drag is a shortcut; the picker is the keyboard path.

### Project: Project page

This is the Texas schools project in Grid view. The header has three lines:

1. The serif title "Texas schools" with a small ghost "…" button right beside it. The button opens the project menu: Rename project, Edit note, Download project charts, Archive project, Delete project.
2. The note: "Runs Sunday. Enrollment from TEA PEIMS, Dec 4 pull; poverty from SAIPE 2023."
3. A muted line of facts: "Made by you · 3 published, 4 drafts, 1 waiting for data".

The toolbar drops the Project filter because the page is already scoped to one project, and the search placeholder reads "Search in Texas schools". The grid shows the project's eight charts. A toast at the bottom left reads "Moved 2 charts to Texas schools." with Undo. There is no second New chart button: the top bar's New chart carries this project.

### ProjectEmpty: Empty project

This is the new, empty project "Transit ridership" (count 0 in the rail). The header holds the title with its "…" button, then "Add a note" (a text button that edits the note in place) followed by the muted hint "such as when it runs or where the data came from", then "Made by you today".

The project menu is open under the "…" button. It lists Rename project, Edit note, Download project charts (disabled, since there is nothing to download), Archive project (hovered), a rule, then Delete project in the danger color.

Under the header rule sits a small hairline sketch: two overlapping chart frames, a line chart and a column chart with one accent bar, plus a dashed empty frame for the next chart. It is drawn with the same marks as the thumbnails. Under the sketch come "No charts in Transit ridership yet", then "New chart starts a chart here. You can also move charts you already have into this project.", then "Move charts here", which opens the picker over All charts. DESIGN.md's Do not table lists illustrations as a review item, so the sketch is an open decision in the proposal.

### RowStates: Bulk result and unusual rows

All charts after a bulk delete that only partly worked. The toast reads "Deleted 10 of 12 charts. 2 are open in another tab: “Payrolls added 142,000 jobs in November” and “Police overtime is the fastest-growing line item”. Close them there and delete again." with Undo, which restores only the ten. The count reads "602 charts, 2 that cannot open".

Two unusual rows stay in the list, each with a dashed empty thumbnail and no status:

- "School enrollment, 2019 draft" with the danger-colored line "This chart’s file is damaged and cannot be opened here. Download it to keep the raw file."
- "Turnout map from the newsroom server" with "Saved by a newer OpenStudio. Update to open it."

Both can still be moved, deleted and downloaded.

### Trash

This screen is titled "Trash", with the line "Deleted charts are kept for 30 days, then removed for good. A restored chart goes back to its project." and an "Empty trash" button at the top right. The toolbar has "Search in Trash", Project and Type filters, "7 charts" and "Sort: Recently deleted". The list's columns are Title, Was in, Deleted and Time left. Rows run from "Deleted today / Removed for good in 30 days" to "Deleted 27 days ago / Removed for good in 3 days", and the last week's time left is in the warning color. The row under the pointer shows its checkbox, a "Restore" button and a "Delete now" text button. Rows in no project say "No project" under Was in.

### Dialogs

All charts sits under a dimmed scrim, with three dialogs drawn side by side for review (only one opens at a time):

- "New project": a Name field holding "Texas schools" with the error "A project named Texas schools already exists." in the danger color, a "Note (optional)" field with the placeholder "When it runs, where the data came from", and the line "The 3 selected charts move into it." Its buttons are "Cancel" and a disabled "Create project".
- "Delete Election 2026?": "It holds 34 charts. What should happen to them?" with two radios. "Keep them, in no project" (selected, "They stay in All charts.") and "Move them to Trash" ("Restorable for 30 days."). Below them, "Only Dana Ruiz, who made this project, or an admin can delete it." Its buttons are "Cancel" and "Delete project" in the danger style.
- "Empty Trash?": "7 charts will be removed for good. This cannot be undone." and "Download them first if you might need them again." Its buttons are "Cancel" and "Remove 7 charts" in the danger style. This is the library's one confirmation for an action Undo can't reverse.

### QuickSwitcher: Quick switcher

⌘K opens a centered panel over the dimmed library, with the query "texas". It lists results in three groups:

- Projects: "Texas schools", 8 charts (highlighted, the Enter target).
- Charts: "Texas STAAR accountability performance" (Table · Texas schools · Edited yesterday), "Texas spending per student against the U.S. average" (Line chart · Back to school 2025 (archived) · Edited 4 months ago), and "Where the bond measures passed, county by county" (Map · Election 2026 · Source matches: “Texas Secretary of State”). Each has its thumbnail.
- Actions: "New chart in Texas schools" and "New chart".

The footer reads "Arrow keys move · Enter opens · ⌘ Enter opens in a new tab · Esc closes". The quick switcher searches everything, archived projects included.

### AccountsMode: Accounts mode

The library on a self-hosted server, signed in as Riley H. The rail has "All charts 2,418" and "Created by me 148" (current). Below them, a "Filter projects" box sits over 38 alphabetical projects that scroll between the pinned top and foot. Examples and Trash stay pinned, and the foot reads "Newsroom server" and "charts.example-news.org".

The page is titled "Created by me", with "Charts you started, in any project. Projects are shared with everyone on this server." Its toolbar adds an "Edited by" filter, and the count reads "148 of 2,418 charts". The Last edited column names the person: "Dana Ruiz, 1 hour ago", "You, 2 days ago".

A project menu is open for "Election 2026", which another member made. Its header reads "Election 2026 / Made by Dana Ruiz · 96 charts". It offers Open project and Download project charts, with Rename, Archive and Delete disabled. A footnote explains: "Only Dana Ruiz or an admin can rename, archive or delete it. Anyone can move charts in or out."

### EditorCrumb: Editor top bar with the project

This board draws the editor's real top bar at two widths, 1376px and 1024px, on a panel background. The title reads "Editor top bar with the project", and the explanation says "The project name links back to the project page and truncates first; the title keeps at least 160px." From left to right the bar holds:

- the OpenStudio mark;
- the project name in muted text ("Back to school 2025: enrollment and staffing"), which links to the project page;
- a "/" separator;
- the chart title in weight 600 with a caret (the document menu);
- the filled "Saved" badge;
- the Data, Visualize and Publish steps, with Visualize underlined in accent;
- the ghost buttons Assistant, Inspector and Arrange panels.

At 1024px the project name truncates to "Back to sch…" before the title, which truncates to "Enrollment fell fastest in…". A fixed gap always separates the save badge from the steps.

## Decisions these boards settle, and ones still open

These are settled by the boards and recorded in the proposal. Projects are listed alphabetically and never reorder. There is one Sort menu. New chart lives only in the top bar and carries the open project. Undo is a toast. A move needs no autosave lock but a delete does. Empty trash is the only confirmation. The rail scales with a filter box and a scrolling list.

These are still open (see the proposal's Open questions). Keep the empty-project sketch, which would need a DESIGN.md exception? Should plan 15 be rewritten to say its folders are these projects?
