# Plan: Finish timed chart sequences

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Status: Done for the timed line chart release. Started: 2026-12-15. Timebox: none. Landing branch: deliver/animation-sequences.
Gate: `bun run gate` or `rr gate`. Filtered tests: `bun run test -- <file> -t <name>` or `bun test apps/api/tests/mcp`. Typecheck: `bun run typecheck`.
Runner: plain commands for focused checks. Also run `rr vitest-ci` and MCP conformance before landing.
Worktree setup: `bun install --frozen-lockfile`.

## Spec

[Plan 29](29-timed-chart-sequences.md) defines the product and records the Astra critique. The working first slice already spans a v4 project, the three operations, a steps dialog, MCP proposal checking and a downloadable player. This delivery takes that existing slice through revision, repair, verification and review. All land together because they share the same project, player and authoring contract. The base for the complete review is 5a1b598d.

Scope covers the first release of timed, single-panel temporal line charts. Use the same ordered views and timestamps for both authoring paths. A person can see, change and recover the steps an agent made. OpenChart 9.18.0 owns resolution, seeking and rendering. Keep video, data-driven playback, stories, additional chart types and hosting with their respective plans. Record empirical studies separately from implementation checks. Only device measurements and actual participants can substantiate those results.

## Contracts

- The existing Studio operations remain the only writer. Extend sequence.edit by stable ID. Invalid edits and duplicate IDs yield typed refusals before a save. Protect hidden and identity fields before resolving predicates. Step edits use one undo label each. Zero-duration steps retain distinct starts.
- The editor keeps uncommitted edits separate from playback. SequenceSteps owns the session, SequenceDraft creates views, SequenceViewEditor changes an existing view, and SequenceTiming edits timing. Use the shared chart mount. OpenChart supplies the responsive motion setting.
- Tools share the existing apply and render boundaries. A proposal uses a copy at the inspected revision. Stale, unknown and unsupported targets give a recoverable error. Dropping or replacing part of a sequence requires an explicit edit.
- Published text comes from the shipped chart and its published companion. Control errors stay visible, the base picture survives player failure, and closing or replacing a chart releases subscriptions.

## Phases

### Phase 1: Revise, inspect and publish the complete comparison
Scaffold: da87b733ca5779288dda5d28ea200ea8358c2287
Tag: animation-sequences-phase-1

Demo: Start from Monthly rates. Create the spring example, inspect the April point, delay Zoom from 7 to 7.5 seconds, undo, save, reload and compare the phone preview with the standalone download.
Test cases: Cover the original 10.9 second flow, stale writes, hidden anchors, unsupported figures, malformed old envelopes, editing, copying, reordering and removing steps, instant playback, breakpoint motion, fallback text and step pictures. Exercise each added case alone against a real break and restore the behavior.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | apps/api/src/mcp/, apps/api/tests/mcp/, docs/agents.md, docs/mcp-architecture.md | plan 29, render.ts | | opus | merged | deliver/animation-sequences | Agents can inspect an exact step and preview a proposed picture without a write |
| b | M | packages/core/src/embed-folder.ts, packages/core/src/embed-folder.test.ts, packages/core/src/sequence-description.ts, packages/embed/src/, packages/mount/src/, apps/web/src/steps/publish/EmbedSection.tsx, apps/web/src/steps/publish/EmbedSectionDownload.browser.test.tsx | plan 29, runtime.ts | | opus | merged | deliver/animation-sequences | Readers see the comparison without motion and have working controls at each width |
| c | M | apps/web/src/editor/SequenceDraft.tsx, apps/web/src/editor/SequenceViewEditor.tsx, apps/web/src/editor/SequenceNotes.tsx, apps/web/src/editor/SequencePoint.tsx, apps/web/src/editor/SequenceViewEditor.browser.test.tsx, apps/web/src/editor/sequence-view.ts, apps/web/src/editor/sequence-view.test.ts | plan 29, SequenceDraft.tsx | | opus | merged | deliver/animation-sequences | Authors can revise framing and repair a point without rewriting a chart |

