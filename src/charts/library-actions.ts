import type { StudioProject } from '../core/project';
import type { ChartMeta, ChartStore } from '../store/types';

/** Creates a chart from a project. */
export async function createChart(
  _store: ChartStore,
  _project: StudioProject,
  _now: number,
): Promise<ChartMeta> {
  throw new Error('not implemented: createChart');
}

/** Copies a readable chart under a new id. */
export async function duplicateChart(
  _store: ChartStore,
  _id: string,
  _now: number,
): Promise<ChartMeta> {
  throw new Error('not implemented: duplicateChart');
}

/** Changes a readable chart's title. */
export async function renameChart(
  _store: ChartStore,
  _id: string,
  _title: string,
  _now: number,
): Promise<ChartMeta> {
  throw new Error('not implemented: renameChart');
}

/** Hides a chart from the library until it is restored or purged. */
export async function deleteChart(_store: ChartStore, _id: string, _now: number): Promise<void> {
  throw new Error('not implemented: deleteChart');
}

/** Returns a deleted chart to the library. */
export async function restoreChart(_store: ChartStore, _id: string): Promise<void> {
  throw new Error('not implemented: restoreChart');
}
