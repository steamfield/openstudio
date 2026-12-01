import type {
  AggregateTransform,
  BinTransform,
  CalculateTransform,
  DataRow,
  FilterTransform,
  FoldTransform,
  JoinAggregateTransform,
  TimeUnitTransform,
  WindowTransform,
} from '@opendata-ai/openchart-core';
import type { StudioProject } from '../project';
import type { JsonSchema } from './json-schema';

/**
 * The read-only `compute_rows` assistant tool: validates and executes OpenChart
 * transforms, sorting and column projection over the chart's prepared rows.
 */

/** OpenChart transform kinds accepted by `compute_rows`. */
export type ComputeTransform =
  | FilterTransform
  | CalculateTransform
  | AggregateTransform
  | JoinAggregateTransform
  | WindowTransform
  | TimeUnitTransform
  | BinTransform
  | FoldTransform;

/** Validated input to `computeRows`. */
export interface ComputeInput {
  transforms: ComputeTransform[];
  sort?: { field: string; order: 'ascending' | 'descending' }[];
  columns?: string[];
  limit?: number;
}

/** Bounded table returned to the model by `computeRows`. */
export interface ComputeResult {
  columns: string[];
  rows: DataRow[];
  totalRows: number;
  truncated: boolean;
}

/** Maximum rows and columns returned by `computeRows`. */
export const COMPUTE_LIMITS: { readonly rows: 50; readonly columns: 20 } = {
  rows: 50,
  columns: 20,
};

/** Tool descriptor for `compute_rows` sent to the model. */
export const COMPUTE_TOOL: {
  name: 'compute_rows';
  description: string;
  input: JsonSchema;
} = {
  name: 'compute_rows',
  description:
    'Run read-only transforms, sorting and column projection on the chart’s prepared rows to compute summaries or derived values (returns at most 50 rows and 20 columns).',
  input: { type: 'object' },
};

/**
 * Validates raw model input for `compute_rows`.
 * @throws {OperationInputError} Naming the invalid field or unsupported transform.
 */
export function parseComputeInput(_input: unknown): ComputeInput {
  throw new Error('not implemented');
}

/**
 * Runs `input` over `project`'s prepared rows without mutating the project.
 * @throws {OperationInputError} When a transform, sort or projection references an unknown column.
 */
export function computeRows(_project: StudioProject, _input: ComputeInput): ComputeResult {
  throw new Error('not implemented');
}
