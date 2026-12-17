/** Reads a chart handoff separately from a Studio project or a raw drawing. */
import type { StudioProject } from '../project';

/** Only approved drawing content goes in the project. Review metadata is transient. */
export interface ChartSnapshot {
  project: StudioProject;
  datasets: string[];
  completeness: 'unknown' | 'complete';
}

/**
 * Returns undefined for other input, including invalid JSON handled by ordinary import.
 * @throws ImportRefusedError or ProjectFormatError if a recognized chart result cannot be used.
 */
export function chartSnapshot(_text: string): ChartSnapshot | undefined {
  throw new Error('Not implemented');
}
