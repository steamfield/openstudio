/** Sample chart, table and map specs and the `mount` helper shared by the mount contract tests. */
import type { ChartSpec, TableSpec } from '@opendata-ai/openchart-core';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import type { SupportedSpec } from '@openstudio/core/spec-kind';
import { dataTable, tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { onTestFinished } from 'vitest';
import { type MountOptions, mountVisualization } from './index';

export const bars: ChartSpec = {
  width: 320,
  height: 240,
  mark: 'bar',
  animation: false,
  data: dataTable([
    { name: 'A', value: 10 },
    { name: 'B', value: 20 },
  ]).rows,
  encoding: { x: { field: 'value', type: 'quantitative' }, y: { field: 'name', type: 'nominal' } },
  chrome: { title: 'Before' },
};

const mapSample = referencePatterns.find((pattern) => pattern.id === 'map')?.spec;
if (!mapSample || !('type' in mapSample) || mapSample.type !== 'map')
  throw new Error('Expected the map sample.');
export const map = mapSample;

export const table: TableSpec = tableSpec(
  [
    { name: 'B', value: 20 },
    { name: 'A', value: 10 },
  ],
  {
    sort: { column: 'name', direction: 'asc' },
  },
);

export function mount(
  spec: SupportedSpec,
  options: Partial<MountOptions> = {},
  size = { width: 320, height: 240 },
) {
  const container = document.createElement('div');
  container.style.width = `${size.width}px`;
  container.style.height = `${size.height}px`;
  document.body.append(container);
  const mounted = mountVisualization(container, spec, {
    darkMode: 'off',
    interaction: 'read',
    reader: false,
    ...options,
  });
  onTestFinished(() => {
    mounted.destroy();
    container.remove();
  });
  return { container, mounted };
}
