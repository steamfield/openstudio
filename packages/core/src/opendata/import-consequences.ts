/** Compares visible chart settings and saved positions for an OpenData review. */
import { getBreakpoint, type TableSpec } from '@opendata-ai/openchart-core';
import { CHART_PARTS, type ChartPart, noteTexts } from '../changed-parts';
import { notePart } from '../changed-parts/names';
import { projectSettings } from '../changed-parts/project-settings';
import { sameTheme } from '../changed-parts/same-theme';
import { withoutEmpty } from '../changed-parts/settings';
import { sameJson } from '../document';
import type { StudioProject } from '../project';
import { UNPLACED_NOTE } from '../render-report/chart';
import { type RenderReport, renderReport } from '../render-report/report';
import { reportSizes } from '../render-report/sizes';
import { chartOf, tableOf } from '../spec-kind';
import { withStartingLayout } from '../table/starting-layout';
import type { ImportOption } from './import-plan';

type Consequences = Pick<ImportOption, 'keeps' | 'changes' | 'removes'>;
type Settings = Map<string, unknown>;

/** Describes a saved note in a replacement preview. */
export function noteName(text?: string) {
  return text ? `note “${text}”` : 'untitled note';
}

/**
 * Identifies notes the chart cannot place, independently of whether they are still saved.
 * @throws Never.
 */
export function offChartNotes(project: StudioProject, drawing?: RenderReport) {
  const chart = chartOf(project.spec);
  const ids = new Set<string>();
  if (!chart?.annotations?.length) return ids;
  const [size] = reportSizes(project);
  const report = drawing ?? renderReport(project, [size]);
  const notes = chart.overrides?.[getBreakpoint(size.width)]?.annotations ?? chart.annotations;
  for (const { index, reason } of report.sizes[0]?.annotations ?? []) {
    const id = notes[index]?.id;
    if (id && reason?.endsWith(UNPLACED_NOTE)) ids.add(id);
  }
  return ids;
}

function sizeSettings(project: StudioProject) {
  const notes = noteTexts(project.spec);
  const settings = new Map<string, { name: string; value: unknown }>();
  for (const { target, noteOffsets, legendPosition } of project.socialLayouts ?? []) {
    for (const offset of noteOffsets ?? []) {
      const note = noteName(notes.get(offset.annotationId));
      settings.set(JSON.stringify([target.id, offset.annotationId]), {
        name: `the position of the ${note} on “${target.name}”`,
        value: offset,
      });
    }
    if (legendPosition !== undefined)
      settings.set(JSON.stringify([target.id]), {
        name: `the legend position on “${target.name}”`,
        value: legendPosition,
      });
  }
  return settings;
}

function visibleSettings(project: StudioProject) {
  const settings = new Map<ChartPart, Settings>();
  for (const { part, path, value } of projectSettings(project)) {
    if (value === undefined) continue;
    // Gallery charts get this responsive layout automatically on conversion.
    if (path === 'spec.responsive' && sameJson(value, { preserveEnd: true, labelSummary: true }))
      continue;
    if (path === 'spec.watermark' && value === true) continue;
    const fields = settings.get(part) ?? new Map();
    fields.set(path, value);
    settings.set(part, fields);
  }
  return settings;
}

function cellFormat(column: TableSpec['columns'][number]) {
  const {
    key: _key,
    label: _label,
    sortable: _sortable,
    priority: _priority,
    total: _total,
    ...style
  } = column;
  // Empty objects enable cell features, including heatmaps and category colors.
  return Object.values(style).some((value) => value !== undefined) ? style : undefined;
}

function tableChanges(diff: Consequences, before: StudioProject, after: StudioProject) {
  const old = tableOf(before.spec);
  if (!old) return;
  const table = tableOf(after.spec);
  if (old.totalRow) compare(diff, 'the total row', old.totalRow, table?.totalRow || undefined);
  if (old.sort) compare(diff, `the sort by ${old.sort.column}`, old.sort, table?.sort);
  if (old.stickyFirstColumn)
    compare(diff, 'the sticky first column', true, table?.stickyFirstColumn || undefined);
  if (old.search) compare(diff, 'table search', old.search, table?.search || undefined);
  if (old.pagination !== undefined && !sameJson(old.pagination, { pageSize: 10 }))
    compare(diff, 'the rows per page setting', old.pagination, table?.pagination);
  const layout = withStartingLayout(old);
  if (old.mobileLayout && old.mobileLayout !== layout.mobileLayout)
    compare(diff, 'the phone layout', old.mobileLayout, table?.mobileLayout);
  const next = new Map(table?.columns.map((column) => [column.key, column]));
  for (const [index, column] of old.columns.entries()) {
    const { key, priority, sortable, label } = column;
    const kept = next.get(key);
    if (priority !== undefined && priority !== layout.columns[index].priority)
      compare(diff, `the phone priority for “${key}”`, priority, kept?.priority);
    if (sortable === false)
      compare(diff, `the sorting setting for “${key}”`, sortable, kept?.sortable);
    if (label && label !== key)
      compare(
        diff,
        `the column heading “${label}”`,
        label,
        kept?.label === key ? undefined : kept?.label,
      );
    const format = cellFormat(column);
    if (format) compare(diff, `the cell formatting for “${key}”`, format, kept && cellFormat(kept));
  }
}

