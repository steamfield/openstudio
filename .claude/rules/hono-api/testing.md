---
paths:
  - "apps/api/src/**"
  - "apps/api/tests/**"
---

Read [testing guidance](../../../apps/api/docs/testing.md) before writing or changing tests. It is the shared guidance for every selected agent.

Run server suites with `bun test`, never Vitest, because the server runs on Bun.
