/** Use the shared export frame to resolve a static drawing without a browser host. */
import type { SequenceSpec } from '@opendata-ai/openchart-core';
import { compileChart, prepareSequence } from '@opendata-ai/openchart-engine';
import { exportFrame } from '../export-frame';
import { DEFAULT_IMAGE_OPTIONS, type SizePreset } from '../export-options';
import { OperationInputError } from '../operations/types';
import type { StudioProject } from '../project';
import { sequenceProblem } from '../sequence';
import type { SupportedSpec } from '../spec-kind';
import { automaticHeight } from './automatic-height';
import type { MeasureText } from './report';
import { reportSizes } from './sizes';

export type Requested = SizePreset['id'] | { width: number; height: number };
export interface Frame {
  spec: SupportedSpec;
  dimensions: { width: number; height: number };
  mode: 'fixed' | 'auto' | 'rows';
}

/**
 * Resolve the image before choosing the raster scale. The browser's width-only chart
 * mount grows with its chrome. An authored height or an explicit frame stays fixed.
 * @throws {OperationInputError} If a requested destination cannot be compiled.
 * @throws {TableImageSizeError} For a table beyond the static image budget.
 */
export function imageFrame(
  project: StudioProject,
  request: Requested = 'chart',
  measure: MeasureText,
  stepId?: string,
): Frame {
  const chart = reportSizes(project)[0];
  const explicit = typeof request === 'object';
  const size = explicit ? { preset: 'custom' as const, width: request.width } : { preset: request };
  const frame = exportFrame(project.spec, { ...DEFAULT_IMAGE_OPTIONS, size }, chart.width);
  const { spec } = frame;
  const width = explicit ? request.width : frame.width;
  if ('type' in spec && spec.type === 'table')
    return { spec, mode: 'rows', dimensions: { width, height: chart.height } };
  if (explicit)
    return {
      spec: { ...spec, ...request, chromeLayout: 'subtract' },
      mode: 'fixed',
      dimensions: request,
    };
  if (request === 'chart')
    return { spec, dimensions: { width, height: chart.height }, mode: 'fixed' };
  const fixed = frame.height ?? spec.height;
  if (typeof fixed === 'number')
    return { spec, dimensions: { width, height: fixed }, mode: 'fixed' };
  if ('type' in spec) throw new OperationInputError('A map image needs a height.');
  const height =
    spec.display === 'sparkline'
      ? 40
      : automaticHeight(width, (height) => {
          const options = { width, height, measureText: measure };
          if (!stepId || !project.sequence) return compileChart(structuredClone(spec), options);
          return stepLayout(spec, project.sequence, stepId, options);
        });
  return { spec, dimensions: { width, height }, mode: 'auto' };
}

/** Measure the requested destination with the same font delegate as its SVG.
 * @throws {OperationInputError} When the sequence or destination cannot be resolved.
 */
function stepLayout(
  spec: SupportedSpec,
  sequence: SequenceSpec,
  stepId: string,
  options: { width: number; height: number; measureText: MeasureText },
) {
  const plan = prepareSequence(structuredClone(spec), structuredClone(sequence), options);
  if (!plan.ok) throw new OperationInputError(sequenceProblem(plan.diagnostics[0]));
  const target = plan.value.resolveStep(stepId);
  if (!target.ok) throw new OperationInputError(sequenceProblem(target.diagnostics[0]));
  return target.value.layout;
}
