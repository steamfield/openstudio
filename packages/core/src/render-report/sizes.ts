import type { StudioProject } from '../project';
import type { ReportSize } from './report';

/** The width a chart is laid out at when neither it nor its folder says. */
export const DEFAULT_CHART_WIDTH = 768;

/** Chart dimensions followed by the phone check size. `width` is for a chart without its own. */
export function reportSizes(
  project: Pick<StudioProject, 'spec'>,
  width: number = DEFAULT_CHART_WIDTH,
): ReportSize[] {
  const { spec } = project;
  return [
    {
      id: 'chart',
      width: ('width' in spec ? spec.width : undefined) ?? width,
      height: ('height' in spec ? spec.height : undefined) ?? 480,
    },
    { id: 'phone', width: 320, height: ('height' in spec ? spec.height : undefined) ?? 400 },
  ];
}
