/** Compare authored edits with the actual destination of a chart type change. */
import type { Annotation, ChartSpec, EncodingChannel } from '@opendata-ai/openchart-core';
import { exactColors } from '../series-style';
import { chartOf, type SupportedSpec } from '../spec-kind';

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

/** The edits a switch would discard. A map or a table has no destination chart axes. */
export function switchNotice(
  previous: SupportedSpec,
  destination: SupportedSpec | null,
): string | undefined {
  const before = chartOf(previous);
  if (!before || previous === destination) return;
  const after = destination && chartOf(destination);
  return (
    [
      lostNotes(before.annotations ?? [], after?.annotations ?? []),
      lostHighlights(before, after),
      lostIndividualColors(before, after),
      lostSort(before, after),
    ]
      .filter(Boolean)
      .join(' ') || undefined
  );
}