#### Lane a brief

Use the real SDK and existing server render dependencies. Extend render_chart with stepId and optional operations, giving a settled SVG on a saved or proposed view. Require explicit id and revision for either. Use renderSequenceStepSVG and the requested dimensions, dark mode and bundled fonts. Keep ordinary renders and reports intact. Provide bounded read_chart inspection of a named step with its referenced notes so follow-up edits can preserve the rest. Respect redaction, the operation allowlist, revision checks and error envelopes. Test unknown, missing and stale inputs and matching saved and proposed SVG results. Mutations include saving a proposal and silently returning the base. Check a stale but otherwise legal sequence.edit instead of duplicate creation. Run bun test apps/api/tests/mcp and typecheck.

#### Lane b brief

Give readers a concise description of the shown series, date and scale changes, and visible notes in the live controls and the escaped HTML fallback. Use only the shipped companion. Check effective motion after resize and preference changes, handle command failures and tear down listeners. Test a motion-off compact breakpoint, explicit return, fallback and escaping. Mutations include ignoring compact motion and dropping the note. Reserve sufficient height for playback in both fixed iframe snippets. Keep ordinary documents byte-compatible. Run the embed, mount and embed-folder tests and typecheck.

#### Lane c brief

Keep the add flow and let authors choose a real observation for the selected line. Support an existing view editor with line selection, chart or fitted or custom y, full or zoomed dates, annotation visibility, edits and relinking. Use typed original values and preserve unrelated overrides, notes, timing and IDs. Cancel is a no-op. Shared notes can be changed everywhere or copied to this step. Use accessible controls, readable errors and one operation per accepted edit. Test by role including cancellation, repair and undo. Mutations include losing the existing window and editing shared notes unconditionally. Run the new browser test and typecheck.

The landing branch owns review fixes, assistant safety and tool schemas, the editor session, playback and timing, step management, end-to-end checks, visual QA and the release record. It runs the gate over all changes.

## Log

- The earlier plan critique is recorded in plan 29. The first implementation and its tests predate this delivery. Preserve them as the working base.
- The code and hands-on reviews reproduced hidden-field matching, a missing drafting check, an invalid legacy envelope, compact motion mismatches, inaccessible framing on reread, confusing point errors and a hard-to-find entry point.

- The Claude implementation delegate could not authenticate and made no changes. I implemented all three groups in the delivery worktree, then checked each commit against its ownership list. The Model column records the planned assignment. After the local merge the author approved Astra for the remaining review and fixes.
- Accepted the review findings about privacy, legacy parsing, assistant checks, per-width motion, revision safety, hidden notes, timing, entry points and data repair. The editor uses a real observation picker so it can preserve typed dates and series values. A live draft can be previewed and cancelled before saving. A missing point keeps its ID while the author chooses a replacement.
- Kept absolute starts as the stored time. Hold before is an alternative way to enter a start. Dragging, typing and tool calls all reach the same operation. Add step clearly appends after the last view. Insertion by ID and time is available through sequence.edit.
- Verified that bypassing the stale-revision guard allowed a legal stale edit, and that changing the assistant example to 7.6 s broke the 7.5 s handoff assertion. Restored both and ran the cases individually. Starting without an intro, corrected values, draft cancellation and paused endpoint navigation each failed before implementation and passed afterwards.

