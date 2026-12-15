/** Text alternatives for the settled views in a published chart. */
import { type PreparedSequence, prepareSequence } from '@opendata-ai/openchart-engine';
import type { EmbedDocument } from './embed-document';
import { ProjectFormatError } from './errors';

/**
 * Describe the notes that actually made it into the layout at this width.
 * @throws {ProjectFormatError} When the sequence cannot play at the requested size.
 */
export function describeSequence(chart: EmbedDocument, width: number) {
  const descriptions = new Map<string, string>();
  if (!chart.sequence) return { motion: false, descriptions };
  const result = prepareSequence(structuredClone(chart.spec), structuredClone(chart.sequence), {
    width,
    height: ('height' in chart.spec ? chart.spec.height : undefined) ?? 400,
  });
  if (!result.ok) throw new ProjectFormatError(result.diagnostics[0].message);
  return { motion: result.value.motion, descriptions: sequenceDescriptions(result.value) };
}

/** Summarize settled states for both the editor and the reader at this width. */
export function sequenceDescriptions(plan: PreparedSequence) {
  const descriptions = new Map<string, string>();
  for (const { id } of plan.schedule.intervals) {
    const target = plan.resolveStep(id);
    if (!target.ok) throw new ProjectFormatError(target.diagnostics[0].message);
    const { series, domains, layout, annotations } = target.value;
    const visible = new Set(layout.annotations.map((a) => a.id));
    const notes = annotations.flatMap((a) =>
      a.id && visible.has(a.id) ? [a.type === 'text' ? a.text : a.label] : [],
    );
    const changed = (axis: 'x' | 'y') =>
      domains[axis].some((v, i) => v !== plan.base.domains[axis][i]);
    const text = [
      series.length === plan.base.series.length ? 'All lines' : series.join(', '),
      changed('x')
        ? domains.x
            .map((ms) => new Date(ms).toISOString().replace(/T00:00:00\.000Z$/, ''))
            .join(' to ')
        : '',
      changed('y') ? `Y axis ${domains.y.join(' to ')}` : '',
      ...notes,
    ];
    if (target.value.layout === plan.base.layout) text.push('Full chart');
    descriptions.set(id, text.filter(Boolean).join(' · '));
  }
  return descriptions;
}
