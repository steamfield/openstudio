/**
 * The Latitude and Longitude selects in Refine's Symbols section: each lists the number columns,
 * each choice is one undo step, choosing the other's column swaps them, swapped coordinates are
 * fixed by one button, and a table whose columns are not named for coordinates asks for both
 * before the symbols leave region centers. Starts from the 30-city symbol map
 * (`fixtures/symbol-map-project.ts`).
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { mapOf } from '@openstudio/core/spec-kind';
import { expect, test } from 'vitest';
import { expectUndo, pressChoice } from '../../../../test/refine-controls';
import { renderStudio } from '../../../../test/studio';
import { readDocument, type Studio, sectionHead } from '../../../../test/visualize-step';
import { cityTable, EVERY_ROW, symbolMapFrom } from './fixtures/symbol-map-project';

const inspector = (studio: Studio) => studio.getByRole('tabpanel');
const symbolsHead = (studio: Studio) => sectionHead(studio, /^Symbols/);
const symbolsBody = (studio: Studio) => inspector(studio).getByLabelText(/^Symbols/);
const undo = (studio: Studio) => studio.getByRole('button', { name: 'Undo', exact: true });
const selectNamed = (studio: Studio, label: string) =>
  inspector(studio).getByRole('button', { name: new RegExp(`^(.*\\s)?${label}$`) });

async function open(table: string, ...steps: Parameters<typeof symbolMapFrom>[1][]) {
  const studio = await renderStudio({ project: await symbolMapFrom(table, ...steps) });
  await expect.element(symbolsHead(studio)).toBeVisible();
  return studio;
}

async function expectHead(studio: Studio, text: string) {
  await expect.poll(() => symbolsHead(studio).element().textContent).toBe(text);
}

/** The Symbols section's notices, each as its whole text. */
async function expectNotices(studio: Studio, texts: string[]) {
  await expect
    .poll(() =>
      symbolsBody(studio)
        .getByRole('status')
        .elements()
        .map((notice) => notice.textContent ?? ''),
    )
    .toEqual(texts);
}

async function choose(studio: Studio, label: string, option: string) {
  await selectNamed(studio, label).click();
  const list = studio.getByRole('listbox');
  await list.getByRole('option', { name: option, exact: true }).click();
  await expect.element(list).not.toBeInTheDocument();
}

async function optionsOf(studio: Studio, label: string): Promise<string[]> {
  await selectNamed(studio, label).click();
  const list = studio.getByRole('listbox');
  await expect.element(list).toBeVisible();
  const names = list
    .getByRole('option')
    .elements()
    .map((option) => option.textContent ?? '');
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(list).not.toBeInTheDocument();
  return names;
}

/** The columns the saved map's symbols stand on: [latitude, longitude, feature]. */
async function savedPlace(studio: Studio) {
  const points = (mapOf(await readDocument(studio)) as GeoMapSpec).points;
  return [points?.latitude?.field, points?.longitude?.field, points?.feature?.field];
}

const SWAPPED =
  'Lat and Lon look swapped: 17 of 30 rows have a Lat beyond ±90.Swap them to place the symbols.Swap latitude and longitude';

test('Latitude and Longitude list the number columns, and choosing Visits is one undo step', async () => {
  const studio = await open(cityTable());
  expect(await optionsOf(studio, 'Latitude')).toEqual(['Lat', 'Lon', 'Visits']);
  expect(await optionsOf(studio, 'Longitude')).toEqual(['Lat', 'Lon', 'Visits']);

  await choose(studio, 'Latitude', 'Visits');
  await expectUndo(studio, 'Read latitude from Visits');
  await expect.element(selectNamed(studio, 'Latitude')).toHaveTextContent('Visits');
  expect(await savedPlace(studio)).toEqual(['Visits', 'Lon', undefined]);

  await undo(studio).click();
  await expect.element(selectNamed(studio, 'Latitude')).toHaveTextContent('Lat');
});

test('Choosing the other select’s column swaps the two in one step, and the swapped check shows', async () => {
  const studio = await open(cityTable());
  await choose(studio, 'Longitude', 'Lat');
  await expectUndo(studio, 'Swap latitude and longitude');
  await expect.element(selectNamed(studio, 'Latitude')).toHaveTextContent('Lon');
  await expect.element(selectNamed(studio, 'Longitude')).toHaveTextContent('Lat');
  expect(await savedPlace(studio)).toEqual(['Lon', 'Lat', undefined]);
  await expectNotices(studio, [
    'Lon and Lat look swapped: 17 of 30 rows have a Lon beyond ±90.Swap them to place the symbols.Swap latitude and longitude',
  ]);
  await expectHead(studio, 'SymbolsNot placed');
});

test('Swap latitude and longitude fixes a swapped table in one undo step', async () => {
  const studio = await open(cityTable({ swapped: EVERY_ROW }));
  await expectNotices(studio, [SWAPPED]);
  await expectHead(studio, 'SymbolsNot placed');

  await symbolsBody(studio)
    .getByRole('button', { name: 'Swap latitude and longitude', exact: true })
    .click();
  await expectUndo(studio, 'Swap latitude and longitude');
  await expectNotices(studio, []);
  await expectHead(studio, 'SymbolsBy coordinates');
  expect(await savedPlace(studio)).toEqual(['Lon', 'Lat', undefined]);
});

test('Renaming Lat to Y keeps the swapped check on the renamed column', async () => {
  const studio = await open(cityTable({ swapped: EVERY_ROW }), {
    name: 'data.renameColumn',
    input: { column: 'Lat', name: 'Y' },
  });
  await expect.element(selectNamed(studio, 'Latitude')).toHaveTextContent('Y');
  await expectNotices(studio, [
    'Y and Lon look swapped: 17 of 30 rows have a Y beyond ±90.Swap them to place the symbols.Swap latitude and longitude',
  ]);
});

test('Coordinates on a table of Y and X ask for both columns, then move the symbols in one step', async () => {
  const table = cityTable().replace('Lat,Lon', 'Y,X');
  const studio = await open(table, { name: 'map.setSymbols', input: { place: 'regions' } });
  await expectHead(studio, 'SymbolsAt region centers');

  await pressChoice(studio, 'Place symbols at', 'Coordinates');
  await expect
    .element(
      symbolsBody(studio).getByText(
        'Choose the columns that hold each row’s latitude and longitude.',
      ),
    )
    .toBeVisible();
  await expect.element(selectNamed(studio, 'Latitude')).toHaveTextContent('Choose a column');
  await choose(studio, 'Latitude', 'Y');
  await expectHead(studio, 'SymbolsAt region centers');
  await choose(studio, 'Longitude', 'X');

  await expectUndo(studio, 'Place symbols by coordinates');
  await expectHead(studio, 'SymbolsBy coordinates');
  expect(await savedPlace(studio)).toEqual(['Y', 'X', undefined]);
  await undo(studio).click();
  await expectHead(studio, 'SymbolsAt region centers');
});
