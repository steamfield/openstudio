/**
 * `data.addColumn`, `data.renameColumn`, `data.deleteColumn` and `data.setColumnHidden`: the
 * column changes the Data grid's column menu and table bar make. Lane 3/c implements them and
 * lists them in `sourceColumnOperations`, which `registry.ts` already registers.
 */

import type { StudioProject } from '../project';
import type { AnyOperationDef } from './types';

/** A `data.addColumn` input. Label: "Add the column “Column 4”". */
export interface AddColumnInput {
  /** The column position the new column takes; absent appends it. */
  at?: number;
  /** The heading; absent means "Column N" with the next free N. */
  name?: string;
}

/** A `data.renameColumn` input. Label: "Rename Rate to Unemployment rate". */
export interface RenameColumnInput {
  column: string;
  name: string;
}

/** A `data.deleteColumn` input. Label: "Delete the column Note". */
export interface DeleteColumnInput {
  column: string;
}

/** A `data.setColumnHidden` input. Label: "Hide Note from the chart and from readers"; "Show Note". */
export interface SetColumnHiddenInput {
  column: string;
  hidden: boolean;
}

/**
 * The project with an empty column added at `at`.
 * @throws {ImportRefusedError} With today's heading sentences for a duplicate or reserved name.
 * @throws {Error} "not implemented" until lane 3/c.
 */
export function addColumn(_project: StudioProject, _input: AddColumnInput): StudioProject {
  throw new Error('not implemented: data.addColumn (lane 3/c)');
}

/**
 * The project with `column` renamed everywhere it is named, through `renameColumn` in
 * `src/core/rename-column.ts`, keeping `columns[name].importedAs`.
 * @throws {OperationRefusedError} "Give every column a unique, nonempty heading." or "Rename the
 * reserved column heading before importing." for an empty, duplicate, reserved or identity name,
 * and for an unknown column.
 * @throws {Error} "not implemented" until lane 3/c.
 */
export function renameSourceColumn(
  _project: StudioProject,
  _input: RenameColumnInput,
): StudioProject {
  throw new Error('not implemented: data.renameColumn (lane 3/c)');
}

/**
 * The project without `column` in the source.
 * @throws {OperationRefusedError} "Rate is used by the chart. Choose another field first.";
 * "Rate is used by the recipe step “Filtered: Rate = 5”. Remove that step first." (named with
 * `stepLabel`, found with `stepColumns`); "Rate is a value in Columns. Remove it there first."
 * for a Columns-owned step; "Keep at least one column." for the last column.
 * @throws {Error} "not implemented" until lane 3/c.
 */
export function deleteSourceColumn(
  _project: StudioProject,
  _input: DeleteColumnInput,
): StudioProject {
  throw new Error('not implemented: data.deleteColumn (lane 3/c)');
}

/**
 * The project with `columns[column].hidden` set, so the column stays in the source and the grid
 * but leaves the prepared rows.
 * @throws {OperationRefusedError} With the chart and Columns sentences of `data.deleteColumn`.
 * @throws {Error} "not implemented" until lane 3/c.
 */
export function setColumnHidden(
  _project: StudioProject,
  _input: SetColumnHiddenInput,
): StudioProject {
  throw new Error('not implemented: data.setColumnHidden (lane 3/c)');
}

/** Every operation in this module, registered by `registry.ts`. Empty until lane 3/c. */
export const sourceColumnOperations: readonly AnyOperationDef[] = [];
