# Plan: Visible assistant usage and progress

Status: Done.
Skill: deliver. Profile: deliver. On resume, re-read shared/lane-dag.md before anything else.
plan_graph: /Users/riley/.codex/plugins/cache/claude-essentials/ce/6.3.2/shared/scripts/plan_graph.py
Started: 2026-12-18. Timebox: none. Landing branch: deliver/assistant-usage.
Gate: `bun run gate` (baseline through root e2e passed, site port 4322 in use, use rr gate). Filtered tests: `bun run test -- <path>`. Typecheck: `bun run typecheck`.
Runner: plain commands.
Worktree setup: `bun install --frozen-lockfile`.

## Spec

Let authors run long assistant requests, see reported usage as turns finish and follow work between text updates. Use one high safety backstop for every mode and provider. Allow 600 calls and 200 rounds per reply, with 65,536 output tokens per round or a lower advertised output ceiling. No model-specific tuning. Keep Stop, provider truncation recovery, repeated-refusal handling, three candidate slots, workspace budgets, request body protections and the quick suggestion's successful early exit.

Show compact reported conversation tokens and USD in the existing panel header by default once available. Show exact input and output and cost availability in Provider, key and cost alongside separate weekly usage. Use the existing conversation lifetime, including model switches and resets. No estimates from guessed prices, no new persistence. Missing or invalid usage must never invent spend, break a reply or display a partial cost as a full total. Retain reports from completed work after Stop. Discard late updates from replaced conversations and disposed runs.

Use real round and tool metadata for activity, keep visible changes, candidate titles and data steps. Show elapsed time during silent waits, never expose reasoning, arguments or untrusted tool names. Let Escape stop a running request from the composer unless composing text. Preserve drafts and focus. No automatic retries.

## Contracts (scaffold commit)

- packages/assistant/src/model-client.ts exports MAX_OUTPUT_TOKENS = 65536 and ModelInfo.maxOutputTokens?: number for a valid catalog ceiling. TurnRequest.maxTokens stays required. Existing ReplyEvent.usage and onToolSettled stay compatible.
- packages/assistant/src/loop.ts adds optional ReplyOptions.onTurnStart?(round: number) before each request, starting at one, and onToolStart?(name: string) before execution. ReplyOptions.maxOutputTokens?: number passes a lower advertised ceiling to buildTurnRequest. Inline callers pass the same metadata to all modes and the exact preview. No extra provider requests.
- Inline editor work owns apps/web/src/assistant/session-usage.ts (reported totals and formatting), ReplyActivity.tsx (elapsed display), assistant-session.ts and session-host.ts (shared usage and active round), session-reply.ts, session-candidates.ts, session-find-data.ts and find-data-run.ts (wire guarded updates), Conversation.tsx, NewChartSuggest.tsx and FindDataSteps.tsx (render activity), AssistantPanel.tsx and ProviderMenu.tsx (summary and details), Composer.tsx (Escape). Preserve the real provider length ending in candidates. Update DESIGN.md and assistant help. No storage changes.

## Phases

### Phase 1: Longer requests with visible usage and progress
Scaffold: 9a5ce0f472be1789c9127d8b447a2eca9865e995
Tag: assistant-usage-phase-1

Demo: `bun run dev`, open Assistant, send a multi-turn request, inspect the header and provider details, stop a second request, start a new conversation.
Test cases:
- Long single and multiple batches, more than 20 edit rounds, 24 candidate rounds, 4 quick rounds, and 12 search rounds, including ordered tool results and natural completion. Check round and tool callbacks, abort and genuine provider length recovery with undo and Continue.
- Long replies still stop at 600 calls or 200 turns. Use the same 65536 ceiling in requests and previews unless the catalog lists a lower output limit. Ignore malformed ceilings. Proxy accepts 65536, rejects 65537 and invalid values, keeps body, spending and concurrency policy.
- Real editor flows with token-only, zero, tiny, mixed and malformed usage, aggregation across rounds and requests, no stale totals after reset, candidate and search usage, and weekly spend separate. Progress while a stream is held, status after tools, Escape with a draft, no stale status after stop. Check 1280x900 and 1024x720 plus narrow splitter and dark mode by eye for overflow and focus.

