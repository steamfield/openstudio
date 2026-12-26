# 36. Live charts

> **Status:** DRAFT, 26 December 2026, revised after [review](#review)
> **Author:** Riley Hilliard
> **Phase:** 2 of 2 for agent-made charts in someone else's site. Phase 1 is [35 · Charts in a site's repository](35-charts-in-a-repo.md)
> **Depends on:** 35, 13 and 28 (publishing, shipped and privately tested), 12 (accounts, shipped)
> **Technical RFC:** [36 technical design](technical/36-live-charts.md) · **System diagram:** [36 architecture](technical/36-architecture.md)
> **Size:** XL, in five stages
> **First user:** OpenData Labs. Its half is `plans/2026-12-26-live-studio-charts-in-labs.md` in the opendata repository

## TL;DR

A chart is made, edited and published in OpenStudio, and a site embeds it. Fixing the chart and pressing Republish changes every page that shows it, with no commit or deploy. A person can do most of this today on their own server. This plan adds what is missing to make it the normal way to work: agents that can publish within limits, embeds that look like part of the page, drafts you can see in place, and a way to review and undo a live change. With live data, import and roles, which have their own plans, it makes OpenStudio a full alternative to Datawrapper.

## Problem

### Who

- **The author.** They wrote the article with an agent and own what it says. After it is live, a reader finds a wrong label. They want to fix the label, not run a build.
- **The agent.** It makes the chart and the page. It needs to place a chart before the page is public, and it must not be able to change what readers see without someone knowing.
- **The site's developer.** They maintain a theme, a dark mode, a layout and a performance budget. They refuse embeds that ignore those.
- **The desk.** Three to thirty people comparing this with Datawrapper. They ask who can publish, what was live yesterday, and what happens when the server is down.

### What

Phase 1 keeps a chart in the site's repository, so every correction is a commit and a deploy, and the author needs the repository on their machine. That suits a developer writing an article. It doesn't suit an editor on a phone at night, a site on WordPress, or a chart used on five pages.

Publishing exists for those cases, but six gaps stop a site from relying on it.

| Gap | What happens today |
| --- | --- |
| Agents can't publish | The MCP server has no publish tool, and an agent token can change every chart or nothing. There are no scopes |
| The embed ignores the page | It follows the reader's device for dark mode. On a site with its own light and dark switch, a white chart sits in a dark page |
| The page jumps | The loader replaces the space with an empty frame that grows when the chart arrives. The snippet has no text or image for crawlers, readers without scripts, or print |
| Drafts are invisible | An unpublished chart can't be shown in a draft page or to a colleague without an account |
| A live change can't be reviewed or undone | "Unpublished changes" doesn't say which. Twenty earlier versions can be viewed, and none can be restored |
| There is no public server | A private trial passed on 20 December. Nothing is reachable by readers yet |

### Evidence

- The loop itself works. The private trial published, corrected and took down charts, and the server keeps the previous version live if a publish fails ([record](archive/deliver-hosted-publishing.md)).
- OpenData Labs has a site-wide light and dark switch, starts in dark, and has published 26 articles with charts. It is the case the current embed fails.
- Corrections are routine: 76 commits changed Labs chart files between 1 September and 25 December 2026. How many came after an article was live hasn't been counted.
- Datawrapper's dark mode has the same limit. Its help page says there is "no way for Datawrapper embeds to automatically 'know'" the page's mode, and asks sites to script it.
- No desk outside this project has been interviewed for this plan. The desk's needs come from Datawrapper's plans and from RFC 13 and 15.

### Why now

Publishing, accounts, storage and backups have shipped, so what remains is the part people touch. Datawrapper began charging for API use in October 2026 and reserves self-hosted publishing for Enterprise. Phase 1 will have taught us how a person and an agent share a chart.

## Solution

### Jobs to be done

When something in my live chart is wrong, I want to fix it where I made it and have every page follow, so a correction takes a minute and I'm not afraid of it.

- **Functional:** make, preview in place, publish, correct, undo.
- **Emotional:** nothing changes in public unless I or an agent I allowed did it, and I can put it back.

