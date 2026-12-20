# 13. Publish and hosted embeds

> **Status:** Implemented on the [delivery branch](deliver-hosted-publishing.md), 20 December 2026. [Plan 28](28-publishing-to-cloudflare.md) defines storage and the optional demo. Restoring a draft from history belongs to plan 15.
> **Author:** Riley Hilliard
> **Date:** 2026-11-27
> **Phase:** 2 (a desk can run on it)
> **Depends on:** 11 (embed runtime), 12 (server), 21 (rendering without a browser)
> **Size:** L
> **Design boards:** on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), each at `project/<Name>.dc.html` (local mirror `plans/design/mocks/<Name>.dc.html`): `PublishHosted` (Publish, on a server).

## TL;DR

Add a Publish button that gives every chart a stable public URL on the organization's own server and an embed code to paste into a CMS. Republishing updates the chart everywhere it is embedded. This is the core loop of Datawrapper, and with it OpenStudio becomes a tool a newsroom can run its daily charts on.

## Problem

### Who

A reporter or producer who needs a chart in an article within the hour and has a CMS field that accepts an embed code. They cannot upload folders to a web server.

### What

After RFC 11 an author can download an embed folder, but someone still has to host it. Most authors cannot, so the chart never reaches the page, or it goes out as a static image with no interactivity and no way to correct it later.

### Evidence

- Datawrapper's fourth step is "Publish & Embed": one button, then embed variants (script, responsive iframe, iframe) and a share link. Each republish bumps a version in the URL.
- Flourish offers script embed, iframe, AMP and oEmbed.
- Both list responsive embed in what the research pass identified as table stakes.
- A correction to a published chart is routine in news. With image exports, a correction means re-exporting and re-uploading into every article. With a hosted embed it is one click.
- Flourish's free tier makes published projects public and duplicable along with their data by any Flourish user. Datawrapper's published charts live on Datawrapper's CDN. Organizations that care where their published data sits have no option from either below Enterprise.

### Why now

It is the first thing the server (RFC 12) is for. The embed runtime from RFC 11 already exists by this point, so this RFC is mostly the publish flow and URL design.

## Solution

### Jobs to be done

When my chart is ready, I want to press Publish and paste a code into my article, so readers see it and I can fix it later without touching the article.

- **Functional:** Publish, copy, paste, republish.
- **Emotional:** No dread about a typo in a published chart.

### Core experience

The Publish step gains a primary Publish button. Pressing it shows progress for a second or two, then the card changes to "Published" with:

- A public link to a standalone page with the chart, its title for link previews, and a preview image for social cards.
- Embed code, with the responsive version selected by default and "iframe" and "image link" as alternatives.
- Options that apply to the published chart: allow data download, follow the reader's dark mode, hide from search engines.

After publishing, any edit puts the chart in a visible "Unpublished changes" state in the editor's top bar and in the library. The published version does not change until the author presses Republish. Republishing keeps the same link and embed code. Each publish is kept as a numbered version; the Publish step lists them with date and author, and any earlier version can be viewed or restored as the working draft. Embed codes and links always use the stable address and never a version number, so old versions can be cleaned up without breaking an article. This list is the published part of the chart's history (RFC 15), not a second history.

Unpublish takes the chart down. Embeds then show a neutral "This chart is no longer available" panel at the same size, so articles do not break visually.

The library shows a Published or Draft badge per chart and can filter by it.

#### Entry point

The Publish button in the Publish step. Once a chart is published, the "Unpublished changes" indicator in the top bar links straight to Republish.

#### Happy path

1. The author presses Publish. Two seconds later the embed code is shown.
2. They paste it into the CMS. The chart appears in the article preview at the column width and resizes on a phone.
3. An editor spots a wrong label. The author fixes it; the top bar shows "Unpublished changes".
4. They press Republish. The article shows the corrected chart on next load. Nobody touched the CMS.

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| Publish fails (storage error) | "Not published. The previous version is still live." with the reason | Retry; the old version is untouched |
| Design checks have open errors | Publish still works; a confirmation lists the open checks | Fix or confirm |
| The CMS strips script tags | The docs and the Embed card explain the iframe alternative | Use the iframe code |
| A reader's browser blocks scripts | The static image with alt text | None needed |
| A chart is deleted while published | Deleting asks to unpublish first and says where it will stop appearing if known | Confirm |

### What this is not

- Not a CDN. The server serves published files with long cache headers; an organization can put its own CDN in front.
- Not view analytics. No tracking of readers in v1.
- Not access-controlled embeds. Published means public.
- Not scheduled or embargoed publishing.

## Research

### Competitive patterns

| Product | Approach | Strength | Weakness |
| --- | --- | --- | --- |
| Datawrapper | Publish creates static files at a versioned URL; the embed code is stable; "Embed with script" is recommended, with responsive iframe and iframe as alternatives; render flags by URL parameter | Published charts are static files, so they stay up and are fast | Files live on Datawrapper's domain unless you pay for Enterprise |
| Flourish | Publish, then script embed or iframe; free projects are public | Simple | Free projects are duplicable with their data |
| YouTube, Twitter embeds | Paste a URL; oEmbed expands it | Zero-effort in CMSs that support it | Needs CMS support |

