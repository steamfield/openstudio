# Testing

`bun test` runs the server suites on Bun: `src/**/*.test.ts` and `tests/**/*.test.ts`. Never run these suites with Vitest, because the server runs on Bun.

- **Unit tests** beside the code: config parsing, the error mapping, the logger and the store. Inject time (`createApp({ now, ... })`) rather than mocking globals.
- **Contract tests** in `tests/http-contract.test.ts`: `testApp()` from `tests/helpers/app.ts` builds a fresh app with its own store and captured log records, and each test calls `app.request(path, init)`. Assert the status, headers (`ETag`, `x-request-id`) and request records. Chart success cases compare the body against `deriveMeta(...)` with the stored revision; errors are parsed through `ErrorEnvelope.parse`. `expectEnvelope(res, code)` checks an error against `errorTable`.
- **Server test** in `tests/server.test.ts`: `startServer(app, 0)` binds a free port and the test calls it with `fetch`, then closes it in `afterEach`. Keep it to what only a real socket shows.
- **Boundary probes** in `tests/boundaries.test.ts`: each Grit rule fires on a fixture file and stays quiet where the thing is allowed. A new rule adds a row to both tables.

A new endpoint adds rows for: success with its exact status and body, each error status the route declares, an unknown query key or body field, and a malformed path parameter. Use real stores; for a failure the store can't produce, pass a small object implementing the store interface, as the 500 test does.

Scope a run with `bun test <file>` or `bun test -t "<name>"` from `apps/api`, and read the counts: a filter that matches nothing passes with every test skipped.

`tests/http-store/` runs the shared derived-meta contract against a memory-backed
`createApp` served on port 0. It imports `createHttpStore` by package name and
closes every server in `afterEach`. Its token-refresh callback fetches `./`,
extracts the tag content and calls `readServerTag` before returning the new token.
