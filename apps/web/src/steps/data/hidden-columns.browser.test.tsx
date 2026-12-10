/** Hiding a column is refused where its values would still reach the published chart data. */

import { expect, test } from 'vitest';
import {
  choose,
  columnButton,
  goToStep,
  goToTab,
  importData,
  type Studio,
} from '../../test/data-step';
import { notification, stackColumns, swapRowsAndColumns } from '../../test/recipe-controls';
import { renderStudio } from '../../test/studio';

function grid(studio: Studio) {
  return studio.getByRole('region', { name: 'Data editor' });
}

/** The Data editor's header cell for `column`. */
function header(studio: Studio, column: string) {
  return grid(studio).getByRole('columnheader', { name: new RegExp(`^${column} column, `) });
}

/** Draws Value by Region as bars, so Note is a column the chart does not use. */
async function drawBars(studio: Studio) {
  await goToTab(studio, 'Chart type');
  const bars = studio
    .getByRole('grid', { name: 'Bars', exact: true })
    .getByRole('row', { name: 'Bar', exact: true });
  await bars.click();
  await expect.element(bars).toHaveAttribute('aria-selected', 'true');
  await choose(studio, 'Labels', 'Region');
  await choose(studio, 'Values', 'Value');
  await goToStep(studio, 'Data');
}

/** Opens `column`'s menu in the Data editor and chooses Hide, waiting for the menu to close. */
async function hideColumn(studio: Studio, column: string) {
  await columnButton(grid(studio), column).click();
  const menu = studio.getByRole('menu');
  await menu.getByRole('menuitem', { name: /^Hide/ }).click();
  await expect.element(menu).not.toBeInTheDocument();
}

test('Swap rows and columns is refused while a column is hidden, and says what to do', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'Region,Value,Note\nNorth,10,secret1\nSouth,20,secret2');
  await drawBars(studio);
  await hideColumn(studio, 'Note');
  await expect.element(header(studio, 'Note').getByText('Hidden', { exact: true })).toBeVisible();

  await swapRowsAndColumns(studio);

  await expect
    .element(
      notification(studio).getByText('Show every hidden column before swapping rows and columns.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect.element(columnButton(grid(studio), 'Region')).toBeVisible();
  await expect.element(header(studio, 'Note').getByText('Hidden', { exact: true })).toBeVisible();
});

test('Hide is refused for a column a stack folds, naming the step', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'year,Apple,Meta\n2020,1,2\n2021,5,6');
  await goToTab(studio, 'Chart type');
  await studio
    .getByRole('grid', { name: 'Tables and maps', exact: true })
    .getByRole('row', { name: 'Table', exact: true })
    .click();
  await goToStep(studio, 'Data');
  await stackColumns(studio, ['Apple', 'Meta'], 'company', 'revenue');

  await hideColumn(studio, 'Meta');

  await expect
    .element(
      notification(studio)
        .getByRole('status')
        .getByText('Meta is used by the recipe step “Stacked 2 columns into company / revenue”.', {
          exact: true,
        }),
    )
    .toBeVisible();
  await expect
    .element(
      notification(studio)
        .getByRole('status')
        .getByText('Remove that step first.', { exact: true }),
    )
    .toBeVisible();
  await expect
    .element(header(studio, 'Meta').getByText('Hidden', { exact: true }))
    .not.toBeInTheDocument();
});