### Principles

1. **Saving is private and publishing is public.** No save reaches a reader.
2. **One chart has one home.** It is a file in the repository or a chart on the server, never both.
3. **Phase 1's seam doesn't move.** The agent's calls, the id and the line in the page stay the same when a site switches.
4. **Readers never depend on the editor's server.** Published files are static.
5. **An agent may publish and republish, but never someone else's unfinished work.** Its connection says so, every change it makes is named, and any of them can be undone.

### Core experience

#### Switch a site to live charts

An admin creates the site's connection once:

```sh
openstudio login https://studio.example.org
openstudio init site/charts --server https://studio.example.org
```

`login` opens the browser, where the member names the connection and chooses what it may do. `init` adds one field, `"server"`, to the folder's `openstudio.json`. From then on `openstudio mcp site/charts` makes charts on that server. The agent sees the same tools, ids and replies.

Charts already in the folder stay files, and the agent and the page keep using them as before. The agent can still ask for a file when a chart should be reviewed in git. `openstudio push budget--by-year` moves one to the server under the same id and leaves a small link file in its place. The page's line doesn't change.

#### The agent makes a chart, and the draft page shows it

```text
Created Column "Spending doubled in ten years"
Chart: budget--by-year   Revision: 1   Not published
Place it: <ChartFigure chart="budget--by-year" />
Edit: https://studio.example.org/#/chart/budget--by-year
[report] [picture]
```

On the site's development server the line draws a **preview**, if the connection may make preview links: the chart as saved right now, marked "Draft". It updates a few seconds after each save, from anyone. Nothing is public. A production build stops if a page uses a chart that isn't published, and names it.

To show a draft to someone without an account, press **Copy preview link** in the Publish step. The link shows only that chart, expires in seven days unless the author picks otherwise, and can be revoked.

#### Publish

The author presses Publish, or tells the agent to ship the article. An agent whose connection may publish does it in one call:

```text
Published "Spending doubled in ten years", version 1.
Link: https://cdn.example.org/c/Ab3dEfGh9k/
Updated site/charts/charts/budget--by-year.link.json
```

If the author publishes from the editor instead, `openstudio link --refresh` updates the link file. It needs no password, so a site's build or a daily job can run it.

The link file holds what the page needs at build time: the address, title, alt text, sizes and fallback image. The build needs no network, and the text is in the page for search engines and screen readers.

#### The embed belongs to the page

A reader sees a chart that looks like the rest of the article.

- It is light or dark when the page is, and switches with it.
- The space is reserved at the right height, so text doesn't move.
- Before it loads, without scripts and in print, there is a picture with alt text.
- It loads when the reader gets near it.

Sites without a component use the snippet from the Publish step. It follows a page that declares its color scheme in CSS, and one attribute covers the pages that don't. Tools that ask for an address, such as WordPress and Notion, can find the embed from the public link through oEmbed. Some of them allow only addresses on their own list, and the docs say which we tested.

#### Correct a live chart

1. A reader reports a wrong label. The author opens the chart from the library, on any computer.
2. They fix it. The top bar shows "1 unpublished change".
3. The Publish step lists it, with the live chart and the draft side by side: "Label on 2021 changed".
4. They press Republish. Every page shows the new version, usually within a minute and at most two.

An agent asked for the same fix does all of it:

```text
Republished "Spending doubled in ten years", version 4.
Changed since version 3: label "2021".
```

The library and the editor show "Republished by Claude on my laptop, 14:02".

One case stops it. If the author has changes in the draft that aren't live yet, republishing would put their unfinished work in public:

```text
Saved revision 9. Version 3 is still live.
A person changed these since version 3, and they aren't live: title, note "Pandemic year".
If the author wants them published too, send this again with "accept": ["title", "note"].
```

New connections may publish unless the member unticks it. Connections made before this plan may not, until someone allows it.

#### Undo

Each version in the list has **View** and **Restore**. Restoring version 2 publishes it again as version 4 and says so. The draft isn't touched, and it now shows its differences from version 4. "Use as draft" loads an old version into the editor instead, as one Undo step.

