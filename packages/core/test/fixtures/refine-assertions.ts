/** Project construction and whole-project assertions for Refine contracts. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { GalleryTypeId } from '../../src/chart-types/types';
import { type OperationCall } from '../../src/operations/types';
import { type StudioProject, updateSpec } from '../../src/project';
import { chartOf } from '../../src/spec-kind';
import { expectEdit } from './operation-assertions';
import { refineProject } from './refine-projects';

/** Builds a gallery project with explicit authored settings. @throws {Error} When the fixture is not a chart. */
export function authored(type: Exclude<GalleryTypeId, 'table'>, edit: (chart: ChartSpec) => void, rows?: string): StudioProject {
  const project = refineProject(type, rows);
  const chart = chartOf(project.spec);
  if (!chart) throw new Error('Expected a chart.');
  const spec = structuredClone(chart);
  edit(spec);
  return updateSpec(project, spec);
}

/** Asserts the complete edit and its exact history label. @throws {Error} When the fixture is not a chart or the operation fails. */
export function expectRefineEdit(project: StudioProject, call: OperationCall, edit: (chart: ChartSpec) => void, label: string, picked?: {field: string; names: string[]}): void {
  const chart = chartOf(project.spec);
  if (!chart) throw new Error('Expected a chart.');
  const next = structuredClone(chart);
  edit(next);
  const expected = updateSpec(project, next);
  if (picked) expected.refineSettings = { ...expected.refineSettings, picked };
  expectEdit(project, call, expected, label);
}
