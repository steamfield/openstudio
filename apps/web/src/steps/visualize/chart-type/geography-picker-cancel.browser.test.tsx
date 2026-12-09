/**
 * Closing the geography picker while the chosen set's boundaries load drops the press: the chart
 * and the undo stack stay as they were, and the set still loads for the next press.
 *
 * The World countries boundaries are held behind a gate, and a loaded set stays loaded for the
 * rest of the file, so this file has one test.
 */
import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { boundaryStatus } from '../../../charts/geography';
import { goToTab, importTable } from '../../../test/data-step';
import { renderStudio } from '../../../test/studio';
import type { Studio } from '../../../test/visualize-step';

const PICKER_NAME = 'Choose a geography for the map';
const COUNTRY_TABLE = ['Country,GDP', 'Japan,4.2', 'Brazil,2.1', 'India,3.7'].join('\n');

afterEach(() => {
  vi.restoreAllMocks();
});

function mapTile(studio: Studio) {
  return studio
    .getByRole('tabpanel')
    .getByRole('grid', { name: 'Tables and maps', exact: true })
    .getByRole('row', { name: 'Choropleth map', exact: true });
}

function picker(studio: Studio) {
  return studio.getByRole('dialog', { name: PICKER_NAME, exact: true });
}

function undoButton(studio: Studio) {
  return studio.getByRole('button', { name: 'Undo', exact: true });
}

function tableHeader(studio: Studio, column: string) {
  return studio
    .getByRole('region', { name: 'Chart preview', exact: true })
    .getByRole('columnheader', { name: new RegExp(`^${column}`) });
}

describe('closing the geography picker while a set loads', () => {
  test('Cancel drops the waiting press and the set stays loaded for the next one', async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.doMock('world-atlas/countries-50m.json', async (importOriginal) => {
      await gate;
      return importOriginal();
    });
    onTestFinished(() => vi.doUnmock('world-atlas/countries-50m.json'));
    const studio = await renderStudio({ hash: '#/data' });
    await importTable(studio, COUNTRY_TABLE);
    await goToTab(studio, 'Chart type');
    await mapTile(studio).click();
    await picker(studio).getByRole('button', { name: 'Use World countries', exact: true }).click();
    const loading = picker(studio).getByRole('button', {
      name: 'Loading World countries',
      exact: true,
    });
    await expect.element(loading).toBeDisabled();

    await picker(studio).getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect.element(picker(studio)).not.toBeInTheDocument();
    release();
    await expect.poll(() => boundaryStatus('world-countries')).toBe('ready');
    await expect.element(tableHeader(studio, 'Country')).toBeVisible();
    await expect.element(mapTile(studio)).toHaveAttribute('aria-selected', 'false');
    await expect.element(undoButton(studio)).toBeDisabled();

    await mapTile(studio).click();
    await picker(studio).getByRole('button', { name: 'Use World countries', exact: true }).click();
    await expect.element(picker(studio)).not.toBeInTheDocument();
    await expect
      .element(
        studio
          .getByRole('region', { name: 'Chart preview', exact: true })
          .getByRole('listitem', { name: 'Japan: 4.20', exact: true }),
      )
      .toBeVisible();
    await expect
      .element(undoButton(studio))
      .toHaveAccessibleDescription('Change chart type to Choropleth map');
    await undoButton(studio).click();
    await expect.element(tableHeader(studio, 'Country')).toBeVisible();
    await expect.element(undoButton(studio)).toBeDisabled();
  });
});
