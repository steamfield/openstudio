/** Column profiling and assignment contracts for the gallery. */

import type { DataRow } from '@opendata-ai/openchart-core';
import type { SupportedSpec } from '../spec-kind';
import type { ChartTypeDef, ColumnAssignment, ColumnProfile, RoleId } from './types';

/**
 * Profiles visible columns after authored transforms, in data order.
 * @throws {Error} Until the scaffold is implemented; the implementation never throws.
 */
export function profileColumns(_spec: SupportedSpec): ColumnProfile {
  throw new Error('not implemented');
}

/**
 * Keeps compatible assignments, fills required roles in preference order, and uses
 * optional Group by only when it makes repeated Labels unique.
 * @throws {Error} Until the scaffold is implemented.
 */
export function autoAssign(
  _def: ChartTypeDef,
  _profile: ColumnProfile,
  _rows: readonly DataRow[],
  _keep?: ColumnAssignment,
): ColumnAssignment {
  throw new Error('not implemented');
}

/**
 * Reads roles through the derived type's channels, or returns an empty assignment for table, map and custom.
 * @throws {Error} Until the scaffold is implemented.
 */
export function readAssignment(_spec: SupportedSpec): ColumnAssignment {
  throw new Error('not implemented');
}

/**
 * Gives the refusal sentence for a role change, or undefined when it is allowed.
 * @throws {Error} Until the scaffold is implemented.
 */
export function checkAssignment(
  _def: ChartTypeDef,
  _current: ColumnAssignment,
  _role: RoleId,
  _columns: readonly string[],
  _profile: ColumnProfile,
): string | undefined {
  throw new Error('not implemented');
}
