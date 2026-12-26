# Routes, errors and logging

## Modules

- `src/main.ts` is the import-safe process entry. `parseLocalArgs` parses `local [folder]` and its flags; startup takes the folder lock (`.openstudio/lock`; a live owner prints "Another OpenStudio is using this folder (process <pid>). Stop it first."; the owner refreshes the file every 5 s, a lock from another host counts as abandoned after 20 s without a refresh, and an owner that loses its lock exits 1), opens the file store (which creates the folder layout and opens a new library empty), reads or creates the token, purges trash past 30 days at start and every 24 hours, checks the editor build, then starts the server. Startup failures print one stderr line and exit 1. SIGINT and SIGTERM close the chart watcher and events streams, stop accepting connections, drain requests for up to five seconds, flush the store, release the lock and exit 0.
- `src/server.ts` serves the app with `Bun.serve`. Bun globals and runtime imports stay in `src/main.ts` and `src/server.ts`; only `main.ts` reads `process`. Node built-ins (`node:*`) are allowed in `main.ts`, `server.ts`, `token.ts`, `assets.ts`, `guards.ts`, `file-store/**`, `folder-settings/**` and `theme-store/**`.
- `src/app.ts` builds the app from its options (folder, token, version, assets, logger and a required chart store). It must stay a plain fetch handler, so the same app runs in `app.request()` tests and could run on another runtime.
- `src/router.ts` exports `createRouter()`. Every route module builds its router with it.
- `src/geography.ts` loads bundled map boundaries and attaches a copy of a saved map for pictures and reports. It is the only module that imports `@openstudio/geography`; the Grit plugin refuses the import anywhere else in `src/`.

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

The local CLI writes every record at the configured level to the log files, and warnings and errors to stderr too, leaving stdout for its startup lines. With `OPENSTUDIO_LOG_STDOUT=1`, which the Docker image sets, records at the configured level go to stdout as JSON lines instead and stderr gets none. Guard refusals produce only one warning per remote address; the address history clears before adding an address beyond its 1024-entry limit.

## Token files

Tokens are 64 lowercase hex characters. Valid files are trimmed on read, and permissions wider than 0600 are tightened. Invalid files are replaced through an exclusive 0600 temporary file and rename.

## Request ids

`hono/request-id` keeps a client's `X-Request-Id` when it is at most 128 word characters, `-` or `=`, and generates one otherwise. The id is on every response, every request record and every error envelope.

## Chart operations

All paths below start with `/_studio/v1`. The health probe is public; other
operations require `X-OpenStudio-Token`. Mutations also require the matching Origin.

| Method and path                     | Success | Body                                                                                          |
| ----------------------------------- | ------- | --------------------------------------------------------------------------------------------- |
| `GET /events`                       | 200     | Server-sent chart events (file stores only)                                                   |
| `GET /charts[?includeDeleted=1]`    | 200     | `{ charts, misnamed }`                                                                        |
| `GET /charts/:id`                   | 200     | `{ meta, body }`, with quoted revision in `ETag`                                              |
| `GET /charts/:id/last-agent-edit`   | 200     | `{ edit: null }` or `{ edit: { revision, client, changes } }`, with `Cache-Control: no-store` |
| `GET /charts/:id/meta`              | 200     | Chart metadata                                                                                |
| `PUT /charts/:id`                   | 200     | Stored metadata                                                                               |
| `DELETE /charts/:id?at=<timestamp>` | 204     | Empty                                                                                         |
| `POST /charts/:id/restore`          | 204     | Empty                                                                                         |
| `POST /purge`                       | 200     | `{ purged }`; accepts `{ before, keep?, only? }`                                              |

`only` limits a purge to the listed chart ids; nothing outside the list is removed, and a live chart is never purged. Purge stays admin-only in accounts mode.

The last agent edit is available to anyone authorized to read the live chart. The running file store keeps the latest committed agent batch for up to 200 charts. It lists up to 50 fixed descriptions in order, followed by “Made more changes” for longer batches. The client supplies its own name. The revision belongs to the batch, even after a personal save. Restart, eviction, deletion or external file replacement clears the summary. The store never adds it to a project, assistant transcript or backup.

PUT takes raw project text. Its declaration uses `text/plain`, which
`@hono/zod-openapi` 1.6.3 leaves unparsed. `parseProject` runs before any store
access, followed by `store.put`. Stores with the `derivesMeta` capability derive
metadata themselves; the route calls `deriveMeta` for caller-meta stores. Malformed JSON becomes a
`ProjectFormatError` (422), with no write. Invalid chart ids return 404 before
any store access.

