# 10. Themes, branding and locale

> **Status:** DONE (2026-12-01). Shipped in seven phases per the execution plan [sprint-themes.md](sprint-themes.md) and the [technical RFC](technical/10-themes-and-branding.md); final review fixed; merged to main.
> **Technical RFC:** [technical/10-themes-and-branding.md](technical/10-themes-and-branding.md) (reviewed 2026-11-29)
> **Execution plan:** not written yet; write it from the RFC under `ce:deliver` when work starts
> **Author:** Riley Hilliard
> **Date:** 2026-11-27
> **Phase:** 1 (core editor, no server)
> **Depends on:** 01, 02 (Layout tab), 06 (palettes), 11 (the shared mount module and font export, per the technical RFCs), 21 (logo, title font, locale)
> **Size:** L
> **Design boards:** on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), each at `project/<Name>.dc.html` (local mirror `plans/design/mocks/<Name>.dc.html`): `Layout` (Layout); `ThemeColors` (Theme editor, colors); `ThemeType` (Theme editor, type and brand); `ThemeDialogs` (Theme notices, delete and import); `ThemeChecks` (Palette contrast and colorblind flags, phase 4); `ThemePhone` (Theme editor on a phone).

## TL;DR

Ship a self-serve theme editor: fonts, palettes, colors, logo and footer defaults, saved once and applied to every chart. Add dark mode and an output locale. Datawrapper sells custom themes as a $499 per month add-on built by its support team, so a free editor is the clearest reason for an organization to choose OpenStudio.

## Problem

### Who

Two people. The designer or developer who defines what their organization's charts look like, once. And every author after them, who should get that look without thinking about it.

### What

Every chart OpenStudio produces looks like OpenStudio, and there is no way to change that short of editing JSON. An organization cannot publish charts in its own typeface and colors, which rules the tool out for any publication with a visual identity.

### Evidence

- Every document is created with the `clarity` theme, hard-coded (`src/patterns.ts:20`, `src/Workbench.tsx:251`). There is no theme control anywhere in the UI.
- Dark mode is forced off at all three mount points (`src/Preview.tsx:128`, `:136`, `:140`), although OpenChart supports `auto`, `force` and `off`.
- OpenChart's `ThemeConfig` is plain JSON covering categorical, sequential and diverging palettes, background, text, gridline and axis colors, and annotation colors. `exportSVGWithFonts` exists for embedding fonts in exports. The theme model is there; only the editor is missing.
- OpenChart's `formatNumber` and `formatDate` accept a locale argument that is documented as "currently unused, reserved for i18n". Output is US-formatted only.
- Datawrapper: five built-in themes; custom themes (fonts, palettes, logos, header and footer layout, dark variants) are built by its support team, as a $499 per month add-on with $299 per extra theme, on Pro or higher. Output in more than 50 locales.
- Flourish: one theme on the quote-only Publisher plan, several on Enterprise.
- Limited design customization is the most-cited drawback of Datawrapper on review sites, per the research pass (low confidence, from aggregator snippets).

### Why now

Phase 1 produces charts worth publishing. Without themes they cannot be published under anyone's brand, so the rest of Phase 1 would stay a demo.

## Solution

### Jobs to be done

When I set up OpenStudio for my organization, I want to define our chart style once, so every chart anyone makes is on brand without effort.

- **Functional:** Set fonts, colors, logo; save; apply.
- **Emotional:** Our charts look like ours.

For the author: when I make a chart, I want it to already look right, so I only think about the data.

### Core experience

The Layout tab has a Theme picker listing built-in themes and the organization's own, with a small preview of each. Below it: a dark mode setting (light, dark, follow the reader's device), an output locale, and footer toggles (logo, source line, attribution, "Get the data" link).

"Edit themes" opens the theme editor, a full screen in the editor shell's layout: the theme list on the left, a live sheet in the center and the settings in the inspector on the right (`ThemeColors` and `ThemeType` boards), showing four reference charts at once: a multi-series line, a bar chart, a choropleth and a table. A theme has:

- Typography: a font for titles and one for everything else, from bundled fonts or uploaded WOFF2 files, with size and weight for title, description, axis labels and notes. The separate title font needs an engine addition (RFC 21).
- Colors: background, text, gridlines; a categorical palette as an ordered list of swatches; sequential and diverging palettes; the muted color used by Highlight mode. A dark variant is generated and can be adjusted.
- Brand: a logo file, its position and size; default source prefix; whether attribution to OpenStudio shows. The logo needs an engine addition too (RFC 21), so that it appears in every export and embed.
- Layout: text alignment, spacing between header, plot and footer.

The palette section shows a colorblind simulation and flags pairs that become indistinguishable. A theme can be exported and imported as a JSON file, which is also how a self-hoster keeps themes in version control.

One theme is marked as the default for new charts. When a theme changes, a chart that uses it shows "Theme updated" with an Apply button the next time it is opened. Nothing changes until the author applies it, so opening a chart never creates unpublished changes by itself. Published charts keep the theme they were published with. A style owner rolling out a rebrand uses "Republish all charts using this theme" (RFC 15).

#### Entry point

Authors meet themes in the Theme picker on the Layout tab. Style owners reach the theme editor from "Edit themes" in that picker.

#### Happy path

1. A designer opens the theme editor, duplicates "Clarity" and names it "Herald".
2. They upload two font files, paste six brand colors into the categorical palette and reorder them.
3. The colorblind view flags two colors as too close. They adjust one.
4. They upload a logo, set it bottom right, mark the theme as default and save.
5. An author creates a chart the next day. It is in Herald's fonts and colors with the logo in place.

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| Font file is not a web font or has no license to embed | The file is rejected with the accepted formats; a note explains that fonts are embedded in exports | Upload WOFF2 |
| Palette color fails contrast against the background | The swatch is flagged with its ratio | Adjust, or accept for non-text use |
| A chart references a theme that was deleted | The chart renders with its last saved copy of the theme and a notice | Pick another theme |
| Locale not yet supported by the engine | The locale is absent from the list | Use a supported one |

