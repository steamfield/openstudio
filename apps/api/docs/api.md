# Routes, errors and logging

## Modules

- `src/main.ts` is the import-safe process entry. `parseLocalArgs` parses `local [folder]` and its flags; startup creates the folder layout and token, checks the editor build, then starts the server. Startup failures print one stderr line and exit 1. SIGINT and SIGTERM stop accepting connections, drain requests for up to five seconds and exit 0.
- `src/server.ts` serves the app with `Bun.serve`. Bun globals and runtime imports stay in `src/main.ts` and `src/server.ts`; only `main.ts` reads `process`. Node built-ins (`node:*`) are allowed in `main.ts`, `server.ts`, `token.ts`, `assets.ts`, `guards.ts` and `file-store/**`.
- `src/app.ts` builds the app from its options (folder, token, version, assets, logger and the example notes store). It must stay a plain fetch handler, so the same app runs in `app.request()` tests and could run on another runtime.
- `src/router.ts` exports `createRouter()`. Every route module builds its router with it.

## Routes

1. Schemas in `src/schemas/<resource>.ts`, built with `z` from `@hono/zod-openapi` and named with `.openapi("<Name>")` so they appear once under `components.schemas`. Inputs are `z.strictObject` (unknown fields and query keys are a 400). Query numbers use `z.coerce`.
2. Each operation is a `createRoute({ method, path, operationId, request, responses })`. Paths use `{param}`, not `:param`. List every status the handler can return; error statuses use `errorResponse(description)`.
3. Register with `.openapi(route, handler)` and read input only with `c.req.valid("param" | "query" | "json")`. Return `c.json(value, status)` with the status written out.
4. Mount the router in `src/app.ts` with `app.route("/", router)`.

A body route sets `request.body.required: true`; without it an empty body reaches the handler as `{}`.

## Errors

`errorTable` in `src/errors.ts` is the one place a status and its safe message live. Throw `NotFoundError`, `BadRequestError` or a new `AppError` subclass; `app.onError` turns it into:

```json
{ "error": { "code": "not_found", "message": "Resource not found.", "requestId": "..." } }
```

Validation failures add `issues: [{ path, message }]`, with paths such as `json.title` or `query.limit`. Hono's own exceptions (malformed JSON 400, missing content type 415) keep their status through `toAppError`. Anything else is `internal` (500): the client gets the generic message, and the log gets the error class and stack, never its message, which may carry data.

Expected startup failures use `UsageError` with a corrective stderr line. Unexpected startup failures log only the error class and stack frames, excluding the message, and exit 1.

## Logging

`createLogger(level)` writes JSON lines to its destination (stdout by default): ISO `time`, text `level`, `msg`, flat fields. Keys named like secrets (`password`, `token`, `authorization`, `cookie`, `secret`) are redacted one level deep as a backstop; pass only the fields you need.

`requestLogger` omits guard refusals (421 and 403). Other requests produce one `request` record with `requestId`, `method`, `route` (the pattern, never the URL with its query), `status` and `durationMs`. Health probes log at debug.

The local CLI uses level `warn` and writes logs to stderr, leaving stdout for its four startup lines. Guard refusals produce only one warning per remote address; the address history clears before adding an address beyond its 1024-entry limit.

## Token files

Tokens are 64 lowercase hex characters. Valid files are trimmed on read, and permissions wider than 0600 are tightened. Invalid files are replaced through an exclusive 0600 temporary file and rename.

## Request ids

`hono/request-id` keeps a client's `X-Request-Id` when it is at most 128 word characters, `-` or `=`, and generates one otherwise. The id is on every response, every request record and every error envelope.