`If-Match: "<revision>"` checks the last read revision; `If-None-Match: *` requires
a new chart. A missing precondition permits creation but returns 409 for an
existing chart. A failed explicit precondition returns 412 with `current` metadata
(or null). For this internal API, `If-Match: *` means an unconditional store write,
including a missing or deleted chart; this differs from RFC 9110. It preserves
`ChartStore.put` semantics when the HTTP caller omits `expectedRevision`.

Routes throw store failures. `app.onError` uses `statusFor` to write the shared
`{ error: { code, message, requestId, current?, id? } }` envelope. The client
`errorFor` rebuilds typed failures, using the id for 404 rather than the server's
sentence. Full stores return 507; project limits return 413 with the core sentence.
Unexpected failures return the fixed 500 sentence and log their class and stack once.

## Publishing in accounts mode

These routes use the same `/_studio/v1` prefix, member session and CSRF rules as chart writes.
They never accept rendered HTML or the editor's current project in a publish request.

| Method and path                                 | Result                                                                                                                                                       |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /published`                                | The server switch and summaries for all live charts                                                                                                          |
| `GET /charts/{id}/publish`                      | Current version (zero before first publish), link, snippets, publisher, changed state, permissions and retained version links                                |
| `POST /charts/{id}/publish`                     | Send `If-Match: "7"` for saved chart revision 7 and JSON such as `{"expectedVersion":2,"noindex":true}` to replace public version 2. Returns the new status. |
| `DELETE /charts/{id}/publish?expectedVersion=3` | The publisher or an admin can take down version 3, including when publishing is off. Returns the unpublished status.                                         |
| `GET /admin/published`                          | Administrator view of live publications                                                                                                                      |
| `PUT /admin/published`                          | An administrator sets `{"enabled":false}` to pause new publications and corrections. Existing pages stay public.                                             |

A 412 means the chart revision changed. A 409 means the public version changed. Read the
current status before choosing whether to replace it. A lost response may have followed a
successful commit, so never retry a publish automatically. Taking down a chart preserves
its stable address and version counter. Publication is independent of draft autosave.

The disk backend serves only committed objects with GET and HEAD under `/p/`. Those reads
are public. The static reader runs in an opaque sandbox. A separate object host serves files
directly when a bucket is configured.

## Project operations

Projects group charts in the library without changing chart bodies or revisions. The same token, Origin and accounts session rules as the chart routes apply. Request bodies are strict JSON: an unknown field, such as `id`, `createdBy` or `visibility`, returns 400, so a client can never choose a project's identity or owner.

| Method and path           | Success | Body                                                                                                                                                                    |
| ------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /projects`           | 200     | `{ projects }` in name order, archived projects included                                                                                                                |
| `POST /projects`          | 201     | The new project; accepts `{ name, note? }`                                                                                                                              |
| `PATCH /projects/:id`     | 200     | The changed project; accepts any of `{ name?, note?, archived? }`                                                                                                       |
| `DELETE /projects/:id`    | 200     | `{ receipt }`; the project's charts stay in the library, unfiled                                                                                                        |
| `POST /projects/restore`  | 200     | The original project, same id, creator, note and archive state; accepts `{ receipt }`                                                                                   |
| `GET /folder-settings`    | 200     | The folder's settings, its theme and any problem with either file. Local and shared-token modes only; accounts mode answers 404                                         |
| `PUT /charts/:id/project` | 204     | Empty. Accepts `{ projectId, undoFrom? }`, with null to unfile. Undo requires the current filing to match and allows returning to the previous archive in this session. |

Invalid names and notes, duplicate names, missing or archived destinations and expired or used receipts are `ProjectError` refusals: 422 with code `invalid_project` and the store's sentence. A missing or invalid chart id on filing returns 404. The receipt is opaque, single use and lives only while the server runs; it travels in the body so it stays out of paths and request records. Restore puts back the project only: the caller refiles charts it still considers safe to move.

In accounts mode the member-bound store from `Attribution.storeFor` makes the signed-in member the actor for every change, which MCP tools share. A new project records that member as `createdBy`. Only its creator or an admin may rename, re-note, archive, delete or restore it; others get 403. Any member may file charts. With the folder token in local mode there is no actor, and the token holder may manage every project.

## Theme operations

These accounts-mode paths start with `/_studio/v1` and require a signed-in browser.
Every member may edit themes and the workspace default. Mutations require the
session's `X-OpenStudio-Token` CSRF value and matching Origin.

