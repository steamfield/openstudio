# 14. Live data

> **Status:** DRAFT
> **Author:** Riley Hilliard
> **Date:** 2026-11-27
> **Phase:** 2 (a desk can run on it)
> **Depends on:** 04 (recipe), 12 (server), 13 (publishing)
> **Size:** M
> **Design boards:** none yet on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z). Add boards there before interface work starts.

## TL;DR

Let a chart read its data from a link (a CSV URL or a Google Sheet) and update itself on a schedule, republishing when the data changes. Election nights, weekly indicators and running tallies are a main reason newsrooms pay for chart tools.

## Problem

### Who

A reporter maintaining a chart that changes: case counts, polling averages, a results table, a fundraising total. Often the numbers are kept in a Google Sheet that several people update.

### What

An author with a recurring dataset has to re-import and republish by hand every time the numbers change, so charts go stale or someone is assigned to babysit them.

### Evidence

- OpenStudio data is a one-time paste or upload. "Sample datasets are examples, not live data feeds" (`README.md`).
- Datawrapper accepts a Google Sheet link or external URL. It either has the chart fetch from the author's own CORS-enabled server, or caches a copy itself, refreshing every minute on the first day and hourly for the following 29 days.
- Flourish supports live data from a Google Sheet or public CSV with a republish interval in minutes, on the Publisher and Enterprise plans only.
- The research pass lists "live-updating data from a URL" among the ten table-stakes capabilities present in both products.
- "Replace data, keep this design" already exists and is carefully built (`replaceSource` in `src/project.ts:298-355`). Live data is that operation run automatically.

### Why now

It needs the server and publishing. Once both exist it is a modest addition that unlocks a whole category of work.

## Solution

### Jobs to be done

When my numbers change every day, I want the chart to follow the spreadsheet, so I update one place and every article is current.

- **Functional:** Link, set a schedule, forget.
- **Emotional:** I am not worried about a stale chart with my name on it.

### Core experience

In the Data step, the Link source takes a URL. For a Google Sheet, the author pastes the share link; the editor explains that the sheet must be viewable by anyone with the link and checks that it is. The data loads into the grid as any import does, and the recipe from RFC 04 applies on top.

A "Keep updated" control then appears with a schedule: off, every 5 minutes, every 15 minutes, hourly, daily. Beside it: "Last checked 2 minutes ago. Last changed yesterday 14:02." and a "Check now" button.

When the server fetches new data and it differs, it applies the data to the last published version of the chart, replays the recipe, re-renders and publishes a new version. Embeds pick it up on next load. The refresh never depends on the draft: an author's half-finished edits do not stop the live chart from updating, and are not published by it. The draft takes the same new data the next time nobody has it open. Someone who is editing sees "New data available" and chooses when to load it.

An optional "Updated" stamp can be shown in the chart's notes line, formatted in the chart's locale.

If the new data does not fit (a column the chart uses is gone, a number column now contains text), the server does not publish. The previous version stays live, the chart is flagged "Update failed" in the library, and the owner is notified in the app, and by email when email is configured.

#### Entry point

The Link source in the Data step. On a server, connecting a link reveals the "Keep updated" schedule beside it.

#### Happy path

1. The author pastes a Google Sheet link into the Link source. Rows appear in the grid.
2. They build and publish a bar chart, then set Keep updated to hourly.
3. A colleague adds a row to the sheet that evening.
4. Within the hour the published chart includes the new row. The notes line reads "Updated 27 Nov 2026".

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| The link is not publicly readable | "This sheet is private. Share it as 'Anyone with the link can view'." | Change sharing, retry |
| The source is unreachable at refresh time | Nothing changes for readers; after three consecutive failures the chart is flagged and the owner notified | Fix the source or switch to manual |
| A used column was renamed or removed | "Update failed: column 'Rate' is missing." Previous version stays live | Remap the column in the Data step |
| Values fail type checks | "Update failed: 3 values in 'Rate' are not numbers", with the values | Fix the source |
| The source is very large or slow | Refresh is abandoned at a size and time limit, with the limit stated | Reduce the source |

### What this is not

- Not real-time streaming. The shortest interval is 5 minutes.
- Not private data sources. No OAuth to Google, no database connections, no API keys in v1.
- Not alerts on data thresholds.

## Research

### Competitive patterns

| Product | Approach | Strength | Weakness |
| --- | --- | --- | --- |
| Datawrapper | Link a sheet or URL; either the reader's browser fetches from your CORS-enabled server, or Datawrapper caches and refreshes on a decaying schedule | The decaying schedule fits news events | Refresh stops after 30 days unless republished; the schedule is not adjustable |
| Flourish | Live Google Sheet or CSV with a republish interval in minutes | Explicit interval | Paid plans only |
| Google Sheets "Publish to web" chart | Always live | No effort | Looks like a spreadsheet chart |

