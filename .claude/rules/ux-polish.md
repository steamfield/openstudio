---
paths:
  - "apps/site/**"
  - "apps/web/src/**/*.tsx"
  - "apps/web/src/**/*.css"
---

This applies to work whose goal is how something looks or feels: landing demos,
docs walkthroughs, editor UI polish. Tests pin behavior after the look is
settled. They don't replace looking.

- The orchestrating session takes the screenshots. Delegated lanes may have no
  browser.
- Before writing code, open the real build at each target viewport and
  screenshot it. Write the smallest fix, and try CSS or layout before a new
  mechanism such as sticky elements, swapped controls or extra drawings.
- Send the user one sample screenshot and keep going without waiting for a reply.
- A visual lane's brief lists by-eye checks per viewport under "Done when", for
  example: controls stay visible while a demo acts, no blank space is reserved,
  text wraps instead of clipping. The orchestrator runs them before merging and
  names them in the landing update.
