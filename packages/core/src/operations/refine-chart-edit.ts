/** Shared chart and axis edits for Refine operations. */
import type { ChartSpec, EncodingChannel } from '@opendata-ai/openchart-core';
import { type StudioProject, updateSpec } from '../project';
import { chartOf } from '../spec-kind';
import { AXES, AXIS_NAMES, type Axis } from './axes';
import { readOneOf } from './define';
import { checkedEncoding } from './refine-chart-spec';
import { OperationRefusedError } from './types';

/** Reads a Cartesian axis. @throws OperationInputError When the axis is neither x nor y. */
export function axisInput(input: unknown): Axis {
  return readOneOf(input, 'axis', AXES);
}

/** Applies an edit to a chart. @throws OperationRefusedError When the project is not a chart. @throws Error From the edit or project validation. */
export function chartEdit(
  project: StudioProject,
  edit: (chart: ChartSpec) => ChartSpec,
): StudioProject {
  const chart = chartOf(project.spec);
  if (!chart)
    throw new OperationRefusedError('These settings apply to charts. Choose a chart type first.');
  const edited = edit(chart);
  return edited === chart ? project : updateSpec(project, edited);
}

/** Edits an existing axis channel. @throws OperationRefusedError When the chart or axis is absent. @throws Error From the edit or encoding validation. */
export function axisEdit(
  project: StudioProject,
  axis: Axis,
  edit: (channel: EncodingChannel, chart: ChartSpec) => EncodingChannel,
): StudioProject {
  return chartEdit(project, (chart) => {
    const channel = chart.encoding[axis];
    if (!channel) throw new OperationRefusedError(`This chart has no ${AXIS_NAMES[axis]}.`);
    return checkedEncoding(chart, { ...chart.encoding, [axis]: edit(channel, chart) });
  });
}