| Lane | Size | Owns files | Reads | Tests | Model | Status | Branch | Done when |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| a | M | packages/assistant/src/loop.ts, packages/assistant/src/proxy-client-turns.test.ts, apps/web/src/assistant/assistant-copy.ts, packages/assistant/src/loop-limits.test.ts, packages/assistant/src/loop.test-support.ts, packages/assistant/src/loop-candidates.test.ts, packages/assistant/src/loop-candidates-limits-and-refusals.test.ts, packages/assistant/src/loop-streaming-and-abort.test.ts, packages/assistant/src/loop-find-data.test.ts, packages/assistant/src/loop-find-data-abort-and-limits.test.ts, apps/web/src/assistant/assistant-panel-limits.browser.test.tsx, apps/web/src/assistant/assistant-session-recovery.browser.test.tsx, apps/web/src/assistant/assistant-session-copy.browser.test.tsx, apps/web/src/assistant/find-data-session-endings.browser.test.tsx | contracts, packages/assistant/src/model-client.ts | packages/assistant/src/loop-activity.test.ts | opus | merged | deliver/assistant-usage-1a | all modes finish beyond former caps |
| b | M | packages/assistant/src/adapters/openai-chat.ts, packages/assistant/src/adapters/openai-chat-models-and-endpoints.test.ts, packages/assistant/src/adapters/anthropic-messages.ts, packages/assistant/src/adapters/gemini.ts, packages/assistant/src/adapters/gemini-keys-and-models.test.ts, packages/assistant/src/adapters/anthropic-messages-keys-and-models.test.ts, apps/api/src/schemas/assistant.ts, apps/api/tests/assistant-proxy/turn/refusals.test.ts, apps/api/tests/assistant-proxy/turn/streams.test.ts, apps/api/docs/api.md | contracts, packages/assistant/src/model-client.ts | apps/api/tests/assistant-proxy/turn/concurrency.test.ts | opus | merged | deliver/assistant-usage-1b | proxy matches the shared ceiling |
| c | M | apps/api/src/mcp/tools.ts, apps/api/src/mcp/rows-csv.ts, apps/api/src/mcp/columnar.ts, apps/api/src/mcp/chart-tools.ts, apps/api/src/mcp/change-tools.ts, apps/api/tests/mcp/chart-tools-rows.test.ts, apps/api/tests/mcp/rows-csv.test.ts, apps/api/tests/mcp/stateless-transport.test.ts, apps/api/tests/mcp/tools.test.ts, apps/api/tests/mcp/change-tools-replace-data.test.ts, apps/api/tests/mcp/columnar.test.ts, docs/agents.md, apps/api/docs/mcp.md | contracts, packages/core/src/opendata/columnar.ts | apps/web/src/opendata/rows.test.ts | opus | merged | deliver/assistant-usage-1c | agents can pass through columnar results |

#### Lane a brief

- Use a single REPLY_LIMITS across all modes, 600 tool calls, 200 turns, maxTokens from MAX_OUTPUT_TOKENS. Honor a lower positive safe integer options.maxOutputTokens in buildTurnRequest. Keep existing limit endings. Wire onTurnStart and onToolStart, honoring abort before work. Update copy, using a tool-call limit instead of an edit count, and “The model reached its answer length limit. Try a narrower question.” for search since the provider may finish earlier. Preserve genuine provider length, refusal, unknown tool, Stop, undo, revision and quick success semantics.
- Update each owned existing test that assumes retired bounds. Keep whole ordered outcomes for long runs and exercise Continue with real provider truncation after edits. No changes to adapters, candidates UI or session state.
- Mutations: restore old turn or tool cap, omit tool start, drop maxTokens ending. Run bun run test -- packages/assistant/src/loop packages/assistant/src/proxy-client-turns and the four owned browser files plus bun run typecheck.

#### Lane b brief

- Use MAX_OUTPUT_TOKENS in TurnBody. Preserve positive integer validation, 4 MiB body protection, authorization and weekly budgets. Update API docs and existing proxy tests at and above 65536. In listModels map positive safe integer advertised output ceilings into ModelInfo.maxOutputTokens, e.g. top_provider.max_completion_tokens in OpenRouter, max_tokens in Anthropic model metadata and outputTokenLimit for Gemini if available. Do not infer from context size, pricing, or model names. Adjust the catalog response schema if needed. Keep SDK loading and billing unchanged. Update tests affected by valid metadata, report any needed outside ownership.
- Mutations: restore 4096 schema maximum, drop advertised output limit. Run bun run test -- packages/assistant/src/adapters and bun test ./apps/api/tests/assistant-proxy/turn plus bun run typecheck.
- Review: lane, public proxy input schema.

#### Lane c brief

- Additional scope requested during implementation. Accept columnar results directly for MCP create_chart and replace_data via a third exclusive columnar argument with columns, rows, optional types, row_count or rowCount, truncated and warnings. Both protocols. Consume the shared importedFromResult in @openstudio/core/opendata/columnar, using tableProject for creation and normal replacement for preview/commit. No CSV or per-cell retyping. Retain csv and keyed rows, budget guards, bounded refusals, revision and confirmation behavior. Refuse malformed, ragged, non-scalar, empty, truncated, mismatched counts, duplicate, reserved or blank headings before any write. Guide agents with clear corrective messages. For large series advise upstream grouping or per-series time buckets retaining extrema rather than LIMIT. Update docs/agents.md, schemas and affected tests. Test both success and refusal with no write, across protocols. Mutate by allowing truncation, bypassing the new converter or accepting conflicting inputs. Run bun test apps/api/tests/mcp and bun run typecheck.
- Review: lane, public MCP contract.

#### Inline editor brief

