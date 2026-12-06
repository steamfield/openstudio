/** The agents chart's spec on a stacked layout, where the drawing is narrow and its height is fixed. */
import { type StudioProject, type SupportedSpec, specFor } from '../../../lib/studio-demo';

/**
 * Lists only the highlighted series under the plot once the session has a highlight.
 * At this width OpenChart moves the end labels into rows under the plot and keeps
 * room for every series, though it draws only the rows that fit beside a highlight;
 * naming the highlighted rows alone gives that room back to the plot.
 */
export function stackedLabels(spec: SupportedSpec): SupportedSpec {
  if ('type' in spec) return spec;
  const color = spec.encoding.color;
  const highlight = color && 'field' in color ? color.highlight : undefined;
  if (!highlight?.length) return spec;
  return { ...spec, labels: { highlightedOnly: true } };
}

/** The spec the stacked agents chart draws, live and as its build-time still. */
export function stackedSpec(project: StudioProject, width?: number): SupportedSpec {
  return stackedLabels(specFor(project, { width, chromeLayout: 'subtract' }));
}
