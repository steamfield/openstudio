# Testing

`bun test` runs the server suites on Bun: `src/**/*.test.ts` and `tests/**/*.test.ts`. Never run these suites with Vitest, because the server runs on Bun. `tests/README.md` maps each folder and the shared helpers.

- **Unit tests** beside the code: config parsing, the error mapping, the logger and the store. Inject time (`createApp({ now, ... })`) rather than mocking globals.
- **Contract tests** in `tests/http/http-contract.test.ts`: `testApp()` from `tests/helpers/app.ts` builds a fresh app with its own store and captured log records, and each test calls `app.request(path, init)`. Assert the status, headers (`ETag`, `x-request-id`) and request records. Chart success cases compare the body against `deriveMeta(...)` with the stored revision; errors are parsed through `ErrorEnvelope.parse`. `expectEnvelope(res, code)` checks an error against `errorTable`.
- **Server test** in `tests/http/server.test.ts`: `startServer(app, 0)` binds a free port and the test calls it with `fetch`, then closes it in `afterEach`. Keep it to what only a real socket shows.
- **Boundary probes** in `tests/boundaries/boundaries.test.ts`: each Grit rule fires on a fixture file and stays quiet where the thing is allowed. A new rule adds a row to both tables.

A new endpoint adds rows for: success with its exact status and body, each error status the route declares, an unknown query key or body field, and a malformed path parameter. Use real stores; for a failure the store can't produce, pass a small object implementing the store interface, as the 500 test does.

Scope a run with `bun test <file>` or `bun test -t "<name>"` from `apps/api`, and read the counts: a filter that matches nothing passes with every test skipped.

`tests/http-store/` runs the shared derived-meta contract against a memory-backed
`createApp` served on port 0, and against the production composition with
`createFileStore` on a temporary folder. It imports `createHttpStore` by package
name and closes servers and file stores and removes temporary folders in test
finalizers. Its token-refresh callback fetches `./`,
extracts the tag content and calls `readServerTag` before returning the new token.


`tests/theme-store/` runs the shared theme contract and filesystem regression tests
on temporary folders, including revision recovery, upload collection and shutdown.
`tests/theme-routes/` checks accounts authentication, request validation and typed
refusals through `createApp`, including file-backed asset safety and crash recovery.
`tests/http-theme-store/` runs `describeThemeStore` through `createHttpThemeStore`
over accounts-mode apps backed by memory and production file stores. The file-backed
suite uses a server on port 0, closes the server and stores, and removes its temporary
folders in test finalizers.


`tests/events/` uses real temporary folders, `fs.watch`, and servers bound to port
0. It compares complete event lists after a watched marker file has been handled,
so duplicate rename notifications and unchanged-byte touches are checked without
fixed sleeps. Bun fake timers advance the production 20-second heartbeat interval after fixture
setup; filesystem setup and watcher tests retain real timers.
The socket disconnect case checks the real subscription is removed, then writes
again and advances time. The CLI lifecycle case holds an events stream open while
sending SIGTERM and checks the complete output, exit status and lock removal.
`packages/library/src/events.test.ts` runs under node Vitest and covers the shared
SSE formatter and byte-stream reader.

Watcher tests allow eight seconds. The shared `until` helper tries a condition up
to 500 times and waits 10 ms between polls with `Atomics.waitAsync`. This bounds
polling at roughly five seconds even while Bun fake timers freeze the application
and elapsed-time clocks.
A backup-rename case waits for the real missing-file refresh to start after the
40 ms coalesce, holds the missing-file gap for another 100 ms, then replaces the
file before the 500 ms retry. Directory
replacement and watcher startup failure both exercise re-arming. The close-race
case starts a nameless directory scan and purge before closing and compares the complete
index bytes and delivery lists after the scan settles.