### States of a chart

| State | Library badge | What a page shows |
| --- | --- | --- |
| Draft, never published | Draft | A preview in development. A production build fails |
| Published | Live | The chart |
| Published, then edited | Live, changes waiting | The last published version |
| Unpublished | Draft, was live | "This chart is no longer available", at the same height |
| Published, then the server goes down | | The chart |

### Error states

| Situation | Who sees what | Way out |
| --- | --- | --- |
| A chart was unpublished on purpose | The site still builds, with a warning. The page shows the panel its readers already see | Republish, or take the line out |
| The connection may not publish | "This connection can edit charts but not publish them. The author can publish from the editor, or allow it under Connections" | Either |
| An agent republishes while a person's changes are waiting | The reply above. The draft is saved, and the live chart is unchanged | The author says to include them, or republishes |
| The chart changed after the author reviewed it | "This chart has changed since you opened it. Look again before publishing" | Review again |
| Someone else published first | "Republished elsewhere as version 4" (shipped) | Review again |
| Publishing fails | "Not published. The previous version is still live" with the reason (shipped) | Retry |
| The server is down while writing | Previews show "Can't reach OpenStudio". Published charts still draw, and the site still builds | Wait |
| The CDN is down | The page keeps its text and title. The picture and chart are missing | Wait |
| Published from the editor, and the site still says it isn't | The build names the chart and says to run `openstudio link --refresh` | Run it |
| The id once belonged to a published chart | "This id was public before. Choose another, so old articles don't show the new chart" | Another id |
| A preview link has expired | "This preview has expired. Ask the author for a new one" | New link |
| Both a chart file and a link file exist | The build fails and names both | Delete one |
| The link file is behind the live version | The chart is current. The page's own title and alt text are old until the next refresh, and the page moves once if the height changed | `openstudio link --refresh`, on a schedule |
| A version can't be restored, because its files are gone or it predates this plan | The reason, with View where the files exist | Use another version, or fix the draft |
| The agent's connection was revoked | "This connection was removed. Run openstudio login" | Connect again |

### What this is not

- Not automatic publishing. A save never goes public by itself. Live data is [plan 14](14-live-data.md).
- Not real-time co-editing or a review workflow. Those belong to [plan 15](15-teams-and-collaboration.md).
- Not anonymous publishing or open sign-up.
- Not reader analytics. The embed sends nothing about readers.
- Not a way to style someone's page. The chart's look comes from its theme.
- Not tied to one CDN. Files go to a disk or any S3-compatible bucket, and the person running the server picks and pays for what stands in front. A setting names the CDN whose cache to clear after a republish, or a webhook for one we don't support.
- Not a hosted business. The project runs one server for itself and its guests. Others run their own.

## Research

Read from Datawrapper's own pages on 26 December 2026: [sharing and embedding](https://www.datawrapper.de/docs/sharing-and-embedding), [dark mode](https://www.datawrapper.de/academy/dark-mode-in-embedded-datawrapper-visualizations), [edit history](https://datawrapper.de/blog/introducing-edit-history) and [pricing](https://datawrapper.de/pricing/).

