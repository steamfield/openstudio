import type { GeographyLookup } from '../geography/types';
import type { StudioProject } from '../project';

/**
 * The one shape every change to a chart takes: a named, validated, undoable
 * operation. Controls, the assistant and scripts all call operations through
 * `applyOperation`; nothing else changes the open chart.
 */

/** `area.verb`, such as 'layout.setMotion'. */
export type OperationName = `${string}.${string}`;

/** What an operation may take from outside: ids and time, injected so runs are deterministic. */
export interface OperationContext {
  /** The current time in milliseconds since the epoch. */
  now(): number;
  /** A new id, unique within the project. */
  newId(): string;
  /** Bundled geographies that have already loaded, for operations that need a map's boundaries. */
  geography?: GeographyLookup;
  /** The height a table takes when it becomes a chart or map without one; the folder's setting. */
  newChartHeight?: number;
}

/**
 * One kind of change. `run` is pure. `N` is the literal name and `W` the shape a control sends
 * as `call.input`; `I` is what `parse` makes of it, which is often a different type.
 */
export interface OperationDef<I, N extends OperationName = OperationName, W = unknown> {
  name: N;
  /**
   * Type-only: the shape of `call.input` a control passes, which `TypedOperationCall` checks at
   * call sites. Set it with `callInput<W>()`; it has no value at run time.
   */
  callInput?: W | undefined;
  /**
   * Reads input from a control, the assistant or the API.
   * @throws {OperationInputError} Naming the field that does not parse.
   */
  parse(input: unknown): I;
  /** Sentence case, no final period, names what changed: "Change chart type to Lines", "Rename to “Jobs”". */
  label(input: I, before: StudioProject, after: StudioProject): string;
  /**
   * The project after the change, or the project with a sentence for the author to read once
   * (a replace that dropped a column, fields chosen again). Never mutates `project`.
   * @throws {OperationRefusedError} With a sentence when the change cannot apply.
   */
  run(project: StudioProject, input: I, context: OperationContext): StudioProject | NoticedProject;
}

/** A changed project with the sentence the editor shows once after the change applies. */
export interface NoticedProject {
  project: StudioProject;
  /** One or two sentences: "Note was not in the new data and was removed." */
  notice: string;
}

/** An operation of any input type, as the registry holds it. */
export type AnyOperationDef = OperationDef<unknown, OperationName, unknown>;

/** A request to run the operation `name` on `input`, as a control or the assistant sends it. */
export interface OperationCall {
  name: OperationName;
  input: unknown;
}

/** Why an operation did not apply: no such operation, bad input, the operation's own rule, a project that fails validation, or an unexpected failure. */
export type OperationFailureReason = 'unknown' | 'input' | 'refused' | 'invalid' | 'unexpected';

/**
 * The project an operation produced with its label, and the notice its run gave if any; or why
 * it did not apply.
 */
export type OperationResult =
  | { ok: true; project: StudioProject; label: string; notice?: string }
  | {
      ok: false;
      reason: OperationFailureReason;
      message: string;
      /** The original exception when a failure was caught. */
      cause?: unknown;
    };

/** An operation's input does not parse; the message names the field. */
export class OperationInputError extends Error {
  override name = 'OperationInputError';
}

/** The requested calculation would disclose chart rows that are currently withheld. */
export class RowsWithheldError extends OperationInputError {
  readonly canRetryWithAggregate: boolean;

  constructor(message: string, options?: ErrorOptions & { canRetryWithAggregate?: boolean }) {
    super(message, options);
    this.canRetryWithAggregate = options?.canRetryWithAggregate ?? false;
  }
}

/** An operation's own rule refuses the change; the message is a sentence for the notice row. */
export class OperationRefusedError extends Error {
  override name = 'OperationRefusedError';
}
