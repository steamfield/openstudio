import type { DataRow } from '@opendata-ai/openchart-core';
import type { ChartRef } from '../chart-ref';
import type { RoleId } from '../chart-types/types';
import type { FieldType } from '../document';
import type { StudioProject } from '../project';

/**
 * What the assistant model sees about the open chart: data-free settings,
 * column summaries, optional selection/checks, and optional rows when allowed.
 */

/** Options controlling what `buildAssistantContext` includes for a turn. */
export interface AssistantContextOptions {
  /** Whether the chart's "Send rows for this chart" switch is on. */
  sendRows: boolean;
  /** The currently selected chart part, if any. */
  selected?: ChartRef;
  /** Open publish-check messages when triggered via Fix with assistant. */
  checks?: readonly string[];
}

/**
 * Summary of one column visible to the model: every source column in source
 * order (hidden ones marked), followed by prepared-only columns (such as
 * summary or fold outputs) with `inSource: false`.
 */
export interface ColumnSummary {
  name: string;
  type: FieldType;
  inSource: boolean;
  inChart: boolean;
  hidden?: true;
  roles?: RoleId[];
  min?: number;
  max?: number;
  values?: string[];
  valueCount?: number;
}

/** Structured context payload describing the open chart for one assistant turn. */
export interface AssistantContext {
  /** Cloned spec without data values (no `data`, no map `points.data`, map `geo.features` summarized). */
  settings: unknown;
  /** Source and derived column summaries with types, roles, ranges and capped categories. */
  columns: ColumnSummary[];
  /** Formatted `ChartRef` string for the active selection, if any. */
  selected?: string;
  /** Open publish checks, when present. */
  checks?: string[];
  /** Prepared rows when `sendRows` is true, sampled above `ROW_LIMITS.full`. */
  rows?: { rows: DataRow[]; total: number; sample: boolean };
}

/** Row count thresholds for the "Send rows for this chart" switch. */
export const ROW_LIMITS: { readonly full: 5000; readonly sample: 200 } = {
  full: 5000,
  sample: 200,
};

/**
 * Builds the assistant context payload for `project` under `options`.
 * @throws {Error} Never for a valid project.
 */
export function buildAssistantContext(
  _project: StudioProject,
  _options: AssistantContextOptions,
): AssistantContext {
  throw new Error('not implemented');
}

/**
 * Renders `context` as plain text for the model, wrapping rows and category
 * values in a delimited untrusted-data block.
 * @throws {Error} Never for a valid context.
 */
export function renderContext(_context: AssistantContext): string {
  throw new Error('not implemented');
}