### User expectations

Authors expect one button, a code to copy, and that republishing updates the embed. They expect published charts to load fast and stay up. Datawrapper's design choice to publish static, versioned files is the right one and is worth copying exactly: the editor can be down for an upgrade and every published chart still loads.

## Scope

### Must have (v1)

- [x] Publish, Republish and Unpublish actions
- [x] Stable public URL per chart and immutable numbered versions behind it
- [x] Standalone public page with title, description and preview image metadata
- [x] Embed codes: responsive script, iframe, direct image link
- [x] Static fallback (an image for charts and maps, an HTML table for tables) and alt text in every published chart
- [x] One server render path for every publish, whether it came from the editor, a data refresh or the API
- [x] Only the columns and rows the chart uses are published (RFC 20), and the Publish card says what ships
- [x] "Unpublished changes" state in the editor and library; Published and Draft badges
- [x] Version list with view. Restore is deferred to [15](15-teams-and-collaboration.md).
- [x] Per-chart options: data download, dark mode behavior, hide from search engines
- [x] Published pages cannot use the editor's session: sandboxed when served from the same hostname, on their own hostname when one is configured
- [x] Published charts keep the theme they were published with

### Should have

- [ ] oEmbed endpoint so pasting a chart link into a supporting CMS expands it
- [ ] A machine-readable data table in the page for assistive technology and crawlers
- [ ] "Where is this embedded" from referrer headers, opt-in
- [x] Publishing files to S3-compatible storage

### Won't have (this version)

- [ ] AMP. The iframe embed covers the pages that needed it.
- [ ] Password-protected or expiring links. Published means public in v1; drafts are shared inside the team through RFC 15.
- [ ] Reader analytics. It means tracking readers, which many self-hosters chose this tool to avoid.

## Success criteria

| Metric | Target | Measurement |
| --- | --- | --- |
| Publish time | Under 5 seconds from button to embed code for a typical chart | Timed in e2e |
| Embed weight | First render under 1 second on a simulated 4G phone for a line chart | Lighthouse run in CI on a published fixture |
| Durability | Published charts load while the application container is stopped, when files are on object storage or behind a cache | Scripted test |
| Correction loop | Republish is reflected in an embedded page within 60 seconds with no CMS change | e2e test |
| Self-service | 5 of 5 test users publish and embed into a provided test CMS page without help | Moderated test |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
| --- | --- | --- |
| The server can render fallback and preview images itself, with no headless browser | Medium | Live data (RFC 14) and the API (RFC 16) publish with no browser open, so the server has to render. Depends on browser-free PNG and static tables in OpenChart (RFC 21); test with uploaded theme fonts |
| Most CMSs accept a script embed or an iframe | High | Datawrapper's and Flourish's embed variants are the evidence; test in WordPress, Ghost and one enterprise CMS |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Author-supplied text or data runs script on the published origin | Medium | High | Published pages are sandboxed or on their own hostname and never receive cookies; text is rendered as text; a strict content security policy. Have this reviewed by someone who does web security before the first release |
| A runtime upgrade changes how old charts look | Medium | High | Each published version pins the runtime version it was published with; upgrading is an explicit republish |
| The embed URL changes when an organization moves domains | Low | High | Document setting the public URL once; support redirects from the old host |
| Storage grows without bound from versions | Medium | Low | Published versions are small static folders and are kept by default. An admin setting can prune old ones, never the current one. Nothing links to a version number |

## Open questions

- [ ] URL shape. Short random ids (`/c/8fK2p/`) are stable and unguessable. Title slugs are readable but change. Recommendation: random id with an optional slug suffix that is ignored for routing.
- [ ] Should Publish require all error-level checks to pass, as a workspace setting? Some desks would want that.

## Handoff

### For technical planning

**Problem:** finished charts cannot reach a web page without a developer.
**Goal:** one-click publishing to stable, static, versioned URLs on the organization's own server.
**Scope:** the Must have list above; the Won't have list is the boundary.
**Success criteria:** publish time, embed weight, durability, correction loop, self-service (targets in the table above).

Where to start:

1. Define the published artifact as exactly the folder RFC 11 produces. Publishing uploads that folder's contents to the server instead of zipping them.
2. Add a storage adapter with a filesystem implementation writing under the data folder as `published/{id}/{version}/`, plus a pointer for the current version.
3. Serve published files with a sandboxing content security policy by default, and from a second hostname when configured, with immutable caching on versioned paths and a short cache on the current pointer.
4. Add `publishedVersion` and `publishedAt` to chart metadata, and compute "unpublished changes" by comparing the saved project to the published one.
5. Add the public page template with metadata tags.

Technical constraints: published files must be plain static files that any web server can serve; nothing on the published origin reads cookies.

Dependencies: the embed runtime from RFC 11 and the server and storage from RFC 12.

### For design (ce:design)

Experience qualities: obvious, safe.
Reference products: Datawrapper's Publish & Embed step.
Key interactions: the Publish button and its state change, the "Unpublished changes" indicator, copy embed code, the version list.
