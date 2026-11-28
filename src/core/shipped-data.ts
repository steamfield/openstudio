import type { DataRow } from '@opendata-ai/openchart-core';
import type { StudioProject } from './project';
import type { SupportedSpec } from './spec-kind';

/**
 * The published-data policy applied: which columns and rows leave with a
 * chart, and the sentence the Publish step shows about them. Every export
 * path reads its rows through `shippedData`.
 */

/** What leaves with a published chart, and what stays in the project. */
export interface ShippedData {
  /** Shipped columns, in prepared-row order. */
  columns: string[];
  /** The prepared rows projected onto `columns`. Identity fields never ship. */
  rows: DataRow[];
  /** Prepared or source columns that stay in the project. */
  withheld: string[];
  /** The "Get the data" table, or null when it is off. */
  getTheData: { columns: string[]; rows: DataRow[] } | null;
}

/** The fields the spec reads: encoding channels, tooltip fields, table columns, map key and color, transform inputs. */
export function chartColumns(_spec: SupportedSpec): string[] {
  throw new Error('not implemented');
}

/** The columns and rows `project`'s published-data policy ships, and the columns it withholds. */
export function shippedData(_project: StudioProject): ShippedData {
  throw new Error('not implemented');
}

/** "What leaves with the chart: the Year and Rate columns, 10 rows. The Note column stays in this project." */
export function publishedSentence(_shipped: ShippedData): { lead: string; text: string } {
  throw new Error('not implemented');
}
