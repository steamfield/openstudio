# Plan: editor shell on the design system (RFC 01 and RFC 02)

Product plan: [01 Design system](01-design-system.md) and [02 Editor workflow](02-editor-workflow.md). Index of all plans: [README.md](../README.md).

Skill: sprint. Profile: sprint. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.claude/plugins/cache/claude-essentials/ce/6.0.6/shared/scripts/plan_graph.py
Started: 1795848617 (2026-11-28). Timebox: none. Landing branch: sprint/editor-shell (cut from design-system-foundation at b4b5de5).
Gate: `bun run lint && bun run typecheck && bun run test && bun run test:e2e` (unit part 1s; e2e builds dist and runs four browser profiles, one worker). Filtered tests: `bun run test -- <file-substring>` and `STUDIO_TEST_PORT=<port> bunx playwright test <spec> --project=studio-desktop -g "<name>"`. Typecheck: `bun run typecheck`.
Runner: plain commands. Each lane gets its own `STUDIO_TEST_PORT` so two e2e runs never share a port.
Worktree setup: `ln -s /Users/riley/Projects/openstudio/node_modules node_modules`.
Suppressions: biome-ignore, @ts-expect-error, test.fixme
Manifests: bun.lock

The orchestrator only manages agents. Scaffolds, lanes, reviews and fixes are all dispatched. This file is git-ignored with the rest of `plans/`; agents read it at its absolute path.

## Spec

The current editor is a prototype with one global stylesheet. This run replaces its frame and controls so the product matches the mocks: a top bar with three steps (Data, Visualize, Publish), four Visualize tabs (Chart type, Refine, Annotate, Layout), a docked 320px inspector, and every control built from primitives in `src/ui/`. The users are chart authors; nothing in the document model changes.

