/** W6's Node-safe script. Labels: steps/data/FilterRows, FilterConditionRow and RecipeList in apps/web. */
import { chapter, click, type DemoChapter, move, settle, type } from '../../../demo/authoring';
import type { DemoMeta } from '../../../demo/registry';
import type { OperationCall } from '../../../lib/studio-demo';

export const SHAPE_ID = 'docs/add-data/shape-your-data';
export const SHAPE_TITLE = 'Shape your data';
/** A small example table, with two observations per month. */
export const SAMPLE =
  'Date\tTrips\n2024-01-01\t20\n2024-01-15\t40\n2024-02-01\t60\n2024-02-15\t80\n2024-03-01\t100\n2024-03-15\t120';
export const STEP_LABEL = 'Filtered: Trips ≥ 60';
export const FILTER: OperationCall = {
  name: 'recipe.setFilter',
  input: { match: 'all', conditions: [{ column: 'Trips', op: 'gte', value: '60' }] },
};
export const REMOVE: OperationCall = { name: 'recipe.removeStep', input: { id: `${SHAPE_ID}-1` } };
export const END_CALLS = [FILTER, REMOVE];
export const END_UI = { step: 'data', column: 'Trips', op: 'gte', value: '60' };
const button = (name: string) => ({ role: 'button', name });
const DIALOG = { step: 'data', dialog: 'open' };
export const SHAPE_SCRIPT: readonly DemoChapter[] = [
  chapter('In Data, press Filter rows.', [click(button('Filter rows'))], {
    calls: [],
    ui: { step: 'data' },
  }),
  chapter(
    'Choose Trips in Column.',
    [click(button('Choose a column Column')), click({ role: 'option', name: 'Trips' })],
    { calls: [], ui: DIALOG },
  ),
  chapter(
    'Choose is at least in Comparison.',
    [click(button('is Comparison')), click({ role: 'option', name: 'is at least' })],
    { calls: [], ui: { ...DIALOG, column: 'Trips' } },
  ),
  chapter(
    'Type 60 in Value to keep rows with at least 60 trips.',
    [click({ role: 'textbox', name: 'Value' }), type({ role: 'textbox', name: 'Value' }, '60')],
    { calls: [], ui: { ...DIALOG, column: 'Trips', op: 'gte' } },
  ),
  chapter(
    'Press Apply filter. Your source rows stay unchanged; the recipe records the filter.',
    [click(button('Apply filter')), settle()],
    { calls: [], ui: { ...DIALOG, column: 'Trips', op: 'gte', value: '60' } },
  ),
  // Sections start expanded in the editor. Point at Recipe rather than closing it.
  chapter(
    'Find the filter in Recipe and press Remove to bring every row back.',
    [move({ role: 'button', name: /^Recipe/ }), click(button(`Remove “${STEP_LABEL}”`)), settle()],
    { calls: [FILTER], ui: END_UI },
  ),
];
export const meta: DemoMeta = {
  title: SHAPE_TITLE,
  chapters: SHAPE_SCRIPT.map(({ caption, checkpoint }) => ({ caption, checkpoint })),
};
