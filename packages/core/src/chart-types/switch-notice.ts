/** Compare authored edits with the actual destination of a chart type change. */
import type { Annotation, ChartSpec, EncodingChannel } from '@opendata-ai/openchart-core';
import { andList } from '../geography/wording';
import type { StudioProject } from '../project';
import { exactColors } from '../series-style';
import { chartOf, mapOf, type SupportedSpec, tableOf } from '../spec-kind';
import { readAssignment } from './assign';
import { axisTitles, editableScale } from './carry-over';
import { savedChart } from './saved-chart';
import { markOf } from './shape';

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

/** Name highlights that no longer apply to the remaining categories or series. */
export function lostHighlights(before: ChartSpec | null, after: ChartSpec | null, renamed = false) {
  const old = highlights(before);
  if (!old) return;
  const next = highlights(after);
  const kept = new Set(next && (renamed || old.field === next.field) ? next.names : []);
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

function tooltipFields(chart: ChartSpec | null) {
  const tooltip = chart?.encoding.tooltip;
  return (Array.isArray(tooltip) ? tooltip : tooltip ? [tooltip] : []).map(
    (channel) => channel.field,
  );
}

/** Drawing styles the next type has no use for. The rows, notes and titles all stay. */
function lostStyles(before: ChartSpec, after: ChartSpec | null) {
  const style = markOf(before) === 'line' ? 'line' : 'series';
  const lines = Object.keys(before.seriesStyles ?? {}).filter(
    (name) => !Object.hasOwn(after?.seriesStyles ?? {}, name),
  );
  return [
    lines.length
      ? `Removes ${lines.length === 1 ? `the ${style} style` : `${style} styles`} for ${andList(lines.map(short))}.`
      : undefined,
    before.endpointLabels !== undefined && after?.endpointLabels === undefined
      ? 'Removes end labels.'
      : undefined,
  ];
}

function lostDetails(before: ChartSpec, after: ChartSpec | null) {
  const kept = new Set(tooltipFields(after));
  const fields = tooltipFields(before).filter((field) => !kept.has(field));
  const facet = before.encoding.facet?.field;
  return [
    fields.length
      ? `Removes ${fields.length === 1 ? 'the tooltip field' : 'tooltip fields'} ${andList(fields.map(short))}.`
      : undefined,
    facet && facet !== after?.encoding.facet?.field
      ? `Removes small multiples by ${short(facet)}.`
      : undefined,
  ];
}

/** Name the settings lost when columns change. */
export function columnNotice(before: ChartSpec | null, after: ChartSpec | null) {
  return (
    [
      lostNotes(before?.annotations ?? [], after?.annotations ?? []),
      lostHighlights(before, after),
      lostIndividualColors(before, after),
      ...(before ? [...lostStyles(before, after), ...lostDetails(before, after)] : []),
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

/** What a chart type change removes, in sentences. */
export interface SwitchLoss {
  notice: string;
  /**
   * False when only line styles or end labels go. Those return with Undo and say nothing about the
   * data, so the switch reports them afterwards instead of asking first.
   */
  asksFirst: boolean;
}

/** {@link switchLoss} as its sentences alone. */
export function switchNotice(...change: Parameters<typeof switchLoss>): string | undefined {
  return switchLoss(...change)?.notice;
}

/** A table keeps the chart design or bundled geography. A map picker has no destination set yet. */
export function switchLoss(
  project: StudioProject,
  destination: SupportedSpec | null,
  opensMap = false,
  recipe: StudioProject['recipe'] = [],
): SwitchLoss | undefined {
  const asking = (notice: string): SwitchLoss => ({ notice, asksFirst: true });
  if (project.spec === destination) return;
  if (destination && tableOf(destination) && chartOf(project.spec)) return;
  project = savedChart(project) ?? project;
  const before = chartOf(project.spec);
  const after = destination && chartOf(destination);
  const table = destination && tableOf(destination);
  const map = mapOf(project.spec);
  const saved = project.tableSettings;
  const geography = project.geography ?? saved?.geography;
  if (map || saved?.geography) {
    if (map && geography?.source.kind !== 'bundled')
      return asking('Removes the uploaded boundaries and place matches.');
    if (table && map?.encoding.color?.type === 'quantitative' && !editableScale(map))
      return asking('Removes the custom map scale.');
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
      return asking('Removes the map colors and place matches.');
    return;
  }
  const styles = before ? lostStyles(before, after) : [];
  const notices = before
    ? [
        lostNotes(before.annotations ?? [], after?.annotations ?? []),
        lostHighlights(before, after),
        lostIndividualColors(before, after),
        lostSort(before, after),
        ...styles,
        ...lostDetails(before, after),
      ]
    : [];
  const values = readAssignment(project.spec, project.recipe).values;
  if (values && values.length > 1) {
    const next = destination ? readAssignment(destination, recipe) : {};
    const kept = new Set(Object.values(next).flat());
    const removed = values.filter((value) => !kept.has(value));
    if (removed.length) notices.push(`Removes ${andList(removed.map(short))} from Values.`);
  }
  if (!table) {
    const axes = [after?.encoding.x, after?.encoding.y];
    for (const [field, title] of Object.entries(axisTitles(project))) {
      if (
        !axes.some(
          (channel) =>
            channel &&
            (channel.field === field ||
              (field === saved?.stack?.value && saved.stack.columns.includes(channel.field))) &&
            channel.axis &&
            channel.axis.title === title,
        )
      )
        notices.push(`Removes the axis title “${short(title)}”.`);
    }
  }
  const removed = notices.filter((notice) => notice !== undefined);
  if (!removed.length) return;
  return {
    notice: removed.join(' '),
    asksFirst: removed.some((notice) => !styles.includes(notice)),
  };
}
