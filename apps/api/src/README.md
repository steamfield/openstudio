# API source

Start with [app.ts](app.ts), which assembles middleware, routes, the OpenAPI
document and error handling as a fetch handler. [main.ts](main.ts) parses the local command, creates
the folder layout and handles signals; [server.ts](server.ts) adapts the app
to Bun HTTP. [background/](background) finds, starts and stops a folder's server without a
terminal, and [stdio/](stdio) serves MCP to an agent by forwarding to that server.

[router.ts](router.ts) supplies the validation hook every route uses.
[routes/](routes/README.md) connects `schemas/charts.ts` to the injected
`ChartStore` from `@openstudio/library`. [errors.ts](errors.ts) owns safe statuses and
envelopes; [logging.ts](logging.ts) owns pino and request records.
[guards.ts](guards.ts) enforces loopback, token, Origin and response-header rules;
[assets.ts](assets.ts) serves or proxies the editor and injects its server tag.
[token.ts](token.ts) persists and repairs the folder token.

Unit tests sit beside modules; `../tests/` checks the HTTP contract and real socket.
