/**
 * The data demo's state apart from React: which tab shows, the pasted text,
 * the chart type picked from the suggestions, the chart's text and the search
 * query. The last readable field names survive an empty or refused paste;
 * the current column profile, suggestions and chart are derived through core.
 */
import { DemoScriptError } from '../../../demo';
import {
  DATA_EDITED_CSV,
  DATA_EXAMPLE_SEARCHES,
  DATA_PICK,
  DATA_SOURCE,
  DATA_SUBTITLE,
  DATA_TITLE,
  dataCopy,
} from '../../../landing/data';
import { type GalleryTypeId, readPastedTable, type TableReading } from '../../../lib/studio-data';
import { demoContext, runOperation, type StudioProject } from '../../../lib/studio-demo';

export type DataTab = 'paste' | 'search';

/** Fields share the editor's text.set keys, for both scripted and reader input. */
export const TEXT_FIELDS = [
  { key: 'title', label: dataCopy.titleLabel },
  { key: 'subtitle', label: dataCopy.subtitleLabel },
  { key: 'source', label: dataCopy.sourceLabel },
] as const;
export type TextKey = (typeof TEXT_FIELDS)[number]['key'];
export type ChartText = Record<TextKey, string>;

export type DataState = {
  tab: DataTab;
  text: string;
  /** Field names from the last readable paste, kept through empty or refused input. */
  lastFields: readonly string[];
  /** The suggestion the reader (or the script) picked; null before a pick. */
  picked: GalleryTypeId | null;
  /** The chart's title; empty for the title the pick gives it. */
  title: string;
  subtitle: string;
  source: string;
  query: string;
};

/** How the pasted text reads: nothing yet, core's reading, or why it can't be read. */
export type PasteReading =
  | { kind: 'empty' }
  | ({ kind: 'read' } & Omit<Extract<TableReading, { ok: true }>, 'ok'>)
  | { kind: 'refused'; message: string };

/** The chart the pick makes, or the operation's refusal. */
export type PickedChart = { ok: true; project: StudioProject } | { ok: false; message: string };

/** The demo as the script starts it: an empty paste box and nothing picked. */
export function startData(): DataState {
  return {
    tab: 'paste',
    text: '',
    lastFields: [],
    picked: null,
    title: '',
    subtitle: '',
    source: '',
    query: DATA_EXAMPLE_SEARCHES[0] ?? '',
  };
}

/** The demo as the script leaves it, and as the server renders it: the edited sample, Donut and all three text fields. */
export function endData(): DataState {
  return {
    ...startData(),
    text: DATA_EDITED_CSV,
    lastFields: fieldsOf(readPaste(DATA_EDITED_CSV)) ?? [],
    picked: DATA_PICK.type,
    title: DATA_TITLE,
    subtitle: DATA_SUBTITLE,
    source: DATA_SOURCE,
  };
}

/** True when `state` shows what the server renders, so the build-time chart is the right still. */
export function isEndData(state: DataState): boolean {
  const end = endData();
  return (
    state.text === end.text &&
    state.picked === end.picked &&
    TEXT_FIELDS.every(({ key }) => state[key] === end[key])
  );
}

/** The pick while the pasted text still suggests it; otherwise none. */
export function livePick(
  reading: PasteReading,
  picked: GalleryTypeId | null,
): GalleryTypeId | null {
  if (picked === null || reading.kind !== 'read') return null;
  return reading.suggestions.some((entry) => entry.type === picked) ? picked : null;
}

/** The column names a readable paste has, or null when it has none to read. */
function fieldsOf(reading: PasteReading): string[] | null {
  return reading.kind === 'read' ? reading.columns.map(({ field }) => field) : null;
}

/**
 * Reads the pasted text through core. An error core doesn't name as a refusal
 * is logged and shown as a fixed sentence, so a reader's odd paste never
 * breaks the page.
 */
export function readPaste(text: string): PasteReading {
  if (!text.trim()) return { kind: 'empty' };
  try {
    const reading = readPastedTable(text);
    if (!reading.ok) return { kind: 'refused', message: reading.message };
    const { project, columns, suggestions } = reading;
    return { kind: 'read', project, columns, suggestions };
  } catch (cause) {
    console.error('The data demo could not read the pasted table.', cause);
    return { kind: 'refused', message: dataCopy.readFailed };
  }
}

/**
 * The chart `picked` makes of the pasted table: `chartType.choose`, the
 * operation the editor's suggestions run, then `text.set` for each chrome field. Each
 * pick gets a fresh context, so the same pick on the same text makes the same ids.
 */
export function pickedChart(
  reading: PasteReading,
  picked: GalleryTypeId | null,
  text: ChartText,
): PickedChart | null {
  if (picked === null || reading.kind !== 'read') return null;
  const context = demoContext('data');
  const chart = runOperation(
    reading.project,
    { name: 'chartType.choose', input: { type: picked } },
    context,
  );
  if (!chart.ok) return { ok: false, message: chart.message };
  let project = chart.project;
  for (const { key } of TEXT_FIELDS) {
    if (!text[key]) continue;
    const result = runOperation(
      project,
      { name: 'text.set', input: { key, text: text[key] } },
      context,
    );
    if (!result.ok) return { ok: false, message: result.message };
    project = result.project;
  }
  return { ok: true, project };
}

/** The authored end project, shared by the project hook and server stills. */
export function endDataProject(): StudioProject {
  const end = endData();
  const chart = pickedChart(readPaste(end.text), end.picked, end);
  if (!chart?.ok)
    throw new DemoScriptError(
      `The data demo cannot draw its end state: ${chart?.message ?? 'nothing was picked.'} Update DATA_EDITS or DATA_PICK in src/landing/data.ts to match core.`,
    );
  return chart.project;
}

/** Chrome text as core stores it, including structured text values. */
export function fieldText(project: StudioProject, key: string): string | undefined {
  const field = TEXT_FIELDS.find((field) => field.key === key);
  if (!field) return undefined;
  const value = project.spec.chrome?.[field.key];
  return typeof value === 'string' ? value : (value?.text ?? '');
}
