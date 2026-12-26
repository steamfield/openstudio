/** Check and render one settled destination through the same privacy and playback rules. */

import { renderSequenceStepSVG } from '@opendata-ai/openchart-vanilla/static';
import { OperationInputError } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { imageFrame, type Requested } from '@openstudio/core/render-report/frames';
import { measureFor } from '@openstudio/core/render-report/measure';
import { svgBounds } from '@openstudio/core/render-report/svg-bounds';
import { playbackProblem, sequenceWithheld } from '@openstudio/core/sequence';
import { sequenceProblem } from '@openstudio/core/sequence-problem';
import { renderRefusal } from './map-weight';
import { pictureSize } from './picture-size';
import type { RenderDeps } from './run';

/** Private steps are not evaluated, even to explain a playback refusal. */
export function checkedSequence(project: StudioProject) {
  const { sequence, spec } = project;
  if (!sequence || sequenceWithheld(project)) return {};
  return { sequence, problem: playbackProblem(spec, sequence) };
}

/** Draw only the requested destination at each requested width.
 * @throws {OperationInputError} For a private, missing, invalid or unavailable step.
 */
export function settledPicture(
  project: StudioProject,
  render: RenderDeps,
  stepId: string,
  { requests, dark = false }: { requests: Requested[]; dark?: boolean },
) {
  const heavy = renderRefusal(project);
  if (heavy) throw new OperationInputError(heavy);
  const { sequence, problem } = checkedSequence(project);
  if (!sequence) throw new OperationInputError('Choose a sequence with visible data columns.');
  if (problem) throw new OperationInputError(`Playback blocked. ${problem}`);
  const measure = measureFor(project.spec, render.measure);
  return requests.map((size) => {
    const frame = imageFrame(project, size, measure, stepId);
    const result = renderSequenceStepSVG(
      structuredClone(frame.spec),
      structuredClone(sequence),
      stepId,
      {
        ...frame.dimensions,
        darkMode: dark ? 'force' : 'off',
        measureText: measure,
      },
    );
    if (!result.ok) throw new OperationInputError(sequenceProblem(result.diagnostics[0]));
    const label = typeof size === 'string' ? size : 'custom';
    const description = [
      `${label} · ${pictureSize(frame, svgBounds(result.value), true)}`,
      ...result.warnings.map(sequenceProblem),
    ].join('\n');
    return { svg: result.value, description };
  });
}
