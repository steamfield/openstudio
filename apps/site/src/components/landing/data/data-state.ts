/**
 * The data demo's state apart from React: which tab shows, the pasted text,
 * the chart type picked from the suggestions, the chart's title and the search
 * query. What the text reads to (columns, suggestions) and the chart it makes
 * are derived from these through core, never stored beside them.
 */
import {
  DATA_EXAMPLE_SEARCHES,
  DATA_PICK,
  DATA_SAMPLE_CSV,
  DATA_TITLE,
  dataCopy,
} from '../../../landing/data';
import { type GalleryTypeId, readPastedTable, type TableReading } from '../../../lib/studio-data';
import { demoContext, runOperation, type StudioProject } from '../../../lib/studio-demo';

export type DataTab = 'paste' | 'search';

export type DataState = {
  tab: DataTab;
  text: string;
  /** The suggestion the reader (or the script) picked; null before a pick. */
  picked: GalleryTypeId | null;
  /** The chart's committed title; empty for the title the pick gives it. */
  title: string;
  /** What the Title field holds until it is committed. */
  draft: string;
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
    picked: null,
    title: '',
    draft: '',
    query: DATA_EXAMPLE_SEARCHES[0] ?? '',
  };
}

/** The demo as the script leaves it, and as the server renders it: the sample pasted, Bar picked and titled. */
export function endData(): DataState {
  return {
    ...startData(),
    text: DATA_SAMPLE_CSV,
    picked: DATA_PICK.type,
    title: DATA_TITLE,
    draft: DATA_TITLE,
  };
}

/** True when `state` shows what the server renders, so the build-time chart is the right still. */
export function isEndData(state: DataState): boolean {
  const end = endData();
  return state.text === end.text && state.picked === end.picked && state.title === end.title;
}

/** The pick while the pasted text still suggests it; otherwise none. */
export function livePick(
  reading: PasteReading,
  picked: GalleryTypeId | null,
): GalleryTypeId | null {
  if (picked === null || reading.kind !== 'read') return null;
  return reading.suggestions.some((entry) => entry.type === picked) ? picked : null;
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
 * operation the editor's suggestions run, then `text.set` for a title. Each
 * pick gets a fresh context, so the same pick on the same text makes the same ids.
 */
export function pickedChart(
  reading: PasteReading,
  picked: GalleryTypeId | null,
  title: string,
): PickedChart | null {
  if (picked === null || reading.kind !== 'read') return null;
  const context = demoContext('data');
  const chart = runOperation(
    reading.project,
    { name: 'chartType.choose', input: { type: picked } },
    context,
  );
  if (!chart.ok) return { ok: false, message: chart.message };
  if (!title) return { ok: true, project: chart.project };
  const titled = runOperation(
    chart.project,
    { name: 'text.set', input: { key: 'title', text: title } },
    context,
  );
  return titled.ok ? { ok: true, project: titled.project } : { ok: false, message: titled.message };
}
