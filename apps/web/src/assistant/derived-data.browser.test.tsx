/** The assistant thins an imported monthly series and removal restores its chart. */
import { runTransforms } from '@opendata-ai/openchart-engine';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';
import {
  connectEndpoint,
  recordedReply,
  WARM_ASSISTANT_TIMEOUT,
  warmAssistantPanel,
} from '../test/assistant';
import { downloadProject, openImport } from '../test/data-step';
import { drag, fileTransfer } from '../test/drag';
import { recipeStep, removeStep } from '../test/recipe-controls';
import { renderStudio } from '../test/studio';
import { forgetKey } from './keys/vault';

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);
afterEach(async () => {
  await forgetKey('custom');
  vi.restoreAllMocks();
});

const LABEL = 'Derived: thinned to 250 points';
const csv = [
  'Date,Revenue',
  ...Array.from({ length: 945 }, (_, index) => {
    const date = new Date(Date.UTC(1940 + Math.floor(index / 12), index % 12, 1))
      .toISOString()
      .slice(0, 10);
    return `${date},${20 + (index % 17)}`;
  }),
].join('\n');

/** Supplies the model's derive call while leaving other network requests intact. */
function stubModel(): void {
  const responses = recordedReply({
    name: 'recipe.derive',
    input: { transform: { downsample: { points: 250, x: 'Date', y: 'Revenue' } } },
  });
  const original = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    if (!request.url.startsWith('http://localhost:11434/')) return original(input, init);
    if (request.method === 'GET') return Response.json({ data: [{ id: 'test-model' }] });
    const next = responses.shift();
    if (!next) throw new Error('Missing recorded response.');
    return next();
  });
}

test('the assistant thins an imported series and removing the step restores its rows', async () => {
  stubModel();
  const studio = await renderStudio();
  const dialog = await openImport(studio);
  await drag(
    dialog.getByRole('button', { name: 'Choose a local file', exact: true }),
    'drop',
    fileTransfer(new File([csv], 'monthly.csv', { type: 'text/csv' })),
  );
  await dialog.getByRole('button', { name: 'Preview your data' }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  const imported = await downloadProject(studio);
  const sourceDates = csv
    .split('\n')
    .slice(1)
    .map((row) => row.split(',')[0]);
  expect(imported.spec.data.map((row: { Date: string }) => row.Date)).toEqual(sourceDates);
  const thinnedDates = runTransforms(imported.source, [
    { downsample: { points: 250, x: 'Date', y: 'Revenue' } },
  ]).map((row) => row.Date);
  await connectEndpoint(studio);
  await studio
    .getByRole('textbox', { name: 'Request', exact: true })
    .fill('Reduce the data resolution. We only need about 250 points');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.getByRole('log', { name: 'Conversation', exact: true }))
    .toHaveAttribute('aria-busy', 'false');
  expect(
    (await downloadProject(studio)).spec.data.map((row: { Date: string }) => row.Date),
  ).toEqual(thinnedDates);
  await expect.element(recipeStep(studio, LABEL)).toBeVisible();
  await expect
    .element(studio.getByText('945 source rows, 250 prepared rows', { exact: true }))
    .toBeVisible();
  await removeStep(studio, LABEL);
  await expect
    .element(studio.getByText('945 source rows, 945 prepared rows', { exact: true }))
    .toBeVisible();
  expect(
    (await downloadProject(studio)).spec.data.map((row: { Date: string }) => row.Date),
  ).toEqual(sourceDates);
}, 60_000);
