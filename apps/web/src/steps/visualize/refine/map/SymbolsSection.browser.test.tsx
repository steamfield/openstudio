/**
 * Refine's Symbols section for a symbol map, one test per control group of the `MapSymbols`
 * board. Every case starts from 30 US cities pasted as text and chosen as a symbol map on the US
 * states (`fixtures/symbol-map-project.ts`), which lands placed by Lat and Lon and sized by
 * Visits. Each control's result is read back from the saved spec through View JSON.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { mapOf } from '@openstudio/core/spec-kind';
import { expect, test } from 'vitest';
import { expectUndo, pressChoice, typeNumber } from '../../../../test/refine-controls';
import { renderStudio } from '../../../../test/studio';
import { readDocument, type Studio, sectionHead } from '../../../../test/visualize-step';
import { cityTable, symbolMapFrom, symbolMapProject } from './fixtures/symbol-map-project';

/** The editor opened on Refine over the cities symbol map after `steps`, with Symbols in view. */
async function openSymbols(...steps: Parameters<typeof symbolMapProject>) {
  const studio = await renderStudio({ project: await symbolMapProject(...steps) });
  await expect.element(symbolsHead(studio)).toBeVisible();
  return studio;
}

const inspector = (studio: Studio) => studio.getByRole('tabpanel');
const symbolsHead = (studio: Studio) => sectionHead(studio, /^Symbols/);
/** The Symbols section's body, which its head labels. */
const symbolsBody = (studio: Studio) => inspector(studio).getByLabelText(/^Symbols/);
/** Waits until the Symbols head reads exactly `text`, its title and summary run together. */
async function expectHead(studio: Studio, text: string) {
  await expect.poll(() => symbolsHead(studio).element().textContent).toBe(text);
}
const undo = (studio: Studio) => studio.getByRole('button', { name: 'Undo', exact: true });
const redo = (studio: Studio) => studio.getByRole('button', { name: 'Redo', exact: true });

/** The Refine select labelled `label`, whose button name ends with it. */
const selectNamed = (studio: Studio, label: string) =>
  inspector(studio).getByRole('button', { name: new RegExp(`^(.*\\s)?${label}$`) });

/** Opens the select labelled `label` and picks `option`, waiting for the list to close. */
async function choose(studio: Studio, label: string, option: string) {
  await selectNamed(studio, label).click();
  const list = studio.getByRole('listbox');
  await list.getByRole('option', { name: option, exact: true }).click();
  await expect.element(list).not.toBeInTheDocument();
}

/** The options the select labelled `label` lists, in order, closing it again. */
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

/** The saved map's points layer. */
async function savedPoints(studio: Studio) {
  const map = mapOf(await readDocument(studio)) as GeoMapSpec;
  return map.points;
}

const PROPORTIONAL = 'With the smallest at 0, twice the value draws twice the area.';
const FLOORED =
  'A smallest radius above 0 keeps small values visible, and areas are no longer proportional.';
/** The largest Visits among the 30 cities (New York's), which the size domain runs to. */
const VISITS_LARGEST = 48000;

const field = (studio: Studio, name: string) =>
  inspector(studio).getByRole('textbox', { name, exact: true });

async function expectValue(studio: Studio, name: string, value: string) {
  await expect.poll(() => (field(studio, name).element() as HTMLInputElement).value).toBe(value);
}

test('A coordinates map reads By coordinates, names its Lat and Lon columns, and is sized by Visits', async () => {
  const studio = await openSymbols();
  await expectHead(studio, 'SymbolsBy coordinates');
  await expect
    .element(
      studio
        .getByRole('radiogroup', { name: 'Place symbols at', exact: true })
        .getByRole('radio', { name: 'Coordinates', exact: true }),
    )
    .toBeChecked();
  await expect.element(selectNamed(studio, 'Latitude')).toHaveTextContent('Lat');
  await expect.element(selectNamed(studio, 'Longitude')).toHaveTextContent('Lon');
  await expect.element(selectNamed(studio, 'Size by')).toHaveTextContent('Visits');
  await expectValue(studio, 'Smallest', '0');
  await expectValue(studio, 'Largest', '20');
  await expect.element(symbolsBody(studio).getByText(PROPORTIONAL, { exact: true })).toBeVisible();
  await expect.element(selectNamed(studio, 'Shape')).toHaveTextContent('Circle');
  await expectValue(studio, 'Opacity', '85');
});

