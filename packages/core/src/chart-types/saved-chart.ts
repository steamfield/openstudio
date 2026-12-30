/** A table keeps its previous chart without a copy of the rows or their field metadata. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { deriveChartType } from '../chart-type';
import { prepareProject, type StudioProject } from '../project';
import { withColumnsStack } from '../recipe/columns-stack';
import { chartOf, tableOf } from '../spec-kind';
import { carryOver } from './carry-over';
import { seriesField } from './shape';

/** Read the previous assignment even when a table has since lost one of its columns. */
export function savedChart(project: StudioProject) {
  const table = tableOf(project.spec);
  const design = project.tableSettings?.chart;
  if (!table || !design) return;
  const spec = {
    ...design,
    data: table.data,
    fields: table.fields,
    chrome: table.chrome,
    theme: table.theme,
    a11y: table.a11y,
    watermark: table.watermark,
    animation: table.animation,
  } as ChartSpec;
  const stack = project.tableSettings?.stack;
  return {
    ...project,
    spec,
    recipe: stack ? withColumnsStack(project.recipe, stack) : project.recipe,
  };
}

/** Recover the previous design on current rows. A new table recipe or assignment takes priority.
 * @throws ProjectFormatError when the restored recipe cannot prepare the chart.
 */
export function restoreChart(table: StudioProject, built: StudioProject) {
  const saved = savedChart(table);
  const chart = chartOf(built.spec);
  if (!saved || !chart) return built;
  const { tableSettings, ...project } = built;
  const old = saved.spec;
  const recipe = built.recipe.map((step) =>
    step.kind === 'stack' && step.owner === 'columns' && tableSettings?.stack
      ? { ...step, id: tableSettings.stack.id }
      : step,
  );
  const stack = tableSettings?.stack;
  const sameAxes =
    old.encoding.x?.field === chart.encoding.x?.field &&
    old.encoding.y?.field === chart.encoding.y?.field;
  if (
    deriveChartType(old) !== built.chartType ||
    !sameAxes ||
    seriesField(old) !== seriesField(chart)
  ) {
    const carried = chartOf(carryOver(old, chart))!;
    for (const key of ['x', 'y'] as const) {
      const channel = carried.encoding[key];
      if (!channel) continue;
      const previous = [old.encoding.x, old.encoding.y].find(
        (axis) =>
          axis &&
          (axis.field === channel.field ||
            (axis.field === stack?.value && stack.columns.includes(channel.field))) &&
          axis.type === channel.type,
      );
      if (previous?.axis !== undefined)
        carried.encoding[key] = { ...channel, axis: previous.axis, format: previous.format };
    }
    return { ...project, recipe, spec: carried };
  }
  const spec = { ...old, data: chart.data, fields: chart.fields };
  return prepareProject({ ...project, spec: carryOver(old, spec) }, recipe);
}
