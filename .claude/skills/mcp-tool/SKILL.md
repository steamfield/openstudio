---
name: mcp-tool
description: Add or change an OpenStudio MCP tool, with model-facing schemas, result helpers and in-process transport tests.
---

# Add an MCP tool

Read `apps/api/docs/mcp.md`, `.claude/rules/mcp.md`, `.claude/rules/testing.md`
and `docs/architecture.md`. Use `apps/api/src/mcp/tools.ts` as the registration
model and `apps/api/tests/helpers/mcp-client.ts` as the client.

1. State the tool's name, input, success result and refusal cases. Describe what
   it does, what it returns and when a model should use it in one to three
   sentences. Include a revision input for a write and an optional chart id
   where the editor's open chart can supply it.
2. Add the strict zod schema and descriptor to `MCP_TOOLS`, importing `z` from
   `@hono/zod-openapi`. Keep the handler in the appropriate chart, change or
   inspect module. Register through `runTool` in `apps/api/src/mcp/run.ts` on both protocol eras.
3. Read through `readLiveChart` and save through `saveChart`. Use core operations
   for edits. Keep a batch all or nothing, retain operation labels and notices,
   and use the read revision for a conditional put. Follow the one-retry rule
   for stale writes; an explicit revision mismatch is a refusal.
4. Build results through `results.ts`. Return typed refusal messages unchanged;
   log unexpected causes once and use the fixed sentence. Writes include
   labels, each note, chart id, revision, editor link and render report. A report failure
   must not undo a successful write. Applying publish fixes is unexposed.
5. Write behavior tests through the SDK HTTP client and real store, covering both
   eras, complete results, invalid input, refusals, unchanged data after refusal
   and output budgets. Use raw `post` for protocol faults. See each test fail
   with the behavior broken, then restore it. Keep arguments out of default logs.
6. Run `bun test apps/api/tests/mcp`,
   `bunx vitest run packages/core/src/render-report packages/library apps/web/src/app`,
   `bun run lint`, `bun run typecheck` and `bun run test:server` from the root.
   Inspect the tool with `bun run mcp tools` and
   `bun run mcp call <tool> '<json>'` when the tooling lane is available.

Reports must stay under 6,000 characters, writes under 8,000 plus at most one
image, and errors under 2,000 on fixtures. Preserve the default 1,568 px image
long-edge limit. Refer to the MCP guidance for Inspector, logs and conformance.
