/**
 * The contract every recipe step kind implements. One module per kind under `recipe/kinds/`
 * holds everything about that kind (its saved shape, the columns it reads and writes, how it
 * runs, its label, how it renames), so a new kind is one module and one registry entry.
 * Rules that span steps (one summary, where a step may sit) live in `recipe/order.ts`.
 */

import type { DataRow, FieldMetadata } from '@opendata-ai/openchart-core';
import type { RecipeStep } from '../types';

/** Column names available at one point in the recipe. */
export type ColumnSet = ReadonlySet<string>;

/** Field metadata by column at one point in the recipe; undefined when the source has none. */
export type FieldMeta = Readonly<Record<string, FieldMetadata>> | undefined;

/** A column renamed from `from` to `to`. */
export interface Rename {
  from: string;
  to: string;
}

/**
 * How a label writes a stored filter value for its column. The default writes the canonical
 * text as stored ("1234.5"); the Data step passes one that writes it in the column's format.
 */
export type ValueText = (column: string, value: string) => string;

/** What every step can see besides its own fields. */
export interface StepContext {
  /** The whole source, before any step: reserved names (a summary's identity, "Row count") are chosen against it. */
  source: DataRow[];
  /** The source identity field a stack's row identities carry, if the source has one. */
  sourceKey?: string;
  /**
   * The stack key columns before this step whose values hold a renamed column's old heading.
   * Only `renamed` reads it; every other caller passes an empty set.
   */
  stackKeys: ReadonlySet<string>;
}

/** The columns, field metadata and row identity at one point in the recipe. */
export interface StepShape {
  columns: ColumnSet;
  fields: FieldMeta;
  /** The identity field the rows carry at this point, when a step wrote one (a stack's or a summary's). */
  identity?: string;
}

/** A recipe step of kind `K`. */
export type StepOf<K extends RecipeStep['kind']> = Extract<RecipeStep, { kind: K }>;

/** One step kind: everything the recipe needs to know about steps of that kind. */
export interface StepKind<S extends RecipeStep> {
  kind: S['kind'];
  /**
   * Whether a saved step's kind fields have this kind's shape. The caller has already checked
   * the envelope (`id`, `owner`, `kind`). Never throws.
   */
  isFields(step: Record<string, unknown>): boolean;
  /** The step's saved kind fields, besides the envelope (`id`, `owner`, `kind`). */
  fieldNames: readonly string[];
  /** The columns the step reads, each once, in the order the step names them. */
  reads(step: S): string[];
  /** The columns the step's output rows hold that the step itself produced (a stack's key and value, a summary's measure). */
  writes(step: S, context: StepContext): string[];
  /**
   * The columns after the step, as `after` names them, without its checks: a step that reads a
   * missing column still names what it would leave. `brokenSteps` walks this. Never throws.
   */
  columns(step: S, before: ColumnSet, context: StepContext): ColumnSet;
  /**
   * The columns, field metadata and identity after the step; its columns are `columns`'.
   * @throws {ProjectFormatError} With the kind's sentence when the step reads a column missing
   *   from `before.columns` or writes a name it may not (the sentences `checkRecipeFields` gives today).
   */
  after(step: S, before: StepShape, context: StepContext): StepShape;
  /**
   * The rows after the step, without mutating `rows`.
   * @throws TypeError when a cell cannot be converted to text or a value cannot be serialized as JSON.
   */
  run(rows: DataRow[], step: S, context: StepContext): DataRow[];
  /** The step's name in sentence case with no final period, as the recipe list and undo labels show it. */
  label(step: S, valueText: ValueText): string;
  /** The step with every column it reads renamed; columns it writes keep their names. */
  renamed(step: S, rename: Rename, context: StepContext): S;
}

/** One `StepKind` per recipe step kind; a kind without a module does not compile. */
export type StepKinds = { readonly [K in RecipeStep['kind']]: StepKind<StepOf<K>> };

/** Every step kind this build reads, in the order the recipe docs list them. */
export const STEP_KIND_NAMES = [
  'filter',
  'summarize',
  'sort',
  'stack',
  'derive',
] as const satisfies readonly RecipeStep['kind'][];

/** Whether `kind` names a step kind this build reads. Never throws. */
export function isStepKind(kind: unknown): kind is RecipeStep['kind'] {
  return (STEP_KIND_NAMES as readonly unknown[]).includes(kind);
}

// A kind added to RecipeStep but not to STEP_KIND_NAMES fails here.
type MissingKindName = Exclude<RecipeStep['kind'], (typeof STEP_KIND_NAMES)[number]>;
const everyKindNamed: [MissingKindName] extends [never] ? true : never = true;
void everyKindNamed;

/** `name`, or `rename.to` when it is `rename.from`. Never throws. */
export function renamedName(name: string, { from, to }: Rename): string {
  return name === from ? to : name;
}