### User expectations

Authors expect to paste a Google Sheet link. They expect the chart to never show broken data to readers. Both incumbents keep the last good version on failure, and so must OpenStudio. An explicit, adjustable schedule with a visible "last checked" time is clearer than Datawrapper's decaying one.

## Scope

### Must have (v1)

- [ ] Link source for a CSV URL and a link-shared Google Sheet, with a sharing check
- [ ] Schedule: off, 5 min, 15 min, hourly, daily; "Check now"
- [ ] Server-side fetch, recipe replay, validation and automatic republish
- [ ] Last good version stays live on any failure; chart flagged; in-app notification to the owner
- [ ] "Last checked" and "last changed" times in the editor and library
- [ ] Refresh publishes from the last published version plus the new data, independent of draft edits; drafts take the new data when nobody is editing

### Should have

- [ ] "Updated" stamp in the notes line
- [ ] Email notification on failure
- [ ] Client-side live mode: the embed fetches the CSV itself when the author's server allows it, for sub-minute freshness
- [ ] JSON sources with a path to the rows

### Won't have (this version)

- [ ] Private Google Sheets through OAuth. It needs a Google app registration for every install.
- [ ] Webhook-triggered refresh. The API in RFC 16 covers push updates.
- [ ] Database and warehouse connectors. A scheduled query that writes a CSV, or the API, covers this without storing credentials in the chart tool.

## Success criteria

| Metric | Target | Measurement |
| --- | --- | --- |
| Freshness | A change in the source is live within one schedule interval plus 60 seconds | Integration test with a mock source |
| Never broken | No published version ever contains data that failed validation | Integration tests for each failure case |
| Setup | 5 of 5 test users connect a provided Google Sheet and set a schedule without help | Moderated test |
| Load | 500 charts on an hourly schedule refresh without delaying saves in the editor | Load test |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
| --- | --- | --- |
| Link-shared Google Sheets can be fetched as CSV without authentication | High | This is how both incumbents work; confirm the export URL form and rate limits |
| The recipe from RFC 04 replays deterministically on new data | High | It is designed for this; property test with randomized sources |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| The server is tricked into fetching internal addresses | Medium | High | Resolve and block private and loopback ranges, follow no redirects to them, cap size and time; make the allowed hosts configurable |
| A source briefly returns partial data (a sheet mid-edit) and it gets published | Medium | Medium | Optional "require two identical fetches" setting; validation catches empty or truncated tables |
| Many charts refresh at once and starve the server | Low | Medium | Spread refreshes within the interval; one fetch per distinct URL |
| Google rate-limits the server | Medium | Medium | Cache by URL, back off, and report it as a failure state the author can see |

## Open questions

- [ ] Is 5 minutes the right floor? Election desks would ask for 1 minute. It is a configuration value; decide the default.
- [ ] Should auto-republish be a per-chart choice ("update the draft only, I'll publish")? Some desks want a human check on every change.

## Handoff

### For technical planning

**Problem:** recurring data means manual re-import and republish.
**Goal:** charts follow a linked source on a schedule and never show readers bad data.
**Scope:** the Must have list above; the Won't have list is the boundary.
**Success criteria:** freshness, never broken, setup, load (targets in the table above).

Where to start:

1. Add a `link` source type to the project envelope with URL, schedule and last-fetch metadata.
2. Run the refresh on the server with the shared project package: fetch, parse with the same importer the client uses (RFC 04), then apply `replaceSource` and `prepareProject` from `src/project.ts`. Their existing errors are the validation messages.
3. Add a scheduler table and a single worker loop in the server process. No separate queue service.
4. On success, produce the published artifact on the server. That needs chart rendering without a browser for the fallback image: `renderStaticSVG` from `@opendata-ai/openchart-vanilla/static` gives SVG; decide whether the fallback can be SVG to avoid a rasterizer.
5. Add fetch guards before anything else, and test them.

Technical constraints: fetches run only for charts whose owners enabled a schedule; outbound hosts can be restricted by configuration.

Dependencies: the recipe and importer from RFC 04, the server from RFC 12, publishing from RFC 13, and outbound network access from the server.

### For design (ce:design)

Experience qualities: transparent, safe.
Reference products: Datawrapper's live-updating options.
Key interactions: pasting a sheet link, the schedule control with last-checked time, the failure flag in the library.
