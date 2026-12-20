# 15. Teams and collaboration

> **Status:** Draft. [Library and projects](archive/32-library-and-projects/delivery.md) shipped 19 December 2026. Reuse its project catalogue and filing model when planning sharing, roles, locks and history.
> **Author:** Riley Hilliard
> **Date:** 2026-11-27
> **Phase:** 2 (a desk can run on it)
> **Depends on:** 12 (accounts), 13 (publishing), 10 (themes)
> **Size:** L
> **Design boards:** none yet on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z). Add boards there before interface work starts.

## TL;DR

Give a self-hosted OpenStudio private and shared folders, three roles, edit locking and version history, so a desk can work in one place without collisions and can always see and undo what changed. Real-time co-editing is deliberately left out: locking with takeover covers how chart desks work, at a fraction of the cost.

## Problem

### Who

A graphics desk or communications team of 3 to 30 people. One or two own the house style. Most make charts a few times a week. An editor reviews before anything is published.

### What

After RFC 12 everyone shares one flat library. Anyone can open anything, the only protection is a refused save when two people collide, there is no record of who changed what, and nobody has a place for work that is not ready to be seen. A desk can start on that. It cannot stay on it.

### Evidence

- OpenStudio has no concept of a second person. A chart has no owner, no history beyond the in-memory undo stack of 100 steps (`src/document.ts`), and no record of who changed what.
- Datawrapper: workspaces, teams, shared folders, real-time co-editing (from the research pass; confirm before relying on it), comments, guest roles, Slack and Teams notifications. Edit history is kept 30 days on Free, 90 on Pro, one year on Business.
- Datawrapper charges per seat from the Pro plan ($21 per user per month) upward, so the size of the team sets the price. A self-hosted install has no such limit.
- The most common team request in chart tools is not simultaneous editing. It is "let me open my colleague's chart and fix it" and "what did this look like yesterday" (assumption from newsroom practice; validate with the first teams).

### Why now

It turns a shared pile of charts into a team tool. It comes after publishing because the first thing a team shares is responsibility for what is live.

## Solution

### Jobs to be done

When a colleague's chart needs a fix and they are away, I want to open it and correct it, so the article is right today.

- **Functional:** Find, open, edit, republish.
- **Emotional:** I am not stepping on anyone, and anything I break can be put back.

For the lead: when I look at the library, I want to see what my team is making and what is live.

### Core experience

The library sidebar has two sections. "My charts" is private and new in this release. "Shared" holds folders that every member can see, and is where the charts from the RFC 12 library live. Moving a chart into a shared folder shares it; moving it back makes it private again. A folder shows each chart's thumbnail, author, last editor, and its Draft or Published state.

There are three roles. Admins manage members, themes and settings. Editors create, edit and publish. Viewers can open shared charts, export them and duplicate them into their own library, but cannot change or publish them.

Opening a shared chart that nobody else has open works as usual. Opening one that a colleague is editing shows "Dana is editing this chart" with two choices: View, which opens it read-only and updates as Dana saves, and Take over. Taking over hands the chart to the new person; Dana sees "Sam took over editing" and anything she had not yet saved is kept as a copy in her own library. A lock releases when its holder closes the chart or has been idle for a few minutes.

Every chart has a History panel. It lists saved versions with author and time, and marks the ones that were published. Selecting a version shows it on the canvas beside a summary of what changed; "Restore" makes it the current draft, and the restore itself becomes a new version so nothing is lost. Published versions from RFC 13 appear in the same list: there is one history per chart.

Admins set the workspace's default theme and can lock themes so only admins edit them. After a theme change, an admin can republish every chart that uses it in one action, which first shows how many charts are affected and a before and after sample.

When a member is removed, their private charts move to a "Former members" folder visible to admins. Published charts stay live.

#### Entry point

The Shared section of the library sidebar, and History in a chart's document menu. Sharing a chart means dragging it into a shared folder or choosing "Move to" from its menu.

#### Happy path

1. Dana builds a chart in My charts and drags it into the shared folder "Election 2026".
2. Sam, an editor, opens it the next morning while Dana is out, corrects a label and republishes.
3. Dana returns, opens History, sees "Sam, yesterday 09:14, published" and what changed.
4. She disagrees with one change, restores her earlier wording for the subtitle by hand, and republishes.

#### Error states

| Error | User sees | Recovery |
| --- | --- | --- |
| Two people open the same chart at the same moment | The second sees the "is editing" notice; no silent overwrite is possible | View or take over |
| The lock holder's connection drops | Their lock expires after the idle window; their offline edits become a copy if someone else has taken over | Merge by hand from the copy |
| A viewer tries to edit | Controls are read-only with "You have view access. Duplicate to make your own version." | Duplicate, or ask an admin |
| A restored version uses a theme or geography that was deleted | It renders from the snapshot stored with the version, with a notice | Pick a current theme |
| The last admin tries to leave or demote themself | The action is blocked with the reason | Promote someone first |

### What this is not

- Not real-time co-editing. One editor at a time per chart.
- Not multiple workspaces in one install, or guests from outside the organization.
- Not a review workflow engine. Publish approval is a single optional rule, listed under Should.
- Not chat. Comments, if built, are notes on a chart.