function compare(diff: Consequences, name: string, before: unknown, after: unknown, added = name) {
  if (before === undefined && after === undefined) return;
  if (sameJson(before, after)) diff.keeps.push(`Keeps ${name}`);
  else if (after === undefined) {
    diff.changes.push(`Removes ${name}`);
    diff.removes = true;
  } else if (before === undefined) {
    diff.changes.push(`Adds ${added}`);
  } else diff.changes.push(`Changes ${name}`);
}

type Parts = ReturnType<typeof visibleSettings>;

function settingsFor(settings: Parts, keys: ChartPart[]) {
  return withoutEmpty(Object.fromEntries(keys.flatMap((key) => [...(settings.get(key) ?? [])])));
}

/** Compare the bound fields as well as the formatting on each channel. */
function channelSettings(settings: Parts, colors: boolean) {
  const paths = colors ? /\.color\./ : /\.encoding\.[xy]2?\./;
  const fields = [...(settings.get('columns') ?? []), ...(settings.get('map') ?? [])];
  const bindings = Object.fromEntries(fields.filter(([path]) => paths.test(path)));
  const format = settingsFor(settings, colors ? ['colors'] : ['axis:x', 'axis:y']);
  return withoutEmpty({ bindings, format });
}

function compareChannels(diff: Consequences, old: Parts, next: Parts, kind: 'color' | 'axis') {
  const colors = kind === 'color';
  const before = channelSettings(old, colors);
  const after = channelSettings(next, colors);
  compare(
    diff,
    colors ? 'the colors' : 'the axes',
    before,
    after,
    colors ? 'series colors' : 'axes',
  );
  if (!before || !after) return;
  const keys: ChartPart[] = colors ? ['colors'] : ['axis:x', 'axis:y'];
  if (settingsFor(old, keys) && !settingsFor(next, keys)) {
    diff.changes.push(`Removes custom ${kind} settings`);
    diff.removes = true;
  }
}

// Source, data and chart type are the import itself. The detailed comparisons name
// individual notes, channels, table settings and saved positions.
const review = {
  source: null,
  data: null,
  type: null,
  title: 'detailed',
  subtitle: 'detailed',
  notes: 'detailed',
  labels: 'detailed',
  colors: 'detailed',
  highlight: 'detailed',
  'axis:x': 'detailed',
  'axis:y': 'detailed',
  legend: 'detailed',
  table: 'detailed',
  social: 'detailed',
  byline: 'the byline',
  alt: 'the alt text',
  columns: 'the column assignments',
  recipe: 'the data steps',
  size: 'the chart size',
  motion: 'the motion settings',
  theme: 'the theme',
  map: 'the map settings',
  sequence: 'the sequence',
  publish: 'the published data settings',
  other: 'other chart settings',
} satisfies Record<(typeof CHART_PARTS)[number], string | null>;

function remainingSettings(settings: Parts, part: ChartPart) {
  const fields = [...(settings.get(part) ?? [])];
  const kept = fields.filter(([path]) => {
    if (part === 'columns')
      return path !== 'spec.encoding.facet' && !/\.encoding\.(?:[xy]2?|color)\./.test(path);
    if (part === 'map') return !/\.color\./.test(path);
    return true;
  });
  return withoutEmpty(Object.fromEntries(kept));
}

/**
 * Lists the settings an import keeps or changes, naming every affected note and size.
 * @throws ProjectFormatError when an annotation list is malformed.
 * @throws TypeError when a setting cannot be serialized.
 */
export function importConsequences(before: StudioProject, after: StudioProject): Consequences {
  const diff: Consequences = { keeps: [], changes: [], removes: false };
  const old = visibleSettings(before);
  const next = visibleSettings(after);
  function part(name: string, ...keys: ChartPart[]) {
    compare(diff, name, settingsFor(old, keys), settingsFor(next, keys));
  }
  part('the title', 'title');
  part('the subtitle', 'subtitle');
  part('the footer', 'notes');
  const unplaced = offChartNotes(after);
  for (const [id, text] of noteTexts(before.spec)) {
    if (unplaced.has(id)) diff.changes.push(`The ${noteName(text)} will be off the chart.`);
    else part(`the ${noteName(text)}`, notePart(id));
  }
  part('the value labels', 'labels');
  compareChannels(diff, old, next, 'color');
  part('the highlights', 'highlight');
  compareChannels(diff, old, next, 'axis');
  part('the legend settings', 'legend');
  tableChanges(diff, before, after);
  compare(
    diff,
    'small multiples',
    old.get('columns')?.get('spec.encoding.facet'),
    next.get('columns')?.get('spec.encoding.facet'),
  );
  for (const key of CHART_PARTS) {
    const name = review[key];
    if (name === null || name === 'detailed') continue;
    if (!name) throw new Error(`Missing import review for ${key}`);
    const previous = remainingSettings(old, key);
    const current = remainingSettings(next, key);
    if (key === 'theme' && !sameTheme(before, after)) {
      diff.changes.push('Changes the theme');
    } else if (key !== 'map' || !sameJson(previous, current)) {
      compare(diff, name, previous, current);
    }
  }
  const sizes = sizeSettings(after);
  for (const [id, { name, value }] of sizeSettings(before))
    compare(diff, name, value, sizes.get(id)?.value);
  return diff;
}
