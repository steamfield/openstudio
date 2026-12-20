# Contract: phase 5 scaffold of the operations and library sprint

## Goal

Write the scaffold for phase 5 of the plan at `/Users/riley/Projects/openstudio/plans/archive/sprint-operations-library.md` (section "Phase 5: one path, and the evaluation runner"): three failing test files, a stub evaluation runner, and one evaluation case file. No product change.

Read first: `.claude/rules/testing.md`, `docs/testing.md`, the plan's Decisions (the "Evaluation runner" and "Operation shape" bullets) and its phase 5 section in full, `src/core/operations/registry.ts`, `src/core/operations/apply.ts`, `src/core/operations/types.ts`, `src/editor/commands.ts`, `src/editor/run-operation.ts`, `src/core/shipped-data.ts` (or wherever `shippedData` lives), `src/__tests__/v1-fixtures.ts`, `src/__tests__/migrate-v1.test.ts`, `src/__tests__/fixtures/`, and the sample list the Data step offers.

## What to write

1. `src/__tests__/one-path.test.ts` (node, `core` project). Source-scanning cases, reading files with `node:fs` from the test:
   - no file under `src/steps/` or `src/editor/` except `src/editor/run-operation.ts` dispatches `operationApplied`, `projectCommitted` or `specChanged`, or calls `commit(` or `change(` taken from `useEditor()`;
   - no `.tsx` file under `src/steps/` builds a spec with an object spread of `spec`, `chart`, `table`, `map` or `project`;
   - `src/editor/downloads.ts` and files under `src/steps/publish/` read rows only through `shippedData`;
   - every name in the `operations` registry appears in some `src/__tests__/operations-*.test.ts` file.
   Each failing case's message names the offending file and line, so lane a gets a worklist. Do not add the `expectTypeOf` case on `EditorCommands` yet: it cannot fail without breaking `bun run typecheck`, so lane a adds it when it removes `commit`, `change`, `editSource` and `prepare`. Say so in a comment at the top of the file.
2. `src/core/evaluation/run.ts`: export the case type (per the Decisions bullet: `{ name, project: <fixture file>, operations: [{ name, input }], expect: { refused: string } | { pointers: Record<string, unknown> } | { project: <expected file> } }`) and the result type, and `runEvaluationCase(testCase, load: (file: string) => string)` as a stub that throws `new Error('not implemented: runEvaluationCase')`. It must stay inside the `src/core/` boundary (no `node:fs`, no browser globals).
3. `src/core/evaluation/cases/revenue-to-lines.json`, one case: the revenue sample fixture to Lines by `chartType.choose`, expecting pointers `/chartType` = `line` and `/spec/mark` = `line`. Put its fixture in `src/core/evaluation/fixtures/` (a version 2 project file written by `serializeProject(newProject(...))` of the revenue sample).
4. `src/__tests__/evaluation.test.ts`: loads every file in `cases/` with `readFileSync` and runs each as its own test named by the case's `name`, asserting `{ pass: true }`. Add a test that a case built to fail (expect `/spec/mark` = `bar` on the revenue case) reports `pass: false` with `pointer: '/spec/mark'`, `expected: 'bar'`, `actual: 'line'`.
5. `src/__tests__/migrate-render.test.ts`: for each v1 fixture and each sample the Data step offers, migrating gives the same `renderStaticSVG` output for charts (reuse the render options `migrate-v1.test.ts` uses); tables and maps compare specs deep-equal apart from added annotation ids. Where `migrate-v1.test.ts` already asserts the same for fixtures, keep that test as it is; the new file is the one the plan's demo names, covering samples as well.

## Notes

- Typecheck and lint pass at your commit. The only failing tests are in `one-path.test.ts` (where the code still writes outside operations) and `evaluation.test.ts` (the stub). `migrate-render.test.ts` may pass already; if so, prove it can fail by breaking migration once (for example dropping a field in `migrateV1`), watch it fail, restore, and say what you broke.
- For each failing file, report the number of failing cases and one representative message.
- Do not add dependencies.

### Rules every lane carries

- Tests follow `.claude/rules/testing.md`: assert the whole result, watch each new test fail once, no new suppressions (`biome-ignore`, `@ts-expect-error`, `.skip`, `.only`).
- JSDoc on every export. Files under about 250 lines. No `utils` or `helpers` files.
- `src/core/` imports nothing from outside `src/core/` except `@opendata-ai/openchart-core`, `@opendata-ai/openchart-engine` and `d3-dsv`, and uses no browser global; `src/__tests__/core-boundary.test.ts` enforces it.

## Scope

- May change: `src/__tests__/one-path.test.ts`, `src/__tests__/evaluation.test.ts`, `src/__tests__/migrate-render.test.ts` (all new), `src/core/evaluation/` (new).
- Must not change: anything else, `plans/`, dependencies, `bun.lock`.

Edit no file outside May change. If the task cannot be done inside it, ask the orchestrator before expanding scope. Do not commit, merge, remove worktrees or clean up the orchestrator's scratch files.

## Acceptance

```sh
bun run lint
bun run typecheck
bun run test -- one-path evaluation migrate-render 2>&1 | tail -40
bun run test -- core-boundary 2>&1 | tail -5
```