test('Region centers places symbols on regions, hides the coordinate columns, and Undo puts them back', async () => {
  const studio = await openSymbols();
  await pressChoice(studio, 'Place symbols at', 'Region centers');

  await expectUndo(studio, 'Place symbols on regions');
  await expectHead(studio, 'SymbolsAt region centers');
  await expect
    .element(symbolsBody(studio).getByText('Latitude', { exact: true }))
    .not.toBeInTheDocument();
  const points = await savedPoints(studio);
  expect([points?.feature, points?.latitude, points?.longitude]).toEqual([
    { field: 'Region id', type: 'nominal' },
    undefined,
    undefined,
  ]);

  await undo(studio).click();
  await expect.element(selectNamed(studio, 'Latitude')).toHaveTextContent('Lat');
  await expect
    .element(
      studio
        .getByRole('radiogroup', { name: 'Place symbols at', exact: true })
        .getByRole('radio', { name: 'Coordinates', exact: true }),
    )
    .toBeChecked();
  await pressChoice(studio, 'Place symbols at', 'Region centers');
  await pressChoice(studio, 'Place symbols at', 'Coordinates');
  await expectUndo(studio, 'Place symbols by coordinates');
});

test('Size by lists One size and the number columns; One size hides the radius and Undo brings it back', async () => {
  const studio = await openSymbols();
  expect(await optionsOf(studio, 'Size by')).toEqual(['One size', 'Visits']);
  await choose(studio, 'Size by', 'One size');

  await expectUndo(studio, 'Give symbols one size');
  await expect.element(field(studio, 'Smallest')).not.toBeInTheDocument();
  expect((await savedPoints(studio))?.size).toBeUndefined();

  await undo(studio).click();
  await expect.element(selectNamed(studio, 'Size by')).toHaveTextContent('Visits');
  await expectValue(studio, 'Largest', '20');
  await choose(studio, 'Size by', 'One size');
  await choose(studio, 'Size by', 'Visits');
  await expectUndo(studio, 'Size symbols by Visits');
});

test('The radius commits on Enter and blur, and a reversed range shows core’s refusal until fixed', async () => {
  const studio = await openSymbols();
  const caption = (text: string) => symbolsBody(studio).getByText(text, { exact: true });
  await expect.element(caption(PROPORTIONAL)).toBeVisible();
  await typeNumber(studio, 'Smallest', '4');
  await expectUndo(studio, 'Set symbol radius to 4 to 20 px');
  await expect.element(caption(FLOORED)).toBeVisible();
  await expect.element(caption(PROPORTIONAL)).not.toBeInTheDocument();
  await field(studio, 'Largest').fill('24');
  await field(studio, 'Smallest').click();
  await expectUndo(studio, 'Set symbol radius to 4 to 24 px');
  expect((await savedPoints(studio))?.size?.scale?.range).toEqual([4, 24]);

  await typeNumber(studio, 'Smallest', '30');
  const refusal = inspector(studio).getByText(
    'The smallest radius must be below the largest. Both are 0 to 60 px.',
    { exact: true },
  );
  await expect.element(refusal).toBeVisible();
  await expectValue(studio, 'Smallest', '30');
  await expectUndo(studio, 'Set symbol radius to 4 to 24 px');

  await typeNumber(studio, 'Largest', '40');
  await expectUndo(studio, 'Set symbol radius to 30 to 40 px');
  await expect.element(refusal).not.toBeInTheDocument();
});

test('A radius typed as text reverts, and one past 60 is brought to 60', async () => {
  const studio = await openSymbols();
  await typeNumber(studio, 'Largest', 'big');
  await expectValue(studio, 'Largest', '20');
  await expect.element(undo(studio)).toBeDisabled();
  await typeNumber(studio, 'Largest', '90');
  await expectUndo(studio, 'Set symbol radius to 0 to 60 px');
});

test('Color by a number column offers its palette; a category column says why it has none', async () => {
  const studio = await openSymbols();
  await expect
    .element(inspector(studio).getByText('Every symbol takes the theme’s first color.'))
    .toBeVisible();
  await pressChoice(studio, 'Color', 'By column');
  await expect.element(undo(studio)).toBeDisabled();
  expect(await optionsOf(studio, 'Color by')).toEqual(['City', 'State', 'Region', 'Visits']);
  await choose(studio, 'Color by', 'Region');

  await expectUndo(studio, 'Color symbols by Region');
  await expect
    .element(
      inspector(studio).getByText(
        'Region is a column of categories, and a palette colors numbers. Its values take the theme’s category colors.',
      ),
    )
    .toBeVisible();
  await expect.element(selectNamed(studio, 'Palette')).not.toBeInTheDocument();

  await choose(studio, 'Color by', 'Visits');
  await expectUndo(studio, 'Color symbols by Visits');
  await choose(studio, 'Palette', 'Greens');
  expect((await savedPoints(studio))?.color).toEqual({
    field: 'Visits',
    type: 'quantitative',
    scale: { scheme: 'green' },
  });

  await pressChoice(studio, 'Color', 'One color');
  await expectUndo(studio, 'Give symbols one color');
  await expect.element(selectNamed(studio, 'Color by')).not.toBeInTheDocument();
  expect((await savedPoints(studio))?.color).toBeUndefined();
});

