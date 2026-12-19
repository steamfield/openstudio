# HTTP routes

[charts.ts](charts.ts) declares the chart operations under `/_studio/v1` using
`createRoute` and `.openapi()`. The injected `ChartStore` owns persistence.
PUT reads raw project text and validates it with `parseProject` before store access.
A store with `derivesMeta` receives only the id and body and derives metadata
when it writes; otherwise the route builds metadata with `deriveMeta`. Its OpenAPI body uses `text/plain` so the JSON validator cannot
parse the project before `parseProject`.

[projects.ts](projects.ts) declares project resources and chart filing over the store's
`projects`. In accounts mode it reaches them through `Attribution.storeFor`, which makes the
signed-in member the actor, so handlers never pass identity themselves.

[health.ts](health.ts) declares the public version probe.
[../app.ts](../app.ts) mounts these routers and publishes `/openapi.json`.
[../router.ts](../router.ts) supplies the shared validation hook.

`../../tests/routes/` checks chart operations and `../../apps/api/tests/http/http-contract.test.ts`
checks the document, envelopes and logging through the real app.
