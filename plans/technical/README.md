# Technical RFCs

Each product plan in `plans/NN-*.md` says what to build and why. Its technical RFC lives here under the same number and name. The RFC says how the change fits this codebase: modules, the project format and operations it touches, engine work, error handling, tests, and the phases a `ce:deliver` plan turns into lanes. The execution plan (`plans/sprint-*.md`) is written from the RFC when work starts.

The product plan links to its RFC in its header, and the RFC links back. The [roadmap](../README.md) tracks active plans. The [archive](../archive/README.md) links completed specs, RFCs and delivery records.

## Template

Copy this shape. Keep the RFC under about 300 lines. Every claim about the code names a file and line, and every claim about OpenChart names the installed version's type or function.

```markdown
# RFC NN technical design: <name>

> **Status:** DRAFT | REVIEWED (date, by what) | PLANNED (execution plan link) | DONE
> **Product plan:** [NN <name>](../NN-<name>.md)
> **Design boards:** on the [editor mock canvas](https://claude.ai/artifact/EwKshpiWehAGqVNxrRLA1Z), each as `project/<Name>.dc.html` with what it shows (local mirror: `plans/design/mocks/<Name>.dc.html`). In the Interface section, name the board each component follows. Boards are a contract (see "Design assets" in `plans/README.md`): a control on a board that this RFC does not build is a defect in one of the two, fixed before the RFC is REVIEWED.
> **Depends on:** <specs and engine work that must land first>
> **Written against:** main at <sha>, OpenChart <version>

## Summary
Two or three sentences: what changes in the code and the shape of the solution.

## Current state
What exists today that this builds on or replaces, with paths.

## Design
### Modules and boundaries
Where the code goes, per docs/architecture.md, and what each new module may import.
### Project format and operations
Saved format version, migration and validation rules, new operations with their inputs, refusals and labels.
### Engine work
What OpenChart already does (cite types) and what must land there first (RFC 21 item or new issue).
### Interface
Components, their states, and the boards they follow. DESIGN.md rules that apply.
### Errors
Each failure: expected refusal, unexpected failure or standing condition, and the one surface it shows on (see plans/archive/error-handling-brief.md for the model).

## Testing
Which behaviors get browser tests, node tests, and the Playwright boundary cases, per .claude/rules/testing.md.

## Phases
MVP first. For each phase: what a user can do at its end, and the modules it touches. These become the deliver plan's phases.

## Alternatives considered
## Risks
## Open decisions
Decisions the user should make, each with a recommended default.
```
