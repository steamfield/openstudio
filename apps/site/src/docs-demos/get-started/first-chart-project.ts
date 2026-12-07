/**
 * W1's project, read through core: the table the paste box makes of the
 * sample, the one text field the walkthrough edits, and the words a still's
 * alt text uses. Changes go through the operations in `first-chart.ts`.
 */

import {
  type ColumnReading,
  highlightedSeries,
  readPastedTable,
  seriesNames,
  titleOf,
} from '../../lib/studio-data';
import type { OperationCall, StudioProject } from '../../lib/studio-demo';
import { FIRST_CHART_TSV } from './first-chart';

/** Thrown when core no longer reads W1's sample; the build fails naming this file. */
export class FirstChartSampleError extends Error {
  override name = 'FirstChartSampleError';
}

function readSample() {
  const reading = readPastedTable(FIRST_CHART_TSV);
  if (!reading.ok)
    throw new FirstChartSampleError(
      `Core refuses W1's sample in src/docs-demos/get-started/first-chart.ts: ${reading.message}`,
    );
  return reading;
}

/** The new table project the paste box makes of the sample, before Create chart picks a chart. */
export function start(): StudioProject {
  return readSample().project;
}

/** The sample's columns as core reads them, for the Data step. */
export function sampleColumns(): ColumnReading[] {
  return readSample().columns;
}

/** True when `text` is the sample, so Create chart can chart it. */
export function isSample(text: string): boolean {
  return text.trim() === FIRST_CHART_TSV.trim();
}

/** The operation the Title field commits. */
export function fieldCall(
  _project: StudioProject,
  key: string,
  text: string,
): OperationCall | null {
  return key === 'title' ? { name: 'text.set', input: { key, text } } : null;
}

/** The Title field's committed value; undefined for any other field. */
export function fieldValue(project: StudioProject, key: string): string | undefined {
  return key === 'title' ? titleOf(project) : undefined;
}

/** The series the Colors section lists, and those highlighted. */
export function colorsOf(project: StudioProject): { series: string[]; highlighted: string[] } {
  return { series: seriesNames(project), highlighted: highlightedSeries(project) };
}

/** The alt text before Create chart. */
export const NO_CHART_ALT = 'No chart yet';

/** A still's alt text: the chart's title, and the series it highlights. */
export function stillAlt(project: StudioProject | null): string {
  if (!project) return NO_CHART_ALT;
  const { highlighted } = colorsOf(project);
  const lead = `Line chart titled “${titleOf(project)}”`;
  return highlighted.length ? `${lead}, highlighting ${highlighted.join(' and ')}` : lead;
}