### What this is not

- Not theming of the editor's own chrome (RFC 01).
- Not per-chart free styling. A chart picks a theme and adjusts within it through Refine.
- Not CSS injection. Themes are OpenChart `ThemeConfig` data.
- Not translation of the editor interface.

## Research

### Competitive patterns

| Product | Approach | Strength | Weakness |
| --- | --- | --- | --- |
| Datawrapper | Themes built by staff from a brief; authors pick one in Layout; dark mode and locale in the same tab | Results are polished and consistent | $499 per month, not self-serve, changes go through support |
| Flourish | Theme editor on paid plans: palette, a Google font, logos | Self-serve | One theme below Enterprise; no public price |
| Figma, Canva | Brand kits with colors, fonts and logos | The model designers already know | Not chart-aware |

### User expectations

Authors expect to pick a theme and be done. Designers expect a brand kit: colors, fonts, logo. OpenStudio should meet both expectations and exceed the incumbents in one place: the designer sees four real chart types update live while editing, which neither product offers.

## Scope

### Must have (v1)

- [x] Theme picker in Layout; default theme for new charts
- [x] Theme editor: fonts (bundled and uploaded), text sizes, background, text and gridline colors, categorical, sequential and diverging palettes, logo, footer defaults (diverging palettes are not editable in this version)
- [x] Live preview on four reference charts
- [x] Dark mode setting per chart, with a generated dark variant per theme
- [x] Output locale per chart, with a default per theme, for the locales OpenChart supports (RFC 21)
- [x] Theme import and export as JSON
- [x] Three built-in themes besides Clarity
- [x] Fonts and logo embedded in every export

### Should have

- [x] Colorblind simulation and palette warnings (red-green and contrast warnings on the categorical palette; a "Colors as seen with" preview is not built)
- [x] "Apply theme to all my charts"

### Won't have (this version)

- [ ] Print themes with CMYK colors. Print production is out of scope across the product.
- [ ] Per-theme chart-type defaults (for example, "bars are always horizontal"). It couples themes to the catalog; revisit when teams ask.
- [ ] A theme marketplace or gallery. Importing and exporting JSON is enough to share themes.

## Success criteria

| Metric | Target | Measurement |
| --- | --- | --- |
| Brand match | A designer reproduces the chart style of three real publications closely enough that a colleague cannot tell which tool made the chart at a glance | Side-by-side review |
| Setup time | A theme with two fonts, a palette and a logo is built in under 15 minutes | Timed task |
| Zero effort for authors | A new chart uses the default theme with no action | e2e test |
| Export fidelity | PNG, SVG and embed output render the theme's fonts on a machine that does not have them installed | CI render test in a clean container |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
| --- | --- | --- |
| `ThemeConfig` covers what the theme editor needs | High | Checked against 9.2.2: sizes and weights are covered. A separate title font and a logo image are not, and are tracked in RFC 21 |
| Free self-serve themes are a strong enough reason to switch | Medium | Ask three Datawrapper-using organizations what their theme cost and how long changes take |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Locale, the logo and the title font all need engine work in OpenChart | High | High | They are Must items in RFC 21, scheduled before this spec starts |
| Uploaded fonts raise licensing questions for exports and embeds | Medium | Medium | State plainly at upload that the font ships inside every export; keep fonts out of publicly listable paths |
| Theme changes silently alter published charts | Medium | High | A published chart keeps the theme snapshot it was published with until someone republishes (RFC 13) |
| Theme storage has nowhere to live before the server exists | High | Low | Store themes in the local library store (RFC 03) behind the same interface; the server adopts it later |

## Open questions

- [x] Should a chart store a reference to a theme, a copy, or both? Decided: both. The reference allows updates; the copy keeps exported JSON portable and old charts stable.
- [x] Which three built-in themes? Decided 2026-11-29: Broadsheet (serif editorial), Wire (compact) and High contrast.

## Handoff

### For technical planning

**Problem:** one hard-coded theme, no dark mode, no locale.
**Goal:** organizations define their chart style once and every author gets it by default.
**Scope:** the Must have list above; the Won't have list is the boundary.
**Success criteria:** brand match, setup time, zero effort for authors, export fidelity (targets in the table above).

Where to start:

1. Read OpenChart's `ThemeConfig`, `adaptTheme` and `clarity` exports to list exactly what a theme can express today.
2. Add a `themes` collection to the store from RFC 03 and a `themeId` to the project envelope (version 2). Resolve the theme into `spec.theme` wherever a spec is rendered or exported, as the hard-coded `clarity` is today.
3. Replace the three `darkMode: 'off'` literals in `src/Preview.tsx` with a value from the chart's settings.
4. Build the theme editor as its own route. Its preview sheet mounts four fixed specs from `src/patterns.ts` with the draft theme.
5. Use `exportSVGWithFonts` for SVG export and confirm PNG export rasterizes with the theme font loaded.

Technical constraints: A theme is `ThemeConfig` data and nothing else; fonts must embed in every export.

Dependencies: a color-vision simulation function for the Should item.

### For design (ce:design)

Experience qualities: powerful, transparent.
Reference products: Figma and Canva brand kits for the mental model, Datawrapper's Layout tab for the author's side.
Key interactions: the live four-chart preview, palette editing with drag reorder, font upload, setting the default.