## Research

### Competitive patterns

| Product | Approach | Strength | Weakness |
| --- | --- | --- | --- |
| Datawrapper | Workspaces and teams with shared folders, real-time co-editing, comments, history with plan-based retention | Complete | History length and seats are priced; the team's charts live on Datawrapper's servers |
| Flourish | Team seats and shared projects on paid plans | Simple sharing | Collaboration detail is behind sales; not verified in the research pass |
| Figma | Real-time multiplayer, version history, view-only links | The model people now expect from design tools | Multiplayer is the most expensive feature to build and operate |
| Google Docs "suggesting" and Notion page locks | Lightweight controls on who can change what | Cheap, understood | Not chart-specific |

### User expectations

People expect to see a teammate's work and to be told when someone else is in the same chart. They expect history they can restore from. They do not expect to type in a chart at the same time as a colleague: a chart is a small artifact that one person edits for a few minutes. Datawrapper offers co-editing; matching it would cost more than every other item in this RFC combined, and it is the item teams would miss least.

## Scope

### Must have (v1)

- [ ] Private "My charts" and shared folders visible to all members
- [ ] Roles: admin, editor, viewer
- [ ] Edit lock with presence notice, read-only view, takeover, and a saved copy for the displaced editor
- [ ] Version history per chart with author, time, published marker, preview and restore
- [ ] Author and last editor on library items; filter by person
- [ ] Workspace default theme; admin-only theme editing as a setting
- [ ] "Republish all charts using this theme" for admins, with a count and a preview first
- [ ] Member removal that preserves their charts

### Should have

- [ ] Comments on a chart, with mentions and in-app notifications
- [ ] Publish approval: a workspace rule that editors request publication and admins or named approvers confirm
- [ ] Per-folder access (a folder restricted to named members)
- [ ] Audit log of sign-ins, publishes, deletions and role changes
- [ ] Notifications to Slack or Teams by webhook on publish

### Won't have (this version)

- [ ] Real-time co-editing. It costs more than the rest of this spec combined, and locking covers how chart desks work.
- [ ] Multiple workspaces, guest accounts, external sharing of drafts. One organization per install keeps permissions simple.
- [ ] Field-level merge of two people's edits. Locking makes it unnecessary.

## Success criteria

| Metric | Target | Measurement |
| --- | --- | --- |
| No lost work | Zero cases where one person's saved edits are overwritten by another's | Integration tests for every lock transition, including dropped connections |
| Fix a colleague's chart | An editor finds, corrects and republishes someone else's chart in under 2 minutes | Timed task |
| Restore | Any version from the last year restores to an identical render | Screenshot comparison in CI on stored fixtures |
| Clarity of state | 5 of 5 test users can say who is editing a chart and whether it is live, from the library alone | Moderated test |

## Assumptions and risks

| Assumption | Confidence | Validation plan |
| --- | --- | --- |
| Locking with takeover is acceptable in place of co-editing | Medium | Ask the first three teams how often two people edit one chart at once; revisit if it is weekly |
| All members seeing all shared folders suits teams under 30 | Medium | Per-folder access is the fallback, listed under Should |

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| History multiplies storage because each version carries the dataset | High | Medium | Store datasets once by content hash; versions reference them |
| Stale locks block work | Medium | Medium | Short idle expiry; takeover is always available to editors |
| Roles are too coarse for larger organizations | Medium | Low | Three roles first; per-folder access next |
| Restoring an old version republishes outdated numbers by accident | Low | High | Restore affects the draft only; publishing remains a separate, explicit action |

## Open questions

- [ ] How long is history kept by default? Recommendation: indefinitely, with an admin setting to limit it. Retention is a paid tier at Datawrapper and costs a self-hoster only disk.
- [ ] Should viewers exist at all in v1, or is "everyone is an editor" enough for the first teams?

## Handoff

### For technical planning

**Problem:** accounts without shared work.
**Goal:** shared folders, safe concurrent access and recoverable history on the RFC 12 server.
**Scope:** the Must have list above; the Won't have list is the boundary.
**Success criteria:** no lost work, fix a colleague's chart, restore, clarity of state (targets in the table above).

Where to start:

1. Add ownership, folder and role columns to the chart store on the server; enforce roles in the API layer, not in the client.
2. Add a version table written on each save session and on publish. Store project documents with the dataset split out and addressed by hash.
3. Implement the lock on top of the stale-save rule from RFC 12, as a row with holder and heartbeat time; the editor sends a heartbeat while open and active. Read-only viewers poll or subscribe for new versions.
4. Build the History panel on the before and after sheet that already exists for diagnostics (`src/Workbench.tsx:890-928`).
5. Write the lock transition tests before the UI.

Technical constraints: no long-lived collaborative session state on the server; a restart must lose nothing.

Dependencies: accounts from RFC 12, published versions from RFC 13 and themes from RFC 10.

### For design (ce:design)

Experience qualities: safe, transparent.
Reference products: Datawrapper's shared folders, Figma's version history panel.
Key interactions: the "is editing" notice and takeover, the History panel with preview, moving a chart between private and shared.
