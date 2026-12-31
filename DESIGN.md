# OpenStudio design rules

This file is the tiebreaker for interface decisions. Every spec, review and coding agent checks interface work against it. Changing a rule means editing this file first.

It covers the editor's chrome, and the public site in `apps/site` (see Site for where the two differ). It does not cover chart themes, which style the published chart and belong to the theme system.

## Where the design lives

| Asset | Location | Holds |
| --- | --- | --- |
| Design system | https://claude.ai/artifact/JALGhkALph8ja4FSh4xVHr | Tokens, type specimen, every component in its states, the `os-` component stylesheet (`components/bundle.css`), the fonts |
| Editor shell mocks | https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z | The Visualize step shell at 1440px, and the field, palette and color pickers open in the inspector |
| Tokens in the app | `src/styles/tokens.css` | The same tokens as CSS custom properties, light and dark |
| Theme in the app | `src/styles/app.css` | The tokens mapped into the Tailwind v4 theme, the type utilities, the shared `@utility` recipes, the layer order and the chart boundary |
| Components in the app | `src/ui/` | The primitives on React Aria Components, shown in every state at `#/specimen` |
| Fonts in the app | `packages/fonts/files/` | Schibsted Grotesk, Newsreader, IBM Plex Mono |

The design system artifact is the source. When a token changes there, `src/styles/tokens.css` changes in the same piece of work.

## The six rules

The chrome is set the way a newspaper's graphics desk sets a page: ink rules and hairlines carry the structure, a serif sets the headlines, corners are square.

1. The chart is the only colored object apart from syntax highlighting in code. Chrome is `canvas`, `panel`, `ink` and rules. `accent` is the single chrome color and marks four things: keyboard focus, the one primary button, the current tab or selected option, and selection handles drawn over the chart. `accent-wash` also flashes behind an inspector field for a moment after the assistant changes it. The four brand colors (`brand-bar`, `brand-point`, `brand-arc`, `brand-area`) may appear outside the chart only as data ink: the marks of a chart-type or sample thumbnail, a dataset's coverage bar, and the four-color strip on the public-data card. They never color text, borders, buttons or backgrounds. Known code languages use the syntax tokens below for reading code, never for controls or decoration.
2. Structure comes from rules, never from boxes. Panels dock to the window edge and meet at a 1px rule. Use `line-strong` where a region begins (under the top bar, under a tab row, under a table header, beside the inspector) and `line` between items inside a region. No cards, no panel shadows, no tinted section backgrounds. One exception. A secondary entry point that leaves the current task (the public-data card on `#/new`) may sit in one `line` frame on `canvas`, with no shadow and no radius beyond `radius-xs`. A list whose selection opens a detail beside it (the public-data results) marks the selected row with a `panel` fill and a caret at its end pointing to the detail, never with a leading rule; the detail stays on `canvas` behind a `line-strong` rule.
3. Headlines are serif and everything else is sans. Newsreader sets page titles, dialog titles and the dropzone heading. The inspector, menus and controls are Schibsted Grotesk. Numbers in the data grid, number inputs, format strings and code are IBM Plex Mono.
4. The chrome font is never the chart font. Charts render in their theme's font (Inter in the default theme), so an author can tell tool text from chart text at a glance.
5. Controls are dense and square. Every control is `control-h` (28px) tall with `body` text and `radius-xs` corners. On touch screens the same controls are `control-h-touch` (44px). The smallest text anywhere is `caption` (11px).
6. OpenStudio's own interface may move. Fades, slides, transforms and springs on panels, menus, chat, inspector sections and other chrome are fine wherever they help someone follow a change, and every one of them is off under `prefers-reduced-motion`. The chart is the exception: OpenStudio never animates the chart or its parts (no overlays, crossfades or CSS on what OpenChart renders). Chart transitions belong to OpenChart and the spec's `animation` settings, and a gap there is engine work (plans 21 and 23).

## Tokens

All values live in `src/styles/tokens.css`. Component styles read tokens and never contain a hex value or a pixel font size. If a layout needs a value no token covers, use the nearest token, and add a token only when the need recurs.

### Styling

`src/styles/app.css` maps the tokens into the Tailwind theme, so the only utilities that exist are token-backed ones (`bg-canvas`, `text-ink`, `type-body`, `h-control`, `rounded-xs`). Style in this order of preference: Tailwind utilities in the component; a rule in `@layer components` in `src/styles/app.css` only where a utility cannot express it; a `style` prop only for a value computed at runtime, such as a swatch's color.

