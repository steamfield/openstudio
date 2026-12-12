/** Generated inputs shared by the Data, Visualize and Publish steps. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { GalleryTypeId } from '@openstudio/core/chart-types/types';
import { chartOf } from '@openstudio/core/spec-kind';
import { type ChartOptions, chartProject } from '@openstudio/core/test/generate/charts';

/** The chart generator's spec, narrowed for tests that import or inspect chart JSON. */
export function generatedChart(type: GalleryTypeId, options: ChartOptions): ChartSpec {
  const project = chartProject(type, options);
  const chart = chartOf(project.spec);
  if (!chart) throw new Error(`${type} does not produce a chart spec.`);
  // Standalone imported specs have no generated source identity; projects keep it in the generator.
  const key = project.sourceKey;
  if (key) {
    chart.data = chart.data.map(({ [key]: _identity, ...row }) => row);
    delete chart.fields?.[key];
    if (chart.encoding.key?.field === key) delete chart.encoding.key;
  }
  if (chart.a11y === undefined) delete chart.a11y;
  if (chart.annotations === undefined) delete chart.annotations;
  if (chart.encoding.color === undefined) delete chart.encoding.color;
  return chart;
}
