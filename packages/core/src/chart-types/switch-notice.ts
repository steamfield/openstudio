/** Compare authored edits with the actual destination of a chart type change. */
import type { Annotation, ChartSpec, EncodingChannel } from '@opendata-ai/openchart-core';
import type { StudioProject } from '../project';
import { exactColors } from '../series-style';
import { chartOf, mapOf, type SupportedSpec, tableOf } from '../spec-kind';
import { axisTitles, editableScale } from './carry-over';

function short(value: string) {
  const text = value.replace(/\s+/g, ' ').trim();
  return text.length > 72 ? `${text.slice(0, 72)}…` : text;
}

function lostNotes(notes: Annotation[], kept: Annotation[]) {
  const ids = new Set(kept.map((note) => note.id).filter(Boolean));
  const removed = notes.filter((note) => (note.id ? !ids.has(note.id) : !kept.includes(note)));
  if (!removed.length) return;
  const first = removed[0];
  const title = first.type === 'text' ? first.text : first.label;
  const extra = removed.length > 1 ? ` and ${removed.length - 1} more` : '';
  return title
    ? `Removes the note “${short(title)}”${extra}.`
    : `Removes ${removed.length} ${removed.length === 1 ? 'note' : 'notes'}.`;
}

function highlights(chart: ChartSpec | null) {
  const color = chart?.encoding.color;
  if (!color || !('field' in color) || !color.highlight) return;
  return {
    field: color.field,
    names: typeof color.highlight === 'string' ? [color.highlight] : color.highlight,
  };
}

function lostHighlights(before: ChartSpec, after: ChartSpec | null) {
  const old = highlights(before);
  if (!old) return;
  const next = highlights(after);
  const kept = new Set(old.field === next?.field ? next.names : []);
  const missing = old.names.filter((name) => !kept.has(name));
  if (!missing.length) return;
  const extra = missing.length > 1 ? ` and ${missing.length - 1} more` : '';
  return `Removes the highlight on ${short(missing[0]) || 'the blank category'}${extra}.`;
}

/** Names saved colors lost when switching chart types or reassigning columns. */
export function lostIndividualColors(before: ChartSpec | null, after: ChartSpec | null) {
  if (!before) return;
  const names = (chart: ChartSpec) =>
    exactColors(chart)?.map(({ test }) => String(test.equal ?? '')) ?? [];
  const kept = new Set(after ? names(after) : []);
  const missing = names(before).filter((name) => !kept.has(name));
  if (!missing.length) return;
  const extra = missing.length > 1 ? ` and ${missing.length - 1} more` : '';
  return `Removes the individual color on ${short(missing[0]) || 'the blank category'}${extra}.`;
}

/** Name the annotations and individual colors lost when columns change. */
export function columnNotice(before: ChartSpec | null, after: ChartSpec | null) {
  return (
    [
      lostNotes(before?.annotations ?? [], after?.annotations ?? []),
      lostIndividualColors(before, after),
    ]
      .filter(Boolean)
      .join(' ') || undefined
  );
}

/** Axis references must still resolve to the same measure after an orientation change. */
function sortTarget(chart: ChartSpec, channel: EncodingChannel) {
  const sort = channel.sort;
  if (sort === 'x' || sort === '-x') return chart.encoding.x?.field;
  if (sort === 'y' || sort === '-y') return chart.encoding.y?.field;
  return sort;
}

function lostSort(before: ChartSpec, after: ChartSpec | null) {
  const channels = [before.encoding.x, before.encoding.y];
  const next = [after?.encoding.x, after?.encoding.y];
  const lost = channels.find((channel) => {
    if (!channel?.sort || channel.type === 'quantitative') return false;
    const match = next.find((other) => other?.field === channel.field);
    return !match || !after || sortTarget(before, channel) !== sortTarget(after, match);
  });
  if (lost) return `Resets the ${short(lost.field)} sort.`;
}

/** A table keeps the titles and bundled geography. A map picker has no destination set yet. */
export function switchNotice(
  project: StudioProject,
  destination: SupportedSpec | null,
  opensMap = false,
): string | undefined {
  if (project.spec === destination) return;
  const before = chartOf(project.spec);
  const after = destination && chartOf(destination);
  const table = destination && tableOf(destination);
  const map = mapOf(project.spec);
  const saved = project.tableSettings;
  const geography = project.geography ?? saved?.geography;
  if (map || saved?.geography) {
    if (map && geography?.source.kind !== 'bundled')
      return 'Removes the uploaded boundaries and place matches.';
    if (table && map?.encoding.color?.type === 'quantitative' && !editableScale(map))
      return 'Removes the custom map scale.';
    if (table || opensMap || (destination && mapOf(destination))) return;
    const scale = map?.encoding.color?.scale;
    const match = geography?.match;
    if (
      scale?.scheme ||
      scale?.range ||
      scale?.domainMid !== undefined ||
      saved?.color?.scheme ||
      saved?.color?.scale?.mode === 'stepped' ||
      match?.assign ||
      match?.ignore
    )
      return 'Removes the map colors and place matches.';
    return;
  }
  const notices = before
    ? [
        lostNotes(before.annotations ?? [], after?.annotations ?? []),
        lostHighlights(before, after),
        lostIndividualColors(before, after),
        lostSort(before, after),
      ]
    : [];
  if (!table) {
    const axes = [after?.encoding.x, after?.encoding.y];
    for (const [field, title] of Object.entries(axisTitles(project))) {
      if (
        !axes.some(
          (channel) => channel?.field === field && channel.axis && channel.axis.title === title,
        )
      )
        notices.push(`Removes the axis title “${short(title)}”.`);
    }
  }
  return notices.filter(Boolean).join(' ') || undefined;
}
