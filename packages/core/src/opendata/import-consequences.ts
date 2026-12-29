/** Compares visible chart settings and saved positions for an OpenData review. */
import { type ChartPart, noteTexts } from '../changed-parts';
import { notePart } from '../changed-parts/names';
import { projectSettings } from '../changed-parts/project-settings';
import { withoutEmpty } from '../changed-parts/settings';
import { sameJson } from '../document';
import type { StudioProject } from '../project';
import { tableOf } from '../spec-kind';
import type { ImportOption } from './import-plan';

type Consequences = Pick<ImportOption, 'keeps' | 'changes' | 'removes'>;
type Settings = Map<string, unknown>;

function noteName(text?: string) {
  return text ? `the note “${text}”` : 'the untitled note';
}

function sizeSettings(project: StudioProject) {
  const notes = noteTexts(project.spec);
  const settings = new Map<string, { name: string; value: unknown }>();
  for (const { target, noteOffsets, legendPosition } of project.socialLayouts ?? []) {
    for (const offset of noteOffsets ?? []) {
      const note = noteName(notes.get(offset.annotationId));
      settings.set(JSON.stringify([target.id, offset.annotationId]), {
        name: `the position of ${note} on “${target.name}”`,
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
    const fields = settings.get(part) ?? new Map();
    fields.set(path, value);
    settings.set(part, fields);
  }
  return settings;
}

function tableSettings(project: StudioProject) {
  const settings = new Map<string, { label?: string; format: unknown }>();
  for (const column of tableOf(project.spec)?.columns ?? []) {
    const { key, label, format, heatmap, bar, sparkline, categoryColors, delta, flag, image } =
      column;
    // Empty objects enable cell features, including heatmaps and category colors.
    const style = { format, heatmap, bar, sparkline, categoryColors, delta, flag, image };
    settings.set(key, {
      label: label === key ? undefined : label,
      format: Object.values(style).some((value) => value !== undefined) ? style : undefined,
    });
  }
  return settings;
}

function tableChanges(diff: Consequences, before: StudioProject, after: StudioProject) {
  const next = tableSettings(after);
  for (const [key, { label, format }] of tableSettings(before)) {
    const column = next.get(key);
    if (label) compare(diff, `the column heading “${label}”`, label, column?.label);
    if (format) compare(diff, `the cell formatting for “${key}”`, format, column?.format);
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
  for (const [id, text] of noteTexts(before.spec)) part(noteName(text), notePart(id));
  part('the value labels', 'labels');
  compareChannels(diff, old, next, 'color');
  part('the highlights', 'highlight');
  compareChannels(diff, old, next, 'axis');
  part('the legend settings', 'legend');
  tableChanges(diff, before, after);
  const sizes = sizeSettings(after);
  for (const [id, { name, value }] of sizeSettings(before))
    compare(diff, name, value, sizes.get(id)?.value);
  return diff;
}
