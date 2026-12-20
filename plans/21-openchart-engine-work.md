# 21. OpenChart engine work

> **Status:** Ongoing. OpenStudio pins OpenChart 10.0.0-rc.2 as of 19 December 2026. Check the current engine before scheduling work from earlier versions.

> **Original tracking notes (November 2026).** Items land in OpenChart ahead of each consuming spec; RFC 09's plan carries table selection, table SVG and date formats as its phase 2. Engine bugs found so far: tryopendata/openchart#140 to #142, #146 to #148, #151 to #158. Fixed and closed: #140 to #142 (9.2.3), #146 to #148, #151, #153 (9.4.0), #154 (9.5.0) and #156 (9.6.1); OpenStudio uses 9.6.1 from 2026-11-30. Open: #152 (pins on a folded line collide across series), #155 (WebKit table export parity), #157 (edit-session selection has no accessible selected state) and #158 (a table re-renders on height-only resizes, which closes an open row disclosure; OpenStudio works around it with `autoResize: false` and a width-only resize). The RFC 06/07 engine items (sprint-refine-annotate phases 2 and 4) shipped in 9.4.0 to 9.6.0. The technical RFCs added the items under "Added by the technical RFCs"
> **Author:** Riley Hilliard
> **Date:** 2026-11-27
> **Phase:** 0 onward (starts in the foundation phase and runs ahead of each consuming spec)
> **Depends on:** nothing. Gates Must items in 02, 05, 07, 09, 10, 11, 13, 16, 18.
> **Size:** L in total, delivered as separate OpenChart releases
> **Design boards:** on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), each at `project/<Name>.dc.html` (local mirror `plans/design/mocks/<Name>.dc.html`): `Selected` (Refine, axis selected on the chart); `RefineHighlight` (Refine, a series selected on the chart and highlighted); `AnnotateVariants` (Annotate, placing notes and range and line settings); `ThemeType` (Theme editor, type and brand).

## TL;DR

OpenStudio is a builder on top of OpenChart. When a chart needs something OpenChart cannot express, the capability is added to OpenChart, and the editor never draws around the gap. This spec lists every engine gap the other specs depend on, who needs it and when, so the upstream work starts in phase 0 instead of being discovered in the middle of a feature.

## Problem

### Who

The author who is told "not available", and the style owner whose logo, title font or locale cannot be expressed. Also anyone using OpenChart directly, who gets these capabilities too.

### What

An author working outside the US, or with a brand logo, or publishing a table, hits limits that come from the engine. Several Must items in the first draft of these plans relied on engine features that do not exist, which would have surfaced as blocked work halfway through a spec.

### Evidence

Each item was checked against the type definitions in OpenChart 9.2.2.

| Gap | Where it shows | Checked in |
| --- | --- | --- |
| Number and date formatting ignore the locale argument | Charts for any non-US publication print US separators and English month names | `formatNumber` and `formatDate` in `openchart-core`, documented as "currently unused, reserved for i18n" |
| No logo image. `Chrome.brand` is text | A theme cannot carry a logo | `openchart-core/dist/index.d.ts:4096` |
| One font family per theme, with no separate title font | "A font for titles and one for everything else" is not expressible at theme level | `index.d.ts:4395` |
| `Chrome.source` has no link | "Source link" cannot be a real link in the published chart | `index.d.ts:4086` |
| Tables, Sankey diagrams and graphs cannot be rendered statically | No fallback image, no server-side render and no image in agent results for those types | `StaticSpec` in `openchart-vanilla/dist/static.d.ts:25` |
| Tables export CSV only | A table cannot be saved as an image | `TableInstance.export` in `openchart-vanilla/dist/index.d.ts:703` |
| No hierarchy layout | No treemap, sunburst or circle packing | No such mark or spec in `openchart-core` |
| Edit mode and reader interactions are mutually exclusive, and switching remounts the chart | The editor cannot offer "click anything to select it" while values stay inspectable | `src/Preview.tsx:139-148`, `:174` |
| Waterfall, dual axis, arrow plot, bullet bars and election donut are unverified | Five Datawrapper chart types may or may not be buildable | Not yet tested |