Tailwind's preflight is the reset, so do not repeat it: no `m-0` on headings and paragraphs, no `list-none p-0` on lists, no `border-0 p-0` on fieldsets. A value the theme lacks becomes a token in `tokens.css` mapped in `@theme inline`, not an arbitrary value such as `max-w-[44ch]`.

A class string that three or more files need becomes a shared `@utility` in `src/styles/app.css`, built from tokens and usable with any variant (`data-focus-visible:focus-ring`). These are the only shared class recipes; `src/ui/classes.ts` only joins conditional class names. The recipes are:

| Utility | Use |
| --- | --- |
| `focus-ring` | The 2px `accent` focus outline offset by 2px, as `data-focus-visible:focus-ring` or `focus-visible:focus-ring` |
| `focus-ring-inset` | The same outline drawn 2px inside the edge, where a frame or region would clip it: segments, section heads |
| `overlay-frame` | The edge, fill, corner, `shadow-overlay` and `overlay-motion` of a menu, listbox, popover, hover card or dialog |
| `overlay-motion` | Fade and settle 3px on entry and exit at `duration-fast`. Tooltips use the same motion. Backdrops only fade. Skip both under reduced motion |
| `option-row` | A menu or listbox row with its focused `panel` fill; never a leading rule |
| `transition-chrome` | The `duration-fast` ease-out transition on color, fill and edge, off under reduced motion |
| `grid-cols-desk` | The desk beside the docked inspector |
| `fade-in` | The 200ms opacity entrance of a new chat entry or status, off under reduced motion |
| `loading-transition` | Reserve the layout immediately. Delay the entrance by `duration-fast` so fast reads skip it. Fade a visible placeholder out over 150ms. Skip both transitions with reduced motion |
| `placeholder-pulse` | A slow opacity pulse for known content placeholders, off under reduced motion |
| `pulse-dot` | One dot of the three-dot working indicator, off under reduced motion |
| `change-flash` | The held and faded `accent-wash` fill on a field the assistant just changed, off under reduced motion |

### Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `canvas` | `#ffffff` | `#0e0f10` | Docked panels, the top bar, controls, menus, the chart's sheet of paper |
| `panel` | `#f6f6f4` | `#17181a` | The desk behind the paper, hover fills, the selected option's fill, disabled inputs |
| `ink` | `#101010` | `#f2f2ee` | Primary text; the fill of a checked checkbox, an on switch and the selected segment |
| `ink-2` | `#3d3d3a` | `#cfcfc8` | Field labels, body copy in notices, unselected options |
| `muted` | `#6b6b66` | `#a3a39c` | Help text, placeholders, units, unselected tabs. The faintest color text may take |
| `line` | `#e3e3de` | `#2b2c2e` | Hairlines between items. Never the only edge of a control |
| `line-control` | `#8c8c86` | `#73736d` | The 1px edge of inputs, selects, checkboxes, switches, slider tracks and dropzones |
| `line-strong` | `#101010` | `#f2f2ee` | Ink rules where a region begins; the edge of buttons, popovers and dialogs |
| `accent` | `#07798d` | `#22d3ee` | Focus, the primary button, the current tab, the selected option, on-canvas handles |
| `accent-ink` | `#ffffff` | `#0e0f10` | Text and icons on an accent fill |
| `accent-wash` | `#e1eff1` | `#112e34` | A selected range of grid cells; selected text; the brief flash on a field the assistant just changed |
| `danger` | `#b42318` | `#ff9a8f` | Error text and the edge of an invalid input, always beside a word or icon |
| `warning` | `#8a5a00` | `#f0bf5f` | Warning text and the unpublished-changes badge, always beside a word |

Syntax colors (code only):

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `syntax-keyword` | `#655080` | `#b9a5d1` | Keywords, markup tag names and language directives, in muted plum |
| `syntax-string` | `#386444` | `#9cbea3` | Strings and regular expressions, in forest green |
| `syntax-literal` | `#3f5982` | `#a0b6d9` | Numbers and literals, in slate blue |
| `muted` | `#6b6b66` | `#a3a39c` | Code comments |

Syntax changes color only, keeping `type-code` weight and style. Identifiers, columns,
attributes, function names, built-ins, CSS selectors and punctuation outside markup tags stay `ink`. Untagged or unknown languages stay plain; code
never guesses a language. These colors are separate from focus, primary actions and notices.

