import type { StudioProject } from '../project';
import type { ReportSize } from './report';

/** Chart dimensions followed by the phone check size. */
export function reportSizes(project: Pick<StudioProject, 'spec'>): ReportSize[] {
  const { spec } = project;
  return [
    {
      id: 'chart',
      width: ('width' in spec ? spec.width : undefined) ?? 768,
      height: ('height' in spec ? spec.height : undefined) ?? 480,
    },
    { id: 'phone', width: 320, height: ('height' in spec ? spec.height : undefined) ?? 400 },
  ];
}
