/**
 * The shared contract test every step kind runs: what `after` says about columns matches what
 * `run` returns, `reads` names every column the step's output depends on, `writes` names columns
 * the output holds, and `isFields` accepts the step's own fields and refuses them with any one
 * required field missing.
 */

import type { DataRow } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { STEP_KINDS } from '../src/recipe/kinds';
import type { StepContext, StepOf } from '../src/recipe/kinds/types';
import type { RecipeStep } from '../src/recipe/types';

/** One step and the source rows it runs over; the rows must give the step a nonempty result. */
export interface StepKindCase<S extends RecipeStep> {
  name: string;
  step: S;
  source: DataRow[];
  /** Kind fields the step may leave out (`isFields` still accepts it without each); every other field is required. */
  optional?: readonly string[];
}

const ENVELOPE = new Set(['id', 'owner', 'kind']);

function columnsOf(rows: readonly DataRow[]): string[] {
  return [...new Set(rows.flatMap(Object.keys))].sort();
}

function without(rows: readonly DataRow[], column: string): DataRow[] {
  return rows.map((row) =>
    Object.fromEntries(Object.entries(row).filter(([key]) => key !== column)),
  );
}

/** Runs the step-kind contract for `kind` over each case. */
export function describeStepKind<K extends RecipeStep['kind']>(
  kind: K,
  cases: readonly StepKindCase<StepOf<K>>[],
): void {
  const stepKind = STEP_KINDS[kind];
  describe(`the ${kind} step kind`, () => {
    for (const { name, step, source, optional = [] } of cases) {
      const context: StepContext = { source, stackKeys: new Set() };
      const before = { columns: new Set(source.flatMap(Object.keys)), fields: undefined };

      it(`${name}: after names exactly the columns run returns`, () => {
        const rows = stepKind.run(source, step, context);
        expect(rows.length).toBeGreaterThan(0);
        expect([...stepKind.after(step, before, context).columns].sort()).toEqual(columnsOf(rows));
      });

      it(`${name}: the output depends on no column outside reads`, () => {
        const reads = new Set(stepKind.reads(step));
        const output = stepKind.run(source, step, context);
        for (const column of columnsOf(source).filter((column) => !reads.has(column))) {
          const narrowed = without(source, column);
          const narrowedContext: StepContext = { ...context, source: narrowed };
          expect(stepKind.run(narrowed, step, narrowedContext)).toEqual(without(output, column));
        }
      });

      it(`${name}: every written column is in the output`, () => {
        const output = columnsOf(stepKind.run(source, step, context));
        for (const column of stepKind.writes(step, context)) expect(output).toContain(column);
      });

      it(`${name}: isFields accepts the step and refuses it with any one required field missing`, () => {
        const fields = Object.fromEntries(
          Object.entries(step).filter(([key]) => !ENVELOPE.has(key)),
        );
        expect(stepKind.isFields(fields)).toBe(true);
        for (const key of Object.keys(fields)) {
          const { [key]: _dropped, ...missingOne } = fields;
          expect(stepKind.isFields(missingOne), `without ${key}`).toBe(optional.includes(key));
        }
      });
    }
  });
}
