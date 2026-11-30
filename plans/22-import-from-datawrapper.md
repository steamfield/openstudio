# 22. Import from Datawrapper

> **Status:** DRAFT
> **Author:** Riley Hilliard
> **Date:** 2026-11-27
> **Phase:** 2 (a desk can run on it)
> **Depends on:** 05, 06, 07 (things to map onto), 10 (themes), 12 (server)
> **Size:** M
> **Design boards:** none yet on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z). Add boards there before interface work starts.

## TL;DR

Let a desk bring its existing Datawrapper charts with it. An author connects a Datawrapper account, picks charts or a folder, and gets editable OpenStudio drafts plus an honest report of what did and did not carry over. The first team OpenStudio has to win is a newsroom graphics desk, and what keeps a desk on Datawrapper is the archive it has already built there.

## Problem

### Who

A graphics editor deciding whether their desk can move. They have hundreds or thousands of Datawrapper charts, some updated weekly, and a house style their readers recognize.

### What

A desk that wants to switch has to rebuild every recurring chart by hand, so the cost of moving grows with every year it has used Datawrapper, and the switch does not happen.

### Evidence

- OpenStudio imports CSV, TSV, JSON and its own project files. It has no import from another chart tool.
- Datawrapper's API (v3) exposes chart metadata and data to a token holder. It has been metered since 2026-10-01; whether reads count against the quota was not confirmed in the research pass.
- Datawrapper's chart metadata is a JSON document with a `type` field and settings that correspond closely to the Refine and Annotate controls in RFCs 06 and 07.
- Switching cost is the standard reason teams stay on a tool they have complaints about. No interviews were done for this plan; this is the first thing to ask design partners.

### Why now

It comes once there is something worth moving to: the catalog, refine controls, annotations and themes exist, and the server gives imported charts a shared home. It should not wait longer than that, because a pilot desk's first question will be "what about our existing charts?"

## Solution

### Jobs to be done

When my desk moves to a new chart tool, I want our recurring charts to come with us, so we are not rebuilding last year's work.

- **Functional:** Connect, choose, import, review.
- **Emotional:** I can see exactly what changed, so I trust what I republish.

### Core experience

In the library, "Import" offers "From Datawrapper". The author pastes a Datawrapper API token (with a link to where to create a read-only one) and sees their Datawrapper folders and charts, with titles, types and last-edited dates. They select charts or a whole folder and choose an OpenStudio theme to apply.

Import runs in the background and produces a report with three groups. "Imported" charts carried over completely. "Imported with differences" lists each difference per chart in plain words ("Custom tooltip not imported", "Annotation 3 used a feature with no equivalent and was dropped"). "Not imported" names the chart type or feature that is unsupported.

Each imported chart is a draft; once RFC 15 adds folders they go in a folder named for the import, and before that the import report lists them. Opening one shows the chart beside a link to the Datawrapper original, so the author can compare before publishing. Nothing is published automatically and nothing on the Datawrapper side is changed.

Published Datawrapper embeds keep pointing at Datawrapper. The report says so, and lists which imported charts were published there, so the desk knows which articles would need a new embed code if it wants to move them.

#### Entry point

"Import" in the library, beside "New chart". On a new, empty server the library's empty state offers it directly: "Coming from Datawrapper? Bring your charts."

#### Happy path

1. A graphics editor pastes a read-only Datawrapper token and selects the folder "Weekly indicators" with 40 charts.
2. They choose the desk's theme and start the import.
3. The report shows 31 imported, 7 imported with differences and 2 not imported (both locator maps).
4. They open one of the seven, see that a custom tooltip was dropped, rebuild it in Annotate and publish.

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| The token is invalid or lacks read access | The message from Datawrapper, and which permission is needed | New token |
| Datawrapper's API quota is exhausted mid-import | The import pauses with what is done and what remains; nothing is lost | Resume later |
| A chart type has no equivalent | Listed under "Not imported" with the reason; its data can still be imported as a plain dataset | Rebuild by hand from the data |
| A chart uses a custom Datawrapper theme | Imported with the chosen OpenStudio theme; the report notes that theme styling was not carried over | Build the theme once in RFC 10's editor |
| The same chart is imported twice | The second import asks whether to skip, replace the draft or create a copy | Choose |

### What this is not

- Not a sync. Import is one-way and one-time per chart.
- Not embed redirection. An article that embeds a Datawrapper chart keeps showing the Datawrapper chart.
- Not theme import. Datawrapper themes are built by its staff and are not exposed in a form that can be converted.
- Not import from Flourish. Its API is an Enterprise feature, so most teams could not use it.

