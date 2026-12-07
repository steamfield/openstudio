/** W4 metadata. Labels: library/FindDataScreen, opendata/DatasetDetail,
 * assistant/Composer and assistant/DataPlanCard in apps/web/src.
 */
import { chapter, click, type DemoChapter, settle, type } from '../../../demo/authoring';
import type { DemoMeta } from '../../../demo/registry';
import type { OperationCall } from '../../../lib/studio-demo';
import { DATASET, QUERY, REQUEST } from './fixture';
import recording from './opendata-response.json' with { type: 'json' };

export const FIND_PUBLIC_DATA_ID = 'docs/add-data/find-public-data';
export const FIND_PUBLIC_DATA_TITLE = 'Find public data';
/** The input snapshot was made through openDataImportCall/importedResult at recording time.
 * Keep metadata Node-safe; playback still applies data.importOpenData through core. */
export const IMPORT: OperationCall = { ...recording.importCall, name: 'data.importOpenData' };
export const FIND_PUBLIC_DATA_END_CALLS = [IMPORT];
export const FIND_PUBLIC_DATA_END_UI = {
  screen: 'assistant',
  query: QUERY,
  request: '',
  transcript: 'shown',
};
const searched = { screen: 'results', query: QUERY };
export const FIND_PUBLIC_DATA_SCRIPT: readonly DemoChapter[] = [
  chapter(
    'On New chart, type what you need into Search public data.',
    [type({ role: 'textbox', name: 'Search public data' }, QUERY)],
    { calls: [], ui: { screen: 'search' } },
  ),
  chapter(
    'Press Search. In the editor, only your search text goes to OpenData.',
    [click({ role: 'button', name: 'Search' })],
    { calls: [], ui: { screen: 'search', query: QUERY } },
  ),
  chapter(
    'Pick Global Electricity Generation. Read the bar to check the years it covers.',
    [click({ role: 'option', name: DATASET.name })],
    { calls: [], ui: searched },
  ),
  chapter(
    'Read the columns and limitations, then press Use this dataset.',
    [click({ role: 'button', name: 'Use this dataset' })],
    { calls: [], ui: { ...searched, screen: 'detail' } },
  ),
  chapter(
    'Describe the table you need in Request, then press Send to ask the assistant for a data plan.',
    [
      type({ role: 'textbox', name: 'Request' }, REQUEST),
      click({ role: 'button', name: 'Send' }),
      settle(),
    ],
    { calls: [], ui: { screen: 'assistant', query: QUERY, request: QUERY } },
  ),
  chapter(
    'Review the plan, then press Use this data to bring its rows into your chart.',
    [click({ role: 'button', name: 'Use this data' }), settle()],
    { calls: [], ui: { screen: 'assistant', query: QUERY, transcript: 'shown' } },
  ),
];
export const meta: DemoMeta = {
  title: FIND_PUBLIC_DATA_TITLE,
  chapters: FIND_PUBLIC_DATA_SCRIPT.map(({ caption, checkpoint }) => ({ caption, checkpoint })),
};
