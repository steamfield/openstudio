---
name: server-route
description: Add an endpoint to the local Hono API with schemas, createRoute declarations, handlers and contract tests. Use when asked for a new resource, endpoint or route.
---

# Add a server route

Use `apps/api/src/routes/charts.ts`, `apps/api/src/schemas/charts.ts` and
`apps/api/tests/routes/chart-routes.test.ts` as the model. Read `apps/api/docs/api.md`,
`.claude/rules/testing.md` and `docs/architecture.md` first.

Before changing code, state each requested endpoint as `METHOD /_studio/v1/<path>`,
its success body and status, and its refusal statuses. Follow existing resource names.

1. Add schemas in `apps/api/src/schemas/<resource>.ts` with `z` from `@hono/zod-openapi`. Name reusable response schemas with `.openapi('<Name>')`; use `z.strictObject` for JSON inputs and query parameters. Chart PUT accepts raw project text and validates it with `parseProject` before store access.
2. Use the existing `ChartStore` interface from `@openstudio/library` for chart persistence. The routes receive a store; `createApp` receives it through `AppOptions`. File storage lives in `apps/api/src/file-store/`. Add persistence only when the requested endpoint needs it.
3. Reuse typed store refusals and the shared `@openstudio/library/wire` status mapping. Other API errors belong in `apps/api/src/errors.ts`. Unexpected failures return the fixed 500 sentence and log their class and stack.
4. Add behavior tests in `apps/api/tests/routes/<resource>.test.ts` through `testApp` and real stores. Assert complete success responses and each declared refusal, malformed parameters, unknown input fields or query keys, and unchanged stored data after a refused write. Read the repository testing rules and watch each new test fail against a real break before restoring the behavior.
5. Declare each operation with `createRoute({ method, path, operationId, request, responses })`, using `{id}` path parameters. Import `jsonContent`, `emptyQuery` and the matching shared refusal objects from `apps/api/src/routes/openapi.ts`: `accountRefusals`, `accountWriteRefusals`, `accountBodyRefusals`, `adminRefusals`, `adminWriteRefusals`, `adminTargetRefusals`, `assistantRefusals`, `assistantAdminRefusals`, `usageRefusals` or `systemRefusals`. Use `jsonContent(schema)` for JSON content, `emptyQuery` for routes with no query inputs, and spread the refusal object into `responses`. Use `errorResponse` for refusals specific to the endpoint; preserve each documented status and description. Register handlers with `.openapi()` on `createRouter()`. Read schema-validated inputs with `c.req.valid(...)`; chart PUT reads raw text with `c.req.text()`.

   For admin-only routes, import `requireAdmin` from `apps/api/src/routes/require-admin.ts` and register `router.use(path, requireAdmin())` at the route's authorization point. It throws `ForbiddenError` with `Your role does not allow this.`; pass a message only when the endpoint requires different copy. Preserve validation order and leave backup-key or optional-member rules at their endpoint.
6. Mount the router in `apps/api/src/app.ts` under `/_studio/v1`. Add a dependency to `AppOptions` only when the endpoint requires one. Keep Host, Origin and token guards in the app's middleware chain.
7. Run `bun run lint`, `bun run typecheck` and `bun run test:server` from the worktree root. Inspect `/openapi.json` for the declared paths, responses and schemas. Use a real port for behavior that depends on sockets and close it in a test finalizer.

Keep the change to the requested endpoints, fields and filters.