test('Shape lists the five shapes and opacity takes 5 to 100 percent, each with its label', async () => {
  const studio = await openSymbols();
  expect(await optionsOf(studio, 'Shape')).toEqual([
    'Circle',
    'Square',
    'Diamond',
    'Triangle',
    'Spike',
  ]);
  await choose(studio, 'Shape', 'Square');
  await expectUndo(studio, 'Draw symbols as squares');
  await typeNumber(studio, 'Opacity', '60');
  await expectUndo(studio, 'Set symbol opacity to 60%');
  await typeNumber(studio, 'Opacity', '0');
  await expectUndo(studio, 'Set symbol opacity to 5%');
  await typeNumber(studio, 'Opacity', '101');
  await expectUndo(studio, 'Set symbol opacity to 100%');
  const points = await savedPoints(studio);
  expect([points?.shape, points?.opacity]).toEqual(['square', 1]);
});

test('Every control reads the spec again after Undo and Redo', async () => {
  const studio = await openSymbols();
  await choose(studio, 'Shape', 'Diamond');
  await typeNumber(studio, 'Opacity', '40');
  await choose(studio, 'Size by', 'One size');
  await pressChoice(studio, 'Color', 'By column');
  await choose(studio, 'Color by', 'Region');

  for (const _ of [1, 2, 3, 4]) await undo(studio).click();
  await expect.element(selectNamed(studio, 'Shape')).toHaveTextContent('Circle');
  await expectValue(studio, 'Opacity', '85');
  await expect.element(selectNamed(studio, 'Size by')).toHaveTextContent('Visits');
  await expect
    .element(
      studio
        .getByRole('radiogroup', { name: 'Color', exact: true })
        .getByRole('radio', { name: 'One color', exact: true }),
    )
    .toBeChecked();

  for (const _ of [1, 2, 3, 4]) await redo(studio).click();
  await expect.element(selectNamed(studio, 'Shape')).toHaveTextContent('Diamond');
  await expectValue(studio, 'Opacity', '40');
  await expect.element(selectNamed(studio, 'Size by')).toHaveTextContent('One size');
  await expect.element(selectNamed(studio, 'Color by')).toHaveTextContent('Region');
});

test('Sizing by a column again after One size restores the radius the author set', async () => {
  const studio = await openSymbols({ name: 'map.setSymbols', input: { radius: [4, 24] } });
  await expectValue(studio, 'Largest', '24');
  await choose(studio, 'Size by', 'One size');
  await expectUndo(studio, 'Give symbols one size');
  await choose(studio, 'Size by', 'Visits');
  await expectUndo(studio, 'Size symbols by Visits');
  await expectValue(studio, 'Smallest', '4');
  await expectValue(studio, 'Largest', '24');
  expect((await savedPoints(studio))?.size).toEqual({
    field: 'Visits',
    type: 'quantitative',
    scale: { domain: [0, VISITS_LARGEST], range: [4, 24] },
  });
});

test('Coloring by a column of more than 12 values warns that colors repeat and offers One color', async () => {
  const studio = await openSymbols({ name: 'map.setSymbols', input: { color: { field: 'City' } } });
  const warning = symbolsBody(studio).getByRole('status').filter({ hasText: 'Colors repeat' });
  await expect
    .element(warning)
    .toHaveTextContent('City has 30 values, more than a key can show. Colors repeat.One color');
  await warning.getByRole('button', { name: 'One color', exact: true }).click();
  await expectUndo(studio, 'Give symbols one color');
  await expect.element(warning).not.toBeInTheDocument();
  expect((await savedPoints(studio))?.color).toBeUndefined();
});

test('Coloring by a column of 12 values or fewer gives no warning', async () => {
  const studio = await openSymbols({
    name: 'map.setSymbols',
    input: { color: { field: 'Region' } },
  });
  await expect.element(selectNamed(studio, 'Color by')).toHaveTextContent('Region');
  expect(
    symbolsBody(studio)
      .getByText(/Colors repeat/)
      .elements(),
  ).toEqual([]);
});

test('Region centers on a table whose places match under half the rows asks for the place column, and moves on the one chosen', async () => {
  const studio = await renderStudio({ project: await symbolMapFrom(cityTable({ noState: true })) });
  await expect.element(symbolsHead(studio)).toBeVisible();
  // The press is refused until a column is chosen, so the radio stays on Coordinates.
  await studio
    .getByRole('radiogroup', { name: 'Place symbols at', exact: true })
    .getByText('Region centers', { exact: true })
    .click();

  await expect
    .element(symbolsBody(studio).getByText(/^No column’s places match half the rows/))
    .toHaveTextContent(
      'No column’s places match half the rows. Choose the column that holds each row’s place.',
    );
  await expectHead(studio, 'SymbolsBy coordinates');
  expect(await optionsOf(studio, 'Place column')).toEqual(['City', 'Region']);
  await choose(studio, 'Place column', 'City');

  await expectUndo(studio, 'Place symbols on regions');
  await expectHead(studio, 'SymbolsAt region centers');
  await expect.element(selectNamed(studio, 'Place column')).not.toBeInTheDocument();
  expect((await savedPoints(studio))?.feature).toEqual({ field: 'Region id', type: 'nominal' });
});
