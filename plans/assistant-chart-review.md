# Plan: Chart review and publishing

Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Started: 2026-12-19. Status: done. Timebox: none. Landing branch: deliver/recipe-data.
Gate: `bun run gate`. Filtered tests: `bun run test -- <path>`. Typecheck: `bun run typecheck`.
Runner: plain commands and rr vitest-ci.
Worktree setup: `bun install --frozen-lockfile`.

## Spec

An author can bring a table into the editor, choose a chart with those rows, then check rendered output with the assistant before sharing. Work on Data suggestions began as an inline fix at 94ab71d75ad0fc081e1f01b98736bf3d0afd8d6d. Publish and assistant rendering were requested during implementation.

- Rank chart types using existing column profiling. Offer Table and use the same project, operations and undo. Keep samples explicit and separate. Offer assistant suggestions when personal or workspace configuration permits.
- Publish lists Image open, Embed and Checks closed, in that order. Move reader CSV and its disclosure to Data. Explain disabled social output on hover and keyboard focus with inline recovery actions. Offer an editable review prompt for selected sizes.
- Give the editor assistant a render_chart tool for the current project after each edit. Let the model request png (real visual input), svg (markup in a fenced block), or both, and a social target ID or current preview. Expose available formats and sizes. Use chart-only exports. Treat drawing text and user labels as untrusted data.
- Image and SVG sharing belong to a separate explicit switch in What is sent, remembered per chart and member until turned off. Older projects default off. Workspace row restrictions also prohibit both representations. Never add bytes to saved conversations or replay them on subsequent requests. Keep row sharing independent.
- Let the assistant adjust social notes and legends via the existing controlled operations where author controls support them. Use chart-specific preview geometry, read-only map review where size edits are unavailable and undo. No external image fetching by the model tool, changes to published data policy, new providers or change to MCP.
- Errors are actionable and safe. Reject bad formats, unknown targets, blocked, superseded, stale or oversized requests. Cancel rendering when work stops. Use existing provider errors with guidance on text-only models. No new dependencies.

## Contracts (scaffold commit)

The transport uses ReplyOptions.renderChart?: HostTool. The editor supplies the definition and validates its arguments. A successful HostToolOutcome and ToolResult accept optional pngBase64: string. SVG is returned as fenced text in content. Render results are ephemeral, only the next model turn gets the requested images and markup, history keeps a short receipt. Keep other native tool messages in order and unmodified. Bound total render payload below the 4 MiB proxy ceiling and allow repeated renders in separate turns.

The renderer in apps/web/src/editor/commands/assistant-render.ts exports renderAssistantChart(deps: CommandDeps, target: SocialTarget | undefined, format: 'png' | 'svg' | 'both', signal: AbortSignal, render: ImageRender, source: SupportedSpec): Promise<{width:number; height:number; pngBase64?:string; svg?:string}>. Undefined target means ordinary device preview. UI resolves selected IDs from the social catalog. Renderer only draws the provided target. Expected errors use ProjectFormatError. Editor wiring, user-facing flows, permissions, assistant tool definition, social operations and integration tests belong to the landing branch.

## Phases

### Phase 1: Review the current rendering and prepare exports
Scaffold: 17d8872cd4269364e51f55660a24e1cf512c55ed
Tag: assistant-chart-review-phase-1

Demo: paste the enrollment CSV, choose Table then Line, open Publish, select sizes and inspect the assistant request. Enable sharing and ask for PNG and SVG before and after an edit.

Test cases: Data identity, row preservation and Undo, repeat recovery, disconnected and configured accounts, sample distinction. Publish order, disclosure navigation, reader downloads, hover and keyboard recovery, social prompt. Personal and workspace permission persistence and revocation, strict invalid requests, abort, provider images and SVG, limits, new output after an edit, no image retention. Real mounts for charts, tables, maps and social sizes.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| transport | M | packages/assistant/src/ | contracts, packages/assistant/src/loop.ts | packages/assistant/src/loop-review.test.ts | opus | merged | t3/assistant-render-chart-images | Tool results reach each model without persisting |
| render | M | apps/web/src/editor/commands/assistant-render.ts, apps/web/src/editor/commands/assistant-render.browser.test.tsx, apps/web/src/editor/commands/assistant-svg.ts, apps/web/src/editor/commands/social-render.ts, apps/web/src/editor/commands/image-export.ts | contracts, apps/web/src/editor/commands/social-download.ts | apps/web/src/editor/commands/social-render.browser.test.tsx | opus | merged | t3/assistant-chart-render | Chart and social drawings pass browser tests |
| permission | M | packages/library/, apps/api/src/schemas/charts.ts, apps/api/tests/, apps/web/src/assistant/assistant-session.ts, apps/web/src/assistant/session-host.ts, apps/web/src/assistant/assistant-session-images.browser.test.tsx | contracts, packages/library/src/assistant-record.ts | apps/web/src/assistant/assistant-session-requests.browser.test.tsx | opus | merged | t3/assistant-image-permission | Per-member chart preference survives reopening and is revocable |

#### Lane permission brief

