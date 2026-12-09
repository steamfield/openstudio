# 27 Experience: walkthroughs and docs pages

> **Status:** PLANNED (2026-12-05). The `DocsWalkthrough` board draws this before phase 3 builds it; where the board and this file disagree, fix one of them before a lane starts.
> **Product plan:** [README.md](README.md). **Platform:** [03-docs-platform.md](03-docs-platform.md). **Research:** [discovery.md](discovery.md).

This file defines how a docs walkthrough looks and behaves, how a product page and a setup page are laid out, and what a reader sees in every state. `DESIGN.md` (Site section) governs anything visual this file doesn't settle.

## The walkthrough

### Anatomy

At 1024px and wider:

```
┌──────────────────────────────────────────────────────────────┐  hairline frame
│  [live chart]                  │  [editor-look panel]        │
│                                │   tabs, fields, Undo        │
│                                │                              │
├──────────────────────────────────────────────────────────────┤  hairline
│  ▶ Play    1 of 6   Back  Next                 Open in the editor │  control bar
└──────────────────────────────────────────────────────────────┘
  1. Paste your table into the box.                               step list
  2. Check that the year column was read as dates.   ← current: ink, weight 600
  3. ...
```

The chart sits left of the panel, as in the editor and the landing demos. Below 1024px the chart stacks above the panel. The step list sits under the frame at every width. Below 640px, or on a coarse pointer, the frame shows the live chart without a cursor. Over 90 percent of docs readers are on desktop or are agents, so the phone layout must work but stays simple.

| Part | Content | Rules |
| --- | --- | --- |
| Frame | The editor lookalike and the live chart, at the editor's proportions | Hairline border, no fill, no shadow, square corners (the agents demo's frame). Height is reserved before the chart mounts, so nothing below it moves |
| Panel | `editor-look/` components showing the part of the editor the chapter uses | Labels are the editor's exact labels ([walkthrough-catalog.md](walkthrough-catalog.md)). Controls the script doesn't use are inert (see Taking over) |
| Chart | The real chart, drawn by `mountVisualization` from the demo's project | Never tweened or overlaid by the site (`DESIGN.md` rule 6) |
| Pointer | The landing's GSAP cursor and press ring | Fine pointers only |
| Undo label | The panel's Undo button, with the label core returns ("Undo: Change chart type to Bar") | The operation's `label()` as core returns it, the landing's form today. The editor's tooltip lowercases the first letter ("Undo: change chart type to Bar"); the demos keep the capital, because it is the button's visible name and the landing's tests assert it |
| Control bar | Play/Pause/Replay (`DemoControl`), "N of M", Back, Next, "Open in the editor" | One primary action: Play, the only filled button; Pause, Replay, Back and Next are secondary. After a chart failure the failure note takes Play's place. "Open in the editor" is a text link to `/app/` (same origin), opening in the same tab |
| Step list | An `<ol>` of chapter captions; each item is a button | Current item: ink color and weight 600, `aria-current="step"`. Done items: secondary ink. Upcoming items: muted ink. No accent rule, no left border, no checkmarks |

### States

| State | What shows | How the reader gets there |
| --- | --- | --- |
| Before Play | The live chart at the last chapter's end state, so the reader sees what they'll make. Step 1 is current. Play is the primary action | Page load |
| Playing | The pointer works chapter N. The step list follows. Pause replaces Play | Play, or Replay on a step |
| Paused | The pointer holds where it is | Pause, or the frame leaving view (held, not stopped) |
| Chapter done | The chapter's end state. If it isn't the last chapter, playback continues to the next one after a 600 ms hold | Automatic |
| Done | The final state. Replay replaces Pause. "Open in the editor" is emphasized with ink weight | The last chapter ends |
| Seeking | Instant: the chapter's checkpoint applies, the chart redraws once, and the pointer appears at the chapter's first target | A click on a step, Back or Next |
| Taken over | The script stops for good. The reader's clicks and typing drive the panel's live controls. Replay starts over from step 1 | The reader clicks or types inside the frame |
| Reduced motion | The live chart at the current chapter and no pointer. Back and Next move between chapters. No Play button | `prefers-reduced-motion: reduce` |
| No JavaScript | The step list as plain text, no chart (D7) (an `<ol>`, not buttons) | No JS |
| Chart failed | No chart; the control bar says "This demo couldn't draw. The steps still apply." The error is logged | Mount `onError` |

### Interaction rules

