# Plan: Social sizes and scoped chart layouts

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Status: Done · 2026-12-17 · `social-sizes-phase-1`
Started: 2026-12-17. Timebox: none. Landing branch: deliver/social-sizes.
Gate: `bun run gate` or the repository’s distributed `rr gate`. Filtered tests: `bun run test -- <path>`. Typecheck: `bun run typecheck`.
Runner: plain commands.
Worktree setup: `bun install --frozen-lockfile`.

## Spec

Deliver [Social sizes](30-social-sizes.md) and [scoped edits](31-preset-specific-edits.md) together. [RFC 31](technical/31-preset-specific-edits.md) takes precedence over [RFC 30](technical/30-social-sizes.md). Use the [board](../design/mocks/SocialSizes.dc.html) for the picker and Publish. The live build supplies the editable prototype for checking scope.

In scope: six default frames, personal browser catalog, saved adjustments with v5 portability, independent edit scope and selection, real placement and exact PNG and ZIP. Show the actual frozen composition. Use This size by default with focused note and legend controls and explicit Global to edit shared settings. Preserve all ordinary outputs. One integrated phase so UI and format ship together.
Out of scope: posting, per-size data, video and team preset administration.
Assumptions: reflow from the common spec, versioned layout recipes, confirmed resize creates a fresh personal size. A deleted note must not silently remove saved placements. Keep dormant settings visible and resettable. Show Global in the same frame without adjustments. No automatic download list across charts.
Error model: typed format and operation failures. Refuse silent fallback, partial downloads and stale edits. Show a named frame error for render failure. Keep malformed preferences out of project state, disclose storage trouble and preserve valid siblings.

## Contracts (scaffold commit)

- packages/core/src/social-sizes.ts owns SocialTarget {id,name,width,height,recipe}, SOCIAL_TARGETS, checked customSocialTarget(id,name,width,height) and validation. IDs builtin:<slug> or custom:<uuid>. Recipe <slug>-v1 or custom-v1.
- packages/core/src/social-layout.ts owns SocialLayout {target,noteOffsets?:{annotationId,dx,dy}[],legendPosition?:LegendPosition|'auto'} and resolveSocialSpec(source, layout) returning a SupportedSpec. StudioProject.socialLayouts optional. Keep the type and registry in core. Do not copy the base.
- packages/core/src/social-frame.ts owns socialFrame(source, target) returning {spec,width,height,density,left,top} from an already resolved source. Width and height are logical CSS pixels, offsets final pixels. apps/web/src/editor/commands/social-render.ts exports renderSocialPng(source,target,render,signal) -> Promise<Blob>, using ImageRender, with checked inner and final frames.
- apps/web/src/editor/state/social-presets.ts owns preference subscription, conflict resolution and persistence. editor/SocialSizeDialog.tsx owns personal definitions. editor/SocialProvider.tsx wires session scope, active frame and file selection. editor/SocialCanvas.tsx owns live layout and movable labels. steps/visualize/SocialInspector.tsx owns scoped adjustments. steps/publish/SocialImageControls.tsx owns list and progress. editor/commands/social-download.ts owns immutable, cancellable batch and filenames.
- Use immutable records, pass the selected target to operations, render from scratch per file. Superseded work cannot change scope, write a chart or deliver a batch. Charts import core via package exports. No dependency from editor to steps.

## Phases

### Phase 1: Edit and publish portable social layouts (MVP)
Scaffold: 1d81aee3
Tag: social-sizes-phase-1