| Method and path         | Success | Body                                                 |
| ----------------------- | ------- | ---------------------------------------------------- |
| `GET /themes`           | 200     | `{ themes: [{ meta, body }] }`                       |
| `GET /themes/:id`       | 200     | `{ meta, body }`                                     |
| `PUT /themes/:id`       | 200     | Stored theme metadata; accepts `{ body, updatedAt }` |
| `DELETE /themes/:id`    | 204     | Empty                                                |
| `GET /theme-default`    | 200     | `{ id }`, with null when unset                       |
| `PUT /theme-default`    | 204     | Empty; accepts `{ id }`, including null              |
| `POST /theme-assets`    | 200     | `{ id }`, the bytes' SHA-256 hash                    |
| `GET /theme-assets/:id` | 200     | `application/octet-stream` bytes                     |

Theme PUT accepts `If-None-Match: *` for creation or `If-Match: "<revision>"`
for an existing revision. Omitting both permits an unconditional overwrite.
DELETE accepts an optional quoted `If-Match` revision; `If-None-Match` on DELETE
returns 400. Malformed or conflicting preconditions also return 400 with field
issues naming the invalid header. Stale themes always return 412 with `current` metadata
or null. Built-in themes cannot be changed (409); invalid theme bodies return 422.
Invalid theme ids return 404 before store access. Theme PUT limits the decoded
`body` string to 2 MiB (2,097,152 bytes) of UTF-8 text; larger bodies return 413
with "This theme is over 2 MB. Choose a theme of 2 MB or less."
The JSON request envelope is also subject to the app's 20 MB project request limit.

`PUT /theme-default` stores any well-formed id without checking that the theme
exists. Send null to clear it.

Asset uploads accept any nonempty bytes up to 2 MiB; the editor checks font format.
The upload route limits bytes before reading the whole body. Larger uploads return
413 with "This font is over 2 MB. Choose a file of 2 MB or less.", including
requests larger than the app's project limit.
Missing assets and invalid hashes return 404 with `assetIds`. Downloads use
`Cache-Control: private, max-age=31536000, immutable`. All refusals use the shared
error envelope and typed library mappings.

## Chart events and watching

`GET /_studio/v1/events` streams `text/event-stream` when the store implements
`subscribe`. It requires the same loopback Host and token as the chart routes;
unknown query keys return 400. A memory-backed app has no events route.

Each write sends `data: {"id":"chart-1","revision":2}\n\n`. The shared
`@openstudio/library/events` module formats these frames and reads byte streams,
including frames split across chunks or UTF-8 characters. It drops malformed data
and ignores comments. Chart ids use the shared id rule. If an event handler
throws, the reader cancels its source before releasing the lock. There is no replay history: reconnecting clients read current
chart metadata.

The OpenAPI handler uses Hono `streamSSE`. The stream starts with `: ping\n\n` to flush headers, then sends that comment every
20 seconds. Bun's idle timeout stays at 60 seconds. Disconnecting cancels the timer
and removes the store subscription. The CLI aborts streams before draining the
server on shutdown, so an open tab cannot hold shutdown until its deadline.

`main.ts` starts `file-store/watch.ts` on `charts/`. It coalesces notifications per
filename for 40 ms, then asks `FileStore.changed` to hash through the per-id
queue, including when a tool preserved the stat values. A notification without a filename refreshes the directory. PUT, delete and
restore emit after their index changes land; refresh emits only for changed bytes
or a changed location. The rename notification from an editor save finds the same
revision and emits nothing. Touching unchanged bytes also emits nothing.

`folder-settings/watch.ts` checks `openstudio.json` and the theme it names a few times a second, and
emits `folderSettings` when what they give changes.

A watcher refresh retries a missing file after 500 ms before forgetting it, so
backup-rename saves keep `createdAt` and emit one change. A file still absent
after that retry emits a removal revision. The store remembers
that revision until the id is written again, so recreating the file advances it.
Purging a trashed chart also emits a removal. These remembered revisions live only
for the server's lifetime, like the events stream itself.

Listener failures are caught individually and logged through pino; they cannot
fail a landed write or prevent delivery to another listener.

