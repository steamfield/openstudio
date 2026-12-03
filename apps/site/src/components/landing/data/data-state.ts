/**
 * The data demo's state apart from React: which tab shows, the pasted text,
 * the chart type picked from the suggestions and the search query. What the
 * text reads to (columns, suggestions) and the chart it makes are derived from
 * these through core, never stored beside them.
 */
import { DATA_EXAMPLE_SEARCHES, DATA_PICK, DATA_SAMPLE_CSV, dataCopy } from '../../../landing/data';
import { type GalleryTypeId, readPastedTable, type TableReading } from '../../../lib/studio-data';
import { demoContext, runOperation, type StudioProject } from '../../../lib/studio-demo';

export type DataTab = 'paste' | 'search';

export type DataState = {
  tab: DataTab;
  text: string;
  /** The suggestion the reader (or the script) picked; null before a pick. */
  picked: GalleryTypeId | null;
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
  return { tab: 'paste', text: '', picked: null, query: DATA_EXAMPLE_SEARCHES[0] ?? '' };
}

/** The demo as the script leaves it, and as the server renders it: the sample pasted and Bar picked. */
export function endData(): DataState {
  return { ...startData(), text: DATA_SAMPLE_CSV, picked: DATA_PICK.type };
}

/** True when `state` shows what the server renders, so the build-time chart is the right still. */
export function isEndData(state: DataState): boolean {
  const end = endData();
  return state.text === end.text && state.picked === end.picked;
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

/** Seeded once, so the same pick on the same text makes the same ids every time. */
const context = demoContext('data');

/** The chart `picked` makes of the pasted table: `chartType.choose`, the operation the editor's suggestions run. */
export function pickedChart(
  reading: PasteReading,
  picked: GalleryTypeId | null,
): PickedChart | null {
  if (picked === null || reading.kind !== 'read') return null;
  const result = runOperation(
    reading.project,
    { name: 'chartType.choose', input: { type: picked } },
    context,
  );
  return result.ok ? { ok: true, project: result.project } : { ok: false, message: result.message };
}
