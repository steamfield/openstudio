/** Resolve MCP image presets and explicit frames before rendering, checking or saving a picture. */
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
  const fixed = frame.height ?? spec.height ?? (request === 'chart' ? chart.height : undefined);
  if (typeof fixed === 'number')
    return { spec, dimensions: { width, height: fixed }, mode: 'fixed' };
  if ('type' in spec) return { spec, dimensions: { width, height: 500 }, mode: 'auto' };
  const height =
    spec.display === 'sparkline'
      ? 40
      : automaticHeight(width, (height) => {
          const options = { width, height, measureText: measure };
          if (!stepId || !project.sequence) return compileChart(structuredClone(spec), options);
          const plan = prepareSequence(
            structuredClone(spec),
            structuredClone(project.sequence),
            options,
          );
          if (!plan.ok) throw new OperationInputError(sequenceProblem(plan.diagnostics[0]));
          const target = plan.value.resolveStep(stepId);
          if (!target.ok) throw new OperationInputError(sequenceProblem(target.diagnostics[0]));
          return target.value.layout;
        });
  return { spec, dimensions: { width, height }, mode: 'auto' };
}
