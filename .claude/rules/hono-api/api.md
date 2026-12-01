---
paths:
  - "apps/api/src/**"
  - "apps/api/tests/**"
---

Read [API guidance](../../../apps/api/docs/api.md) before changing the server. It is the shared guidance for every selected agent. Declare every route with `createRoute()` on a router from `createRouter()`, so validation and `/openapi.json` can't drift.
