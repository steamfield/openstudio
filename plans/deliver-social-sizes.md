# Plan: Social sizes and scoped chart layouts

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Started: 2026-12-17. Timebox: none. Landing branch: deliver/social-sizes.
Gate: `bun run gate` (baseline running). Filtered tests: `bun run test -- <path>`. Typecheck: `bun run typecheck`.
Runner: plain commands.
Worktree setup: `bun install --frozen-lockfile`.

## Spec

Deliver [Social sizes](30-social-sizes.md) and [scoped edits](31-preset-specific-edits.md) together. [RFC 31](technical/31-preset-specific-edits.md) takes precedence over [RFC 30](technical/30-social-sizes.md). Use the [board](design/mocks/SocialSizes.dc.html) for the picker and Publish. The live build supplies the editable prototype for checking scope.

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
| a | M | packages/core/src/social-layout.ts, packages/core/src/social-layout.test.ts, packages/core/src/project-format/, packages/core/src/operations/, apps/api/src/routes/charts.ts, apps/api/tests/http/, packages/library/test/, packages/library/src/, apps/api/tests/file-store/, apps/web/src/editor/commands/one-path.test.ts | contracts | | opus | pending | | portable adjustments |
| b | M | packages/core/src/social-frame.ts, packages/core/src/social-frame.test.ts, packages/core/src/export-frame.ts, packages/core/src/export-options.ts, packages/mount/src/, apps/web/src/editor/commands/image-export.ts, apps/web/src/editor/commands/social-render.ts, apps/web/src/editor/commands/social-render.browser.test.ts | contracts | | opus | pending | | exact frame proof |
| c | M | apps/web/src/editor/state/social-presets.ts, apps/web/src/editor/state/social-presets.test.ts, apps/web/src/editor/SocialSizeDialog.tsx, apps/web/src/editor/SocialSizeDialog.browser.test.tsx | contracts | | opus | pending | | persistent personal catalog |
| d | M | packages/core/src/assistant/, apps/api/src/mcp/, apps/api/tests/mcp/, apps/api/docs/mcp.md, docs/agents.md | contracts | | opus | pending | | scoped agent changes |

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

## Follow-ups

None recorded.
