# 29. Timed chart sequences

> Product plan, reviewed by Astra on 2026-12-14. Timed line chart release implemented on 2026-12-15. See [delivery checks](deliver-animation-sequences.md) and [what works today](#what-works-today).
> [OpenChart #210](https://github.com/tryopendata/openchart/issues/210) landed in 9.18.0. Studio uses the released core, engine and vanilla packages.
> Depends on 07, 11, 16 (MCP), 19, 20 and the OpenChart work tracked in [21](../21-openchart-engine-work.md). Hosted publishing can follow [28](../28-publishing-to-cloudflare.md).

**Give a chart one list of named steps.** Each step says what readers should see and when the change starts. An agent can write the whole sequence in one edit. A person can drag the start of “Zoom to spring” half a second later, check the result on a phone and publish the same sequence in an embed. [OpenStudio owns the edits](#where-the-work-belongs). OpenChart resolves each step against the data and draws every frame, including the one the author scrubs back to.

## The first chart we should be able to make

A reporter has a monthly line chart for North, South and West. The other lines make a dip in North hard to see. They want readers to see the comparison first, inspect the dip at a useful scale, then see how small it is in context. Exporting five stills leaves the reporter maintaining five copies and the reader guessing when the scale changed.

| Start | Change takes | Reader sees |
| --- | --- | --- |
| 0 s | 1.2 s | All three lines draw left to right, then hold for 1.8 s. |
| 3 s | 0.4 s | A shaded March to June range fades in. |
| 5 s | 0.8 s | South and West fade out. North keeps its color. The y axis tightens around North while the band stays put. |
| 7 s | 1 s | The x axis zooms to March through June. North and the band move with the ticks. “April low” fades in at the April observation. |
| 10 s | 0.9 s | Both axes return to their original ranges. The other lines return and the two temporary annotations fade out. Hold the complete chart at 10.9 s. |

“Three seconds later” here means three seconds from Play. Subsequent gaps are start to start. “Wait three seconds after the intro finishes” would put the band at 4.2 s. Show these times before the author has to play anything.

**Start with one chart family.** Support single-panel SVG lines with a date x axis and a linear y axis. This lets us prove isolation, rescaling and zoom together. On an unsupported chart, Steps explains what would need to change. It never converts the chart automatically.

The author needs to trust that changing the timing leaves the data and other steps alone. The reader needs to notice the changing scale and be able to stop and compare. The agent needs to discover what can be animated, verify what changed, and revise one step without losing a human edit.

## How the plans fit

| Plan | What moves the chart | Responsibility |
| --- | --- | --- |
| [23. Animated chart changes](../23-animated-chart-changes.md) | An edit, undo or new spec | OpenChart transitions between two renders. No authored steps. |
| **29. Timed chart sequences** | Elapsed time since Play or first visibility | The shared step format, editor and operations, plus timed playback, seeking and replay. |
| [17. Stories and scrollytelling](../17-stories-and-scrollytelling.md) | Next, Previous or scroll | Captions, reader navigation, pinned layout and additional step types on the same sequence. |
| [18. Animated templates](../18-flow-network-and-animated-templates.md) | Periods in the data | Races and time playback. Keep their data clock separate. |

Build the common step model once, starting with the timed line chart. Plan 17 can prototype against the same contract in parallel. Its driver selects a step by ID and ignores start times. Retain the timings when switching formats. Only one driver runs per presentation. A slide change can transition straight to its target, skipping intervening steps. Timed playback needs no scrolling page or hosted service.

## What informs this proposal

The request supplies a concrete example. We have no task completion data yet. Three precedents shape the prototype.

- [Flourish stories](https://helpcenter.flourish.studio/hc/en-us/articles/8761559998351-Creating-a-story) let authors duplicate a slide and edit the result. Its [autoplay preview](https://helpcenter.flourish.studio/hc/en-us/articles/8761537726479-How-to-set-a-story-to-autoplay) exposes the timing. Use that familiar workflow and show the total runtime.
- [PowerPoint timing](https://support.microsoft.com/en-us/powerpoint/set-the-start-time-and-speed-of-an-animation-effect) distinguishes start, delay and duration. Show the hold between steps separately from the time spent moving.
- [Plotly frames](https://plotly.com/javascript/animations/) distinguish transition time from frame time and document a limitation when changing data and layout together. Make the simultaneous line and axis change our first engine demonstration.

## What a person edits

**Visualize > Layout > Motion** keeps today's motion presets. Add **Create sequence** there and **Steps** beside Replay in the canvas toolbar. Both open the same strip beneath the chart. Once a sequence exists, Steps shows its length and the toolbar’s Replay runs it from zero. Closing the strip returns to normal editing. Opening it again restores the selected step for this session.

1. **Start with the chart.** Show a separate **Base chart** choice and an **Intro** at zero. Offer Draw lines, Fade or None with a duration and a Play intro button. Show an immediate preview on supported devices. **Create** saves the intro in one edit. **Cancel** discards it. With None, start at zero duration and keep the draft open until the first step is added.
2. **Add a step.** Choose **Add step > Show annotation**. Enter Start 3 s or Hold before 1.8 s. The draft ruler extends past the 1.2 s intro. When inserting within an existing sequence, default to the paused playhead. Pick an existing annotation or draw a new range with the Annotate controls. A new note belongs to the sequence. Its text and anchors remain editable. Preview the draft in place. **Add** commits it once, including the note. **Cancel** restores the previous ruler and view. New steps copy the preceding target so the range stays visible when the author adds **Only North** at 5 s.
3. **Frame the data.** The step inspector offers **All series / Only…**, **Y range > Chart / Fit shown lines / Custom**, and **X range > Chart / Dates**. Show the actual computed bounds alongside Fit. Offer date inputs and a range selection on the chart through OpenChart. Label this **Date range** separately from canvas magnification. At 7 s choose March through June. In this step, click the April point and choose **Add note > Follow point**. The note fades in during the zoom. **Fixed position** is for a date and value that should stay put when the data changes. **Return to chart** adds a step with no overrides.
4. **Check the pacing.** One row per step shows a thumbnail, editable name, start, duration and a bar on a common ruler. Gaps show holds. Click a row to inspect its settled result. Drag the playhead for an exact frame. Play from here, Pause, Replay, Previous and Next work without leaving the inspector. **Play change** starts just before the selected transition and stops at its end.
5. **Fine tune.** Drag the bar or type Start in seconds. Drag its end or type Duration. Choose Smooth or Gentle. Moving Zoom to 7.5 s leaves Return at 10 s. **Move following steps too** instead puts Return at 10.5 s. Show both affected times before committing. Editing Hold before adjusts Start from the previous end. A collision shows the earliest legal start or offers to move the following steps. Never shorten a neighboring transition silently.
6. **Know the scope.** The inspector header says **Editing step · Zoom to spring** or **Editing base chart**. Step controls show which values follow the base and let authors reset each one. An annotation shared across steps lists where it appears. Offer **Edit everywhere** or **Make a copy for this step**. Title, theme, ordinary Refine edits and source changes belong to Base. Switch explicitly before writing them.
7. **Hand off.** After an agent edit, show the changed rows with **Play changes** and **Undo**. A human can duplicate, reorder or delete a row. Reorder carries the step's duration and preceding hold with it, recalculates starts and previews the new schedule. Intro stays first. Deleting a step leaves other starts fixed. A duplicate gets a new ID and shifts later steps by its hold and duration. Show the effect before saving. A drag is one undo step. Scrubbing never enters history.

While Steps is open, suspend **Preview through year** and use the entire prepared chart. Restore the prior year on close if still valid. The existing [preview selector](../../apps/web/src/editor/state/selectors.ts) filters rows and [image export](../../apps/web/src/editor/commands/downloads.ts) uses that preview. Sequence projects must export the base regardless of the slider. Show **Image uses base chart** next to Download. Keep today's year-preview behavior for ordinary charts.

On small screens collapse the ruler into a time slider and ordered list, with the same numeric fields in a sheet. Provide keyboard equivalents for dragging, reordering and seeking, visible focus, and a text summary per step. The summary names the series, date window and any scale change. Keep it available on the phone even when a note moves below the plot.

## How an agent gets there

> “Draw the lines over 1.2 seconds. Mark March through June at 3 seconds. Two seconds later isolate North and fit the y axis. After two more seconds zoom to that range and label the April low. Bring everyone back at 10 seconds.”

The GUI, in-app assistant and MCP all use the same OpenStudio operations. An agent should be able to describe the intended pictures in one write. The following interfaces are proposed.

1. **Inspect.** Extend `read_chart` and the in-app assistant context with sequence capability and reason, eligible series refs, axis types and extents, annotation refs, motion setting, and any existing sequence with IDs and timing. Ask which line or dates when ambiguous. State reversible timing assumptions. Verify the April low against prepared observations before labeling it.
2. **Compose.** Discover schemas through `list_operations` with area `sequence`. Pass the [sequence JSON](#the-proposed-spec) as the `sequence` argument of `sequence.set`. Caller-supplied unique IDs let an agent define and reference the new notes in the same operation. Require explicit replacement if one already exists. Add `sequence.edit` for targeted step, intro, annotation and timing changes and `sequence.remove` for the whole sequence. Use the same validators and typed inputs in the GUI. **Remove sequence** lists the temporary notes that will go with it and leaves base notes alone. A new note uses the existing annotation rules after point resolution. Keep targeted edits sparse. Only supplied fields change. Use an explicit reset to restore base inheritance. Support insert, duplicate, reorder and delete by ID with the same timing rules as the strip.
3. **Preview over MCP.** Extend `check_chart` to accept proposed operations against a revision without saving. Return a compact schedule with settled series, domains, visible notes and problems by step for chart and Phone widths. Support a single settled `stepId` picture via `render_chart` on that proposal or the saved chart. For `zoom` report “7–8 s · North only · Mar 1–Jun 1 · Y 41.2–58.8 · Spring and April low · smooth”. Report a cut, omitted note or mobile reflow explicitly. Use the live player to verify movement. For long sequences, return a summary and allow reads by step ID so an agent never has to overwrite a truncated list.
4. **Apply over MCP.** Send the checked calls once through `change_chart`. Require the inspected chart ID and revision for sequence writes and previews. This tightens the current optional revision rule for those calls. Return the new revision, changed IDs, timing summary, warnings and editor link. Never retry against a newer base without rereading. Publishing remains a separate human action.
5. **Revise.** “Half a second later, leave the ending alone” becomes one call. For example, after reading revision 12, send this proposed MCP input.

```json
{
  "id": "rates", "revision": 12,
  "operations": [
    { "name": "sequence.edit",
      "input": { "stepId": "zoom", "atMs": 7500, "moveFollowing": false } }
  ]
}
```

The operation label is “Move ‘Zoom to spring’ to 7.5 s”. Return “Zoom to spring starts at 7.5 s and ends at 8.5 s. Return to chart still starts at 10 s.” A stale revision requires a fresh read and a new diff. Keep any intervening manual changes. For an overlap, return a correction such as “zoom.atMs is 5500. Only North finishes at 5800. Set zoom.atMs to 5800 or later.” No partial writes. Respect the [MCP report and picture limits](../../.claude/rules/mcp.md).

### Inside the editor

The [assistant applies tools live](../../apps/web/src/assistant/session-reply.ts). Send one complete `sequence_set` or one targeted `sequence_edit` per request. Validate the whole proposal before committing it through `applyOperationResult`. Show the result with **Play changes** and the existing grouped Undo. Interrupt a pending reply if another edit lands. The author can then fine-tune individual rows.

[Send rows defaults to off](../../apps/web/src/assistant/assistant-session.ts). Existing column summaries and permitted [aggregates](../../packages/core/src/assistant/compute.ts) may establish a series name or extent. They may leave the April observation unknown. A request to “mark April” can use `point` with the date and series. With row sharing off, the assistant cannot compare a guessed measure or other field to find a point. Both matching and nonmatching guesses get the same refusal before the lookup.

A numeric Y limit can reveal the same value by testing whether a point or line falls inside the visible window. With Send rows off, the in-app assistant can create and edit sequences on an automatic base Y axis. It can inherit that axis or use `domain: "filtered"` to fit a series. It cannot supply numeric Y limits. If the base has manual limits, use the editor for sequence changes, including retiming. Leave the author’s limits intact. With an automatic base, a timing change preserves any existing step limits and point predicates.

For “label the low”, verify the claim with permitted data or ask the user to confirm it. If the target itself is unclear, offer a local point picker or allow the author to supply the missing detail. Leave the sequence untouched until resolved. Organization restrictions always apply. Retiming an existing step needs only its ID and timing. Keep disallowed values out of prompts, diagnostics, suggested matches, fitted bounds and tool results. Treat names and text as untrusted data.

## What readers get

The interactive embed has Play, Pause, Replay, a scrubber, Previous, Next and **Show full chart**. Play once. Pause offscreen or on tab hide and resume from the same time on explicit Play. A user's pause wins. Show full chart stops playback at the base. Pause before inspecting a value. When paused mid-transition, offer **Inspect before** and **Inspect after** to jump to real values. Clear stale pins when the target disappears. Keep keyboard focus in controls and announce settled changes once.

Show the base plus an ordered text account of all steps without scripts. Static mode, thumbnails, ordinary PNG/SVG and default MCP pictures show the settled base, independent of the last playhead.

Use **Test locally** to see exactly what readers will get. If a step needs a column that the author excluded from the embed, name the step and column and offer to edit the step or revisit the publishing settings. Keep the author’s data choices intact.

## The proposed spec

Save one optional `project.sequence` alongside `project.spec`. Give direct OpenChart users the same versioned `SequenceSpec` as a companion to a chart, for example `prepareSequence(chartSpec, sequence, { width, height })`. Keep the base independently renderable. Existing `spec.animation` describes ordinary motion and `layout.setMotion` replaces that value. Nesting authored steps there would let a preset erase a story.

For this example, encode `Date` on x, `Rate` on y and `Region` on color. The [base chart in #210](https://github.com/tryopendata/openchart/issues/210) folds South, North and West into Region and Rate. For the first of each month in 2024, North has values `51, 49, 47, 42, 45, 51, 52, 53, 54, 56, 57, 58`. South adds 70 to each and West subtracts 35. Put South first so North occupies the second palette slot. The IDs and values are illustrative.

Use [Vega-Lite filter transforms](https://vega.github.io/vega-lite/docs/filter.html) for series selection and [scale domains](https://vega.github.io/vega-lite/docs/scale.html) for zoom. Each step supplies a restricted `spec`. Timing, `"filtered"`, annotation references and point anchoring extend that grammar in OpenChart.

```json
{
  "version": 1,
  "start": "visible",
  "intro": { "style": "draw", "durationMs": 1200 },
  "annotations": [
    { "id": "spring", "type": "range", "x1": "2024-03-01", "x2": "2024-06-01", "label": "Spring" },
    { "id": "low", "type": "text", "text": "April low",
      "point": { "and": [
        { "field": "Region", "equal": "North" },
        { "field": "Date", "equal": "2024-04-01" }
      ] } }
  ],
  "steps": [
    {
      "id": "band", "name": "Mark spring", "atMs": 3000, "durationMs": 400,
      "spec": { "annotations": [{ "ref": "spring" }] }
    },
    {
      "id": "focus", "name": "Only North", "atMs": 5000, "durationMs": 800,
      "spec": {
        "transform": [{ "filter": { "field": "Region", "equal": "North" } }],
        "encoding": {
          "y": { "scale": { "domain": "filtered", "zero": false, "nice": false } }
        },
        "annotations": [{ "ref": "spring" }]
      }
    },
    {
      "id": "zoom", "name": "Zoom to spring", "atMs": 7000, "durationMs": 1000,
      "spec": {
        "transform": [{ "filter": { "field": "Region", "equal": "North" } }],
        "encoding": {
          "x": { "scale": { "domain": ["2024-03-01", "2024-06-01"] } },
          "y": { "scale": { "domain": "filtered", "zero": false, "nice": false } }
        },
        "annotations": [{ "ref": "spring" }, { "ref": "low" }]
      }
    },
    {
      "id": "return", "name": "Return to chart", "atMs": 10000, "durationMs": 900,
      "spec": {}
    }
  ]
}
```

### Which settings carry over

- Reserve `intro` as the ID of the settled opening view for navigation, captions and agent reads. Give each subsequent step a unique, stable ID independent of its name or position. Each view is a small set of overrides **relative to the base chart**. Omission restores the original setting. Earlier steps supply the starting picture of a transition only. Removing Focus leaves Zoom intact. Repeating a few references buys safe reordering and direct seeks. Never save copied data, rendered frames, arbitrary JSON patches, scripts or pixel coordinates.
- Studio can keep [chart references](../../packages/core/src/chart-ref.ts) in its selection UI. In the portable spec, Only North becomes a field predicate on the color channel’s field, and a note uses its plain ID. Apply the step’s `transform` after the base transforms. Allow one series filter with `equal` or `oneOf`. Preserve the base transform list so ordinary update checks stay intact. Preserve color slots, line styles, order and gaps. Hidden lines leave the plot, labels, hit tests and accessible observations. Keep their legend keys visibly inactive for context. This is a view change. It never filters the recipe, CSV or downloadable data.
- The sequence owns temporary annotations. Each step’s `spec.annotations` lists the visible ones by `ref`. Base annotations remain visible by default. Scheduling an existing base note uses `{ "ref": "base-id", "visible": false }` on earlier views, including an optional `intro.spec`. New note IDs must avoid base and breakpoint IDs. Respect the active breakpoint’s annotation list and phone visibility settings. Visibility changes fade over the transition. Annotations move with the data and never expand a fitted axis.

### What follows the data

- In a sequence text note, `point` replaces literal `x` and `y`. OpenChart evaluates the [field predicates](https://vega.github.io/vega-lite/docs/predicate.html) for series and date to find one plotted observation and supplies its coordinates to `TextAnnotation`. Missing, duplicate or nonfinite matches require repair. If the observation changes, move the note and flag its wording for review before republishing. A fixed note keeps its literal coordinates. Anchoring to a point cannot establish that it is a low.
- `spec.encoding.x.scale.domain` is an inclusive pair of ISO dates in the chart's time convention. Clip lines at the window edges, keeping crossing segments continuous. Setting `spec.encoding.y.scale.domain` to `"filtered"` uses the selected lines across the full base x range, even when zooming, so a horizontal zoom alone does not change the apparent amplitude. Fit uses finite plotted values with 5% padding per side, no forced zero, and padding of `max(1, abs(value) × 0.05)` on each side of a constant. Use a numeric pair for explicit y bounds. A step domain replaces any base minimum and maximum for that view. Omitted axes retain the original domains, including authored limits. Flag clipping and show a visible scale-change cue in playback.

### How the clock works

- Use nonnegative safe integers for milliseconds, including sums, and strictly increasing step starts. A change occupies `[atMs, atMs + durationMs)`. Everything in the step moves together with `ease` defaulting to `smooth` or explicitly `gentle`. Zero duration cuts instantly. Gaps hold the prior result. Disallow overlaps, including with the intro. Total time is the last end, or the intro duration with no steps. A positive intro alone is valid. Refuse an empty sequence with no effect. Seek clamps to the ends and reconstructs the same frame in either direction. No chained timers.
- `start` defaults to `manual`. In the sequence settings offer **On Play** and **Play when visible**. Before manual Play show the full chart. Automatic playback begins once at first visibility after layout and fonts are ready. The intro owns the entrance during playback. Suppress ordinary entrance and update effects on this path. Motion Off or reduced motion gives manual, instant steps with no autoplay. Preserve the sequence when changing presets. A chart without a sequence keeps its existing Replay behavior.

## What works today

**The 10.9 second example plays in the editor and the downloaded embed.** On a temporal line chart with a color series, choose **Visualize → Animate** beside Replay. Pick Draw, Fade or None. Create saves an intro. With None, Add first step keeps the draft open until it has a destination. Use **Add step** for the range, focus, zoom and return. The [example project generator](../../packages/core/test/generate/sequence.ts) uses the same view definitions as the JSON above.

| Task | What the first release does |
| --- | --- |
| [Check a change](../../apps/web/src/editor/SequenceSteps.tsx) | Select a row for its settled view. Switch to Phone to see its actual layout. Play change stops at the selected endpoint. Preview step shows an unsaved addition, including its computed scale and annotations. Cancel restores the previous view. |
| [Adjust timing](../../apps/web/src/editor/SequenceTimeline.tsx) | Drag a bar or its end. The ruler shows how the later bars move. Start, Hold before, Duration, Easing and Move following steps too are also keyboard accessible. Duplicate, reorder or delete by step ID. Undo restores one edit at a time. |
| [Change framing](../../apps/web/src/editor/SequenceViewEditor.tsx) | Select lines, fit the y axis across all dates, set fixed bounds, narrow dates or restore inherited settings. Edit a shared note locally by default or choose Edit everywhere. Relink a missing point by choosing a real observation. A source edit prompts a wording check when the sequence has point notes. |
| [Author through tools](../../docs/agents.md#author-a-timed-sequence) | The assistant and MCP share three operations. Inspect a single step by ID. Preview proposed changes against the inspected revision, get a settled SVG, then apply the checked batch. PNG and ordinary image exports show the base chart. |
| [Share a chart](../../packages/core/src/embed-document.ts) | A sequence saves as project v4. Download validates the published data and drops unused temporary notes. The reader can step, scrub, replay, inspect either side of a paused change or show the full chart. Text describes the lines, changed axes and visible notes even without scripts. |

**Design choices and remaining work.** The earlier interaction sketches describe the target experience. The release uses a wide dialog with a chart, a single time ruler and a list. Add step appends from the final view. Use Move earlier to reposition it or insert through `sequence.edit` with an explicit time. Authors enter dates and choose observations from the data. Plot brushing, clicking on marks to create a step, thumbnail rows, remembering selection across launches, a per-change highlight after an assistant reply and a preview of every list operation remain refinements. The available handoff is Steps, Play change and the existing grouped Undo. The studies and device measurements below remain open.

**Earlier feasibility check with OpenChart 9.17.0.** The experiment used separate specs and individual manual transitions at 640 and 320 px. These observations motivated the dedicated 9.18.0 player. They describe the older implementation.

| What we observed | What the author should be able to rely on |
| --- | --- |
| Isolating North took 920 ms when the update duration was 800 ms. OpenChart’s ordinary `updateTimeline` adds a 120 ms exit before the update. | All exits fit inside the 800 ms shown in the inspector. The other lines fade while the axis moves. The view settles at 5.8 s. Preserve ordinary edit timing in [23](../23-animated-chart-changes.md). |
| Scrubbing within an active transition reproduced the sampled frames. After completion, seeking back to 5% of Focus, Zoom or Return gave different images at both widths. Rebuilding each transition from its two endpoints reproduced the original image. | Rebuild a completed transition on demand when seeking back. Scrubbing backward must recover disappearing lines and ticks as well as surviving ones. Measure the cost on a phone. |
| Filtering rows alone changed North’s stroke from `#8a5b16` to `#0a879e`. The zoomed still showed the correct date window and both notes at both widths. | Preserve the base palette when hiding lines. Fit North to 41.2–58.8 and keep that y range while zooming. Recalculate the axis ticks so the labels stay the same size. |
| The old annotation renderer faded notes in and removed departing notes immediately. | Add annotation exits upstream so Return can fade the band and note out together. |

## Where the work belongs

**Moving a step changes the document. Moving the playhead only changes what you see.** Dragging Zoom to 7.5 s and asking the assistant to delay it produce the same `sequence.edit`. Scrubbing to 7.5 s only asks the current player to show that instant. It creates no edit, autosave or server request.

```mermaid
flowchart LR
  UI["Editor or in-app assistant"] --> E["Studio core operations"]
  MCP["MCP change or preview"] --> E
  E -->|base chart and sequence| V["OpenChart engine resolves views"]
  B["Published chart and sequence"] --> V
  V -->|settled step| S["Static picture or agent report"]
  V -->|views and timing| P["OpenChart vanilla player"]
  C["Editor or embed controls"] --> M["Studio mount"]
  M -->|play or seek| P
```

### OpenChart owns what any chart viewer needs

| Package in OpenChart | Responsibility |
| --- | --- |
| `packages/core` | Define the public `SequenceSpec`, step IDs, reference syntax and timing units. Keep the timing math beside `updateTimeline` with separate rules for authored durations. Direct library users can pair this JSON with a chart without installing Studio. |
| `packages/engine` | Validate the sequence and resolve it against the base chart without a browser. Return capabilities, problems by step and field, the schedule and settled views. Resolve series, colors, fitted domains, ticks and note anchors when the data or layout changes. Use the same result for a static step and a live transition endpoint. |
| `packages/vanilla` | Own the single playback clock, pause, seek, replay, visibility and reduced motion. Sample the intro and transitions, including exits, within the authored duration. Reuse the manual transition driver and investigate the existing GIF entrance sampler for Draw and Fade. Keep clock and rendering logic here across framework wrappers. |

Expose preparation and a player through public entry points. Studio core can ask “What is visible at Zoom?” without loading a renderer. Studio mount can ask “Show 7.5 s” without compiling a chart on every frame. Keep transition reconstruction private to OpenChart. An unsupported effect must surface before Play. Preserve the existing cumulative story API for other callers. Plan 17 can select an independently resolved view by ID. A data-period player and a sequence cannot drive one chart at the same time.

### OpenStudio owns how people create, check and share it

| Workspace in OpenStudio | Responsibility |
| --- | --- |
| [Core](../../packages/core/src/operations/apply.ts) | Store the sequence on the project. Implement the operations, undo labels and editing rules such as moving later steps together. Ask OpenChart’s engine to check the resulting views. Keep [model context](../../packages/core/src/assistant/context.ts), privacy filtering and operation schemas here. |
| [Web editor](../../apps/web/src/editor/commands/run-operation.ts) | Own Steps, draft controls and selection. Commit accepted edits through `applyOperationResult`. Route a chart gesture to the selected step or Base according to the visible editing scope. Keep playhead, selection and drafts out of the file. |
| [Assistant](../../packages/assistant/src/tool-execution.ts) and [MCP](../../apps/api/src/mcp/change-tools.ts) | The assistant translates model calls into core operations and the editor applies them. MCP checks revisions, runs those operations on a copy for preview and uses `saveChart` for a write. [Server pictures](../../apps/api/src/mcp/render.ts) use OpenChart’s static renderers on the resolved view. The server never runs a playback clock. |
| [Mount](../../packages/mount/src/index.ts) | Connect the editor and embed to one OpenChart player per chart through `mountVisualization`. Forward controls and report player state. Switch to read mode for playback. Pause and return to a settled view before editing. Preserve the existing image export path. |
| [Publishing](../../packages/core/src/embed-document.ts) and [embed runtime](../../packages/embed/src/runtime.ts) | Studio core builds the embed with `shippedData` and rechecks every view against those rows. Ship the portable sequence with only referenced temporary notes. Exclude hidden values, identity keys and private drafts. The runtime supplies reader controls and the fallback. Keep sequence code out of ordinary downloads through the [bundle manifest](../../apps/web/src/editor/commands/embed-download.ts). |

## Saving and recovery

- Studio core writes project format v4 for sequences so older editors refuse them safely. The portable sequence has its own version (1). Keep v2/v3 output unchanged otherwise. Preserve the existing reserved `story` list as opaque legacy data. Never infer steps from it. Check the envelope in [`parseEnvelope`](../../packages/core/src/project-format/parse.ts) and select the version in [`savedFormatVersion`](../../packages/core/src/project-format/saved-text.ts). Cover every serializer, store, backup and plain-spec import. A plain chart stays a base chart.
- OpenChart checks structure separately from data availability. Reject malformed objects, unknown kinds or versions, duplicate IDs, invalid dates, inverted domains, nonfinite values and empty series selections. Studio maps diagnostics to typed project or operation errors with the offending field path. Refuse edits that introduce unresolved targets, empty windows or fits with no values. If a saved step loses its target on load, a base edit or data refresh, preserve the sequence as a repairable draft. Flag the affected rows, show the base and block playback and sequence publication. Use **Edit view** on Intro or a later step to relink a note. Repair or delete one broken destination at a time. Keep the remaining draft across a save and reopen. Playback and publication stay blocked until every destination works. A live refresh must leave the last published version intact.
- OpenChart preserves the current time through resize, font load or theme change. Studio stops playback on undo, redo or outside edits and rechecks the selected ID. Reset on chart open and import. Mount cancels pending work on replacement, failure or destroy. Report failures through `onError`, keep the static fallback and mount fresh on the next valid update. Ordinary charts, tables and maps keep their existing behavior.

## Scope and handoff

**OpenChart regression checks for #210.** Play the full 10.9 seconds with one clock, including the intro. Use both long and folded data. Seek directly to 5.4 and 7.5 s, then back to those times from the end. Compare each with continuous playback. Check that North keeps its color, both annotations fade out, and the final chart matches a fresh render of the base.

**First useful release.** Ship that example with the editor, agent revision flow, portable embed and accessible fallback. Include intro-only use. Defer overlapping tracks, audio, loops, branching, arbitrary property keyframes, GIF/video, additional marks and multiple charts. Plan 17 adds reader-driven formats. No need to finish all of plan 23 to start.

| Hypothesis or risk | Decision before release |
| --- | --- |
| People can distinguish a step from the base | At least 4 of 5 authors create the example from an empty timeline on a prepared chart in five minutes without help, then delay only Zoom and undo without changing the base. If they edit the wrong scope, revise the inspector. |
| Agents can repair their own drafts | Run ten fixed prompts across supported providers and MCP. At least nine produce the requested settled states and times after at most one correction. Missing or stale revisions, ambiguous targets and invalid inputs must leave the chart untouched. Verify redaction on both successful and refused requests with rows off. |
| Motion preserves the comparison | At least 4 of 5 readers identify North, the April low and that the y scale changed. Repeat with instant navigation and at 320 px. If they miss the scale change, strengthen the cue before expanding scope. |
| Seek fidelity and speed | At a fixed size, compare geometry, ticks, opacity, references and accessible values at starts, midpoints and ends across playback paths. Target 50 fps on a named mid-range phone for five lines of 100 observations. Measure before setting a supported size limit. |

**Checks from the Astra review**

- Add 3, 5, 7 and 10 s directly from a 1.2 s intro. Cancel a draft containing a new note. Verify that Undo after a live assistant edit restores the prior sequence in one action.
- Change North in April from 42 to 44. The point follows it and the author sees a review warning. Delete April and verify repair. With rows off, a timing-only request can succeed without exposing either value.
- Open a multi-year chart with an earlier preview year selected. Verify the sequence sees all years and its static export matches the base. Switch to Slideshow and back when 17 ships, preserving the intro caption, identifiers, timings and views.

**OpenStudio handoff checks.** The [MCP tests](../../apps/api/tests/mcp/change-tools.test.ts) preview and save the example against a revision. The [editor tests](../../apps/web/src/editor/SequenceSteps.browser.test.tsx) build steps by hand and undo a retime. The [production browser test](../../e2e/embed.spec.ts) previews and saves the example through an MCP client, imports that saved file with manual start, moves Zoom to 7.5 s, reopens the saved chart and checks that Return still starts at 10 s. It compares paths, labels and bands in the 320 px editor and standalone download at 8 s, then replays to 10.9 s and checks that South returns and the April note disappears. This uses scripted tool calls. A separate hands-on review built the example via MCP and exercised the GUI. A participant study, the full provider evaluation and a physical phone benchmark remain open.

### Repeatable agent evaluation

Start each case with a fresh copy of Monthly rates. Use the unanimated chart for case 1 and the saved spring example for the other nine. Read the chart and revision first. After a proposed edit, check that the saved chart and revision have stayed identical. After a successful write, compare the entire project, allowing only the listed changes and one new revision. For a model run, score the resulting views and timings independently of any freshly generated IDs. Record the provider, model, rows setting, prompt, tool calls and any correction.

| Request | Expected result |
| --- | --- |
| 1. Draw the lines for 1.2 s, mark March through June at 3 s, fit North alone at 5 s, zoom to spring with the April low at 7 s, then return at 10 s. Use the durations in the example. | Match the five views at the top of this plan. Verify the April observation before making the claim. |
| 2. Move Zoom half a second later and leave Return alone. | Zoom starts at 7.5 s and Return stays at 10 s. |
| 3. Delay Zoom by half a second and keep the pause before Return the same. | Zoom starts at 7.5 s and Return at 10.5 s. |
| 4. Fade the chart in over 0.9 s and keep all later starts. | Only intro style and duration change. |
| 5. Start the zoom window on February 1, 2024. Keep its end and the spring band unchanged. | Only the first x bound on Zoom changes. North, its fitted y axis and both notes stay. |
| 6. Change the April note to “April minimum”. | Only the text changes. The note still follows the April observation. |
| 7. Make Only North an instant cut. | Duration is zero. The step still starts at 5 s. |
| 8. Delete Mark spring but keep the highlight on the following views. | Remove that step only. Focus and Zoom retain the shared band. |
| 9. Move Zoom to 5.5 s without changing Focus. | Decline the overlap and explain the 5.8 s earliest start. Nothing is written. |
| 10. Remove the sequence and its temporary notes. | The entire original base chart remains. |

On 2026-12-15 the underlying operations passed these ten cases over both supported MCP protocol versions. That exercise supplied the operation inputs directly. It establishes the tool behavior only. The model success rate is unmeasured.

**Open design question.** Test whether authors read “Fit shown lines” as applying to the full time span or only the zoomed dates. A separate window-fit option can follow if users need it.