Demo: open a chart with a note, move its label on Instagram, switch to LinkedIn, choose both in Publish, inspect the files, reopen the saved project in a fresh profile.
Test cases:
- Six built-ins, a new custom name, invalid, duplicate and malicious fields, storage failure and reload.
- Reorder IDs, replace responsive lists, delete, reset, undo, preserve shared theme, zero versus Auto, conflict and unsupported targets.
- Reject malformed v5, leave v1–v4 readable, round-trip compact and folder project files, copy and open elsewhere, restore minimum version.
- Decode all frames with fonts, long credits, vertical padding, odd sizes, maps, small type, missing notes, empty and table refusal, cancellation.
- Exercise scope transitions, real drag and keyboard, reset, Visualize to Publish, unchecked preview, empty and limit states, ZIP filenames, errors and stale work.
- Verify access restrictions and the same behavior from assistant and server operations.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/core/src/social-layout.ts, packages/core/src/social-layout.test.ts, packages/core/src/project-format/, packages/core/src/operations/, apps/api/src/routes/charts.ts, apps/api/tests/http/, apps/api/tests/routes/chart-routes.test.ts, apps/api/tests/mcp/chart-tools-read.test.ts, apps/web/src/charts/chart-session-open-and-save.test.ts, apps/web/src/charts/chart-session-save-failures.test.ts, apps/web/src/steps/data/project-format.browser.test.tsx, packages/core/src/format-errors.test.ts, packages/library/test/, packages/library/src/, apps/api/tests/file-store/, apps/api/src/file-store/agent-edits.ts, apps/web/src/editor/commands/one-path.test.ts | contracts | | opus | merged | deliver/social-sizes | portable adjustments |
| b | M | packages/core/src/social-frame.ts, packages/core/src/social-frame.test.ts, packages/core/src/export-frame.ts, packages/core/src/export-options.ts, packages/mount/src/, apps/web/src/editor/commands/image-export.ts, apps/web/src/editor/commands/social-render.ts, apps/web/src/editor/commands/social-render.browser.test.tsx, apps/web/src/editor/commands/social-render-checks.ts, apps/web/src/editor/commands/social-render-raster.ts | contracts | | opus | merged | deliver/social-sizes | exact frame proof |
| c | M | apps/web/src/editor/state/social-presets.ts, apps/web/src/editor/state/social-presets.test.ts, apps/web/src/editor/SocialSizeDialog.tsx, apps/web/src/editor/SocialSizeDialog.browser.test.tsx, apps/web/src/editor/SocialSizeDialogParts.tsx, apps/web/src/editor/social-size-draft.ts, apps/web/src/editor/social-size-draft.test.ts, apps/web/src/editor/state/social-preset-records.ts, apps/web/src/editor/state/social-preset-records.test.ts | contracts | | opus | merged | deliver/social-sizes | persistent personal catalog |
| d | M | packages/core/src/assistant/, apps/api/src/mcp/, apps/api/tests/mcp/social-layouts.test.ts, apps/api/docs/mcp.md, docs/agents.md | contracts | | opus | merged | deliver/social-sizes | scoped agent changes |

#### Lane a brief

- Goal: make sparse positions portable with new social.setNoteOffset, social.setLegendPosition and social.reset operations and storage round trips.
- Interface: contracts and RFC 31. Register and validate calls, history labels and destructive impact. Cover parse, save, apply, batch, import and older version refusal. Report exact inputs and recovery.
- Invalid inputs: reject bad shapes, references, responsive conflicts, wrong types, limits or malformed versions. Refuse destructive global losses until reset.
- Mutations: drop v5 on save, bind by array index, mutate theme, treat zero as missing. Run filtered operations and project tests and typecheck.
- Review: lane, for the saved project format.

#### Lane b brief

- Goal: real exact frame rendering using 30 recipes for charts and maps. Source is resolved by caller. Use the same derived spec in live frame and raster.
- Interface: contracts above. Cover mount, fonts, cleanup, abort and all image readers. Preserve device and embed calls. Reject incomplete credits, excessive dimensions and engine drift.
- Mutations: round fractional height, ignore insets, stretch an oversized image, skip checks. Run filtered render tests and typecheck.

#### Lane c brief

- Goal: validate and store personal sizes and manage them in a shared React Aria dialog under 30 and 31.
- Interface: subscribe via useSyncExternalStore. Create, rename, save resized as fresh, delete with confirmation. No mutation of project. Preserve chart snapshots and report storage problems.
- Mutations: keep a resized ID, drop updates on storage event, permit duplicates or corrupt preferences. Run filtered tests and typecheck.

