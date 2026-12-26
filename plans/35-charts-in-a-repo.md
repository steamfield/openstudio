# 35. Charts in a site's repository

> **Status:** DRAFT, 26 December 2026, revised after [review](#review). Replaces the 25 December draft that was numbered 34
> **Author:** Riley Hilliard
> **Phase:** 1 of 2 for agent-made charts in someone else's site. Phase 2 is [36 · Live charts](36-live-charts.md)
> **Depends on:** 16 (local mode and MCP, shipped), 10 (themes, shipped), 11 (embed document, shipped)
> **Technical RFC:** [35 technical design](technical/35-charts-in-a-repo.md)
> **Size:** L, in four milestones
> **First user:** OpenData Labs. Its half is `plans/2026-12-25-studio-charts-in-labs.md` in the opendata repository

## TL;DR

A person and an agent make a chart together in OpenStudio, and it goes into the site they are building with one line. The chart is a file in the site's own repository. The agent writes it over MCP, the person adjusts it in the editor, and the site draws the same file. Local mode already does the middle part. This plan builds the two ends: how the agent starts, and how the finished chart gets back into the site.

## Problem

### Who

Two people working as one, and an agent beside them.

- **The data scientist.** They have a question, a query or a notebook, and an opinion about what the chart should say. They can judge a chart in seconds and fix it in a minute by hand. They don't want to describe a label's position in words. On OpenData Labs this is the author.
- **The agent.** It runs the query, drafts the chart and writes the page around it. It works in a repository, through files and tools. It can't see what a person changed unless something tells it.
- **The site's developer**, often the same person. They have a build, a theme and a chart component, and want one supported way to read a chart.

### What

The agent and the data scientist can both change a chart in OpenStudio today, but getting it into and out of the conversation is manual, and each step loses something.

| Step | What happens today | What it costs |
| --- | --- | --- |
| Start | Someone runs a server from a clone, picks a port and pastes a connection command | A session that starts without it can't make charts |
| Data in | The agent pastes rows through the model, up to 4 MiB | Slow, expensive, and a retyped number is a wrong number |
| Naming | The chart gets a random id | The agent has to copy it into the page, and nobody can tell what the file is |
| Look | New charts take OpenStudio's default theme | What the person tunes isn't what the site shows |
| Back to the agent | The agent learns the revision changed, not what changed or who did it | It overwrites the person's choices while doing something else |
| Into the site | Download an embed folder, or publish to a server | A copy that is out of date after the next edit |

### Evidence

- OpenData Labs has 475 chart specs in 56 files, written as JSON by an agent or by hand. 76 commits touched those files between 1 September and 25 December 2026, many of them asking for small visual changes in words.
- Labs maintains a second chart editor inside its blog, about 3,100 lines, because there was no way to use this one.
- A trial on 25 December showed the middle works. An agent created a chart over MCP and got a report and a picture back, a file with a hand-written id was picked up and edited, and a title change was a three-line diff.
- The same trial hit two defects at the start: integer years were refused for a column chart, and the new chart took the wrong theme.
- There is no measurement of how long chart rework takes. The success criteria start one.

### Why now

Local mode, the MCP tools, live agent edits and chart links have shipped. What is missing is small and sits at the ends. It is also the quickest way to learn how people and agents share a chart, which phase 2 depends on.

## Solution

### Jobs to be done

When an agent has drafted a chart for my page, I want to fix it with my hands and have both the page and the agent know, so I never explain a chart in words or lose a change.

- **Functional:** make, look, adjust, use.
- **Emotional:** it is still my chart after the agent touches it.

For the agent: when a page needs a chart, I want one call that makes it and one line that places it, so I don't guess at ids, paths, themes or what the person did.

### The handoff

Everything in this plan serves one contract between OpenStudio and a site:

1. **A folder** in the site's repository holds the charts and says how the site looks.
2. **An id** the agent chooses names the chart, the file and the reference in the page.
3. **One line** places the chart in the page. OpenStudio returns it, in the site's own syntax.
4. **One function** turns the file into what a reader may see.

There is no export, no import and no "done" button. Saving is handing over. The page and the agent both read the latest save.

```text
 query or notebook ──▶ agent ──▶ chart file ◀──▶ editor ◀── data scientist
                                     │
                                     ▼
                               the site's page
```

### Core experience

#### Set up a site, once

```sh
openstudio init site/charts
```

It creates the folder with an `openstudio.json`, adds the `openstudio` server to the repository's `.mcp.json`, and prints what it did. For another agent it prints the entry to paste. Running it again changes nothing.

`openstudio.json` is committed with the charts:

```json
{
  "version": 1,
  "theme": "themes/labs.theme.json",
  "width": 720,
  "height": 500,
  "place": "<ChartFigure chart=\"{id}\" />"
}
```

- `theme` is a theme exported from OpenStudio. New charts take it, whoever makes them and in whichever browser.
- `width` is the column the chart will sit in. The canvas, the agent's picture and the report start there.
- `height` is given to new charts.
- `place` is the line that puts a chart on a page. A site in another language writes its own, such as `{{< chart "{id}" >}}`.

Every field is optional. Without the file, a folder works as it does now.

#### The agent makes a chart

The agent needs no running server. The first chart it touches starts one for this folder or joins the one that is running. A session that makes no charts starts nothing.

```json
{ "id": "budget--by-year", "dataFile": "/repo/data/budget.csv", "type": "column",
  "title": "Spending doubled in ten years", "open": false }
```

The reply holds everything the next step needs:

```text
Created Column "Spending doubled in ten years"
Chart: budget--by-year   Revision: 1
File: /repo/site/charts/charts/budget--by-year.studio.json
Place it: <ChartFigure chart="budget--by-year" />
Edit: http://127.0.0.1:6170/#/chart/budget--by-year
[report at 720 px and on a phone] [picture]
```

- `dataFile` is read by the command on the agent's own machine, so rows never pass through the model.
- `open: false` leaves the person's tab where it is.
- An id in use is refused, with the way forward: "The chart budget--by-year exists. Read it and use change_chart, or choose another id." Running a script twice can't wipe out a person's work.

#### The person adjusts it

They follow the Edit link, or the button their site shows in development. They drag a note, change the type, rewrite the title. Each edit is saved about a third of a second later, and the site's development server picks up the file. The agent's own changes arrive in their tab as named Undo steps, as today.

#### The agent carries on, knowing what the person did

After an agent has made or changed a chart, OpenStudio remembers which parts a person has set since. `read_chart` says so:

```text
Set by a person since 14:02: title, chart type, note "Pandemic year".
Keep these unless the author asks. To change one, pass it in accept.
```

If the agent's change would alter one of those parts, nothing is saved:

```text
A person set the title at 14:02. If the author asked for this change, send it again with "accept": ["title"].
```

One extra call when the author did ask, and no silent loss when they didn't. The person never sees this. They say "make the title shorter" and it happens.

#### The site draws it

```ts
import { readChart } from '@opendata-ai/openstudio-reader';
const { spec, alt } = readChart(await readFile(`site/charts/charts/${id}.studio.json`, 'utf8'));
```

`readChart` returns only the rows and columns the author publishes, with the alt text, and refuses what an embed would refuse. The site draws `spec` with OpenChart. A site that isn't JavaScript runs `openstudio read budget--by-year` in its build and gets the same result as JSON.

### Error states

| Situation | Who sees what | Way out |
| --- | --- | --- |
| The folder in `.mcp.json` is wrong | "No openstudio.json in <path>. Run openstudio init there." Nothing is created | Fix the path |
| The id belongs to a chart in Trash | The refusal says so | Restore it in the editor, or choose another id |
| The command isn't installed | The agent's client reports that the `openstudio` server didn't start | Install it. `init` prints the line for a site's own setup docs |
| Two checkouts, one agent each | Nothing. Each folder has its own server, and each reply names the file it wrote | |
| The folder is open in an older OpenStudio | "This folder is open in an older OpenStudio (process 4121). Run openstudio stop, or update." | Either |
| `openstudio.json` can't be read | The server starts with defaults. The library and every create reply say what is wrong | Fix the file |
| The theme file is missing or damaged | New charts take the default theme and the reply says so | Export it again |
| The data file is missing, too big or not a table | The refusal names the file and the limit or the problem | Fix the query |
| OpenStudio can't make this chart (layers, network, flow) | The agent gets the reason in one sentence | Use the site's old way |
| The site reads a chart from a newer OpenStudio | The build fails, naming both versions | Update the reader |
| The chart's recipe is broken | The build fails with the sentence the editor shows. Stale rows are never drawn | Repair it in the editor |
| A merge conflict in a chart file | The build fails and the editor lists the file as damaged | Take one side |

### What this is not

- Not hosting. A change reaches readers when the site is committed and deployed. Correcting a live page without a deploy is [phase 2](36-live-charts.md).
- Not a component library. OpenStudio returns the site's own line and never writes the site's code.
- Not a sync tool. There is one file.
- Not per-size export settings for the site. Social sizes are edited and downloaded in OpenStudio.
- Not a review workflow. The person tells the agent in the conversation when they are happy.

## Research

A tool whose files are drawn inside someone else's site usually publishes a package for it, so the reader is the conventional shape. Each description below is from npm, 25 December 2026.

| Product | How its file reaches a site | What we take |
| --- | --- | --- |
| Lottie | `lottie-web` plays an exported file | A small package owned by the format's owner |
| Rive | `@rive-app/react-canvas`, "React runtime for Rive" | The same |
| Spline | `@splinetool/react-spline` | The same |
| Vega | `vega-embed` draws a JSON spec | Specs in a repository are normal for chart authors |
| Datawrapper, Flourish | A hosted embed, no file | The right shape for phase 2, not for a repository |

Developers expect a tool set up by one command, a file they can commit and diff, and a build that fails loudly. Agent users expect to connect once and never paste a port.

## Scope

### Must have

- [ ] **M1, looks the same.** The reader package, folder settings, the site's theme as the folder's default, and a test that a chart in the editor and on the site lay out alike
- [ ] **M2, the agent can start and finish.** `openstudio mcp <folder>`, `openstudio init`, chosen ids, `dataFile`, creating from an OpenChart spec, integer years read as years, the file path and `place` line in replies, and an installable command
- [ ] **M3, nobody's work is lost.** What a person set, shown on read and protected on write. The query saved with the chart
- [ ] **M4, a real site uses it.** Labs writes two articles this way

M1 is a gate. If ten real Labs charts can't be made to match, stop and rethink, because a person would be tuning a picture nobody will see.

### Should have

- [ ] `openstudio read <id>` for sites that aren't built with JavaScript
- [ ] The `place` line in the editor's Publish step, with Copy

### Won't have

- [ ] Layered charts, and bundled map boundaries in the reader. Decide after two articles, from a count of the charts that had to be made the old way.
- [ ] Charts in subfolders. Ids carry the grouping.
- [ ] What a person set, across clones and worktrees. It is kept beside the chart in `.openstudio/`, which git ignores. A fresh checkout starts without it.

## Success criteria

| Outcome | Target | How it is measured |
| --- | --- | --- |
| A new session makes a chart | One tool call with no server running, 9 of 10 tries | Scripted, Claude Code and Codex |
| The handoff needs no words | In two articles, most look-and-feel fixes are made in the editor rather than asked for | Compare commits and chat with the last two articles |
| A person's choices survive | None overwritten without `accept` over two articles | The server's log of refused and accepted changes |
| What is tuned is what is shown | Same wrapped title lines, ticks and visible labels at the site's width, light and dark, for ten charts | A test that lays out each one both ways |
| Rows are exact | Every value in a chart made from `dataFile` equals the file's | Test |
| Charts made here | 80% of charts in two new articles | Count |

## Assumptions and risks

| Assumption | Confidence | How it is checked |
| --- | --- | --- |
| A site's theme can be expressed as an OpenStudio theme | Medium | M1, first |
| People finish by saying so in chat, so no "done" signal is needed | Medium | Watch two articles. Add one if an agent waits or guesses |
| Refusing with `accept` costs less than the overwrites it prevents | Medium | The server logs refused and accepted parts. If agents accept most of them, or accept parts the author never mentioned, warn instead |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| The editor and the site drift apart after M1 | High | High | The fidelity test runs in the site's repository on every OpenChart or reader update |
| Agents do worse with many small operations than with one JSON write | Medium | Medium | `spec` on create covers the start. Compare both on the first article |
| Two repositories need OpenChart upgrades at the same time | Medium | Medium | The reader exports the version it was built with, and the site's test compares |
| A server left running holds memory | Low | Low | One started by an agent stops after 30 idle minutes |

## Decisions

| Decision | State |
| --- | --- |
| Charts are files in the site's repository in this phase | Decided 26 December |
| Publish the reader to npm | Decided, but npm publishing won't be set up yet (26 December). Until then a site commits the packed reader, and phase 1 doesn't wait |
| Per-size export settings stay in OpenStudio | Decided 26 December |
| Protect what a person set by refusing, rather than warning | Recommended. Easy to change after M4 |

## Handoff

**Problem:** the ends of the agent and person workflow are manual and lose data, look and edits.
**Goal:** a chart goes from a query to a page through one call, one line and any number of hand edits.
**Scope:** the Must have list. The Won't have list is the boundary.
**Keep:** phase 2 swaps the file for a hosted chart without changing the agent's calls, the id or the line in the page. Anything here that would break that is a defect.
**Interface work:** the Copy line in Publish and a notice for a damaged `openstudio.json`. Follow [DESIGN.md](../DESIGN.md) and add boards before building them.

## Review

A `ce:devils-advocate` pass on 26 December read this plan and its RFC against the code. It confirmed the folder and lock model, chosen ids, the save race and the reader, and found eight problems to fix first. All eight were accepted:

- A chart the agent had just created had no protection, because creation doesn't mark itself as an agent's. This was the main case. The record now starts at creation.
- The first design needed to know who made each save. It now compares with the agent's last version, which also covers git, text editors and undo.
- Deleting or switching branches lost the record. Only purging removes it now.
- One hand edit could flag parts nobody touched. The RFC groups what one edit drags along.
- Listing tools would have started a server in every session. It no longer does.
- A relative folder could resolve to the wrong place from a subfolder and be created there. It resolves from the git root and is never created.
- Publishing the reader and matching OpenChart versions weren't listed as steps for the site. They are in the Labs plan.
- An older build would have ignored phase 2's `server` setting and started a second set of charts. It refuses the folder.

The smaller findings are in the RFC: ports, stopping a background server, ids in Trash, themes on specs, integer years, failed queries, and alt text that a build can check.

A second, shorter pass checked the revisions. It found that the grouping would have hidden real edits from the check, that `replace_data` would have rejected a part name in `accept`, that nothing applied the folder's height or canvas width, and that an older server couldn't be named. All four are fixed in the RFC.
