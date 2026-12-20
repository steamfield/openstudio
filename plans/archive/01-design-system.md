# 01. Design system and DESIGN.md

> **Status:** DONE (2026-11-28), merged to main in 0b86e9d. Left open: dark chrome, a contrast check, specimen screenshot tests
> **Technical RFC:** none (a design-system spec; `DESIGN.md` is its output)
> **Execution plan:** [sprint-editor-shell.md](sprint-editor-shell.md) (done)
> **Author:** Riley Hilliard
> **Date:** 2026-11-27
> **Phase:** 0 (foundation)
> **Depends on:** nothing. Blocks 02 and every UI change after it.
> **Size:** M (about a week to tokens, primitives and a restyled shell)
> **Design boards:** on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), each at `project/<Name>.dc.html` (local mirror `plans/design/mocks/<Name>.dc.html`): `Pickers` (Field and color pickers).

## Progress (2026-11-28)

| Deliverable | State | Location |
| --- | --- | --- |
| Design system artifact | Done | https://claude.ai/artifact/JALGhkALph8ja4FSh4xVHr |
| Editor shell mocks | Forty-five boards as of 2026-11-29 (rows 6 to 13 added for specs 04 to 11 and 19, reviewed by a UX devil's advocate and redone with a rendered visual pass). The first twenty boards were done and revised after a devil's-advocate product review (2026-11-28). Not yet rendered or reviewed by eye. The canvas overrides the system's `.os-notice` left stripe and `DESIGN.md` now matches; the design system artifact's own stylesheet still has the stripe | https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z |
| `DESIGN.md` | Written and committed | `DESIGN.md` at the repo root |
| Tokens | The app's only source of values; `src/styles/app.css` maps them into Tailwind's `@theme`, and `src/studio.css` is deleted | `src/styles/tokens.css`, fonts in `src/assets/fonts/` |
| Font licenses | Done | `public/SchibstedGrotesk-LICENSE.txt`, `public/Newsreader-LICENSE.txt`, `public/IBMPlexMono-LICENSE.txt`; attributed in `NOTICE`, `public/NOTICE.txt` and `README.md` |
| Primitives in `src/ui/`, restyled shell | Done on `sprint/editor-shell` (tag `final`). React Aria Components primitives, Tailwind v4 utilities from the tokens, `src/__tests__/design-rules.test.ts` enforcing the "Do not" list | `src/ui/`, `src/editor/`, `src/styles/app.css`; sprint record in `plans/archive/sprint-editor-shell.md` |

Pending `DESIGN.md` rows (from the 2026-11-29 UX review of the spec boards; each lands before the first lane that builds the component): `ReorderList` (28px handle, 44 on touch; Enter, arrow keys, Enter; no handle on hidden rows; dragged row in panel fill with no shadow; 2px ink drop rule), the multi-select Values picker (React Aria `Select` in multiple mode; selected options carry a check glyph, since the panel fill plus accent leading rule is the active-item style, `DESIGN.md:159`; the check joins the icon list), chart and table selection (one treatment: an accent outline drawn by the engine with an ink name tag, handles only on draggable notes), `TileGrid` (GridList, selected tile with the accent edge, the reason in `aria-describedby`), the existing `os-menu-item-danger` as the one sanctioned destructive treatment (destructive dialogs keep the accent primary and focus Cancel), and the option thumbnails in the table "Show as" select as a documented icon use. Four `os-` stylesheet defects the canvas works around in `project/shell.css`, to fix in the design system artifact's `bundle.css` and in `src/ui/`: `.os-menu-item[aria-selected]` paints the active-item fill and rule (selection is a check), `.os-number input` has no right padding without a unit, `.os-dropzone.is-error` is solid instead of dashed, and `.os-btn-text:disabled` looks enabled.

The design system artifact superseded the "Proposed tokens" table below: Schibsted Grotesk with Newsreader headlines and IBM Plex Mono, a teal accent, an accent-filled primary button, and a 2px maximum radius. `DESIGN.md` holds the current values.

## TL;DR

Replace the current look with a neutral, dense tool chrome in which the chart is the only colored object on screen. Build it first as a design system artifact with component specimens, write the rules into `DESIGN.md`, then port the tokens into the app. Do this before any feature work, because every later RFC adds controls and each one will otherwise copy the current defaults.

## Problem

### Who

Everyone who opens the editor, and first of all the person deciding in thirty seconds whether OpenStudio is a real alternative to Datawrapper or a demo.

### What

An author evaluating OpenStudio sees an interface that looks auto-generated, and concludes the product is a prototype before trying a single feature. The same defaults also make the editor harder to use: ten type sizes with body text at 9 and 10px, 34 native `<select>` elements, and the main decisions (chart type, export) hidden or scattered.

### Evidence

From `src/studio.css` and the screenshots taken on 2026-11-27:

| Finding | Where |
| --- | --- |
| 4 design tokens, 31 distinct hard-coded hex colors | `src/studio.css:7-16` and throughout |
| 10 font sizes (8, 9, 10, 11, 12, 13, 15, 16, 19, 20px); 16 declarations at 10px or smaller | `src/studio.css` |
| Weights 550 and 620, radii of 0, 2, 4, 6, 7, 8, 12 and 14px | `src/studio.css` |
| One global rule styles every button, select and input the same way | `src/studio.css:23-79` |
| 34 native `<select>`, 8 native `<details>`, native color, range and file inputs | `src/*.tsx` |
| Kicker, heading and restating sub on the rail: "A STARTING POINT / What's the story? / Eight sample documents." | `src/Workbench.tsx:315-323` |
| Numbered cards `01` to `08` for items that are not steps | `src/Workbench.tsx:342` |
| Panel headings that coach instead of naming: "Make the message clear", "A second pair of eyes", "Choose the question", "Every chart starts with evidence." | `src/Inspector.tsx`, `src/Workbench.tsx:651` |
| Arrow glyphs on buttons and links (`Export ↗`, `View data →`), unicode glyphs as icons (`↶ ↷ ↻ ×`) | `src/Workbench.tsx` |
| Uppercase tracked label on the canvas: "LIVE PREVIEW" | `src/Workbench.tsx:575` |
| Teal `#0f766e` is the brand mark, primary button, active tab, card tint, focus ring, slider and notice color, and also the first series color in the sample charts | `src/studio.css`, `src/patterns.ts:45` |
| Spring animation on canvas resize, backdrop blur on dialogs, soft drop shadow on the chart paper | `src/Workbench.tsx:584`, `src/studio.css:565`, `:321` |
| Inter for the chrome and Inter for the chart, so tool text and chart text look the same | `src/studio.css:8`, OpenChart `--oc-font-family` |

At 25% zoom the rail, canvas and inspector carry equal weight. Nothing says "the chart is the work."

### Why now

Phase 1 adds a chart gallery, a data grid, color and palette pickers, annotation tools and a publish step. Building those on the current CSS means restyling them all later. `src/studio.css` is 930 lines today; it is cheap to replace now and gets more expensive with every RFC.

## Solution

### Jobs to be done

When I open a chart tool on deadline, I want the interface to stay out of the way and show me my chart at its real size and colors, so I can trust what I'm about to publish. Functionally that means finding any control in one or two clicks. Emotionally it means feeling that a careful team built the tool, because I am about to put my byline on its output.

### Core experience

The personality is utility with density: closer to Figma's inspector or a spreadsheet than to a marketing site. Datawrapper is plainer and roomier, Flourish is denser and busier. OpenStudio should sit between them, with quieter chrome than either.

Six rules define it. Each one is specific to a chart editor, which is what should keep the result from looking like any other SaaS app.

1. The chart is the only colored object. Chrome uses true neutral grays with no tint, because authors judge chart colors against their surroundings and a teal or cream interface biases that judgment. The accent appears only on selection, focus and on-canvas handles. The primary action is ink (near-black), not the accent.
2. The chrome font is not the chart font. Charts render in their theme's font (Inter in `clarity`). The chrome uses IBM Plex Sans, with IBM Plex Mono for format strings, JSON and embed code. An author can then tell tool text from chart text at a glance, and a theme font change is visible. Both are OFL and get bundled the way Inter is today, which also keeps Playwright screenshots identical across Chromium and WebKit on Linux CI.
3. Panels are docked and flat. Panels meet the window edge and each other at 1px hairlines. No floating cards, no page-level shadows. One shadow token exists, for menus, popovers and dialogs. The chart sits on a gray desk as a sheet of paper with a hairline edge, because that surface is a preview of a page.
4. Controls are dense. 28px control height and 12 to 13px text on desktop, 44px targets on touch. The smallest text anywhere is 11px.
5. Labels name things. "Title", "Description", "Notes", "Source", "Byline", "Alt text". Where a concept overlaps with Datawrapper, use Datawrapper's word (Refine, Annotate, Layout), because people switching already know it. No kickers, no numbered labels, no coaching headlines.
6. Motion shows continuity only. 120 to 200ms ease-out for panel and popover transitions. No springs, no entrance animation. Chart animation belongs to the chart and is untouched.

#### Entry point

The design system artifact comes first, for review before any application code changes. `DESIGN.md` at the repo root follows from it, and every later spec and every coding agent reads that. Authors meet the result as the restyled editor.

#### Happy path

1. Riley opens the design system artifact and sees the tokens, the type specimen and every component in each of its states.
2. They adjust the accent color and approve the direction.
3. `DESIGN.md` is written from the approved artifact, and the tokens and primitives land in the app.
4. The shell is restyled. A first-time visitor sees a neutral frame with one colored object in it: the chart.
5. A later change that adds a native select or a ninth font size is caught in review against the "do not" list in `DESIGN.md`.

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| A spec needs a component the system lacks | Nothing ad hoc ships. The component is added to the artifact and `DESIGN.md` first | Add it to the system, then use it |
| A layout needs a value no token covers | The nearest token is used; a one-off value never appears in a component's styles | Add a token if the need recurs |
| A label does not fit a 28px control | It truncates with the full text on hover, following one rule in `DESIGN.md` | Shorten the label |
| The author's system is in dark mode before dark chrome ships | Light chrome, consistently, with no half-themed panels | Dark chrome ships as a second token mapping |

### Proposed tokens

These are starting values to prove in the specimen artifact, not final ones.

| Token group | Values |
| --- | --- |
| Neutrals (light) | panel `#FFFFFF`, desk `#EDEDED`, subtle `#F6F6F6`, border `#E2E2E2`, border-strong `#C9C9C9` |
| Text | primary `#161616`, secondary `#4D4D4D`, muted `#757575` (4.6:1 on white). A fainter gray is allowed for hairlines and disabled glyphs only |
| Action | ink `#161616` for the one primary button per screen |
| Accent | one blue for selection, focus rings and canvas handles. Blue because Figma, Google Sheets and Keynote already taught authors that blue means "selected" |
| Status | danger, warning and success, used only for real states |
| Type scale | 11, 12, 13 (base), 14, 16, 20px. Weights 400, 500, 600. `tabular-nums` in the grid and numeric inputs |
| Spacing | 4, 8, 12, 16, 24, 32px |
| Radius | 2px (grid cells, chips), 4px (controls), 6px (popovers, dialogs). Nothing rounder |
| Icons | Phosphor, regular weight, 16px, only where an icon separates two things that would otherwise be confused |

A dark chrome is a second mapping of the same tokens. Structure the tokens for it now and ship it after light.

### Deliverables

1. A design system artifact: tokens, type specimen, and every component in its states (default, hover, focus, disabled, error).
2. `DESIGN.md` at the repo root: the six rules, the token tables, per-component rules, UI copy rules, and a "do not" list taken from the audit above so reviewers and coding agents can check a diff against it.
3. `src/styles/tokens.css` plus the primitive components, and the app shell restyled with them.

Component inventory the editor needs: button (primary, secondary, ghost, icon), segmented control, tabs, select, combobox (the field picker, with a type icon per field), text input, textarea, number input with unit, checkbox, switch, radio group, slider, color swatch and picker, palette picker, inspector section (disclosure), field row, popover, menu, dialog, inline notice, tooltip, dropzone, code block with copy, status badge, chart-type tile, data grid cell.

### What this is not

- Not the editor's information architecture. Which panels exist and in what order is RFC 02. The mocks for 02 are built with this system.
- Not chart themes. Themes style the published chart and belong to RFC 10.
- Not a public component library or a Storybook. One specimen route in dev is enough.
- Not a marketing site.

## Research

### Competitive patterns

| Product | Approach | Strength | Weakness |
| --- | --- | --- | --- |
| Datawrapper | Light, roomy, large step headers, controls left and preview right | Nothing to learn; non-designers finish charts | Long scrolling control panels; low density on large screens |
| Flourish | Dense settings accordion on the right, preview fills the rest | Many options within reach | Accordion of 20+ groups is hard to scan; options are found by search |
| Figma | Neutral chrome, docked inspector, blue selection | The work is the only thing with color | Not a guided flow; assumes expertise |
| Linear | Flat, borders only, tight type scale | Feels fast and considered | Dark-first aesthetic would fight chart color judgment |

### User expectations

Authors expect a neutral frame, a visible preview at a chosen width, and labeled controls grouped by task. They don't expect to learn an icon language, so the toolbar keeps text labels wherever space allows.

## Scope

### Must have (v1)

- [x] Design system artifact with tokens, type specimen and the component inventory above
- [x] `DESIGN.md` at the repo root
- [x] `src/styles/tokens.css`; no raw hex or px font sizes outside it (enforced by `bun run test -- design-rules`)
- [x] Custom select, combobox, tabs, dialog, popover and menu built on one headless library (React Aria Components 1.22)
- [x] App shell (top bar, canvas desk, inspector frame) restyled
- [ ] Every text token meets WCAG AA contrast; no text under 11px (not checked by a test or by hand during the sprint)
- [x] Existing e2e suite passes

### Should have

- [ ] Dark chrome
- [ ] A dev-only specimen route with Playwright screenshot tests for the primitives (the `#/specimen` route and `e2e/specimen.spec.ts` exist; the spec asserts behavior and takes no screenshots)
- [x] Touch sizing verified at 390px and 320px, which CI already covers (the `studio-phone` and `studio-narrow` projects; on-screen keyboard behavior in the phone sheet is not verified on a device)

### Won't have (this version)

- [ ] Editor chrome theming by users. Nobody has asked, and it multiplies test surface.
- [ ] Animated illustrations, onboarding tours or empty-state artwork. They are the decoration this spec exists to remove.

## Success criteria

| Metric | Target | Measurement |
| --- | --- | --- |
| Slop checklist | 0 kickers, 0 numbered labels, 0 arrow or unicode glyph icons, 1 primary action per screen | Review against `DESIGN.md`; greps listed there |
| Token discipline | 0 hex values and 0 `font-size` in px outside `tokens.css` | `rg` in CI lint step |
| Legibility | No text under 11px; all text tokens at least 4.5:1 | Automated contrast check in the specimen test |
| First impression | 4 of 5 people shown the editor for 10 seconds describe it as a finished product, unprompted | Hallway test with screenshots of before and after |
| Regression | Current 20 e2e tests pass in all four browser profiles | CI |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
| --- | --- | --- |
| A neutral, dense chrome reads as more credible to newsroom users than the current look | Medium | The 10-second test above, before porting to code |
| IBM Plex Sans holds up at 11 and 12px in a dense inspector | Medium | Type specimen in the artifact, compared against one alternative (Schibsted Grotesk) at real sizes |
| Blue selection will not be confused with chart data | Medium | Mock the annotate step over three sample charts, including a blue-heavy one |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Replacing native selects breaks e2e tests (33 `selectOption` calls, 56 `getByLabel`) | High | Medium | Keep accessible names identical; add one test helper for "choose option in listbox" and migrate calls mechanically |
| Custom controls regress keyboard or phone WebKit behavior | Medium | High | Use a headless library with tested touch and keyboard support; do not hand-roll listboxes |
| The restyle drifts into redesigning the workflow | Medium | Medium | IA changes go to RFC 02; this RFC only swaps the skin and primitives |
| Design decisions get re-argued in every PR | Medium | Low | `DESIGN.md` is the tiebreaker; changing a rule means editing that file |

## Open questions

- [x] Accent hue. Settled by `DESIGN.md`: one `accent` (`#07798d` light, `#22d3ee` dark) for focus, the primary button, the current tab and selection. Recommendation is blue for selection with ink for primary actions. The alternative is keeping teal as brand continuity with OpenChart, at the cost of colliding with data colors.
- [x] Decided 2026-11-29: no; OpenStudio carries the OpenChart mark and its own name, as `DESIGN.md` sets out. Is there an OpenData brand palette or wordmark the product should inherit?
- [x] Headless library. Settled: React Aria Components, in use in `src/ui/`. Recommendation is React Aria Components, because it includes color picker parts and has strong touch support. Radix is the fallback. Verify bundle size against the current build before committing.

## Handoff

### For technical planning

The current app is a prototype (decided 2026-11-27), so this is a fresh build and not a migration. Write the tokens and primitives new, and do not port rules from `src/studio.css`. Any step below that migrates the old stylesheet applies only while the old interface is still running beside the new one.

**Problem:** the UI reads as generated and hides its main decisions; the stylesheet is one global file with almost no tokens.
**Goal:** a token-driven, component-based chrome that follows `DESIGN.md`, with the shell restyled and the old global rules gone.
**Scope:** the Must have list above; the Won't have list is the boundary.
**Success criteria:** slop checklist, token discipline, legibility, first impression, regression (targets in the table above).

Where to start:

1. Build the design system artifact from the tokens table. Review specimens, settle the open questions, then write `DESIGN.md`.
2. Add `src/styles/tokens.css` and load IBM Plex the way `src/studio.css:1-6` loads Inter. Keep Inter bundled, since OpenChart's `--oc-font-family` uses it. Add the font license next to `public/Inter-LICENSE.txt`.
3. Create `src/ui/` with one component per file and a CSS Module each. Vite handles `*.module.css` with no new dependency.
4. Delete the global element rules at `src/studio.css:23-79` last, after every control is a component. Until then they fight the new styles. Keep the `.studio-chart` boundary so OpenChart's own styles are never touched.
5. Migration order: Button and Field, Select and Combobox, app shell in `src/Workbench.tsx`, `src/Inspector.tsx`, the data view, then `src/Sheet.tsx` dialogs.
6. Replace `type: 'spring'` at `src/Workbench.tsx:584` with a 160ms ease-out.

Technical constraints: Vanilla CSS with CSS Modules through Vite and no CSS framework; the Playwright suite passes on all four browser profiles after each migration step.

Dependencies: one headless component library, Phosphor icons, two font files.

### For design (ce:design)

Experience qualities: obvious, fast.
Reference products: Figma for chrome neutrality and selection, Datawrapper for vocabulary, Linear for flatness and type discipline.
Key interactions: choosing a field in a combobox, picking a color, switching inspector sections, resizing the canvas width.
