/**
 * The data checks the Symbols section shows for a symbol map, each with core's exact sentence and
 * its fix, and the Match section that shows only while symbols stand on regions. Every case starts
 * from the 30-city table (`fixtures/symbol-map-project.ts`) varied to hold the problem, chosen as
 * a symbol map on the US states, and changed by the same operations a user's edits run.
 */
import { expect, test } from 'vitest';
import { pressChoice } from '../../../../test/refine-controls';
import { renderStudio } from '../../../../test/studio';
import { type Studio, sectionHead } from '../../../../test/visualize-step';
import {
  type CityTableOptions,
  cityTable,
  EVERY_ROW,
  symbolMapFrom,
} from './fixtures/symbol-map-project';

type Steps = Parameters<typeof symbolMapFrom> extends [string, ...infer Rest] ? Rest : never;

/** The editor on Refine over the symbol map of the table varied by `options`, then `steps`. */
async function openTable(options: CityTableOptions, ...steps: Steps) {
  const studio = await renderStudio({ project: await symbolMapFrom(cityTable(options), ...steps) });
  await expect.element(symbolsHead(studio)).toBeVisible();
  return studio;
}

const inspector = (studio: Studio) => studio.getByRole('tabpanel');
const symbolsHead = (studio: Studio) => sectionHead(studio, /^Symbols/);
const symbolsBody = (studio: Studio) => inspector(studio).getByLabelText(/^Symbols/);
const matchHead = (studio: Studio) => sectionHead(studio, /^Match/);

/** Waits until the Symbols head reads exactly `text`, its title and summary run together. */
async function expectHead(studio: Studio, text: string) {
  await expect.poll(() => symbolsHead(studio).element().textContent).toBe(text);
}

/** The notices in the Symbols section, each as its whole text. */
function noticeTexts(studio: Studio): string[] {
  return symbolsBody(studio)
    .getByRole('status')
    .elements()
    .map((notice) => notice.textContent ?? '');
}

/** Waits until the Symbols section's notices read exactly `texts`, in order. */
async function expectNotices(studio: Studio, texts: string[]) {
  await expect.poll(() => noticeTexts(studio)).toEqual(texts);
}

/** Presses Go to Data in the Symbols section and waits for the Data step. */
async function goesToData(studio: Studio) {
  await symbolsBody(studio).getByRole('button', { name: 'Go to Data', exact: true }).click();
  await expect
    .element(
      studio
        .getByRole('navigation', { name: 'Steps', exact: true })
        .getByRole('link', { name: 'Data', exact: true }),
    )
    .toHaveAttribute('aria-current', 'step');
}

test('A clean coordinates map shows no check and no Match section', async () => {
  const studio = await openTable({});
  await expectHead(studio, 'SymbolsBy coordinates');
  await expectNotices(studio, []);
  await expect.element(matchHead(studio)).not.toBeInTheDocument();
});

test('Rows with no Lat say which rows are not drawn, and Go to Data opens the table', async () => {
  const studio = await openTable({ blankLat: [2, 6] });
  await expectNotices(studio, ['2 rows have no Lat and are not drawn: rows 3 and 7.Go to Data']);
  await expectHead(studio, 'SymbolsBy coordinates');
  await goesToData(studio);
});

test('Text in Lat blocks with its rows, never moves the symbols to region centers, and Go to Data opens the table', async () => {
  const studio = await openTable({ textLat: [1, 4, 8, 20] });
  await expectNotices(studio, [
    'Lat has text where a number belongs in 4 rows: rows 2, 5, 9 and 1 more.Fix those cells in Data to place the symbols.Go to Data',
  ]);
  await expectHead(studio, 'SymbolsBy coordinates');
  const sizeBy = symbolsBody(studio).getByRole('button', { name: /Size by$/ });
  await sizeBy.click();
  expect(
    studio
      .getByRole('listbox')
      .getByRole('option')
      .elements()
      .map((option) => option.textContent),
  ).toEqual(['One size', 'Visits']);
  await studio.userEvent.keyboard('{Escape}');
  await goesToData(studio);
});

test('Lat read as text with every cell a number still places every symbol', async () => {
  const studio = await openTable(
    {},
    { name: 'data.setColumnType', input: { column: 'Lat', type: 'text' } },
  );
  await expectNotices(studio, []);
  await expectHead(studio, 'SymbolsBy coordinates');
});

test('Coordinates off the map name their rows and the ranges', async () => {
  const studio = await openTable({ offMap: [2, 5] });
  await expectNotices(studio, [
    '2 rows have coordinates off the map: rows 3 and 6.Lat must be within ±90 and Lon within ±180.Go to Data',
  ]);
});

test('Swapped coordinates block the map and say to swap the columns', async () => {
  const studio = await openTable({ swapped: EVERY_ROW });
  await expectNotices(studio, [
    'Lat and Lon look swapped: 17 of 30 rows have a Lat beyond ±90.Swap them to place the symbols.Swap latitude and longitude',
  ]);
  await expectHead(studio, 'SymbolsNot placed');
});

test('A size column read as text says so with a cell from it', async () => {
  const studio = await openTable(
    {},
    { name: 'data.setColumnType', input: { column: 'Visits', type: 'text' } },
  );
  await expectNotices(studio, [
    'Visits is read as text, with cells like “48000”.Read it as a number to size by it.Go to Data',
  ]);
});

test('Symbols on regions show Match, and a partly matched map opens its report from Symbols', async () => {
  const studio = await openTable({ unknownState: [0, 1] });
  await expect.element(matchHead(studio)).not.toBeInTheDocument();
  await pressChoice(studio, 'Place symbols at', 'Region centers');
  await expect.element(matchHead(studio)).toHaveAttribute('aria-expanded', 'true');
  await matchHead(studio).click();
  await expect.element(matchHead(studio)).toHaveAttribute('aria-expanded', 'false');
  const notice = symbolsBody(studio).getByRole('status');
  await expectNotices(studio, [
    '20 of 22 places matched.The places left have no symbol. The match report lists them with a fix for each.Open the match report',
  ]);

  await notice.getByRole('button', { name: 'Open the match report', exact: true }).click();
  await expect.element(matchHead(studio)).toHaveAttribute('aria-expanded', 'true');
  await expect.element(inspector(studio).getByText('Not New York', { exact: true })).toBeVisible();
});
