# 11. Export and the self-contained embed

> **Status:** Phases 1–3 shipped 1 December 2026. [Themes](archive/sprint-themes.md) added dark mode and fonts. [Table output](archive/friction-improvements/06-table-output.md) uses a PNG fallback. Static HTML tables remain open in phase 4.
> **Technical RFC:** [technical/11-export-and-embed-bundle.md](technical/11-export-and-embed-bundle.md) (reviewed 2026-11-29)
> **Execution plan:** [sprint-export-embed.md](archive/sprint-export-embed.md) (phases 1 to 3, done 2026-12-01)
> **Author:** Riley Hilliard
> **Date:** 2026-11-27
> **Phase:** 1 (core editor, no server)
> **Depends on:** 02 (Publish step), 05, 06 and 07 (they land first; see the technical RFC). Theme fonts in exports arrive with 10, which lands after this
> **Size:** M
> **Design boards:** on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), each at `project/<Name>.dc.html` (local mirror `plans/design/mocks/<Name>.dc.html`): `Publish` (Publish, browser only); `PublishHosted` (Publish, on a server); `RenderError` (Chart could not be drawn); `PublishSized` (Publish, image at a social card size); `PublishVariants` (Publish variants: iframe, progress, refusals); `EmbedPage` (The reader's embed page); `PhoneSheets` (Chart type, Annotate and Publish on a phone).

## TL;DR

Build the Publish step for people with no server: image export with real options, and a "Download embed" that produces a small folder an author can upload to any web host and drop into an article as a responsive, interactive chart. The embed runtime built here is the same one the hosted publishing in RFC 13 serves.

## Problem

### Who

An author who has finished a chart and needs it in an article, a slide or a social post. Also a developer at a small publication who can upload files to a web server but will not run a service.

### What

An author's only outputs are a single SVG or PNG at whatever size the canvas happens to be, so they cannot put an interactive chart on a web page or produce an image at the size a platform requires.

### Evidence

- Export is a format select (SVG, PNG, CSV) and a button. There are no size, scale or background options, and the file is always named `openchart.svg` or `openchart.png` (`src/Workbench.tsx:287-312`, `:406-426`).
- There is no embed of any kind. `README.md`: "There are no cloud projects, accounts, collaborative sessions, public share links or publishing APIs."
- OpenChart already exports `exportPNG` with options, `exportJPG`, `exportSVGWithFonts`, a GIF module, and `renderStaticSVG` for rendering without a browser DOM. The editor calls only the basic SVG and PNG paths.
- Datawrapper: PNG on the free plan; SVG and PDF on Pro; embed as script, responsive iframe or plain iframe; hosting the published files yourself is Enterprise-only.
- Flourish: image and SVG export start at the Presenter plan; HTML export at the quote-only Publisher plan.

A downloadable, self-hostable embed is a paid or enterprise feature in both products. Here it needs no backend at all.

### Why now

It gives Phase 1 a complete path from data to a published interactive chart, before any server exists. And the embed runtime is the riskiest shared piece of Phase 2, so building it early against static files derisks hosted publishing.

## Solution

### Jobs to be done

When my chart is done, I want to get it out in the form my destination needs, so I can publish without asking a developer.

- **Functional:** Pick a format, get a file or a snippet.
- **Emotional:** It looks exactly like what I saw in the editor.

### Core experience

The Publish step shows the chart at its chosen width, the list of design checks (the diagnostics that used to be the Review tab), and two cards. It also says what data leaves with the chart: only the columns the chart uses, after filters.

Image: format (PNG, SVG, JPG, PDF), width from presets or a custom value, scale (1x, 2x, 3x), background (theme or transparent), and "Chart only" to drop the title and footer for use in a layout that supplies its own. Presets include the canvas sizes plus "Social card 1200 × 630" and "Square 1080". A live thumbnail shows the result. The file is named from the chart title.

Embed: "Download embed" produces a zip containing `index.html`, the chart's data and settings, the runtime script, the fonts and a static fallback image. Below the button are two snippets to copy: a responsive embed (a script tag that sizes the chart to its container and its content) and a plain iframe. The author replaces one placeholder URL with wherever they uploaded the folder. A "Test locally" link opens the embed in a new tab from the browser's memory so the author can check it before uploading.

The embed is responsive, follows the reader's dark mode setting if the chart allows it, includes the alt text, shows a static image if scripts are blocked, and offers "Get the data" as a CSV download if the author turned that on.

#### Entry point

The Publish step, third in the top bar. The export controls in today's header are removed, so this is the only place output is produced.

#### Happy path

1. The author opens Publish. Two checks are listed; they dismiss one and fix the other.
2. They choose PNG, "Social card", 2x, and download `amazon-pulls-away.png`.
3. They press Download embed, unzip it and upload the folder to their site.
4. They copy the responsive snippet into the CMS, replacing the URL. The chart appears in the article and resizes on a phone.

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| The chart has a render error | Export and embed are disabled with the error | Fix in Visualize |
| The format is not available for this type (SVG for a table) | The option is disabled with the reason | Choose PNG |
| Export exceeds a browser canvas size limit at 3x | "Too large at 3x. Largest available: 2x" | Lower the scale |
| The embed is opened from a `file://` path | The static fallback image shows, with a note in the page source | Upload to a web server |

### What this is not

- Not hosting. OpenStudio serves nothing here; the author uploads the folder. Hosted links are RFC 13.
- Not live data. The embed carries a snapshot (RFC 14).
- Not print production: no CMYK, no bleed, no millimetre sizing.
- Not video export.

## Research

### Competitive patterns

| Product | Approach | Strength | Weakness |
| --- | --- | --- | --- |
| Datawrapper | "Publish & Embed" step: a publish button, then embed code variants (script, responsive iframe, iframe) and PNG, SVG and PDF downloads; render flags for plain, transparent, dark and static | One screen, obvious order | SVG and PDF are paid; self-hosting output is Enterprise |
| Flourish | "Export & publish" with a publish action, embed code and downloads | Similar | HTML export is on a quote-only plan; SVG can omit headers and legends |
| Observable | Download as HTML or embed a cell | Portable | Developer audience |

### User expectations

Authors expect a final step that offers a snippet to paste and an image to download. They expect the responsive embed to resize itself. Datawrapper's option names (plain, transparent, dark) are known to its users, so the embed accepts the same names as URL parameters.

## Scope

### Must have (v1)

- [ ] Publish step with design checks, Image card and Embed card
- [ ] A statement in Publish of exactly which columns and rows ship, limited by default to what the chart uses
- [ ] PNG and SVG export with width, scale, background and chart-only options; files named from the title
- [ ] Size presets including social card and square
- [ ] Embed runtime: a standalone script that renders a chart, table or map from a saved spec, responsive, with dark mode, alt text and reader interactions
- [ ] "Download embed" zip with fonts and a static fallback: an image for charts and maps, an HTML table for tables
- [ ] Responsive snippet with automatic height, and an iframe snippet
- [ ] Local test of the embed before download

### Should have

- [ ] PDF and JPG export
- [ ] Copy image: the PNG to the clipboard, for pasting into chat, docs and slides during review
- [ ] GIF export for charts with animation or playback
- [ ] "Get the data" link in the embed, opt-in, with its own column list
- [ ] URL parameters `plain`, `transparent`, `dark`, `static`

### Won't have (this version)

- [ ] oEmbed and AMP. Both need a server.
- [ ] A web component embed. The script-plus-iframe pattern isolates styles with less risk; revisit with RFC 13.

## Success criteria

| Metric | Target | Measurement |
| --- | --- | --- |
| Embed works anywhere | The downloaded folder renders correctly from three kinds of host: a plain static server, a subpath, and an object storage bucket | e2e test serving the zip from each |
| Fidelity | The embed and the PNG match the editor canvas at the same width, within anti-aliasing differences | Screenshot comparison in CI |
| Size | Runtime script under 150 KB compressed for a basic chart; map and table code loaded only when needed | Bundle size check |
| No-script fallback | With scripts disabled, the fallback image and alt text appear | e2e test |
| Self-service | 4 of 5 test users get an embed onto a provided test page without help | Moderated test |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
| --- | --- | --- |
| Authors without a server can upload a folder somewhere | Medium | True for developers and small sites, not for most reporters; RFC 13 is the answer for the rest |
| OpenChart's vanilla package can be bundled into a small standalone runtime | Medium | Build the runtime first and measure before designing the UI |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| The embed and the editor drift apart because they mount charts through different code | Medium | High | One shared mount module used by both `Preview` and the runtime |
| Automatic iframe height is fragile across CMSs | Medium | Medium | Follow the established pattern: the frame posts its height to a small parent script; the plain iframe with fixed height is the fallback |
| A second build target complicates the Pages deploy | Medium | Low | Add it to the same Vite build; cover it with an e2e test in the same change, per the repo rule that build changes ship with a test |
| An embed ships data the author thinks is hidden | Medium | High | Embeds and published charts carry only the columns the chart uses, after filters (RFC 20). Publish states what ships: "3 of 9 columns, 48 of 212 rows". "Get the data" is opt-in with its own column list |

## Open questions

- [ ] Does PDF export need vector output, or is an image inside a PDF acceptable for v1?
- [ ] Should the zip include the editable project file so the embed folder doubles as a backup? It makes the source data public if uploaded, so default to no.

## Handoff

### For technical planning

**Problem:** two fixed-size image formats and no way onto a web page.
**Goal:** a Publish step that outputs sized images and a portable interactive embed, with no backend.
**Scope:** the Must have list above; the Won't have list is the boundary.
**Success criteria:** embed works anywhere, fidelity, size, no-script fallback, self-service (targets in the table above).

Where to start:

1. Extract the mount logic from `src/Preview.tsx:102-174` (the `createChart`, `createTable`, `createGeoMap` and reader wiring) into a module with no React dependency.
2. Add a second Vite entry, `embed`, that loads a spec from a JSON file next to it and calls that module with dark mode set from the spec and the reader's preference. Measure its size.
3. Write the parent-page script that creates the iframe and listens for height messages.
4. Build the zip in the browser from the built runtime assets, the spec, the theme fonts and a PNG from the existing export path.
5. Replace `download()` (`src/Workbench.tsx:287-312`) and the header export controls with the Image card, passing options through `PreviewHandle.export` (`src/Preview.tsx:81-89`) to OpenChart's `exportPNG` and `exportSVGWithFonts`.

Technical constraints: No server; the embed runs from any static host, including a subpath.

Dependencies: a zip writer (shared with RFC 03's backup).

### For design (ce:design)

Experience qualities: obvious, safe.
Reference products: Datawrapper's Publish & Embed step.
Key interactions: the size preset picker with live thumbnail, copy snippet, test locally.