## Research

### Competitive patterns

| Product | Approach | Strength | Weakness |
| --- | --- | --- | --- |
| Notion, Linear | Importers for the tools people are leaving, with a report of what did not carry over | Removes the main objection to switching | Fidelity is never complete; the report has to be honest |
| Figma | Sketch import at the moment it mattered | Brought whole teams across | Maintained for years afterward |
| Flourish, Datawrapper | No import from each other | n/a | Switching means rebuilding |

### User expectations

People moving tools expect an importer and expect it to be imperfect. What they do not forgive is a chart that looks imported and is subtly wrong. The report, and the link back to the original for comparison, matter more than the match rate.

## Scope

### Must have (v1)

- [ ] Connect with a Datawrapper API token; the token is used for the import and not stored afterward unless the author asks
- [ ] Browse and select by chart or folder
- [ ] Import of chart type, data, column roles, title, description, notes, source, byline and alt text for the chart types in RFC 05's Must list
- [ ] Import of colors, axis ranges, number formats, sorting, and text and range annotations where they correspond
- [ ] Per-chart report in three groups, with every difference named
- [ ] Imported charts are drafts in a dated folder with a link to the original
- [ ] Resumable imports

### Should have

- [ ] Tables and choropleth maps
- [ ] A list of which imported charts were published on Datawrapper, with their embed URLs
- [ ] Re-import that updates a draft the author has not edited
- [ ] Import from an exported file for teams that cannot issue a token

### Won't have (this version)

- [ ] Flourish import. No API below Enterprise.
- [ ] Theme conversion. Themes are rebuilt once, by hand.
- [ ] Two-way sync or scheduled re-import. It would make OpenStudio a client of Datawrapper.
- [ ] Locator maps. OpenStudio has no equivalent type.

## Success criteria

| Metric | Target | Measurement |
| --- | --- | --- |
| Carry-over | Of a pilot desk's last 50 charts of supported types, at least 80% import with no manual fix needed | Review with the desk |
| Honest report | 0 differences found by the desk that the report did not list | Same review |
| Time saved | Importing and checking a chart takes under a quarter of the time of rebuilding it | Timed on ten charts |
| Safe | 0 writes to the Datawrapper account | Token scope plus a test that the importer issues only read requests |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
| --- | --- | --- |
| Datawrapper's API returns enough metadata to reconstruct common charts | Medium | Fetch twenty real charts from a design partner's account and map them by hand before building |
| Read requests are free or cheap enough under the metered API | Low | Check the current terms; if reads are metered, show the expected cost before an import starts |
| Desks want their archive, not only their recurring charts | Medium | Ask design partners; if only recurring charts matter, selection by chart is enough |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Datawrapper changes or restricts its API | Medium | High | Keep the file-based import path as a fallback; the importer is isolated from the rest of the product |
| Imported charts look right and are wrong (a different sort, a dropped filter) | Medium | High | Every setting that was not mapped is listed; unmapped settings are never silently defaulted |
| The importer chases full fidelity forever | High | Medium | Scope is the Must chart types and the listed settings; everything else is reported, not built |
| Terms of service restrict automated export | Low | High | Read Datawrapper's terms before building; the author uses their own token on their own content |

## Open questions

- [ ] Can the import run in the browser-only build, or does Datawrapper's API require a server to call it? If browser calls are blocked, this is a server-only feature.
- [ ] Should imported charts keep a visible "Imported from Datawrapper" marker after their first edit?

## Handoff

### For technical planning

**Problem:** a desk's existing charts are the cost of switching.
**Goal:** one-way import of Datawrapper charts into editable drafts with a complete report of differences.
**Scope:** the Must have list above; the Won't have list is the boundary.
**Success criteria:** carry-over, honest report, time saved, safe (targets in the table above).

Where to start:

1. Collect twenty real charts' metadata from a design partner and write the mapping table by hand: Datawrapper type and setting on one side, an operation from RFC 20 on the other.
2. Build the importer as a pure function from Datawrapper metadata and data to a list of operations plus a list of unmapped settings. The unmapped list is the report.
3. Apply the operations to a new project through the operations package, so an imported chart is valid by construction.
4. Add the token screen, the browser and the report on top.

Technical constraints: read-only requests; the token never appears in a project file, log or export.

Dependencies: Datawrapper's API v3, the operations package from RFC 20, the chart registry from RFC 05.

### For design (ce:design)

Experience qualities: transparent, safe.
Reference products: Linear's and Notion's importers.
Key interactions: selecting charts and folders, the three-group report, comparing an imported chart with its original.