### Why now

Engine releases have their own lead time. Starting them in phase 0 means each lands before the spec that needs it, and the two repos are owned by the same person, so there is no coordination cost in doing it properly.

## Solution

### Jobs to be done

When I need my chart to do something reasonable, I want the tool to do it properly, so I never ship a workaround that breaks in the embed or the export.

- **Functional:** The engine expresses it; the editor exposes it.
- **Emotional:** What I see in the editor is what readers get everywhere.

### Core experience

The rule is one sentence: the editor never renders any part of a published chart itself. If a spec in this folder needs the chart to show something OpenChart cannot express, the work goes into OpenChart first and the editor adds a control when it lands.

For authors, the result is that the editor, the PNG, the downloaded embed, the hosted embed and the image an agent sees are always the same picture, because one engine drew all of them.

The work, in the order the other specs need it:

| Engine change | Needed by | Needed before |
| --- | --- | --- |
| A selection mode: hit-testing that reports which element was clicked (series, axis, legend, annotation, title, table column) while reader interactions stay on, with no remount when editing starts. The engine draws the hover and selected outlines and the element's name tag for charts and tables alike, in a selection color the host passes (the editor passes its accent) | 02, 07, 19 | The RFC 02 restructure |
| Locale-aware number and date formatting for a first list of locales | 06, 10 | RFC 06's format builder |
| A link on the source line | 07 | RFC 07 |
| Verify, and add where missing: waterfall, dual axis, arrow plot, bullet bars, election donut | 05 | RFC 05's Should list |
| Static rendering and image export for tables | 09, 11, 13, 16 | RFC 09 |
| Logo image in chart chrome, with position and size, embedded in exports | 10 | RFC 10 |
| A title font separate from the body font at theme level | 10 | RFC 10 |
| A PNG path that runs without a browser | 13, 14, 16 | RFC 13 |
| Static rendering for Sankey and graph | 13, 16, 18 | RFC 18 |
| Hierarchy layouts: treemap first, then sunburst and circle packing | 18 | RFC 18 |
| Verify ordinary chart updates against the 9.17.0 baseline and fill transition gaps in [23](23-animated-chart-changes.md) | 23, 29 | Only the line, axis and annotation subset gates 29 |
| [#210](https://github.com/tryopendata/openchart/issues/210) landed in 9.18.0 with the portable spec in OpenChart core and resolution of views, domains and point anchors in the headless engine ([29](archive/29-timed-chart-sequences.md#where-the-work-belongs)) | 29, 17 | Step previews and reports |
| OpenChart vanilla 9.18.0 drives the intro, axis motion and annotation exits from one clock ([#210](https://github.com/tryopendata/openchart/issues/210)). Verify exact durations and seeking back after completion ([29](archive/29-timed-chart-sequences.md#what-works-today)) | 29 | Timed line chart |
| Confirm reader-driven jumps reach each independent target in [17](17-stories-and-scrollytelling.md), including reverse scroll | 17 | Story formats |

#### Entry point

The issue tracker of the OpenChart repository. Each row above becomes an issue that names the OpenStudio spec waiting on it.

#### Happy path

1. During phase 0 the selection mode and locale formatting are specified and built in OpenChart.
2. OpenStudio upgrades to the release that contains them, with its existing e2e suite as the check.
3. RFC 06 builds the format builder on real locale support and ships with a locale picker.
4. The same pattern repeats: the engine release lands, then the spec that depends on it starts its dependent items.

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| An engine change is not ready when its consuming spec starts | The dependent item is held back; the rest of the spec ships. The control does not appear half-working | The item ships with the next engine release |
| An engine upgrade changes how existing charts render | Published charts are unaffected, because each pins its runtime version (RFC 13). Drafts show the new rendering | Republish when ready |
| A chart type passes verification only partly (dual axis without independent scales, say) | The type stays out of the gallery | Finish it upstream |

### What this is not

- Not a fork. Everything lands in OpenChart proper and benefits its other users.
- Not editor-side rendering. No overlays, post-processing of SVG or CSS applied to charts from the editor.
- Not a locator-map basemap stack. That remains unplanned.
- Not chord, radar or word cloud yet. They wait until a pilot team asks.

## Research

### Competitive patterns

| Product | Approach | Strength | Weakness |
| --- | --- | --- | --- |
| Datawrapper | Editor and rendering library built together as one product | Every editor feature is rendered natively | The library is not usable on its own |
| Flourish | Each template is its own rendering code | Any template can do anything | Inconsistent behavior between templates |
| Observable Plot, Vega-Lite | A grammar with editors built on top by others | Clean separation | Editors hit grammar limits and work around them, and the workarounds break on export |
| Grafana | Panels as plugins over a shared data model | Extensible | Quality varies by panel |

### User expectations

Authors expect every output of the same chart to look the same. That holds only if one engine draws all of them. The failure mode to avoid is the one editors on top of third-party grammars fall into: a feature that works in the editor preview and disappears in the export.

## Scope

### Must have (v1)

- [ ] Selection mode with element hit-testing and no remount
- [ ] Locale-aware number and date formatting: separators and month and day names for English (US, UK), German, French, Spanish, Portuguese, Italian and Dutch to start
- [ ] Source link
- [ ] Static rendering and PNG export for tables
- [ ] Logo image in chrome
- [ ] Separate title font in themes
- [ ] Browser-free PNG rendering
- [ ] A written result for each of the five unverified chart types: works, works with limits, or needs building

### Should have

- [ ] Whichever of the five unverified types need building, in order of Datawrapper usage: dual axis, waterfall, arrow plot, bullet bars, election donut
- [ ] Static rendering for Sankey and graph
- [ ] Treemap
- [ ] More locales, driven by requests

### Won't have (this version)

- [ ] Sunburst and circle packing until the treemap has shipped and been used
- [ ] Chord, radar, word cloud. No evidence of demand yet.
- [ ] Tile basemaps for locator maps. A product in itself.
- [ ] 3D output in the editor.

### Added by the technical RFCs (2026-11-29)

The technical RFCs for 05, 06, 07, 10 and 11 checked their engine needs against OpenChart 9.2.2 and found these items beyond the lists above. Each RFC's Engine work section has the exact shape and the evidence; the consuming RFC treats each as a stated limit until it lands.

| Item | Priority | Needed by |
| --- | --- | --- |
| Placement tools in edit mode (arm Text, Range or Line; the engine takes the click, drag, keyboard or touch and emits one `add` through `onEdit`) | Must | [RFC 07](archive/technical/07-annotations-and-text.md) phase 4 |
| Per-note "hide on phones" | Must | RFC 07 |
| `a11y.description` on `TableSpec` and `GeoMapSpec` | Must | RFC 07, RFC 11 (alt text on table and map images) |
| Locale widened: a top-level `locale` on every spec kind, a `ThemeConfig.locale` default, a list of supported tags, and a locale argument on `buildD3Formatter` and `buildTemporalFormatter` | Must (extends the locale item above) | [RFC 10](archive/technical/10-themes-and-branding.md), [RFC 06](archive/technical/06-refine-controls.md) |
| Logo shape: `ThemeConfig.logo: { src, position, height }`, data-URI PNG or SVG only, drawn as `<image href>` | Must (shapes the logo item above) | RFC 10 |
| Explicit `fonts` export option, and escaping the family name in exported SVG | Must | RFC 10; tryopendata/openchart#147, #148 |
| E1: one-sided axis domain | Must | RFC 06 |
| E2: highlight works with an explicit `range` or `scheme`, muted color from the theme | Should | RFC 06, RFC 10 |
| E3: `AxisConfig.labelPrefix`, axis affixes in tooltips | Must | RFC 06 |
| E4: a diagnostic for observations outside an explicit domain | Should | RFC 06 (Publish check) |
| E5: `prefix` and `suffix` on endpoint labels | Must | RFC 06 |
| Scheme names resolved against the theme's palettes | Must | RFC 06, RFC 10 |
| A smaller embed runtime through separate entry points (today 280 KB gzipped for a chart; target 150 KB) | Should | [RFC 11](technical/11-export-and-embed-bundle.md) |
| A documented drawn callback on every instance, in place of `data-oc-render-gen` | Should | RFC 11 |
| Theme-level source prefix, header and footer text alignment, light and dark pairs for sequential and diverging palettes | Should | RFC 10 |
| A diagnostic naming notes dropped for an out-of-domain anchor; a tooltip title slot; italic and links in note text | Should | RFC 07 |
| Value labels on highlighted series only; `tickStep`; affixes on pie labels | Should | RFC 06 |
| Arc `innerRadius` honors its value | Bug | [RFC 05](archive/technical/05-chart-catalog.md), RFC 06 hole size; tryopendata/openchart#146 |

## Success criteria

| Metric | Target | Measurement |
| --- | --- | --- |
| Engine first | Every Must item above is released before the consuming spec begins its dependent work | Checked at the start of each spec |
| No workarounds | Zero places where the editor draws or restyles part of a published chart | Code review rule, plus a screenshot comparison of editor against export in CI |
| One picture | The editor canvas, PNG, embed and server render of each fixture chart match | Screenshot comparison across the four outputs |
| Locale | A German-locale fixture prints `1.234,5` and "März" in every output | Fixture test |
| No regressions | Each OpenChart upgrade passes OpenStudio's full e2e suite unchanged | CI |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
| --- | --- | --- |
| A selection mode can coexist with reader interactions in OpenChart's interaction model | Medium | Prototype it first; RFC 02's selection design depends on the answer |
| Browser-free PNG is achievable with an SVG rasterizer and embedded fonts | Medium | Render the theme fixtures with uploaded fonts and compare against browser output |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Engine work absorbs the time meant for the editor | High | High | The Must list is short and ordered by which spec needs it; everything else waits for evidence |
| An engine API designed for the editor is awkward for other OpenChart users | Medium | Medium | Design each as a general capability (a link on any chrome text, an image in any chrome slot), not an editor hook |
| Hierarchy charts are a larger piece of work than they look (labels, drill-down, color by depth) | Medium | Medium | Treemap only at first, single level plus one level of nesting |

## Open questions

- [x] Decided 2026-11-29: in OpenChart, so the CLI and other hosts get it. Does browser-free PNG belong in OpenChart (a rasterizing export) or in the OpenStudio server? Recommendation: in OpenChart's static package, so the CLI and other users get it.
- [x] Decided 2026-11-29: ship the list above; design partners correct it. Which locales first? The list above is a guess; the first design partners should set it.

## Handoff

### For technical planning

**Problem:** several planned features depend on engine capabilities that do not exist.
**Goal:** each capability lands in OpenChart ahead of the spec that needs it, and the editor never renders around a gap.
**Scope:** the Must have list above; the Won't have list is the boundary.
**Success criteria:** engine first, no workarounds, one picture, locale, no regressions (targets in the table above).

Where to start:

1. Open one issue per row of the work table in the OpenChart repository, each naming its consuming spec.
2. Prototype the selection mode against `src/Preview.tsx:139-174`, where edit and read modes are chosen and the chart remounts, since RFC 02 is the first consumer.
3. Implement locale in `formatNumber` and `formatDate`, where the argument already exists and is ignored.
4. Build one spec for each of the five unverified chart types and record the result in RFC 05.
5. Extend `StaticSpec` to tables, then add the image export to `TableInstance`.

Technical constraints: no breaking changes to existing specs without a migration (`migrateSpecV8` is the precedent); every new capability is expressible in the JSON spec.

Dependencies: the OpenChart release process.

### For design (ce:design)

Experience qualities: consistent, honest.
Reference products: Datawrapper, for editor and renderer behaving as one product.
Key interactions: selection feedback on the canvas (hover outline, selected state), which the engine draws and RFC 01 styles through theme tokens.
