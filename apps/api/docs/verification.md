# Before calling work done

From the workspace root, run `bun run lint`, `bun run typecheck`,
`bun run test:server` and `bun run test`, and read the output.

- Read test counts. A filter that matches nothing does not verify the behavior.
- Start `PORT_API=<free port> bun apps/api/src/main.ts` in the background, probe
  `/_studio/v1/health` and each changed endpoint with `curl -si` (one success,
  one error), then stop the process. Dev servers also need to run in the background.
- After adding a route, fetch `/openapi.json` and check its paths, statuses and schemas.
- Check the request logs: one record per request, with the route pattern and status.
- Don't report a cause you didn't observe. Quote the output you're basing it on.
