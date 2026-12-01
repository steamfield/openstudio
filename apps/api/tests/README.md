# API integration tests

Start with [http-contract.test.ts](http-contract.test.ts) for the public contract:
statuses, response schemas, request ids, pagination and safe failures through
`app.request()`. [helpers/app.ts](helpers/app.ts) supplies a fresh app, isolated
store, captured logs and JSON request options.

[server.test.ts](server.test.ts) serves that app over a real socket on port 0
and checks requests and shutdown. [boundaries.test.ts](boundaries.test.ts)
probes the Biome plugin's permitted and rejected source patterns.

[helpers/process.ts](helpers/process.ts) owns child cleanup, port probes, bounded startup retries and readiness deadlines.
[helpers/until.ts](helpers/until.ts) bounds condition polling while application timers are frozen.
[http-store/file-store.test.ts](http-store/file-store.test.ts) runs the shared contract over HTTP and the production file store.

Bun runs these tests and the unit tests beside `../src/` modules. The app
factory keeps in-process tests independent of process environment and listening ports.

