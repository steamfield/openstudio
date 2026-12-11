/**
 * A set that will not load shows its notice and Try again in the geography picker. Retrying keeps
 * the notice while the load still fails, and Cancel leaves the chart and undo history unchanged.
 *
 * The World countries atlas module stays failed for the whole file, isolating these cases from
 * successful boundary loads.
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { goToTab, importTable } from '../../../test/data-step';
import { renderStudio } from '../../../test/studio';
import type { Studio } from '../../../test/visualize-step';

const PICKER_NAME = 'Choose a geography for the map';
const LOAD_FAILED =
  'The World countries boundaries could not be loaded. Check the connection and try again.';
const COUNTRY_TABLE = [
  'Country,GDP',
  'Japan,4.2',
  'Brazil,2.1',
  'India,3.7',
  'Germany,4.5',
  'Canada,2.2',
].join('\n');
vi.doMock('world-atlas/countries-50m.json', () => {
  throw new Error('Failed to fetch dynamically imported module.');
});
afterEach(() => vi.restoreAllMocks());
function mapTile(studio: Studio) {
  return studio
    .getByRole('tabpanel')
    .getByRole('grid', { name: 'Tables and maps', exact: true })
    .getByRole('row', { name: 'Choropleth map', exact: true });
}

function picker(studio: Studio) {
  return studio.getByRole('dialog', { name: PICKER_NAME, exact: true });
}

function useButton(studio: Studio, name: string) {
  return picker(studio).getByRole('button', { name: `Use ${name}`, exact: true });
}

function undoButton(studio: Studio) {
  return studio.getByRole('button', { name: 'Undo', exact: true });
}

function tableHeader(studio: Studio, column: string) {
  return studio
    .getByRole('region', { name: 'Chart preview', exact: true })
    .getByRole('columnheader', { name: new RegExp(`^${column}`) });
}

async function openPickerFor(studio: Studio, csv: string) {
  await importTable(studio, csv);
  await goToTab(studio, 'Chart type');
  await mapTile(studio).click();
  await expect.element(picker(studio)).toBeVisible();
}

describe('a set that fails to load', () => {
  test('shows the notice with Try again in the picker, and Cancel leaves the chart as it was', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openPickerFor(studio, COUNTRY_TABLE);
    await picker(studio).getByRole('button', { name: 'Use World countries', exact: true }).click();
    const notice = picker(studio).getByRole('alert');
    await expect
      .element(
        notice.getByText(
          'The World countries boundaries could not be loaded. Check the connection and try again.',
          { exact: true },
        ),
      )
      .toBeVisible();
    await expect
      .element(notice.getByText('The chart has not changed.', { exact: true }))
      .toBeVisible();
    await expect
      .element(notice.getByRole('button', { name: 'Try again', exact: true }))
      .toBeVisible();
    await expect.element(undoButton(studio)).toBeDisabled();

    await picker(studio).getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect.element(picker(studio)).not.toBeInTheDocument();
    await expect.element(tableHeader(studio, 'Country')).toBeVisible();
    await expect.element(undoButton(studio)).toBeDisabled();
  });

  test('Try again loads the set again and keeps the notice while it still fails', async () => {
    const warnings = vi.spyOn(console, 'warn');
    const loadWarnings = () =>
      warnings.mock.calls.filter(([message]) =>
        String(message).startsWith('Could not load the World countries boundaries'),
      ).length;
    const studio = await renderStudio({ hash: '#/data' });
    await openPickerFor(studio, ['Country,GDP', 'Japan,4.2', 'Brazil,2.1', 'India,3.7'].join('\n'));
    await useButton(studio, 'World countries').click();
    const notice = picker(studio).getByRole('alert');
    await expect.element(notice.getByText(LOAD_FAILED, { exact: true })).toBeVisible();
    expect(loadWarnings()).toBe(1);

    await notice.getByRole('button', { name: 'Try again', exact: true }).click();
    await expect.poll(loadWarnings).toBe(2);
    await expect
      .element(picker(studio).getByRole('alert').getByText(LOAD_FAILED, { exact: true }))
      .toBeVisible();
    await expect.element(useButton(studio, 'World countries')).toBeEnabled();
    await expect.element(undoButton(studio)).toBeDisabled();
  });
});