Persist sendImages?: boolean with AssistantRecord, omitted when off for compatibility. Library parser, accounts API schema, real stores, assistant-session and session-host. Expose view.sendImages boolean, session.setSendImages(on: boolean), host.effectiveImages(): boolean on ReplyHost. Initial and missing permission are off. Deny a workspace rows=false, read-only editors and invalid values, cancel running shared renders on revocation. Keep separate from sendRows. Verify member isolation, old records, real store persistence, invalid values, replacement, and editing. Mutations include losing the opt-in in the API and carrying permission into a new chart. No panel wiring. Review: lane for saved record contract.

#### Lane transport brief

Implement the transport contract in the loop, tool executor, model client and all three provider message builders (including OpenRouter, custom and proxy paths). Only offer and accept render_chart with a provided host tool in edit or opendata-edit. Never offer to find-data or candidate runs. Keep full results for the next turn only. No changes to saved schemas. Test real provider bodies, multiple calls, unknown/unavailable tools, stale or abort, success with SVG only and with PNG or both, no bytes in later turns, refusal and turn size. Mutations include losing a tool ID or retaining a native image. Run filtered tests and typecheck.

#### Lane render brief

Implement the renderAssistantChart contract through the existing image mount and social frame paths, with fonts, current chart state, correct aspect ratio and geometry. Do not mutate, download or use the clipboard. Return real PNG bytes in base64 and/or standalone SVG markup as requested. Bound image and markup sizes, avoid embedded external resources and nonvisual metadata, validate inputs and detect a stale chart, loss of ownership, disposed charts and cancellations. Test chart/table/map, social adjustment, mutation across calls, invalid target or format, cancellation and size limits through real interfaces. Mutations include sending wrong dimensions, reusing stale state and returning PNG instead of SVG. Run browser tests and typecheck.

## Log

User chose remembered per-chart permission and model choice of PNG or SVG. The original Data fix is included in the full final review. The author requested a merge to main and a push for deployment after review.

All eight plan review findings accepted. Renderer now takes current source spec and render fonts/theme from the host, checks current project, year, access, chart lifetime and abort before and after, independent of route. Social SVG includes background and content inset. Refuse social tables. Permission lane owns optional record and session switch. Transport measures full serialized proxy envelope including escaped SVG and base64 before sending, refuses excessive calls with specific feedback. OpenAI receives ordered tool text then extra user image block, Anthropic tool_result image, Gemini inlineData. Use client.toolResults to build ephemeral versus receipt copies. Retry a rejected image once as a text-only receipt asking model to request SVG, only for explicit unsupported image input. No blind retry of edits or network failures. Host escapes fences by length. Render and transport own their own feature tests, existing listed Tests are read-only. More than 30 cases across this phase, test writing travels with each implementation lane in prepared isolated checkouts. Landing work owns Data, Publish and integration from session through permission copy, host definition, per-size controls and tests. Publish has a pinned primary export, no Back button and Data → Download → Published data as CSV restores the moved fieldset and focus.

Permission review found a missing test for cancellation and an initial-state race. Both fixed on the permission branch. Revocation stops the whole reply through its existing abort signal, including pending results, even after an immediate re-enable. The three T3 worktrees started at 94ab71d7. Each passed check-lane from that common base before merging.

The ordinary rendering includes published titles and credits so the assistant can check text layout. SVG retains mark labels including map region names, and excludes scripts, external resources and font payloads. A single rendering has a 2 MiB limit and the full provider request a 4 MiB limit. The Publish review uses checked targets, Visualize uses the current target in size mode, and a shared chart can preview built-ins. Size edits are limited to selected chart targets and sharing must be enabled. Maps have visual review only. Tables use the ordinary image preview.

Manual QA used the full enrollment CSV, a separate blank-chart sample, chart type changes, published CSV keyboard navigation, table width recovery, image download and a two-size ZIP. A local recording endpoint requested both formats for Instagram portrait and SVG alone for LinkedIn landscape. The provider received 1080 by 1350 pixels and fenced SVG in the first result, and only SVG in the second. No external model or real key was used. The review surfaced a cramped prompt and unrelated title suggestions, both corrected. An export failure with the Image section collapsed also went unseen. A failing browser case now covers reopening the section.

Final review accepted all four findings. A device check invoked while viewing Social sizes was getting no shared edit tools. The checked-size review now carries explicit scope, device checks and ordinary Publish requests keep shared tools, and Visualize has an Edit shared chart action. A render dropped from a large batch can be repeated alone, text-only fallback retains requested SVG, and external presentation-attribute URLs are stripped. In additional testing a remembered permission appeared on before workspace policy was known. It now stays paused while settings are unavailable.

Fix review confirmed the four original findings and caught three regressions. Restore duplicate-call protection unless another rendering displaced this one from the same batch. Keep a separate review draft so sending the review or choosing Back to draft restores unfinished work and its checks. Distinguish loading policy from a failed settings read. Each regression test failed before the fix. All 48 related cases passed together.

Local checks passed on the reviewed changes, including 13,441 Vitest cases, 2,129 server cases, embed builds, 182 editor browser cases, 125 site browser cases and 23 deployment routes. The site stage ran separately on alternate ports because the default port was busy. Manual checks confirmed the same chart retained all 280 enrollment values through Table, Line and a reload.

## Follow-ups

The additional Linux run hit memory pressure and browser timeouts. Rerunning the affected shards with less concurrency and more heap resolved these. Four font checks failed on both unchanged main and this branch with that runner's default monospace font. A temporary Liberation Mono fallback passed all 123 focused cases. No system font or test settings changed.
