/** Dry-runs the ways to import an OpenData result into a chart, without changing it. */
import type { ImportOpenDataInput } from '../operations/import-open-data';
import type { TypedOperationCall } from '../operations/registry';
import type { OperationContext } from '../operations/types';
import type { StudioProject } from '../project';

/** How the chart ends up: as it is, converted to a line, or converted to a table. */
export type ImportRoute = 'direct' | 'line' | 'table';

/** One working way to import. `calls` are what acceptance commits as a single undo step. */
export interface ImportOption {
  route: ImportRoute;
  calls: TypedOperationCall[];
  project: StudioProject;
  /** Every notice the calls gave, in order. */
  notices: string[];
  /** What the author keeps, one sentence each. */
  keeps: string[];
  /** What changes or is lost, one sentence each, such as `Removes the note “Highest”`. */
  changes: string[];
  /** Whether `changes` includes a removal, so acceptance needs explicit approval. */
  removes: boolean;
}

/** The working options, best first, and why a direct import was refused when it was. */
export interface ImportPlan {
  options: ImportOption[];
  /** The operation's own sentence for the current chart. Absent when `direct` works. */
  refusal?: string;
}

/** The import call a proposal makes, as `openDataImportCall` or a revision builds it. */
export interface ImportCall {
  name: 'data.importOpenData';
  input: ImportOpenDataInput;
}

/**
 * Tries a direct import, then a line, then a table, through the operations acceptance will use.
 *
 * @param options.trend - The author asked for change over time, so a line is tried even when the
 * direct import works.
 * @throws Never. An import nothing can take gives no options and a refusal.
 */
export function planImport(
  _project: StudioProject,
  _call: ImportCall,
  _context: OperationContext,
  _options?: { trend?: boolean },
): ImportPlan {
  throw new Error('not implemented');
}