#### Lane d brief

- Goal: expose explicit typed calls and bounded inspection via the assistant schema and MCP. Fail unsupported social render requests explicitly. Keep ordinary pictures global.
- Interface: RFC 31 setter and reset inputs. Scope inputs never come from editor state. Validate agent and MCP discovery and existing limits, stale writes and duplicate behavior. Run filtered schema and server tests.
- Mutations: remove discovery, silent global picture fallback, leak preset information into public output.
- Review: lane, public tool contract.

#### Integration

The landing owner implements the shared target registry, scope and selection provider, toolbar, live and final surface, inspector, Publish, batch job, agent integration checks and user exercise. Check disjoint lane edits before integration. Validate viewport fit at 1024 and 1440. Follow repository test rules and boundaries. Browser tests pin the real interactions. Playwright covers actual downloads and reload.

## Log

Base 536cd61e. Local merge already requested. No push.

Accepted all eight critique topics. Real Chromium drags from auto and manual notes set anchor, offset and responsive together. Use read-mode engine geometry with label-only controls, measure automatic displacement against a zero-offset real draw and verify release against the live frame before shipping. No raw transactions. Scope and selection live in EditorState, with reset and reconciliation. Use a dedicated inspector in steps/visualize. Geometry and checked recipes ship in scaffold. The shared resolver composes resolveSocialSpec (throws ProjectFormatError for conflicts) with socialFrame. Presence gives field origin, hidden legend is dormant. Store snapshots expose warning. Typed frame failure uses ProjectFormatError. Lane d owns agent discovery, a owns store round trips and the landing owner owns the shared UI and batch. The working editor is the scope prototype, extending the original board. Shared checkout agents own disjoint paths and the landing owner stages them separately because this session's main and prepared planning checkout differ. Lane tests accompany each capability and use controlled mutations.

### Integration decisions