- The original code reviewer and hands-on reviewer returned findings before these fixes. The separate final Claude review could not authenticate. I reviewed the integration directly. On a multi-year chart, image measurement still followed the preview year while download used the full base. Both now call selectImageSource. Reverting only measurement made the test show a 448.09375 px height for a 426.140625 px chart. The original year-filtered image test also passes.
- The final checks also caught an unavailable chart that lost its explanation when the author chose None. Keep the capability diagnostic and disable creation. Removing a sequence now identifies its temporary annotations, preserves the base and offers a way back before the edit. Both cases failed before these changes.
- Manual checks used the built editor. Dragging Zoom changed its start to 7.5 s. Undo restored 7 s. Play change settled at 8 s and Previous step returned to 5.8 s. Editing just the Zoom range left its earlier uses alone. Edit everywhere changed the range in all three views. Switching the note to fixed position kept April 1. Changing the motion preference live kept Next step working on the phone layout.
- The release uses numeric date fields and a searchable observation picker, a shared ruler with named rows, and a dialog. See [remaining refinements](29-timed-chart-sequences.md#what-works-today) for the interaction sketches that go further.

- Final verification on 2026-12-15 at 0ed66d58 passed all ten tasks in `rr gate`. The Linux host was busy with the site checks when the shard job requested the lock, so I used the same `scripts/vitest-ci-shards.sh` locally. All six shards passed, with 12,370 tests total. The embed build passed all five checks. The MCP conformance run matched the existing baseline, which includes known failures.
- Exercised the ten [agent evaluation cases](29-timed-chart-sequences.md#repeatable-agent-evaluation) directly against both MCP versions. Each preview left the saved record unchanged. Each accepted edit advanced the revision by one and matched the expected project. Both overlap attempts left the chart untouched. No provider score is implied.
- The author approved a local merge after review and verification. No remote push or deployment is part of this delivery.

## Independent review of the merged release

Astra reviewed the complete change from 5a1b598d through 8920e280. All eight findings reproduced. The first fixes are in bd1434c3.

- With Send rows off, both correct and incorrect guesses about a measure now receive the same refusal before a point lookup. Date and series remain available. A timing-only edit can keep a previously authored predicate. The drafting check also checks an unnamed step’s displayed ID when creating or inserting it.
- Source renames follow direct field references and series values introduced by a stack or fold. The series label can change without changing the text the author wrote.
- A sequence with several missing targets accepts a repair of a broken view or its deletion while the rest remains a draft. In the MCP exercise, removing North broke Focus and Zoom. Revision 2 relinked Zoom to West. Publication and rendering still failed on Focus. Revision 3 repaired Focus. The 320 px SVG then showed “West in April” and the published sequence matched the saved one.
- A rejected chart update reports the OpenChart diagnostic and releases the stale renderer. An accepted update with a layout warning keeps the new chart. The next valid update after a refusal mounts fresh.
- Intro has the same view editor as later steps. Relinking an opening note preserves its timing and style. Cancelling an addition restores the paused 7.5 s frame, the base or a pinned endpoint even when an instant cut starts at that time.
- The MCP test compares the entire Return SVG with the base after normalizing generated clip IDs. It checks all three series, neither temporary annotation and both invalid requests. Forcing all step requests to render Zoom and bypassing the missing revision check each made a regression fail.

Astra’s recheck confirmed seven fixes. It also showed that changing Zoom’s lower Y limit from 42 to 43 still disclosed the April rate through a missing point. I reproduced this even without a note by inserting a one-day view. The engine needs a line or point inside the window.

In 0f967a4a the in-app assistant checks manual Y limits before resolution when Send rows is off. That covers a limit inherited from the base after an axis edit. The editor still accepts manual limits. Each regression failed with the guard absent, then passed in isolation for Intro, creation with a bounded step, Zoom, insertion without a note and a bounded base. Both guesses now give the same message and leave the chart unchanged. The row-sharing test also exercises an allowed explicit bound.

In a scripted assistant session each refused limit was followed by a fitted Zoom at 7.5 s. The resulting project matched the requested change. At 320 px the view showed just North and the Y domain was 41.2 to 58.8.

Verification at 144cad1c passed all ten tasks in `rr gate` and all 12,392 tests in the six local CI shards. The boundary check initially matched a browser global in a comment. Rewording that comment cleared the check. During an overlapping run, the theme upload test matched three file inputs and the 9.9 MB geography upload test timed out. Both passed when the gate and shards ran separately. Neither test changed. The five embed build checks passed and the MCP conformance comparison matched the existing baseline of 26 failing checks.

## Follow-ups

- The five-author and five-reader studies, provider trials and a physical mid-range phone measurement require evidence separate from automated browser checks. Record actual coverage in plan 29.
