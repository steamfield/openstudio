import { ImportRefusedError, ProjectFormatError } from '@openstudio/core/errors';
import { parseProject, type StudioProject } from '@openstudio/core/project';
import { NewerProjectError } from '@openstudio/core/project-format/version';
import type { ChartRecord } from './types';

const UNREADABLE_CHART = "This chart's file is damaged and cannot be opened here.";

export type ReadChartResult =
  | { status: 'ready'; id: string; project: StudioProject; revision: number }
  | { status: 'damaged' | 'newer'; id: string; raw: string; reason: string };

/** Why a chart cannot be read: a format refusal's own sentence, else the fixed one, logging a bug. */
export function damagedReason(error: unknown): string {
  if (error instanceof ProjectFormatError || error instanceof ImportRefusedError)
    return error.message;
  if (!(error instanceof SyntaxError)) console.error('Could not read the chart.', error);
  return UNREADABLE_CHART;
}

export function readChart(record: ChartRecord): ReadChartResult {
  const { meta, body: raw } = record;
  const { id } = meta;
  try {
    const project = parseProject(raw);
    if (meta.status === 'ok') return { status: 'ready', id, project, revision: meta.revision };
    return { status: meta.status, id, raw, reason: meta.statusReason ?? UNREADABLE_CHART };
  } catch (error) {
    if (error instanceof NewerProjectError)
      return { status: 'newer', id, raw, reason: error.message };
    return { status: 'damaged', id, raw, reason: meta.statusReason ?? damagedReason(error) };
  }
}