Design sources, in order of authority: `DESIGN.md` (rules), `src/styles/tokens.css` (values), `plans/design/os-bundle.css` (the design system's component stylesheet, the visual reference for each primitive), `plans/design/mocks/*.dc.html` (one file per screen; `Main` is Refine, `ChartType`, `Annotate`, `Layout`, `Data`, `Publish`, `Phone`, `DocMenu`, `NoData`, `RenderError`, `StorageFull`). The mocks are reference markup, not code to copy: they use `os-` classes and inline styles, the app uses Tailwind.

In scope:
- Tailwind v4 through `@tailwindcss/vite`, with `src/styles/tokens.css` as the one source of values and `src/styles/app.css` mapping them into `@theme`. Tailwind's default palette, font sizes and radii are removed from the theme so only token-backed utilities exist.
- Styling order of preference: Tailwind utilities in TSX; a rule in `@layer components` in `src/styles/app.css` only where a utility cannot express it; a `style` prop only for a value computed at runtime (the canvas width, a swatch's color).
- Primitives in `src/ui/`, one component per file, built on React Aria Components: the RFC 01 inventory.
- A specimen route at `#/specimen` that renders every primitive in its states. It ships in every build and is linked from nowhere.
- Hash routes for each step and tab; reload and the back button keep the place.
- The RFC 02 must-have list using the controls that exist today, redistributed into the steps and tabs with no loss of function.
- Sample rail, footer, Suggest tab and Review tab removed. Suggestions become the first row of Chart type; diagnostics become the Checks list in Publish and a count beside the Publish step.
- Phone layout: the mock's bottom sheet with the same step and tab names.
- `src/studio.css`, `src/Workbench.tsx`, `src/Inspector.tsx` and `src/Sheet.tsx` deleted by the end; the DESIGN.md "Do not" greps run as a unit test.

Out of scope:
- Screens that belong to later RFCs: the library (03), column menus and paste-error repair (04), new chart types (05), new refine controls such as the number format builder (06), click-to-place annotations (07), themes (10), embed download and snippets (11), hosted publish and versions (13).
- Click-to-select on the chart. It needs a selection mode in OpenChart (RFC 21). The existing "Edit chart elements" toggle stays and moves into the canvas toolbar.
- Dark chrome, keyboard shortcuts for steps, canvas drag handle, command palette, resizable panels.
- Any change to `StudioProject`, undo history, drafts or the domain modules under test in `src/__tests__/`.

Assumptions (defaulted without asking):
- React Aria Components is the headless library (RFC 01's recommendation).
- Icons are inline SVG paths in `src/ui/Icon.tsx` taken from Phosphor regular; no icon package.
- DESIGN.md's "one per file with a CSS Module" becomes "one per file, styled with Tailwind utilities"; the scaffold edits that line.
- Until the last phase the old components keep their old CSS, scoped so it cannot reach new components.
- The public demo still opens on a finished sample chart in Visualize.
- Nothing is pushed or merged to main.

Error model: this run adds no new failure paths. Existing ones keep their behavior and get the mock's presentation: a parse failure stays in the Data step as a danger Notice with the pasted text kept; a render failure shows a Notice on the canvas with "Undo last change"; a full store turns the save state to "Not saved" with "Download project". `routes.ts` never throws: an unknown hash resolves to the default route. Primitives do not catch errors.

## Contracts (scaffold commit)

Layout (vertical slices by step; `ui/` is the only shared layer):

    src/
      main.tsx                       mounts App inside RecoveryBoundary; no logic
      App.tsx                        picks Specimen or the editor from the route; wiring only
      styles/tokens.css              token values; the only file with hex or px font sizes
      styles/app.css                 layer order, Tailwind imports, @theme mapping, type utilities, chart boundary
      ui/<Component>.tsx             one primitive per file (list below)
      ui/classes.ts                  joins conditional class names for the primitives
      ui/index.ts                    barrel; the only import path other folders use
      specimen/Specimen.tsx          every primitive in its states, with stable accessible names
      editor/routes.ts               parses and formats the location hash; pure
      editor/state.ts                (phase 2) editor reducer; pure
      editor/EditorProvider.tsx      (phase 2) reducer plus autosave, restore and undo keys
      editor/Shell.tsx               (phase 2) top bar, desk and inspector regions
      editor/TopBar.tsx              (phase 2) mark, title menu, save state, steps
      editor/DocumentMenu.tsx        (phase 2) rename, duplicate, download, JSON, delete
      editor/Canvas.tsx              (phase 2) desk, paper and the mounted Preview
      editor/CanvasToolbar.tsx       (phase 2) width presets, undo, redo, replay, edit toggle
      steps/data/                    (phase 3) Data step
      steps/visualize/               (phase 3) the four tabs
      steps/publish/                 (phase 3) checks and export
      __tests__/design-rules.test.ts the DESIGN.md "Do not" checks over src/ui, src/specimen, src/editor, src/steps
    e2e/
      specimen.spec.ts               drives every primitive by role and name
      support/                       (phase 2) helpers per area so specs do not name markup

Primitives (`src/ui/`), each a thin wrapper over the matching React Aria Component with the design system's look:
Button (variants primary, secondary, ghost, text; `icon` form with required `aria-label`), Icon, Segmented, Tabs (Tabs, TabList, Tab, TabPanel), Section (inspector disclosure), Field (label, control slot, help, error; row or stacked), TextField, TextArea, NumberField (unit suffix), Checkbox, Switch, RadioGroup, Slider (with paired number), ColorField (swatch that opens a picker popover), Select, Combobox, Menu (trigger, items, groups, danger item), Popover, Dialog, Tooltip, Notice (info, warning, danger; two hairlines, no stripe), Badge (7px square marker and a word), Tile (chart-type tile: thumbnail slot, name, selected, disabled with reason), Dropzone, CodeBlock (title bar, Copy).

Conventions every primitive follows: a required `label` (or `aria-label`) gives the accessible name, and a control that will replace a native one keeps the name the e2e suite already uses; value props are controlled (`value`, `onChange(value)`); no `className` or `style` passthrough except where the scaffold's prop types say so; state styling uses React Aria's data attributes through Tailwind variants; height is `h-control` so touch sizing follows the token.

## Phases

### Phase 1: theme, primitives and specimen (MVP)

Demo: `bun run dev`, open `http://127.0.0.1:6007/#/specimen`. The old editor at `#/` is unchanged.
Scaffold: 85390e4
Tag: phase-1

Test cases (`e2e/specimen.spec.ts`, one test per line, `studio-desktop` unless noted):
- Button: each variant is reachable by role and name; the primitive fires its press handler on click, Enter and Space; a disabled button does not fire; an icon button exposes its `aria-label`.
- Segmented: arrow keys move the selection; exactly one segment is selected.
- Tabs: clicking and arrow keys change the selected tab and the visible panel; the other panels stay mounted but hidden.
- Section: the head toggles `aria-expanded`; the body is hidden when collapsed; Enter toggles it.
- Field: the label is the control's accessible name; help text is its description; an error message is announced and the control is `aria-invalid`.
- TextField, TextArea: typing updates the echoed value.
- NumberField: typing a number and blurring commits it; a non-number reverts; the unit is not part of the value.
- Checkbox, Switch, RadioGroup: Space toggles; the echoed state changes.
- Slider: arrow keys change the value and the paired number follows; typing in the number moves the slider.
- ColorField: opens a picker; typing a hex value commits it; Escape closes and returns focus.
- Select: opens with Enter, type-ahead reaches an option, Enter chooses it, the trigger shows it, focus returns to the trigger. Also runs on `studio-phone` and `studio-webkit` by tap.
- Combobox: typing filters; no match shows "No matches"; choosing sets the value.
- Menu: opens, arrow keys move, Enter fires the item's action, Escape closes; a danger item is reachable.
- Popover: opens from its trigger; Escape and an outside press close it.
- Dialog: opens with focus inside, traps Tab, Escape closes and returns focus to the trigger; the title is its accessible name.
- Tooltip: appears on keyboard focus of its trigger.
- Notice: a warning notice has role status and its title; a danger notice has role alert.
- Tile: selected is `aria-pressed`; a disabled tile exposes its reason as its description.
- Dropzone: has a button that opens the file chooser; dropping a file reports its name.
- CodeBlock: Copy writes the code to the clipboard and the button text confirms.
- Page: at 320px wide the specimen has no horizontal overflow; on `studio-phone` every control's press target is at least 44px tall. The target is the element that takes the press: the button, input or trigger itself, and for Checkbox, Switch and Radio the label row that wraps the box, not the 16px box.
- NumberField also: clearing the field and blurring reports an empty value when the field is optional and reverts when it is required. ColorField also: `#abc` and uppercase hex are accepted and normalized to six lowercase digits; an invalid value reverts. CodeBlock also: multi-line code is copied with its line breaks.
Unit: `routes.test.ts` (each route round-trips through format and parse; unknown, empty and malformed hashes give the default route, including `#specimen` without a slash, a trailing slash, a query string, an invalid percent sequence and an unknown tab under a valid step; `#/specimen` parses). `design-rules.test.ts` (no hex, no px font size, no native select/details/color/range/file input, no arrow glyphs, no `text-transform: uppercase`, no spring or backdrop-filter, no Tailwind arbitrary color such as `[#`, no `style=` outside an allowlist the test names) over `src/ui`, `src/specimen`, `src/editor`, `src/steps`.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | src/ui/Button.tsx, src/ui/Icon.tsx, src/ui/Segmented.tsx, src/ui/Tabs.tsx, src/ui/Section.tsx, src/ui/Field.tsx | contracts, plans/design/os-bundle.css, src/specimen/Specimen.tsx | e2e/specimen.spec.ts, src/__tests__/design-rules.test.ts | sonnet | merged | sprint/editor-shell-1a | its specimen tests and design-rules pass |
| b | M | src/ui/TextField.tsx, src/ui/TextArea.tsx, src/ui/NumberField.tsx, src/ui/Checkbox.tsx, src/ui/Switch.tsx, src/ui/RadioGroup.tsx, src/ui/Slider.tsx, src/ui/ColorField.tsx | contracts, plans/design/os-bundle.css, src/specimen/Specimen.tsx | e2e/specimen.spec.ts, src/__tests__/design-rules.test.ts | codex | merged | sprint/editor-shell-1b | its specimen tests and design-rules pass |
| c | M | src/ui/Select.tsx, src/ui/Combobox.tsx, src/ui/Menu.tsx, src/ui/Popover.tsx, src/ui/Dialog.tsx | contracts, plans/design/os-bundle.css, src/specimen/Specimen.tsx | e2e/specimen.spec.ts, src/__tests__/design-rules.test.ts | opus | merged | sprint/editor-shell-1c | its specimen tests and design-rules pass |
| d | M | src/ui/Notice.tsx, src/ui/Badge.tsx, src/ui/Tooltip.tsx, src/ui/Tile.tsx, src/ui/Dropzone.tsx, src/ui/CodeBlock.tsx | contracts, plans/design/os-bundle.css, src/specimen/Specimen.tsx | e2e/specimen.spec.ts, src/__tests__/design-rules.test.ts | sonnet | merged | sprint/editor-shell-1d | its specimen tests and design-rules pass |

#### Brief shared by lanes a, b, c and d

- Goal: replace the stubs in your owned files with working primitives that look like the design system and behave as the specimen tests check.
- Interface: the prop types already exported from each stub file are the contract. Do not change them; if one cannot be implemented as typed, stop and report. Each component wraps the matching React Aria Component (`react-aria-components`), and the file exports nothing beyond what the stub exported.
- Look: for each component, find its `os-` rule in `plans/design/os-bundle.css` (`.os-btn`, `.os-segmented`, `.os-tabs`, `.os-section`, `.os-field`, `.os-input`, `.os-number`, `.os-checkbox`, `.os-switch`, `.os-select`, `.os-menu`, `.os-popover`, `.os-notice`, `.os-badge`, `.os-code`, `.os-tooltip`) and express the same result with the Tailwind utilities that `src/styles/app.css` defines. Two differences from that stylesheet are deliberate: a Notice has a `line-strong` rule above and a `line` rule below with no left border, and warning or danger colors only its title and icon; a selected Menu or list option keeps the 2px accent leading rule.
- Styling rules: Tailwind utilities first. Only token-backed utilities exist (colors `canvas`, `panel`, `ink`, `ink-2`, `muted`, `line`, `line-control`, `line-strong`, `accent`, `accent-ink`, `accent-wash`, `danger`, `warning`; type utilities `type-body` and the rest; spacing on the 4px scale; `rounded-xs`; `h-control`; `shadow-overlay`). No arbitrary color or font-size values, no hex, no `style` prop except a runtime-computed value (ColorField's swatch). If a rule cannot be written as utilities, say so in your report instead of adding CSS: `src/styles/app.css` is not yours.
- States: default, hover (`panel` fill on buttons and options, `line-strong` edge on inputs), focus-visible (2px accent outline, 2px offset, no transition), disabled (`muted` on `panel` with a `line` edge), and for inputs invalid (`danger` edge, reason under the control). Selection is ink before accent: a checked Checkbox, an on Switch and the selected Segment are filled with `ink`; the current Tab has a 2px accent rule. Transitions are `duration-fast` ease-out on color and border only.
- Behavior: every line of "Test cases" above that names one of your components. Keyboard and touch behavior comes from React Aria; do not hand-roll a listbox, a focus trap or a dismiss handler.
- Decisions already made: icons are inline SVG in `src/ui/Icon.tsx` (lane a); other lanes use `Icon` by name through the stub's `IconName` type and do not add paths. Overlays (lane c) render `canvas` with a `line-strong` edge and `shadow-overlay`, radius `xs`, no backdrop blur and no entrance animation; a Dialog's backdrop is a flat translucent ink. Dropzone uses a hidden file input driven by a Button, which is the one allowed native file input and is on the design-rules allowlist.
- Touch: a Section head is 32px with a pointer and `control` height on coarse pointers (`pointer-coarse:min-h-control`); Tabs, Segmented and Tile follow the same rule so the phone press-target test passes.
- Utilities that exist (from `src/styles/app.css`; nothing else is generated): the thirteen token colors plus `transparent` and `current`; the eleven `type-*` utilities; `font-sans`, `font-display`, `font-mono`; spacing in 4px units (`p-3` is 12px) and the named sizes `control`, `icon`, `topbar`, `inspector` on any size utility (`h-control`, `size-icon`); `rounded-none`, `rounded-xs`; `shadow-overlay`; `duration-fast`, `duration-base`, `duration-slow`, `ease-out`; default breakpoints and font weights. Preflight is off, and a reset applies under `[data-ui]` and `[data-rac]`.
- Field controls read `useFieldContext()` from `src/ui/Field.tsx` for their description and error ids.
- Order: lanes a and b start from the scaffold. Lanes c and d start from the landing branch after a and b merge, because Menu, Popover, Dialog, Tooltip and Notice use Button. Lane a's Field test uses TextField from lane b, so it is checked when the phase lands, not by lane a.
- Out of scope: new props, variants or components; dark-mode work; changing `Specimen.tsx`, the tests, `app.css`, `tokens.css` or `ui/index.ts`; refactoring other primitives; any change to the old editor.
- Done when: `bun run test -- design-rules`, `bun run typecheck`, `bunx biome check <your files>` and your filtered specimen run all pass.

Per lane: lane a runs `STUDIO_TEST_PORT=6101 bunx playwright test e2e/specimen.spec.ts --project=studio-desktop -g "^.*(Button|Segmented|Tabs|Section|Field):"` with each name anchored as a whole word, written `-g "\\b(Button|Segmented|Tabs|Section|Field):"`; lane d uses port 6104 and `-g "Notice|Badge|Tooltip|Tile|Dropzone|CodeBlock"`; lane b uses port 6102 and `-g "TextField|TextArea|NumberField|Checkbox|Switch|RadioGroup|Slider|ColorField"`; lane c uses port 6103 and `-g "Select|Combobox|Menu|Popover|Dialog"`, and also runs the Select test with `--project=studio-phone` and `--project=studio-webkit`.

### Phase 2: shell, routes and editor state

Demo: `bun run dev`. The editor opens in the new frame: top bar with Data, Visualize and Publish, the title as a document menu, the save state, the canvas on a desk with its toolbar, and a 320px inspector with the four tabs hosting today's panels. Reload keeps the step and tab.
Depends on: phase 1
Scaffold: b339f90
Tag: phase-2

Scaffold (one opus agent on the landing branch): Tailwind preflight on; `studio.css` scoped to a `data-legacy` wrapper in a `legacy` layer so it cannot style new components; `e2e/support/` helpers per area and all three specs moved onto them; `editor/state.ts` types and action list with its unit tests; stubs for the editor files, including the `useEditor()` hook that `EditorProvider` exposes and lanes b and c consume; route table extended.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | src/editor/state.ts, src/editor/selectors.ts, src/editor/commands.ts, src/editor/importing.ts, src/editor/downloads.ts, src/editor/EditorProvider.tsx | contracts, src/Workbench.tsx, src/drafts.ts | src/__tests__/editor-state.test.ts | opus | merged | sprint/editor-shell-2a | editor-state tests, typecheck, biome and build pass |
| b | L | src/editor/Shell.tsx, src/editor/TopBar.tsx, src/editor/DocumentMenu.tsx, src/editor/JsonDialog.tsx, src/editor/EditorNotice.tsx, src/editor/Canvas.tsx, src/editor/CanvasToolbar.tsx, e2e/support/shell.ts | contracts, src/Workbench.tsx, plans/design/mocks/Main.dc.html | e2e/shell.spec.ts, e2e/studio.spec.ts, e2e/authoring.spec.ts, e2e/color-history.spec.ts, src/__tests__/design-rules.test.ts | opus | merged | sprint/editor-shell-2b | shell e2e passes; the three specs pass on desktop or each failure is traced outside lane b |
| c | M | src/steps/data/DataStep.tsx, src/steps/data/SampleList.tsx, src/steps/data/ImportDialog.tsx, src/steps/visualize/VisualizeStep.tsx, src/steps/publish/PublishStep.tsx, src/steps/publish/FixPreviewDialog.tsx, e2e/support/steps.ts | contracts, src/Workbench.tsx, src/Inspector.tsx | src/__tests__/design-rules.test.ts | sonnet | merged | sprint/editor-shell-2c | typecheck, design-rules, biome and build pass |

Scaffold brief, test cases and lane briefs: `plans/archive/sprint-phase2.md` (drafted by an opus planner against the code, accepted as written with the changes below). Lanes a and c start from the scaffold; lane b starts from the landing branch after a and c merge, since it is the first lane that can run the editor. Changes to the draft: "Proceed" and "Back" at the foot of each step, the render-error notice and the no-data screen move to phase 3; duplicate and delete in the document menu wait for RFC 03; tab changes push a history entry.


### Phase 3: step contents on the primitives

Demo: every control in Data, the four Visualize tabs and Publish is a `src/ui/` primitive laid out as the mocks show; no `data-legacy` wrapper is left.
Depends on: phase 2
Scaffold: 0e74560
Tag: phase-3

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | L | src/steps/data/, e2e/support/data.ts | contracts, plans/design/mocks/Data.dc.html, src/PreparationPanel.tsx, src/DataEditor.tsx, src/PreparedTable.tsx, src/PatternThumbnail.tsx, src/steps/StepFooter.tsx, src/steps/DraftTextField.tsx, src/steps/field-options.ts, src/ui/ | e2e/data.spec.ts, e2e/authoring.spec.ts, e2e/studio.spec.ts, src/__tests__/data-preparation.test.ts, src/__tests__/data-grid.test.ts, src/__tests__/design-rules.test.ts | codex | merged | sprint/editor-shell-3a | its data e2e and unit tests pass on port 6301 |
| b | M | src/steps/visualize/chart-type/, e2e/support/chart-type.ts | contracts, plans/design/mocks/ChartType.dc.html, src/ChartControls.tsx, src/Inspector.tsx, src/composition.ts, src/steps/ChartThumbnail.tsx, src/steps/field-options.ts, src/ui/ | e2e/chart-type.spec.ts, e2e/authoring.spec.ts, e2e/studio.spec.ts, src/__tests__/chart-gallery.test.ts, src/__tests__/design-rules.test.ts | opus | merged | sprint/editor-shell-3b | its chart type e2e and unit tests pass on port 6302 |
| c | M | src/steps/visualize/refine/ChartRefine.tsx, src/steps/visualize/refine/AxisSection.tsx, src/steps/visualize/refine/ColorsSection.tsx, src/steps/visualize/refine/LabelsSection.tsx, src/steps/visualize/refine/MarkSection.tsx, src/steps/visualize/refine/SortingSection.tsx, src/steps/visualize/refine/chart-options.ts, e2e/support/refine.ts | contracts, plans/design/mocks/Main.dc.html, src/ChartControls.tsx, src/series-style.ts, src/steps/visualize/refine/NumberFormatSelect.tsx, src/steps/DraftTextField.tsx, src/ui/ | e2e/refine.spec.ts, e2e/color-history.spec.ts, e2e/authoring.spec.ts, src/__tests__/refine-chart-options.test.ts, src/__tests__/design-rules.test.ts | sonnet | merged | sprint/editor-shell-3c | its refine e2e and unit tests pass on port 6303 |
| d | S | src/steps/visualize/refine/TableRefine.tsx, src/steps/visualize/refine/TableColumnSection.tsx, src/steps/visualize/refine/MapRefine.tsx, src/steps/visualize/refine/table-map-options.ts, e2e/support/table-map.ts | contracts, src/TableMapControls.tsx, src/steps/visualize/refine/NumberFormatSelect.tsx, src/steps/DraftTextField.tsx, src/ui/ | e2e/table-map.spec.ts, e2e/authoring.spec.ts, src/__tests__/table-map-options.test.ts, src/__tests__/design-rules.test.ts | codex | merged | sprint/editor-shell-3d | its table and map e2e and unit tests pass on port 6303 |
| e | S | src/steps/visualize/annotate/, src/steps/visualize/layout/, e2e/support/annotate.ts | contracts, plans/design/mocks/Annotate.dc.html, plans/design/mocks/Layout.dc.html, src/ChartControls.tsx, src/Inspector.tsx, src/AuthoringDrafts.tsx, src/steps/DraftTextField.tsx, src/ui/ | e2e/annotate.spec.ts, e2e/authoring.spec.ts, e2e/studio.spec.ts, e2e/shell.spec.ts, src/__tests__/annotations.test.ts, src/__tests__/layout-motion.test.ts, src/__tests__/design-rules.test.ts | sonnet | merged | sprint/editor-shell-3e | its annotate and layout e2e and unit tests pass on port 6301 |
| f | S | src/steps/publish/PublishStep.tsx, src/steps/publish/ChecksSection.tsx, src/steps/publish/ExportSection.tsx, src/steps/publish/checks.ts, e2e/support/publish.ts | contracts, plans/design/mocks/Publish.dc.html, src/Inspector.tsx, src/Workbench.tsx, src/steps/StepFooter.tsx, src/ui/ | e2e/publish.spec.ts, e2e/shell.spec.ts, e2e/studio.spec.ts, src/__tests__/publish-checks.test.ts, src/__tests__/design-rules.test.ts | sonnet | merged | sprint/editor-shell-3f | its publish e2e and unit tests pass on port 6302 |
| g | M | src/editor/canvas/, src/editor/EditorNotice.tsx, src/editor/RecoveryScreen.tsx, e2e/support/canvas.ts | contracts, plans/design/mocks/RenderError.dc.html, plans/design/mocks/NoData.dc.html, plans/design/mocks/StorageFull.dc.html, src/ReaderPanel.tsx, src/RecoveryBoundary.tsx, src/Preview.tsx, src/editor/Canvas.tsx, src/ui/ | e2e/canvas.spec.ts, e2e/studio.spec.ts, e2e/shell.spec.ts, src/__tests__/observation-details.test.ts, src/__tests__/design-rules.test.ts | opus | merged | sprint/editor-shell-3g | its canvas e2e and unit tests pass on port 6304 |

Scaffold brief, test cases and lane briefs: `plans/archive/sprint-phase3.md` (opus planner, drafted against the code). Wave 1 is lanes a, b, c and g from the scaffold; wave 2 is lanes d, e and f from the landing branch after wave 1 merges (four-lane cap; file-disjoint throughout). The scaffold owns `VisualizeStep.tsx`, `Canvas.tsx`, `Preview.tsx`, the shared `src/steps/*` modules, every spec and unit test, and the stubs. Decisions on the draft's risks: the no-data and recovery screens ship with whatever test the scaffold can reach (unit or e2e), and empty documents stay out of scope; a render-error e2e is `test.fixme` only if the scaffold's browser probe finds no way to break the chart; lanes are judged by their listed filters, and the full gate runs at landing.

### Phase 4: phone layout and removal of the prototype

Tag: phase-4
Demo: at 390px the chart fills the screen over a bottom sheet with the same tabs; `src/studio.css`, `src/Workbench.tsx`, `src/Inspector.tsx` and `src/Sheet.tsx` are gone; the full gate passes in all four browser profiles.
Depends on: phase 3

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | src/editor/PhoneSheet.tsx, src/editor/Shell.tsx, e2e/support/shell.ts, e2e/phone.spec.ts | contracts, plans/design/mocks/Phone.dc.html | e2e/studio.spec.ts | opus | merged | sprint/editor-shell-4a | phone and narrow profiles pass |
| b | S | src/studio.css, src/Workbench.tsx, src/Inspector.tsx, src/Sheet.tsx, src/styles/app.css, src/__tests__/design-rules.test.ts, docs/authoring.md, README.md, DESIGN.md | contracts | | sonnet | merged | sprint/editor-shell-4b | prototype files deleted, rules test covers all of src |

(Test cases and briefs written during phase 3.)

## Log

- Plan critique (sonnet): split lane 1/a into a and d (applied); 44px rule restated as press target (applied); added NumberField, ColorField, CodeBlock and route edge cases (applied); phase 3 VisualizeStep ownership and the `useEditor` hook named (applied). Rejected: Dropzone file-type and zero-byte cases, since the primitive only reports files and the Data step validates them; TextArea CRLF, since the native textarea passes text through unchanged.
- Phase 1 scaffold 85390e4 (opus agent). Accepted choices: the old editor and `studio.css` moved into a lazily loaded `src/LegacyEditor.tsx` so the unlayered prototype CSS cannot reach the specimen; Segmented has radio semantics; hex allowlist is ColorField and InputSpecimens, `style` allowlist is ColorField and Slider; the 44px test skips the slider thumb. Open for phase 2: the document menu's rename field has no slot in the Menu contract.
- Lane 1/a merged. Accepted: primary hover is an ink fill (the design stylesheet's accent and ink mix has no token); TabPanel names unselected mounted panels through an inner wrapper; Field's label is a span and controls take their name from their own label prop. Lanes c and d start from the merge commit because they use Button.
- Lane 1/d merged. Accepted: Badge marker is `size-[7px]`; Dropzone reads the drop from `dataTransfer.files` in the capture phase (clipboard paste of a file is not accepted); Tile carries its disabled reason as a description and a native title; CodeBlock logs a rejected clipboard write and shows "Copy failed".
- Lane 1/b merged (Codex gpt-6.2-sol through foreman; its own Codex review ran). Accepted: invalid text and number inputs take a 2px danger edge; a selected radio that becomes disabled shows no selection until another is chosen; ColorField commits once when the picker closes.
- Lane 1/c merged after an opus lane review. Fixed: the Combobox no longer suppresses React Aria's close-on-scroll; a disabled option that is the current value no longer looks chosen. Accepted: Menu is named by a hidden span; Select's trigger and Combobox's caret use React Aria's Button; overlay frame classes and option rows are repeated across the five files (merge them when a shared module is allowed); the Combobox test waits a frame after scrolling into view (one-line exception to the read-only tests). Open: a page scroll while a Combobox list is open closes it and clears typed text, which is React Aria's behavior.
- Phase 1 tagged `phase-1` at 47009ad. Gate: lint, typecheck, unit tests and 107 e2e tests green in four profiles. Gate fix before the tag: the old editor loads statically again (the lazy chunk mounted it after the tests' first visibility check); Segmented is 44px on touch; the press-target test skips React Aria's visually hidden drop proxy.
- Phase 2 scaffold b339f90 (opus agent). Accepted: preflight is on, and `all: revert-layer` in the base layer keeps it out of `[data-legacy]` and `.studio-chart` subtrees, because preflight shrank OpenChart tables and papers; the old specs passed 40/40 on desktop and phone under the scoped CSS before being rewritten onto `e2e/support/` helpers; unit tests split into three `editor-state*` files. Contract files added beyond the layout block: `editor/selectors.ts`, `editor/commands.ts`, `editor/JsonDialog.tsx`, `editor/EditorNotice.tsx`, `steps/data/SampleList.tsx`, `steps/data/ImportDialog.tsx`, `steps/publish/FixPreviewDialog.tsx`.
- Lane 2/c merged, unrun (the provider is a stub until 2/a lands); lane 2/b and the gate verify it. Accepted: Dropzone title "Drop a file here" with chooser "Choose a local file"; Checks is a named region and the count is read from "N open"; Annotate and Layout skip chart-only controls for tables and maps.
- Lane 2/a merged ahead of its lane review so lane 2/b could start (b owns none of a's files; review fixes land on the landing branch). Accepted: commands split into `commands.ts`, `importing.ts`, `downloads.ts`; command notices are info tone; the old prepared-rows message keeps its arrow as an escape (reword in phase 3).
- Lane 2/a review (opus) fixes merged at 649d65c: `rename` ignores the displayed placeholder title and an empty title on an untitled document; effect hooks moved to `editor/effects.ts`; one `messageOf` in `editor/errors.ts` with the original error logged at the boundaries; the derived values memo keys on its fields so the context value is stable.
- Lane 2/b merged at d73ae95, then step fixes at 11fff26 (Data no longer overflows at phone width; charts export CSV again; Undo and Redo sit on the Data step, since data edits are undoable and the canvas toolbar is hidden there). Accepted: the notice row mounts only while a notice shows; recovery buttons appear only with recoveries; the title is capped so the top bar fits at 320px. Lane review (opus) found 13 issues; 11 went to a fixer on `sprint/editor-shell-2b-fix`. Deferred to phase 3 (scaffold adds a `source` to the notice in `state.ts`, lane g applies both in `EditorNotice.tsx`): "Download project" must follow the notice's source, not `saveStatus`; the status live region must stay mounted so info notices are announced.
- Lane 2/b review fixes merged at dc830c9: a typed name commits on any close but Escape; the paper's hairline is a ring so the chart gets the full chosen width; desk side margin is 8px below `sm` (16px wrapped the title at 320px); one `main` per step; visible labels on preview width and year; `downloadProject` reports its own failure; `selectCheckCount`, `selectIsChart`. Phase 2 tagged `phase-2` at dc830c9. Gate: lint, typecheck, 131 unit tests, 131 e2e tests green in four profiles.
- Phase 3 scaffold 0e74560 (opus agent). Accepted: no spec that validates fails to draw, so the render-error e2e is `test.fixme` and the reducer tests cover it; the no-data screen has unit coverage only and RecoveryScreen has none (no product path reaches either); no sample has a fixable check, so no "Preview fix" e2e; notices carry a `source` and `selectNoticeOffersDownload` decides the download action; `state.ts` is 280 lines. Corrections to `plans/archive/sprint-phase3.md` carried in the lane prompts: lane g uses `selectNoticeOffersDownload`; lanes rewrite the interim JSDoc that mentions `data-legacy`; studio "mobile inspector choices" is red until lane b.
- Phase 3 wave 1 merged: 3/c at 5cca865 (13 controls ported; visible row labels chosen by the lane), 3/g at e21fbfc, 3/a at 341a822 (Codex; a `biome-ignore` replaced by a `fieldset` before merge), 3/b at cd37ca0 (`Gallery.tsx` renamed `TypeGallery.tsx` to end a case collision with `gallery.ts`; one authorized input change in `e2e/chart-type.spec.ts`, whose original inputs repeat categories so the engine offers no suggestions). Open: specs press checkboxes through the hidden input (fix on `sprint/editor-shell-3-specfix`); 3/g review findings with a fixer on `sprint/editor-shell-3g-fix` (notice announcements, one `selectSaveIsFailing` predicate, focus after closing observation details); Publish's Export must yield primary while the save is failing (apply after 3/f and the 3/g fix merge).
- Phase 3 wave 2 merged: 3/f at 4e1787f, 3/d at 55d1f6c (Codex; 31 table and 6 map controls ported), 3/e at 459fb7f (12 controls plus per-annotation Remove). Also merged: spec fix 353ceee (`press` helper clicks a checkbox or switch through its label); 3/g review fixes 12fd772 (`selectSaveIsFailing`, keyed notice announcements, focus returns to the chart after closing observation details); landing fixes 6ac6da6 (design-rules has no interim allowlist; map test joins on `name`; Export yields while the save is failing); 3/b review fixes bcbb01c (pressing the type in use no longer recomposes; the roles draft follows the chart; errors tied to their spec; `Tile` without `isSelected` is a plain button); 5fea6ec (below `lg` the canvas scrolls into view when it reappears, since OpenChart holds entrance animations until 25% of the chart is seen). Accepted: Publish puts a newline text node between a check's message and context for the spec's regex (look at in the final review). Open: the visible info `Notice` keeps its own `role="status"`, so some screen readers may read an info notice twice.
- Phase 3 tagged `phase-3` at 5fea6ec. Gate: lint, typecheck, 266 unit tests, 263 e2e tests green in four profiles.
- Phase 4 ran as small work without a scaffold commit: lane 4/a wrote `e2e/phone.spec.ts` first, then the sheet. Lane 4/a merged at 5a8ecb8 (the ownership check flagged its `test.skip` by viewport width, which is how the other specs skip projects; accepted). Accepted: the sheet is not modal, sticks to the bottom, is at most 45dvh expanded and keeps its content mounted while collapsed; `openEditor` and `goToStep` expand it for the existing specs. Follow-ups running: a compact canvas toolbar below `lg` so the chart fits above the collapsed sheet, and `scroll-padding-bottom` (`sprint/editor-shell-4a-toolbar`); an opus lane review.
- Phone toolbar merged at 7f122ec: below `lg` the canvas toolbar is one 61px row (Undo, Redo, Replay, a "Preview options" popover holding width, edit switch and year); `--spacing-sheet-handle` backs the handle height and the root's `scroll-padding-bottom`. At 320px the default sample is taller than the space above the sheet by its own design, so the test asserts its top is in view and it fills at least 60% of that space.
- Lane 4/b merged at 48309e9 (ownership widened in its prompt to the seven other dead panels and `main.tsx`): eleven prototype files deleted with no live importer; Inter's `@font-face` moved to `app.css`; the `legacy` layer and `[data-legacy]` rules removed; design-rules scans all of `src`; built CSS 114.9 kB to 96.9 kB. Open for the final review: comments in live files that cite deleted files. 4/a lane review (opus) found 11 issues; fixer on `sprint/editor-shell-4a-fix`, which also owns the phone failures of "Proceed walks…" and webkit "back and forward…".
- Lane 4/a review fixes merged at 303c9af: the sheet's open state lives in `Shell.tsx` (collapsed on first load, then kept across every step change, including through Data); helpers leave the page in its real state and expand the sheet only where they touch its content; overflow is measured inside the sheet; Escape ignores IME composition; `offsetParent` replaces `checkVisibility()`; `interactive-widget=resizes-content` and a `focusin` scroll for the on-screen keyboard (not verified on a device); `PhoneSheet` keeps a direct React Aria `Button` import, recorded in DESIGN.md; helpers split into `sheet.ts` and `documentMenu.ts`. One authorized line in `e2e/publish.spec.ts`.
- Phase 4 tagged `phase-4` at 303c9af. Gate: lint, typecheck, 266 unit tests, 293 e2e tests green in four profiles. Final review (opus) running on `b4b5de5..303c9af`.
- Final review (opus) returned 23 findings, all accepted. Wave 1 fixers from 303c9af: behavior on `sprint/editor-shell-final-a` (findings 1-7 and the cheap tests of 21: failed-save re-announcement, undo behind dialogs, one `selectPrimaryAction`, `Notice isLive`, rename blur, failed commits reported as success, Import dialog state) and styling on `sprint/editor-shell-final-b` (8-11, 17, 23: preflight duplicates, shared `@utility` recipes, values back into `tokens.css`, arbitrary values). Wave 2 after both merge, one cleanup lane: 12 (spec-kind predicates in one place), 13 (drop the newline node, change the test), 14 (comments citing deleted files, lane prefixes, "Contract:" blocks), 15 (escaped arrow, "workbench" and "Studio project" copy), 16 (dead `summary` fallback in `openSection`), 18 (unused e2e helpers, `replay`), 19 (step `index.ts` entry points), 20 (export formats out of `checks.ts`), 21 (a Replay assertion), 22 (docs/authoring.md toolbar and export table).

- 2026-11-28: Final review wave 2 (findings 12, 13, 14, 15, 16, 18, 19, 20, 21, 22) merged as cd70c7e. Full gate green on cd70c7e: lint, typecheck, 305 unit tests, 297 Playwright passed, 151 skipped by viewport. Tagged `final`. Sprint done; nothing pushed or merged to main. QA checkout, agent worktrees and lane branches removed.
