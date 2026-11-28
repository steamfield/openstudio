import type { StudioProject } from '../core/project';
import type { SupportedSpec } from '../core/spec-kind';
import type { ChartMeta, ChartStore } from '../store/types';

/** The outcome of trying to open one chart from the library. */
export type OpenedChart =
  | { status: 'ready'; id: string; project: StudioProject; revision: number }
  | { status: 'damaged' | 'newer'; id: string; raw: string; reason: string }
  | { status: 'missing'; id: string };

/** Reads and migrates one chart without throwing on a bad body. */
export async function openChart(_store: ChartStore, _id: string): Promise<OpenedChart> {
  throw new Error('not implemented: openChart');
}

/** The outcome of saving a chart at its last known revision. */
export type SaveResult =
  | { status: 'saved'; meta: ChartMeta }
  | { status: 'conflict'; current: ChartMeta }
  | { status: 'full' | 'failed'; message: string };

/** The one revision-aware writer for an open chart. */
export interface ChartSession {
  readonly id: string;
  /** Saves when the revision still matches, coalescing overlapping edits. */
  save(project: StudioProject): Promise<SaveResult>;
  /** Saves against the latest live revision instead of the last one this editor saw. */
  overwrite(project: StudioProject): Promise<SaveResult>;
}

/** Opens a writer for a readable chart. */
export function createChartSession(
  _store: ChartStore,
  _opened: Extract<OpenedChart, { status: 'ready' }>,
  _deps?: { now(): number; thumbnail?(spec: SupportedSpec): string | null },
): ChartSession {
  throw new Error('not implemented: createChartSession');
}
