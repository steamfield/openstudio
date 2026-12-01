# OpenStudio API

RFC 16 local mode server, imported from the stacks hono-api stack. Chart routes
under `/_studio/v1` use the shared `ChartStore` contract.

From the workspace root, run `bun run test:server`. From `apps/api`, run `bun test`.
Start the server with `bun run --cwd apps/api start`.