I own the inline files above, assistant-preview.ts, usage-words.ts, session-usage.test.ts, assistant-panel-usage.browser.test.tsx and affected session, workspace, composer, progress, candidate and search tests. Run bun run test -- apps/web/src/assistant. Break the usage forwarding, round display, reset or Escape guard and verify these tests catch it. Escape acts even with a draft, except during IME composition. Guard notifications with the current controller, conversation and run lifetime. Add public data reports to the same visible totals without merging histories. Treat empty 0/0 reports without evidence of usage as unavailable. Sum only valid nonnegative safe counts, label partial costs and hide invalid amounts. Reuse tokenCount. Announce tool categories via known names only, with generic fallback for unknown calls, never the raw name. onToolStart means processing the call, including validation. Test held waits and actual data work. Confirm status, cost and controls fit by eye at both viewports.

#### OpenData query scope

The editor shares its typed converter with MCP. Send compact, untrusted selected source metadata. Teach preview_query and propose_data to project, filter, check cardinality and aggregate in DuckDB. Use explicit time-series downsampling over the whole series when visual density calls for it. Never aggregate or drop source values silently. Preserve the 50-row model preview and 10,000-row review limit. Test million-row source, truncated or unknown previews, exact complete reuse, changed parameters, narrow payloads, failure recovery and safe import.

## Log

Final review accepted all six findings. Clear tool status on settlement and let a candidate title take precedence. Exercise unknown names and late callbacks directly through observeReply because an unlisted tool fails before React can paint and the loop suppresses events after an abort. Tests catch a broken active-run guard and raw names. Cover the public-data meter in the visible panel. Its separate transcript is covered by the existing find-data session tests. Move the ceiling lookup to model-choice and document the query exports.

Lane c passed review. Fixed all three follow-ups. Date errors now identify row and column without echoing contents. Empty results and 5 MB refusals give query-specific guidance. A live query_sql response included envelope fields, so the strict input now also allows known response metadata and discards it on import. Expose the existing core downsample transform to MCP compute_rows, as the agent guide recommends.

Visual check at 1280x900 and 1024x720, 320px and 280px widths, light and dark tokens. The meter wraps below the heading at minimum width. The clock and status fit alongside each other, all controls remain visible and the keyboard shortcut keeps focus.

The user authorized committing, merging main and pushing for deployment after checks and review. The local base includes one unpushed plan update from before this run.

Lane a tested the real provider length ending and Continue with undo. Stop during either activity callback prevents the action. The 600-call and 200-round cases run through the loop so the panel tests need no live network traffic.

Additional scaffold 3a6c9d1018caceb1a255dd75708e8edc8c9e488f for lane c only shares the existing typed worksheet importer. The editor owns the data assistant prompt, query-preview.ts and the line-query.ts SQL builder. Use an optional downsample object on both query tools. Apply only to dense series, with the actual sampled SQL shown and saved. OpenData rejected an initial window function prototype. The final generated query passed against live Treasury data and preserved endpoints and extrema on ten 100,000-observation synthetic series.

User clarified to keep much higher caps and avoid provider-specific tuning. This supersedes the original removal proposal.

Plan critique accepted explicit inline ownership, active-run guards, missing and partial usage, allowlisted labels and IME handling. Provider ceilings now come from listed metadata, with one default. No change to evaluation endings or explicit lower token budgets in test fixtures. Weekly budgets still check before each turn and can be exceeded by the last admitted turn, as covered by the proxy tests. No reservation or billing changes. The proposal for an Anthropic-specific default is obsolete.

Lane b passed review. Share isTokenCeiling in model-client.ts. Explicit lower caps in other fixtures are valid. Workspace allowlists have no persisted output ceiling, so their default is shared. Preserve existing budgets and avoid a settings migration in this run.

Base 870faaccdd52702ecfd2c60b2694def532eabdf7. The default 320px panel has room beside the Assistant heading. The composer action row is already dense.

Fix review confirmed all six fixes with no regressions. The live OpenData smoke test kept the range and extrema of an 8,456-row series in 415 observations. A complete twelve-row query_sql envelope reached create_chart and replace_data with every cell intact. A synthetic 1,000,000-row, ten-series query retained 4,996 observations after save and reopen. Only a 50-row preview and a short receipt went to the model.

The standard gate passed across the distributed run and a separate site run when the site runner was busy. This included 13,355 Vitest tests, 2,116 server tests, the editor and site browser suites and all 23 deployment route checks. Release tests and MCP conformance also passed.

On the supplemental Linux run, three map timeouts passed on five isolated runs. The shard that ran out of memory passed all 2,647 tests with a 2 GiB heap. Four font tests failed identically on the base commit. All ten tests in that file passed with a temporary Liberation Mono fallback. No system or test settings changed.

## Follow-ups

Workspace allowlists have no saved provider output ceiling. The server enforces the same 65,536 request maximum, and providers may impose a lower limit. Reported conversation totals exclude unreported requests such as a stop before the provider's final frame. Workspace weekly billing can include a stop estimate.