Show selection in ink before accent. A checked checkbox, an on switch and the selected segment are filled with `ink`. A selected option in a list takes a `panel` fill, weight 600 (`type-body-strong`) and a check, never a leading rule. The current tab takes a 2px `accent` rule over the ink rule it sits on. The active grid cell has a 2px `accent` edge.

Two colors are derived from `ink` rather than set: `swatch-edge` (ink at 28%, the edge of a color swatch, so it shows on light and dark chart colors) and `scrim` (ink at 40%, laid over the page behind a modal dialog).

There is no success color. "Published" and "Saved" are `ink` with a check or a filled marker.

The four `brand-*` tokens belong to the OpenStudio mark (the OpenChart mark's colors, on the front page of a stack; see `brand/README.md`) and appear nowhere else. Chart palettes appear only inside the color swatch, color picker and palette picker, and on the chart.

Dark chrome is the same tokens with their dark values, switched by `data-theme="dark"` on the root element. It does not follow the system setting until dark chrome ships, so no author sees half-themed panels. Text on an accent fill is always `accent-ink`, never a literal white.

### Type

| Token | Style | Use |
| --- | --- | --- |
| `type-headline` | Newsreader 500, 28/34 | Page title, one per page. Never inside the inspector |
| `type-headline-small` | Newsreader 500, 20/26 | Dialog title, dropzone heading, empty state |
| `type-heading` | Sans 600, 16/22 | Panel title, step name |
| `type-body-large` | Sans 400, 14/20 | Dialog and empty-state copy |
| `type-body` | Sans 400, 13/18 | Controls, menu items, notices. The base size |
| `type-body-strong` | Sans 600, 13/18 | Notice titles, table headers, the chart's name |
| `type-label` | Sans 400, 12/16 | Field labels |
| `type-label-strong` | Sans 600, 12/16 | Inspector section titles |
| `type-caption` | Sans 500, 11/14 | Help text, badges, hints. The smallest text allowed |
| `type-data` | Mono 400, 12/16 | Grid numbers, number inputs, format strings, shortcuts |
| `type-code` | Mono 400, 12/18 | JSON and embed code |

Use weights 400, 500 and 600 in the sans. 700 is only for the name "OpenStudio" beside the mark, with `tracking-brand`. Headlines take `tracking-headline`.

Set numbers that line up in columns in `type-data`. Do not turn on tabular figures in Schibsted Grotesk: its tabular set gives commas and periods a full figure width.

### Space, radius, shadow, size

| Token | Value | Use |
| --- | --- | --- |
| `space-1` | 4px | Between an icon and its label; between a field and its help text |
| `space-2` | 8px | Between field rows; control padding |
| `space-3` | 12px | Inspector section padding |
| `space-4` | 16px | Panel, dialog and bar padding; between tabs |
| `space-6` | 24px | Between groups in a dialog; the desk's margin around the paper |
| `space-8` | 32px | Page margins on the library and the Publish step |
| `radius-none` | 0 | Panels, the paper, code blocks, grid cells, tooltips |
| `radius-xs` | 2px | Every control, menu, popover and dialog. Nothing is rounder except a radio button |
| `shadow-overlay` | one value | Menus, popovers and dialogs only |
| `control-h` | 28px | Every control with a pointer |
| `control-h-touch` | 44px | The same controls on touch screens |
| `icon` | 16px | Every icon |
| `topbar-h` | 48px | The top bar |
| `inspector-w` | 320px | The docked inspector |
| `desk-w` | 1024px | The editor's minimum window width |
| `map-h` | 500px | A map chart's height |
| `measure` | 44ch | The line length of prose on the desk, such as the empty-state copy |
| `focus-ring` | 2px | The focus outline's width and offset |

## Layout

The window is a top bar on a `line-strong` rule over the desk and up to two docked panels, the inspector and the assistant, each behind a `line-strong` rule. The desk is `panel`. The chart sits on it as a sheet of `canvas` with a `line` hairline, because that surface is a preview of a page.

The editor is built for laptop screens and wider. Below 1024px, the editor scrolls sideways inside the workspace. New chart and Public data stack their panels and explain the editor width before the author starts.

The top bar holds the mark and name, the chart's title as a document menu, the save state, the three steps, the Assistant and Inspector buttons, and the Arrange panels menu. Each screen has one primary button. In the editor that is "Proceed" at the foot of the inspector; exporting and publishing live in the Publish step.

Each panel docks to the left or right edge, as the author chooses in the Arrange panels menu; when both share an edge the assistant is outermost. The inspector can be hidden. Both panels show while the desk keeps at least 560px; below that the open assistant takes the inspector's place. A panel's width is the author's, set with a splitter on its desk-facing edge, and the browser keeps the panel preferences. In Visualize the tab row stays in reach while the settings scroll. Layout holds chart appearance, including theme and motion.

The section rule with ticks (`.os-rule-axis`) may open a page-level section such as the library's list. Use it at most once per page and never in the inspector.

## Components

Components live in `src/ui/`, one per file, styled with Tailwind utilities backed by the tokens. They are built on one headless library so keyboard and touch behavior is never hand-rolled. A control that replaces a native one keeps the same accessible name.

If a spec needs a component the system lacks, add it to the design system artifact and to this file first. Nothing ad hoc ships.

Every component shows default, hover, focus and disabled states, and inputs also show an error state.

| State | Rule |
| --- | --- |
| Focus | A 2px `accent` outline offset by 2px, on every focusable element |
| Hover | A `panel` fill on buttons, options and section heads; a `line-strong` edge on inputs |
| Disabled | `muted` text on `panel` with a `line` edge |
| Error | A `danger` edge and a reason in words under the control |

| Component | Rule |
| --- | --- |
| Button | Secondary is `canvas` with a `line-strong` edge. Primary is an `accent` fill with `accent-ink` text, one per screen. While assistant setup is visible, its primary action leads and every other candidate is secondary. Ghost has no edge until hovered; wrapping ghost buttons align multiline text left and use control height as a minimum. A selected toggle button has a `panel` fill, a `line-strong` edge and `ink` text. Icon buttons are square and carry an `aria-label`. A current change row carries `aria-current="true"` and uses `type-body-strong` in `ink`. External links may open a new tab with `noopener noreferrer` |
| ToolButtons | A single group of toggle buttons with zero or one pressed; uses the segmented control frame and selected fill |
| Segmented control | One `line-strong` frame; the selected segment is filled with `ink` |
| Tabs | Text on an ink rule; the current tab has a 2px `accent` rule; unselected tabs are `muted` |
| Select and combobox | A `line-control` edge and a caret. The chosen option takes a `panel` fill, weight 600 and a check at its end. The field picker shows a type icon per column and a search input when open |
| MultiSelect | One trigger with a `line-control` edge and a caret shows the selection ("Apple, Microsoft and 3 more"); a checked list opens in a popover. The field's help sits under the control in `type-caption` |
| Text input, textarea | A `line-control` edge. Format strings use `type-data`. Password fields mask keys and use the same focus, disabled and error states. The assistant uses one canvas-filled framed box at the foot: a borderless request field with focus on the box, then a compact model trigger and tooltip-labelled What is sent, Suggest charts and Send icon actions. Send takes accent when enabled. What is sent has an ink fill while sharing rows and names the sharing status in its tooltip. Row sharing and the exact preview live in What is sent; the header shows reported conversation tokens and cost in muted caption text. Its provider popover gives the exact breakdown. A running reply shows the current action, round and elapsed time. Escape in the request field stops work and keeps the draft. Suggested charts are thumbnail-and-text rows above the box |
| Number input | Right-aligned mono digits with the unit in `muted` inside the frame |
| Checkbox, radio, switch | Filled with `ink` when on. The switch is square |
| Meter | An 8px bar with a `line-control` edge on `canvas` and an `ink` fill for a share of a known whole (disk used, a weekly limit). Always beside the numbers it shows; never the only place they appear. |
| Slider | A 2px rule with a square `ink` thumb, paired with a number input |
| Color swatch, color picker, palette picker | The only chrome that shows chart colors. The picker's gradient is the only gradient in the product |
| Inspector section | A disclosure on a `line` hairline with a 32px head and a caret that rotates. A canvas selection fills the head with panel, draws a 1px accent inset below it, hides the meta and shows a clear button; a new part opens and reveals the section |
| Field row | Label in a 96px column on the left, control on the right; stacked for long controls. Help text sits under the control in `type-caption` |
| Popover, menu | `canvas` with a `line-strong` edge and `shadow-overlay`. Use `OverlayPopover` for anchored surfaces. The active item has a `panel` fill. An account menu has a read-only header (name, email, role) and a stable width. Optional assistant usage loads below the actions so they stay in place |
| Dialog | A popover frame with a `type-headline-small` title and its buttons on a `line` rule at the foot. Control `Dialog` with `isOpen` or wrap a conditional form in `DialogPresence` so it can finish fading out before unmounting |
| Inline notice | A note set between two hairlines, `line-strong` above and `line` below, never a colored box and never a side stripe. Warning and danger color only the title and its icon |
| Tooltip | `ink` fill, `canvas` text, square |
| Hover card | A popover frame of read-only detail about its trigger, on hover and keyboard focus after a short delay. No controls, and never the only place a warning appears (the Data grid header's summary and first values) |
| Dropzone | A dashed `line-control` edge with a serif heading; an `accent` edge and `accent-wash` fill while a file is over it |
| Code block | A `line` frame with a `panel` title bar and a text "Copy" button, replaced by an external action link when supplied; known languages are highlighted with the syntax tokens |
| Working indicator | Three square dots that pulse in turn and what is happening, in `muted`, as a live status. Use it for any wait whose result has no known shape: a search, a lazy panel, fonts. The chat’s working reply uses it. Inside an existing live region, use `live={false}` to avoid duplicate announcements |
| Loading | One Working status, alone or with a text, list, table, settings or tile placeholder. Use LoadingPlaceholder separately when the status belongs in a persistent heading. Pair the wait with `useLoadingTransition` so a painted placeholder finishes its exit. Keep navigation and dismissal available, and keep existing content in view during a refresh |
| StudioActivity | On startup, center the logo and status in the workspace body. Keep the same mark through the first list or visualization draw. Inside the editor frame, use the smaller mark on the paper. The four cells drop into a row and keep bouncing independently. When ready, each springs home from its next landing. Fade the four shapes out over 150ms. Keep the page corner in the navbar only. Reduced motion shows the four shapes at rest immediately |
| Skeleton | `panel`-filled square blocks in the shape of the content being loaded, pulsing slowly, hidden from assistive technology. Use it only where the layout of the result is known (search results); it sits beside a Working indicator that announces the wait. No gradient or shimmer |
| Status badge | A 7px square marker and a word |
| Chart-type tile | A `line` edge, a thumbnail and a name; the selected tile has an `accent` edge. The thumbnail's marks take their family's brand color (bars and lines `brand-bar`, dots `brand-point`, rings `brand-arc`, areas and maps `brand-area`), a second series the paired hue (bar with area, point with arc), and stems, rules and tables stay in the tile's text color. A dimmed tile's thumbnail is gray. The library's sample tiles color their drawings by topic instead |
| Tile grid | One grid per group; arrow keys move within a group and Tab moves between groups. A dimmed tile keeps focus and its reason; the selected tile has an `accent` edge |
| Data grid | Cell hairlines in `line`, a `line-strong` rule under the header, numbers in mono and right-aligned. The editable grid and the read-only `DataTable` share one frame and cell classes; each is as tall as its rows up to the room its parent gives it, and scrolls its rows under a sticky header |
| Data grid error | A rejected value keeps the editor open with a `danger` edge and a caption anchored under the cell, overlaying the next row without changing row height |
| Palette picker | Select whose trigger and options show a strip of up to 7 swatches and the palette name (Pickers board); the chosen option takes the select's fill, weight and check |
| Scale histogram | A map's values as `line-control` bars on a `line-strong` baseline, 48px tall, under a "Values" label. Each class break is a 1px `ink` line and a diverging midpoint a dashed one, their values under them in `type-data` (on a second row when two would touch); with no breaks the ends show the minimum and maximum. Sentences that read it (the span, places per step, the split at the midpoint) follow in `type-caption` `muted`. A group named "Values"; each marker is an image named "Break at 3" or "Midpoint at 4". With no values it draws no plot, only its sentence (MapColor board) |
| Color field swatches | Theme colors as a “Palette colors” group of pressed-state swatch buttons below the hue slider |
| Reorder list | Rows are hairline-separated `option-row`s with a drag handle icon `dots-six-vertical`; the selected row takes a `panel` fill at weight 600; the dragged row takes the `panel` fill; the drop target is a 2px `accent` rule |
| Splitter | A `separator` on a panel's desk-facing edge: the panel's 1px `line-strong` rule with an 8px hit area and a `col-resize` cursor, `focus-ring-inset` on focus. Arrow keys step 16px (64px with Shift), Home and End go to the limits, a double-click restores the default width |
| Resize handle | On the paper's edges, outside what OpenChart renders: a right edge (`separator` named "Chart width", `ew-resize`), a bottom edge ("Chart height", `ns-resize`) and the bottom-right corner (`nwse-resize`, both at once). Each has an 8px hit area centred on the edge. At rest only the corner shows, as an 8px square grip on `canvas` with a `line-control` edge. Hover draws a 1px `accent` line along the edge (both edges for the corner); keyboard focus draws it 2px wide; a drag keeps the lines and fills the grip with `accent`, and shows the live size under the paper in `type-data` ("896 × 580"). Arrow keys step 16px (64px with Shift), Home and End go to the limits, Enter or a double-click resets the width to Tablet and the height to Auto. While dragging, Shift snaps to 10px and Esc puts the size back. A table has only the right edge (CanvasSize board) |
| Zoom control | Floats at the desk's bottom-right, `space-4` from its edges, over the scrolling desk: one `line-strong` frame on `canvas` holding a Zoom out button (`minus`), the percentage in `type-data` as a menu trigger, and a Zoom in button (`plus`). The menu offers Fit width, then 50%, 100% and 200%. Zoom runs from 25% to 200% on the steps 25, 33, 50, 67, 75, 100, 125, 150 and 200, scales only the drawing on the desk (never the export or the handles), and is not saved with the chart. Cmd or Ctrl with 0 (100%), = and minus work only while focus or the pointer is in the desk |
| Model picker | A select whose popover holds a search field, an All or Free segmented control with a count, and a sectioned list: the provider's suggested models (including tested ones) first, then vendor sections, with single-model vendors under Other. Each row shows the model's name in `ink` and its context and price in `muted` `type-data` at the end. While a search is typed the list is flat and each row keeps its vendor. Rows show focus and selection with a panel fill and ink text, without a leading border  |
| Setup stepper | A 16px marker column beside one aligned content column. Pending numbers use `line` and `muted`; the current number uses `line-strong` and `ink`; finished steps use a filled `check-circle` in `ink`. A finished step is one title row with status and its action. Once connected, a single status line on a `line` hairline replaces the steps; connections are managed in the header popover |
| Chat turn | The author's request sits right-aligned in a `panel` fill with `radius-xs`, at most 85% of the log's width. The reply is plain `ink` text on `canvas`, with no caption, followed by its changes. A working reply ends in three square dots that pulse in turn and what it is doing (Thinking, Checking the data, Working on the chart, Retrying) in `muted`. Entries added during the session fade in; restored ones appear at once |
| Reply text | Markdown uses body type, strong body headings, mono code and a `line` frame for fenced code, highlighted with the syntax tokens when its language is known; complete inline hex colors have a `size-3` swatch on a `line` edge. Change rows wrap left-aligned |
| Chat error | An inline notice under whatever the reply wrote: the `danger` title in plain words, a `muted` line on what was kept, a Details disclosure holding the exact message, and its retry buttons |
| Disclosure | A text button with a caret that shows or hides detail below it. Use it in place of a native `<details>` |
| Grid list | Single-selection rows that each hold a row action: hairline-separated `option-row`s, the selected row with a `panel` fill at weight 600, and a square ghost More button (`overflow` icon, `aria-label` "More for <row name>") at the row's end, reached with the Right arrow, that opens a `Menu`. Use it in place of a listbox when a row needs its own button |

A label that does not fit a 28px control truncates with an ellipsis and shows the full text on hover. The fix is a shorter label.

## Icons

Icons are Phosphor, regular weight, at `icon` (16px), inlined as SVG so they take the text color. Use one only where it separates two things that would otherwise be confused: the column type in the field picker and grid header (`text-t`, `hash`, `calendar-blank`), undo and redo, close, the select caret, the overflow menu, and the warning mark on a notice. The assistant composer row uses `paper-plane-tilt` for Send, `chart-bar` for Suggest charts, `rows` for What is sent and `stop` for Stop; its panel header uses `sliders-horizontal` for Provider, key and cost. These actions have an accessible name and matching tooltip. The filled `check-circle` marks a finished setup step and the ready state. The zoom control uses `minus` for Zoom out and `plus` for Zoom in. The library view switch uses `rows` for List and `squares-four` for Grid. Everything else is a text label.

## The mark

OpenStudio has no mark of its own yet. The top bar shows the OpenChart small mark followed by "OpenStudio" in Schibsted Grotesk Bold. Use the small mark below 32px and the full mark at 32px and above, with the dark files on dark grounds. Do not recolor a shape, reorder the cells, rotate the mark or add effects.

## Writing

Labels name things: "Title", "Description", "Notes", "Source", "Byline", "Alt text". Where a concept overlaps with Datawrapper, use Datawrapper's word (Chart type, Refine, Annotate, Layout), because people switching already know it.

Buttons are verbs that say what happens: "Publish", "Export", "Add column", "Delete chart". Never "OK", "Yes" or "Submit".

Write in sentence case with no exclamation marks and no emoji. Messages say what happened and then what to do: "3 rows have no value. They are left out of the chart."

A panel's heading is the name of what is in it. Set a chart's source the way a paper does, in `type-caption` and beginning "Source:".

## Site

The marketing and docs site in `apps/site` follows the six rules and the Do not list, with these differences. Its tokens are the editor's colors under Tailwind's `--color-` names, and `apps/site/src/styles/tokens.test.ts` fails when they drift from `src/styles/tokens.css`.

| Topic | On the site |
| --- | --- |
| Type | Reading sizes, not control sizes: the hero headline 68px on 70px Newsreader (44px on phones), a section h2 40px on 44px, a lede 18px on 28px, body 16px on 26px. The 11px floor still holds |
| Primary button | Ink-filled (`.btn-primary`), as on the OpenChart site, and one per screen: the hero's "Open the editor". The header's "Open the editor" is the outlined secondary. Buttons are 44px tall, 32px for the header's small one. The header's search and theme buttons are 32px tall, and 44px on a coarse pointer. Focus is still the accent outline |
| Theme | Follows `prefers-color-scheme`, with a toggle that remembers the choice. The editor stays light until its dark mode ships |
| Axis rule | Opens every landing section, once per section (the editor allows it once per page) |
| Motion | Only the `@steamfield/ui/reveal` roles (`lift-xs` to `lift-xl`, `wipe`, `quiet`, `scale-in-media`, `blur-in-soft`, `slide-in-chip`, and staggered `data-motion-part` rows), plus the landing demos' scripted pointer (each press sends a ring out from its tip, an `accent` hairline over a faint wash that spreads and fades) and the themes carousel, whose frames grow and shrink around static renders every 3 seconds behind a Pause button, with no crossfade. An entrance or a carousel moves the frame around a chart, never its marks. Nothing starts hidden without JavaScript or under reduced motion |
| Landing demos | A demo plays once by itself when half of it is in view and its section has finished entering; on a stacked layout, half its chart. On touch a press draws a ring where the arrow would click, and the reader’s first tap in the demo stops it. On a stacked layout, the control and a caption naming the control in use sit in a bar under the chart, pinned to the viewport bottom while the chart crosses it. The hero pins a compact live drawing of its chart over its fields while a reader works in them; it overlays the fields, reserves no room, takes no presses and shrinks with the phone keyboard. Refine and annotate do the same |
| Docs walkthroughs | Never autoplay: the reader presses Play, and Play is the only filled button in the frame. A page with one walkthrough makes its Play the page's primary button; on a page with more, every Play after the first is secondary. Pause, Replay, Back and Next are secondary, and after a chart failure the failure note takes Play's place. The frame is a hairline with square corners, like the agents demo, with the chart left of the editor-look panel (the chart first when stacked) and the step list under the frame at every width. Pointer motion uses the landing's timing (`DEFAULT_TIMING`) and press ring, plus a 600ms hold between chapters; hydration shows the live end state, seeks show live chapter results, and reduced motion keeps the live chart with no pointer. The current step is ink at weight 600, done steps secondary ink, upcoming steps muted |
| Selection | The docs sidebar marks the current page with ink at weight 600 and the outline's current heading with ink at weight 500. The search dialog's active result takes a `panel` fill and an ink title at weight 600. Never a leading accent rule. Selected text, and the desk demo's field while its script selects it, take `accent-wash` |
| Links | Prose links and text links may be `accent`, underlined on hover. Any other link may turn `accent` on hover, such as the docs pager's next and previous links |
| Docs menu | On phones the docs navigation is a native `<details>`, so it opens without JavaScript. It is the only `<details>` on the site |

The site's type scale is in `@theme` in `apps/site/src/styles/global.css`, named by role. None of these tokens carries a line height, so each takes its element's leading; `leading-body` (1.6) is the page's own. Tailwind's `text-xs`, `text-sm`, `text-base`, `text-lg`, `text-xl` and larger cover the other sizes, and bring their own line height.

| Token | Size | Use |
| --- | --- | --- |
| `text-label` | 12px | A demo's field label |
| `text-caption` | 13px | Figure captions and source lines, notes, metadata, errors, small buttons, the docs outline |
| `text-code` | 13.5px | Commands, code blocks and file names |
| `text-ui` | 15px | Buttons, tabs, link lists, and one-line supporting text such as a figure's deck |
| `text-lead` | 17px | The wordmark, the feature section's lede, a post's h3 |
| `text-reading` | 19px | A post's body on phones, a docs h3 |
| `text-standfirst` | 23px | A post's standfirst from 640px |
| `text-entry` | 26px | A post's title in the blog list on phones |
| `text-heading` | 28px | A docs h2, a figure's headline from 640px |
| `text-page-title` | 34px | A docs page's title on phones |
| `text-section` | 40px | A landing section's h2 from 640px; the closing band's heading and the 404 title on phones |
| `text-headline` | 44px | The hero h1 on phones, a docs page's title from 640px |
| `text-title` | 56px | The closing band's heading and the 404 title from 640px |
| `text-display` | 68px | The hero h1 from 1024px |

The site's shared recipes are `@utility` rules in the same file, for markup and for `@apply` in component stylesheets: `focus-ring` (the 2px `accent` outline offset by 2px, which the base `:focus-visible` rule applies to every control), `transition-chrome` (color, fill and edge at 150ms ease-out, off under reduced motion, for every hover transition) and `page-container` (the 90rem column with the header's side margins).

## Do not

Reviewers check a diff against this list. Items marked `design-rules` are checked by `bun run test -- design-rules` (`apps/web/src/styles/design-rules.test.ts`), which scans every `.ts`, `.tsx` and `.css` file in `apps/web/src` and `packages/core/{src,samples,test}` outside `*.test.ts` and `*.test.tsx` files and the `test/fixtures` folders, and names each allowed exception with its reason. The rest are review items.

| Do not | Check |
| --- | --- |
| Hard-code a hex value outside the tokens | `design-rules`. Chart colors in `patterns.ts`, the color field and its specimen are allowed |
| Hard-code a pixel font size outside the tokens | `design-rules` |
| Use a Tailwind arbitrary color or font size (`bg-[#…]`, `text-[13px]`), or an opacity modifier on a color (`bg-ink/40`) | `design-rules`. Add a token instead |
| Read a token or `calc` in an arbitrary class value (`grid-cols-[…var(--…)]`) | `design-rules`. Use the theme's utility, `--spacing()` or a shared `@utility` |
| Set a `style` prop for anything but a runtime value | `design-rules`. Only the swatch's color, the paper's width, the meter's fill, the author-set panel widths and the editor grid's columns, and the scale histogram's bar heights and marker positions |
| Use a native `<select>`, `<details>`, color, range or file input | `design-rules`. Dropzone's hidden file input behind its button is allowed |
| Use an arrow or other unicode character as an icon, or add an arrow to a label | `design-rules` |
| Write an uppercase or letter-spaced label | `design-rules` for uppercase; review for letter spacing |
| Animate the chart from OpenStudio (an overlay, a crossfade, or CSS on what OpenChart renders) | Review. Chart motion belongs to OpenChart |
| Blur a backdrop | `design-rules` |
| Animate chrome without turning it off under reduced motion | Review |
| Set chrome in the chart font | `design-rules`. `font-chart` appears only on the element OpenChart renders into |
| Give a panel a shadow, a tint, a rounded corner or a floating card | Review. A shadow appears only as the `shadow-overlay` utility, through `overlay-frame` |
| Use `accent` for decoration, for a second button on a screen, or for a status | Review |
| Put a gradient anywhere except inside the color picker | Review |
| Set text under 11px, or in a color fainter than `muted` | Review |
| Write a kicker above a heading, a numbered label for something that is not a step, or a heading that coaches ("Make the message clear") | Review |
| Add an onboarding tour, an illustration or empty-state artwork | Review |
| Let a demo control change a chart the reader cannot see | Review |
| Put a second demo control in one island | Review |