| What a desk needs | Datawrapper | OpenStudio today | After this plan |
| --- | --- | --- | --- |
| Publish, embed, republish | Yes | Yes | Yes |
| Embed code that never changes | Script embed. For the iframe, "paste the updated embed code" after a size change | Responsive code yes, iframe needs a new height | The same |
| Follows the page's own dark switch | No. The site scripts `?dark=` or `data-dark` | No | Yes with the snippet or component. A plain iframe or oEmbed follows the device |
| Preview in place before publishing | Drafts are "visible only to you and your team". No preview link found on these pages | No | Yes |
| See what changed, and restore | History with restore: 30 days free, 90 days Pro, a year Business, unlimited Enterprise | View the last 20 published versions | Review and restore the last 20. Full draft history is plan 15 |
| Agents make and publish charts | API with a monthly allowance, then fees | Agents make, people publish | Both, with limits per connection |
| Published files on your own storage | Enterprise | Yes | Yes |
| Own theme | Add-on, "$499 per month" for the first | Yes | Yes |
| Organization sign-in | Enterprise | Yes | Yes |
| oEmbed | Yes | No | Yes |
| Live data | Yes (plan 14's research) | No | [Plan 14](14-live-data.md) |
| Import existing charts | | No | [Plan 22](22-import-from-datawrapper.md) |
| Roles and shared folders | Business and up | Admin and member. Any member can republish any chart | The same for people. [Plan 15](15-teams-and-collaboration.md) limits who publishes |

Authors expect Datawrapper's loop and wording, so keep Publish, Republish and Unpublish. The parts worth inventing are the two it doesn't do: a chart that follows the page, and an agent with a clear limit.

## Scope

### Must have, by stage

Each stage ships on its own. A site should switch its folder to a server after S3, because until then a draft shows as a labeled box in development. An article meant to stay live waits for S5, since a chart can't move between servers.

- [ ] **S1, agents publish.** Connections with permissions, `publish_chart`, the link file, a folder that points at a server, `openstudio push`, and a saved copy of each published version
- [ ] **S2, the embed belongs.** Page theme, reserved height, fallback for light, dark, no scripts and print, lazy loading, oEmbed
- [ ] **S3, drafts in place.** Previews in a development page, and preview links to share
- [ ] **S4, fearless corrections.** What changed, side by side, Restore, Use as draft
- [ ] **S5, live.** The public server and reader host, with long edge caching, cost alerts, backups, monitoring and a takedown tried out. Labs publishes two articles with it

S5's server work can start with S1. It needs an owner's accounts and decisions, not code.

### Should have

- [ ] `openstudio login` through the browser. Until then, paste a token from the account menu
- [ ] A component for React and one for Astro in the reader package
- [ ] A setting to publish only charts with no open checks

### After this plan, in this order

1. [14 · Live data](14-live-data.md). It publishes through the same path, and S4's restore is its safety net.
2. [22 · Datawrapper import](22-import-from-datawrapper.md). It is how a desk moves.
3. [15 · Teams](15-teams-and-collaboration.md): roles, locks, full history.
4. The rest of [16](16-api-and-automation.md): public API, webhooks, sign-in for hosted agents.

### Won't have

- [ ] Agents that unpublish or restore. A person does.
- [ ] Drafts per git branch. A chart on the server has one draft, and every checkout sees it. Phase 1 is for sites that need branches.
- [ ] Editing in the page. The page links to the editor.
- [ ] Web component embeds. The frame isolates the chart's code from the page, and sites know how to allow it.
- [ ] Copying live changes back into the repository as chart files. The link file records the version that was live.

## Success criteria

| Outcome | Target | How it is measured |
| --- | --- | --- |
| A correction is quick | From opening the chart to readers seeing the fix in under 3 minutes, no deploy | Timed on a live Labs article |
| Nothing goes public by accident | Zero live versions made by a connection without that permission | Audit log |
| The embed belongs | In light, dark and after switching, no frame of the wrong color after load. Layout shift from charts under 0.01 at phone and desktop widths with the site component. The plain snippet is measured and reported | Browser test on a Labs page |
| Drafts are usable | A save shows in the draft page in under 5 seconds, 95% of the time | Test, then Labs |
| A mistake can be undone | Restore in under 30 seconds, with the same picture as that version had | Test |
| Readers are safe from outages | Every chart in an article draws with the OpenStudio server stopped | Rehearsed in S5 |
| It is worth it | Labs makes 80% of the charts in two new articles this way, and the author would not go back | Count, and ask |

## Assumptions and risks

| Assumption | Confidence | How it is checked |
| --- | --- | --- |
| Labs wants corrections without a deploy more than charts reviewed in git | Medium | Phase 1 runs first. If two articles need no correction after going live, delay S4 |
| A frame can match the page closely enough | Medium | S2 starts with a real Labs article in both modes |
| Protecting a person's waiting changes is enough of a limit on agents | Medium | Count restores that follow an agent's republish |
| Desks will run their own server | Low | Talk to three before plan 15 |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| A live article changes with nobody reviewing its words | Medium | High | Review lists what changed. Labs refreshes link files daily, so each change also appears as a commit |
| An agent is tricked into publishing something private | Low | High | The dialog lists what a connection may do before it is made, and says "Can put data it can read on the public web". A chart's hidden columns don't stop an agent that copies them into a new chart. Every publish by an agent is named in the library and the audit log, and one press takes it down |
| An article with eight charts loads slowly | Medium | Medium | Lazy loading and one shared runtime. A cold chart was measured at about 0.9 to 1.1 MB on 20 December, and cutting that is separate work already drafted on `plan/embed-performance` |
| A popular article costs the operator money | Low | Medium | Charts are cached at the edge for an hour and cleared on republish, so traffic barely reaches the bucket. Alerts at half the free allowance, and a way to switch the reader host off |
| The public host is abused | Low | High | Invited members only, limits per member, a report link, and one owner for takedowns |
| Phase 1 and 2 confuse people about where a chart lives | Medium | Medium | One home per chart, checked by the build. Every reply says which |

## Decisions

| Decision | State |
| --- | --- |
| Charts can be edited and published in OpenStudio and embedded elsewhere | Decided 26 December |
| Phase 1 ships first | Decided 26 December |
| Agents may publish charts and update live ones | Decided 26 December. The stop for a person's waiting changes is recommended with it |
| Members publish on `prod-local`, readers load from `cdn.steamfield.io` | Decided 11 December, in plan 28 |
| Who pays for public reads | Decided 26 December: whoever runs the instance. For the project's own, that is Riley |
| Which CDN the project's instance uses | Recommended: Cloudflare with R2, set up so that reads stay inside the free allowance. The [RFC](technical/36-live-charts.md#cost-and-cdn) compares the options |
| Labs keeps "Made with OpenStudio" under each chart | Recommended |

## Handoff

**Problem:** a chart in a page can't be corrected, previewed or undone from where it was made, and an agent can't take part safely.
**Goal:** make, preview in place, publish, correct and undo, with the page and the agent following.
**Scope:** S1 to S5. The Won't have list is the boundary.
**Interface work:** the Publish step (review, versions, preview link), Connections in the account menu, the approval page for `login`, and the library's badges. Draw boards from `PublishHosted` and `AccountPublishing` before building. Qualities: calm, exact, reversible. Reference: Datawrapper's Publish step for the loop, GitHub's token page for permissions.

## Review

A `ce:devils-advocate` pass on 26 December read this plan, its RFC, the diagrams and the Labs half against the code. It confirmed the publishing base, the version checks and the outage claim. It found nine problems to fix before building, and all nine were accepted:

- Preview links let an agent put private data at an open address without the permission to publish. They have their own permission and end with the token. (Later that day Riley decided agents may publish, so new connections list it as on.)
- Agents lost access to phase 1 files once a folder pointed at a server. Calls now go to wherever the chart lives.
- S1 relied on records planned for S4. They moved to S1, so every version from then on can be restored.
- Publishing from the editor left the site's build failing. The public address is now reserved before the first publish, and a refresh needs no token.
- One old chart could switch off the new behavior for every chart on a page. New embeds share one loader.
- The planned `color-scheme` on the frame could have caused the white box it was meant to prevent. The rule is reversed and is tested first in S2.
- Restore would have left the live page pointing at files that are deleted later.
- `push` could have deleted a file with changes it hadn't sent.
- Previews would have been blocked by the server's own headers, and had no routes for people.

Also changed: who may restore, reuse of ids that were public, a smaller daily limit for agents, more heights, states for the frame, CORS for uploaded fonts, and two claims in the Datawrapper table. The frame's behavior in real browsers, WordPress and eight frames on a phone are still untested, and S2 starts with them.

A second, shorter pass checked the revisions and found eight gaps in them, all fixed in the RFC. The main ones: a refresh could have turned an older live chart back into a draft, `push` could still lose an edit saved while it ran, two checkouts could have ended each other's previews, restoring after a move to a bucket could have tied readers to the Studio server, and tools without a chart id had nowhere to go in a mixed folder.