Watcher startup, runtime and refresh errors go through pino. The watcher
also watches the parent directory to follow a replaced `charts/`. It retries errors
with backoff from 100 ms to a two-second cap, logs once per outage and successful
re-arm, and rescans
after re-arming. Closing cancels retries and pending notifications; store scans
check for closure before queuing more refreshes. The server keeps running while
watching recovers. A two-second existence check detects removal of the served
folder itself. Two missing samples at least two seconds apart make the CLI print
one corrective stderr line and exit 1. Watcher and refresh failures use that same
confirmation; a transient folder rename can recover. Network
drives and Docker bind mounts can miss
notifications; conditional PUT still forces a hash check to refuse stale writes.

## Assistant

Accounts mode serves these routes under `/_studio/v1`. Every route requires a
signed-in member. Routes under `/admin` require an administrator; mutations also
require the page's CSRF value.

| Method and path                             | Success | Body                                        |
| ------------------------------------------- | ------- | ------------------------------------------- |
| `GET /assistant`                            | 200     | `AssistantConfig`                           |
| `POST /assistant/turn`                      | 200     | SSE `TurnFrame` data and heartbeat comments |
| `GET /me/assistant-usage`                   | 200     | `AssistantUsage`                            |
| `GET /admin/assistant`                      | 200     | `AssistantSettings`                         |
| `PUT /admin/assistant`                      | 200     | `AssistantSettings`                         |
| `PUT /admin/assistant/keys/{provider}`      | 200     | `ProviderKeyInfo`                           |
| `DELETE /admin/assistant/keys/{provider}`   | 204     | Empty                                       |
| `GET /admin/assistant/catalog/{provider}`   | 200     | `CatalogModel[]`                            |
| `PUT /admin/assistant/models`               | 200     | `AllowedModel[]`                            |
| `PUT /admin/assistant/limits/{memberId}`    | 200     | `{ memberId, weeklyUsd }`                   |
| `DELETE /admin/assistant/limits/{memberId}` | 204     | Empty                                       |
| `GET /admin/assistant/usage[?week=<ms>]`    | 200     | `WorkspaceAssistantUsage`                   |

The turn route validates JSON inputs and caps the body at 4 MiB and `maxTokens` at
65536 (`MAX_OUTPUT_TOKENS`). A `CatalogModel` carries `maxOutputTokens` only when the
provider's model list advertises a positive output ceiling. Authentication and CSRF
checks run first (401 and 403). Each member may have two turns in flight; a third receives 429 `too_many_turns` with "You have two answers
running. Wait for one to finish." A slot is released on completion, disconnect,
provider error or a failed admission check.

Before contacting a provider, admission checks run in this order: assistant policy
(409 `assistant_off`), allowlisted provider/model (400 `model_not_allowed`), matching
message providers (400 `bad_request`), a stored organization key (409
`assistant_off`), the member's Monday-based weekly allowance (429 `over_limit`), and
key decryption (503 `key_unreadable`). Invalid inputs return 400, a body over 4 MiB
returns 413, and non-JSON content returns 415. Refusals use JSON error envelopes.

An admitted request streams `TurnFrame` data with an immediate `: ping` comment
and another every 15 seconds. Provider `auth` and `credit` failures become
`organization` error frames that ask an admin to check the server key or account.
Other provider failures retain their kind. Every occurrence of the plaintext key
in provider error text is replaced with `••••`; empty text or text longer than
300 characters becomes `<Label> returned an error. Try again.` Unexpected failures
send a fixed `network` error and log diagnostic classes and stack frames without
error messages, request bodies or credentials.

After 120 seconds without a provider event, the server aborts upstream and ends
with an `overloaded` frame: `<Label> stopped answering. Try again in a minute.`
Heartbeats do not reset that deadline; provider events do.

Usage events are priced from the model allowlist and recorded when received,
before forwarding. Disconnects abort the provider request and stop downstream
writes. A stopped or stalled turn keeps any real usage already received. If none
arrived, it records an estimate: input tokens are the serialized `TurnRequest`
JSON character length divided by four, rounded up; output tokens are streamed
text and serialized tool-argument characters divided by four, rounded up. The
estimate uses the same allowlist prices and daily row shape as real usage. A turn
already admitted may finish over its weekly limit, including two admitted
concurrent turns.

Member reports cover the current UTC week. The admin report's optional `week`
query is an epoch-millisecond timestamp for Monday at 00:00 UTC; it defaults to
the current Monday. Invalid numbers or negative timestamps return 400, and a
non-Monday boundary returns 400 `invalid_input` with issue path `week` and "Choose
a week starting Monday 00:00 UTC." Reports include current members with zero
spend and former members with spend in that week, ordered by spend descending,
then name and member id.
