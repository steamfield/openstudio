---
paths:
  - "apps/api/src/mcp/**"
  - "apps/api/tests/mcp/**"
---

Read [MCP guidance](../../apps/api/docs/mcp.md), `docs/mcp-architecture.md`,
`.claude/rules/testing.md` and `docs/architecture.md` before changing MCP code. The MCP HTTP envelope belongs
to the SDK; its raw parse-once handler is the exception to the resource routes'
`createRoute` body validation.

- Tool descriptions are read by a model. State what the tool does, what it
  returns and when to use it in one to three sentences. Import `z` from
  `@hono/zod-openapi`; use strict object input schemas.
- Every tool runs through `runTool`. Refusals go through `results.ts`; unknown
  errors use the fixed sentence and one error log carrying the cause. Never
  return an unexpected exception's message to the model.
- Arguments are never logged by default. The explicit argument logging flag
  cuts its preview to 4 KiB. Keep one `event: mcp.tool` record per call.
- Use `readLiveChart` and `saveChart`. A trashed chart is not found. Writes use
  operations and expected revisions, and a refused batch writes nothing.
- Reports stay under 6,000 characters, writes under 8,000 plus at most one
  image, and errors under 2,000 on fixtures. PNG pictures always have a long
  edge of at most 1,568 px.
- Tests run with `bun test` and the in-process SDK HTTP client in
  `tests/helpers/mcp-client.ts`, covering both eras through `createApp`.
  `InMemoryTransport` covers only the legacy era. Assert complete results and
  see every new test fail against a real break before restoring it.

Run the commands in the guidance before handing off. Keep runtime and filesystem
access outside `src/mcp/`; inject dependencies through `McpDeps`.