- Nothing autoplays (D3). Play is pressed by the reader.
- One walkthrough plays per page. Pressing Play on a second one pauses the first.
- A walkthrough that scrolls out of view holds and resumes when half of it is back in view (the landing's rule).
- Seeking never replays earlier chapters and never scrolls the page.
- Keyboard:
  - Tab follows the DOM, which matches what the reader sees: the control bar first (Play, Back, Next, "Open in the editor"), then the step list. "Open in the editor" isn't moved after the step list in the DOM, because a tab order that jumps against the visual order fails WCAG 2.4.3.
  - Left and Right arrows move between steps while focus is in the step list.
  - Space or Enter on a step seeks to it.
  - No global shortcuts.
- The pointer never moves focus, scrolls the page, navigates or downloads.

### Taking over

When the reader clicks into the frame, the script stops and the frame belongs to them:

- Controls the script used stay live, and run the same operations with the same Undo labels.
- Controls the script didn't use are rendered with `aria-disabled="true"` and a tooltip: "Try this in the editor." They don't look broken: same styling, `cursor: default`, no hover state.
- "Open in the editor" stays in the control bar.

Readers are never promised a full sandbox. The walkthrough is a guided example with a few live controls.

### Copy rules for chapters

- 5 to 9 chapters per walkthrough. A task that needs more is split into two walkthroughs (discovery: completion falls with step count).
- One caption per chapter, 25 words or fewer, in the second person and the imperative: "Paste your table into the box." Not "Pasting data" or "Step 1: Paste".
- A caption names controls by their exact editor label, in bold in the prose version only: "Press **Create chart**."
- A caption says what the reader should see when the result isn't obvious: "Paste your table. The editor picks a chart for it, here a line chart."
- `describeDemo` checks the counts and the 25-word limit.

### Accessibility

- The step list is the text alternative (WCAG 1.2.1). It's in the HTML before hydration, and in the `.md` export.
- A polite live region announces the current caption on seek and on each chapter change while playing. It doesn't announce every typed character.
- The frame has `role="group"` and `aria-label="Walkthrough: <page task>"`.
- The pointer and ring are `aria-hidden`.
- The live chart keeps OpenChart's own accessible description.
- Play/Pause meets 2.2.2. Reduced motion meets 2.3.3.
- axe runs on every docs page with a walkthrough, in light and dark (`e2e/site.spec.ts`).

### Motion

The pointer timing is the landing's `DEFAULT_TIMING`: 700 ms per move, 180 ms per press, 55 ms per character. A docs walkthrough adds 600 ms after each chapter, so the reader can read the result before the pointer moves on. Charts animate only through OpenChart.

## A product page ("Use OpenStudio")

```
H1  Paste a table                                           (page title, a task)
Lede: what you'll have at the end, one sentence.
[Walkthrough]
H2  What happens when you paste                             (the why)
H2  If your table doesn't come out right                    (edge cases, a table: symptom, cause, fix)
H2  Next                                                    (one or two links)
Last updated: 2026-12-20
```

- The title is a task in the imperative ("Paste a table", "Highlight a series"), not a feature name ("Data input").
- The first screen at 1280x900 holds the title, the lede and the top of the walkthrough.
- No more than one walkthrough above the first H2.
- Terms are defined where they first appear, in a short clause.
- Callouts (the existing `> [!NOTE]` style) are for warnings that change what the reader does, at most two per page.

## A setup page ("Run OpenStudio")

```
H1  Run it with Docker
Lede: what you'll have running at the end, one sentence.
H2  What you need                       (versions, ports, disk)
H2  Steps                               (numbered; each step a command and what you should see)
H2  Configuration                       (links to the reference, not copies of it)
H2  Updating                            (or Backing up)
H2  If something goes wrong             (symptom, cause, fix)
Last updated
```

- Every command is in a copyable code frame with its title from the fence info.
- Each step's expected result is copied from a real run of that command, never written from memory.
- No step names a package, image or URL that doesn't exist (the phase 4 build test).

## The docs home

`/docs/` opens with its title, one sentence and two buttons ("Make your first chart", the one primary, and "Choose how to run it"). Under a ticked rule comes the chart "Make your first chart" ends on, drawn at build time, beside the five steps that made it, each linking the page that teaches it. A row of the three areas follows, each with its page count and who it is for, jumping to the area lower down. Use leads with "Make your first chart" and lists every other page with its description; Run is a link index, with the note on the Markdown exports and `llms.txt` under Agents; Reference opens with one chart per gallery group, then Operations and Project format. Every page is linked, every list comes from the pages, and the page hydrates no island. Structure comes from rules: no cards, no icons, and color only in the charts. Its parts live in `apps/site/src/components/docs/home/` and `apps/site/src/styles/docs-home.css`.