- The delivery covers PRDs 30 and 31 in one release. Visualize starts with a dedicated This size inspector for text-note offsets and legend placement. Global restores the standard inspector in the same frame. The [editing walkthrough](../design/mocks/SocialEditing.html) shows the working controls. Maps have output sizes only. Tables retain their existing export flow.
- The frame uses logical chart dimensions, density and insets. The exact PNG is a separate preview, available in both steps. This avoids an offscreen PNG render on every label movement. A preset describes a target, with no promise of platform approval or fixed safe areas on every phone.
- One shared spec plus explicit exceptions won over cloned specs so an editor can change colors or copy once. Validate referenced IDs before repair. Version 5 travels with adjusted charts only. Recheck all effective layouts when a shared spec changes. Reuse validation for identical layout objects when the spec has not changed. The core agent measured about 4 ms for a reference check on a 20,000-row example with 32 layouts.
- For spec replacement and chart-type conversion, preserve a text note’s position only if ID, type and anchor still match. A new anchor under the old ID could otherwise silently reuse a placement. The normal annotation editor can still move an anchor deliberately. Shared changes that discard choices need resets. Plain editor operations get confirmation and one undo. JSON import and automated writes refuse the edit until the author explicitly resolves the loss.
- Personal presets are private to this browser origin, including its port. A size’s first adjustment saves a snapshot on the chart. Resizing makes a new ID, and renaming or deleting the personal copy leaves that snapshot unchanged. The checked files are per-chart session state.
- The primary download stays in the Publish footer. The chapter on image export in [Authoring](../../docs/authoring.md#save-recover-and-export) describes the public behavior. The existing Single image social card remains available.
- Claude Opus implemented the four lanes, the shared loss confirmation and the Playwright journeys in the same checkout. The latter two integration tasks cover the operation retry path and real file downloads and reloads. Editor tests deliberately changed the nudge step and first selection to prove the scope and checklist assertions.

### Reviews and exercise

- The MCP review found that editing tools could be offered before the editor assistant could preview their scope. Kept them out of the editor assistant. Explicit calls remain available over MCP. The bounded read now checks responsive legend visibility and replaced note lists.
- The format review found no blockers. Corrected offset errors to report logical dimensions, guarded reused note IDs on replacement, included the first twelve required resets in the MCP refusal and avoided repeating unchanged effective-spec checks.
- In the built app, moved the same note with the pointer and keyboard, inspected Global and LinkedIn, cancelled an attempted deletion and reopened the saved project. Both 1440 by 900 and 1024 by 768 keep the proof and Zoom controls in view. Moved Download to the sticky footer after checking the shorter viewport.
- On the example chart, Chromium and WebKit downloaded all six built-ins and eight different 2400 by 2400 personal sizes. All four ZIPs passed integrity and filename versus PNG header checks. The six-size batches took approximately 0.9 and 1.3 seconds, respectively. The eight-size batches took 1.9 and 2.8 seconds. These are local observations, not budgets.
- The initial local gate had browser timeouts in Find Data and a site demo before implementation. During integration several concurrent suites competed for resources. The Publish test now uses the same ten-second deadline as other rendered downloads, since it waits for a real PNG.
- The final review found a missing chart-type confirmation and a gap in the test for shared edits. A document-menu rename now proves that This size refuses a shared edit without changing the document or history and that Global allows the same change. Automated assistant and JSON edits still stop on a loss. Retrying those implicitly would bypass the author’s review of the changes.
- The chart-type gallery and suggestions now list lost placements in the switch dialog. Keep current cancels and a confirmed change can be undone in one step. Kept inline refusals in pickers that need a separate data choice, including a new boundary set for maps. An automatic retry there could apply the wrong input. Existing color batches cannot remove positions. Repeat fixes already filter out unsafe batches. The core guard rejects silent losses from every path.
- The same review found three compatibility and disclosure issues. Hidden legends now take precedence over responsive position conflicts in the bounded read. The assistant points to the Social controls instead of requesting tools it cannot call. A project with an older built-in display label opens using today’s catalog name. Inputs to new operations still require the current tuple.
- Verified portability through a real project download and import in a second browser profile. A dragged note on a custom size retained its placement, with the option to save the size locally. The recipient downloaded the named 1000 by 800 PNG without recreating the preset. Checked small-text warnings on the sample map across all six built-ins. They report the smallest key text on a 390 px wide screen without changing the exported image.
- Claude Opus confirmed that all five final review findings were addressed. The recheck noted that MCP and the editor need different instructions. The editor guides authors to Visualize and MCP names its three available operations. Both context tests and the MCP read and write tests passed after this change.

### Verification

- Both Vitest halves passed, 13,069 tests across 956 files. The API passed 1,985 tests with the standard timeout on the distributed runner, and again locally with a longer timeout. Lint passed with two existing site CSS warnings. Both TypeScript checks and the embed build tests passed.
- Five distributed jobs could not acquire host locks. Completed those checks locally. The full editor Playwright run passed 179 tests and skipped one. The nested-path browser run passed nine and skipped one. The site passed its build checks, 125 browser tests and 23 deployed-route tests, with 95 non-applicable viewport cases skipped.
- Integrated main at `57f73ccb`, reinstalled from the frozen lockfile and repeated lint, typechecking, 2,111 affected tests, the real social downloads, browser policy checks and the embed build. All passed. Loaded both design walkthroughs from the tagged checkout in Chromium and decoded their images across eleven states.
- The six-shard Linux run hit eight five-second timeouts in seven existing browser test files. All social tests passed. Repeated those files plus the social tests on the same Linux host at two workers with unchanged timeouts and the original React modes. All 337 tests passed.

## Follow-ups

A moderated five-person test and a review of current app overlays on physical phones remain field research. The browser tests verify pixels and placements. They cannot judge editorial collisions or future platform UI changes. The in-editor assistant stays limited to shared controls until it can preview and disclose local writes.
