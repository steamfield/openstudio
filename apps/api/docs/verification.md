# Before calling work done

From the workspace root, run `bun run lint`, `bun run typecheck`,
`bun run test:server`, and read the output.

- Read test counts. A filter that matches nothing does not verify the behavior.
- Start `bun apps/api/src/main.ts local <tmp> --port <free> --no-open` in the background, probe
  `/_studio/v1/health` and each changed endpoint with `curl -si` (one success,
  one error), then stop the process. Dev servers also need to run in the background.
- After adding a route, fetch `/openapi.json` and check its paths, statuses and schemas.
- Check stdout: exactly four startup lines, including after page and refused requests. Logs go to stderr at level warn; a guard refusal produces only the once-per-address warning, with no request record. When capturing at info or debug, other requests include their route pattern and status.
- Check startup failures exit 1 with one corrective stderr line; SIGINT and SIGTERM drain in-flight requests and exit 0.
- Keep `Bun.*` in `src/main.ts` and `src/server.ts`, and `process` in `src/main.ts`. Node built-ins are allowed only in `main.ts`, `server.ts`, `token.ts`, `assets.ts`, `guards.ts` and `file-store/**` under `src/`.
- Don't report a cause you didn't observe. Quote the output you're basing it on.


For events, use `curl -N -H "X-OpenStudio-Token: <token>"` against
`/_studio/v1/events`, with the token read from the temporary folder. Edit a chart
with another program, then PUT through the API with its matching Origin and
revision. Expect one event for each write and a `: ping` comment every 20 seconds.
Keep the stream open during shutdown and confirm the process exits cleanly.
