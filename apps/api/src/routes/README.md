# HTTP routes

[charts.ts](charts.ts) declares the chart operations under `/_studio/v1` using
`createRoute` and `.openapi()`. The injected `ChartStore` owns persistence.
PUT reads raw project text, validates it with `parseProject`, then derives metadata
before writing. Its OpenAPI body uses `text/plain` so the JSON validator cannot
parse the project before `parseProject`.

[health.ts](health.ts) declares the public version probe.
[../app.ts](../app.ts) mounts these routers and publishes `/openapi.json`.
[../router.ts](../router.ts) supplies the shared validation hook.

`../../tests/routes/` checks chart operations and `../../tests/http-contract.test.ts`
checks the document, envelopes and logging through the real app.
