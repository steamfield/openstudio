/** The agents chart on stacked layouts, live and as its build-time still. */
import { type StudioProject, type SupportedSpec, specFor } from '../../../lib/studio-demo';

/** OpenChart reserves only the highlighted summary rows at narrow widths. */
export function stackedSpec(project: StudioProject, width?: number): SupportedSpec {
  return specFor(project, { width, chromeLayout: 'subtract' });
}
