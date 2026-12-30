/** The Data step's column controls: add, rename, hide and show, and delete, as an author uses them. */

import { prepareProject, type StudioProject } from '@openstudio/core/project';
import { after } from '@openstudio/core/test/fixtures/broken-recipe';
import { filteredPublication } from '@openstudio/core/test/fixtures/phase-3-projects';
import { expect, test } from 'vitest';
import {
  columnButton,
  downloadText,
  goToStep,
  importData,
  openPublishedData,
  preparedRows,
  preview,
  type Studio,
  showData,
} from '../../test/data-step';
import { cell, expectCell } from '../../test/grid';
import { renderStudio } from '../../test/studio';
import { header } from './data.test-support';

const NOTE_SHIPS =
  'What leaves with the chart: the Year, Rate and Note columns, 2 rows. The Region column stays in this project.';
const NOTE_STAYS =
  'What leaves with the chart: the Year and Rate columns, 2 rows. The Region and Note columns stay in this project.';

/**
 * Rate by Year, filtered to Region = North (2 of 3 rows), with Rate drawn, Region used only by the
 * filter, and a published policy that lists Note.
 */
function publication(): StudioProject {
  const base = filteredPublication();
  return prepareProject(
    {
      ...base,
      sourceFields: { ...base.sourceFields, Rate: { type: 'number' } },
      published: { columns: ['Year', 'Rate', 'Note'] },
    },
    base.recipe,
  );
}

function grid(studio: Studio) {
  return studio.getByRole('region', { name: 'Data editor' });
}

function notification(studio: Studio) {
  return studio.getByRole('region', { name: 'Notification', exact: true });
}

/** Opens `column`'s menu and chooses `action`, waiting for the menu to close. */
async function chooseColumnAction(studio: Studio, column: string, action: RegExp) {
  await columnButton(grid(studio), column).click();
  const menu = studio.getByRole('menu');
  await menu.getByRole('menuitem', { name: action }).click();
  await expect.element(menu).not.toBeInTheDocument();
}

/** Checks the published columns and rows in Data. */
async function expectPublished(studio: Studio, sentence: string) {
  await openPublishedData(studio);
  await expect
    .element(
      studio
        .getByRole('group', { name: 'Published data', exact: true })
        .getByText(sentence, { exact: true }),
    )
    .toBeVisible();
  await goToStep(studio, 'Data');
}

test('Add column adds "Column 4" at the end, then "Column 5" after it', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'Region,Rate,Note\nNorth,5.1,a\nSouth,6.2,b');
  const add = studio.getByRole('button', { name: 'Add column', exact: true });

  await add.click();
  await expect.element(columnButton(grid(studio), 'Column 4')).toBeVisible();
  await expect.element(columnButton(grid(studio), 'Column 5')).not.toBeInTheDocument();
  await expectCell(studio, 'Column 4', 1, '');

  await add.click();
  await expect.element(columnButton(grid(studio), 'Column 5')).toBeVisible();
  await expectCell(studio, 'Column 5', 2, '');
  await expect.element(columnButton(grid(studio), 'Column 4')).toBeVisible();
});

test('Rename gives the column its new heading in the grid, the chart and the published columns', async () => {
  const project = after(publication(), 'chartType.choose', {
    type: 'column',
    assignment: { labels: ['Year'], values: ['Rate'] },
  });
  const studio = await renderStudio({ hash: '#/data', project });
  await goToStep(studio, 'Visualize');
  const bar = preview(studio).getByLabelText(/^2023: /);
  const tooltip = preview(studio).getByRole('tooltip');
  await studio.userEvent.hover(bar);
  await expect.element(tooltip).toHaveAccessibleName('2023 Rate 0.20');
  await expectPublished(studio, NOTE_SHIPS);

  await chooseColumnAction(studio, 'Rate', /^Rename/);
  const dialog = studio.getByRole('dialog', { name: /^Rename/ });
  await dialog.getByRole('textbox').fill('Unemployment rate');
  await dialog.getByRole('button', { name: 'Rename', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();

  await expect.element(columnButton(grid(studio), 'Unemployment rate')).toBeVisible();
  await expect.element(columnButton(grid(studio), 'Rate')).not.toBeInTheDocument();
  await expectCell(studio, 'Unemployment rate', 1, '0.2');
  await goToStep(studio, 'Visualize');
  await studio.userEvent.hover(bar);
  await expect.element(tooltip).toHaveAccessibleName('2023 Unemployment rate 0.20');
  await expectPublished(
    studio,
    'What leaves with the chart: the Year, Unemployment rate and Note columns, 2 rows. The Region column stays in this project.',
  );
});

test('Rename keeps the dialog open with the heading sentence when another column has the name', async () => {
  const studio = await renderStudio({ hash: '#/data', project: publication() });

  await chooseColumnAction(studio, 'Rate', /^Rename/);
  const dialog = studio.getByRole('dialog', { name: /^Rename/ });
  await dialog.getByRole('textbox').fill('Note');
  await dialog.getByRole('button', { name: 'Rename', exact: true }).click();

  await expect
    .element(
      dialog.getByText('Another column is already called “Note”. Choose a different heading.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(dialog).not.toBeInTheDocument();
  await expect.element(columnButton(grid(studio), 'Rate')).toBeVisible();
  await expect.element(columnButton(grid(studio), 'Note')).toBeVisible();
});

test('Hide keeps the column in the grid marked Hidden, out of Prepared data and out of what Publish ships, and Show brings it back', async () => {
  const studio = await renderStudio({ hash: '#/data', project: publication() });
  await expectPublished(studio, NOTE_SHIPS);
  await expect
    .element(header(studio, 'Note').getByText('Hidden', { exact: true }))
    .not.toBeInTheDocument();

  await chooseColumnAction(studio, 'Note', /^Hide/);

  await expect.element(header(studio, 'Note').getByText('Hidden', { exact: true })).toBeVisible();
  await expectCell(studio, 'Note', 1, 'Estimate');
  await expectCell(studio, 'Note', 3, 'Final');
  await showData(studio, 'Prepared data');
  const prepared = studio.getByRole('grid', { name: 'Prepared data', exact: true });
  await expect.element(prepared.getByRole('columnheader', { name: 'Region' })).toBeVisible();
  await expect
    .element(prepared.getByRole('columnheader', { name: 'Note' }))
    .not.toBeInTheDocument();
  await expectPublished(studio, NOTE_STAYS);

  await showData(studio, 'Source data');
  await chooseColumnAction(studio, 'Note', /^Show/);
  await expect
    .element(header(studio, 'Note').getByText('Hidden', { exact: true }))
    .not.toBeInTheDocument();
  await expectPublished(studio, NOTE_SHIPS);
});

test('a filter on a hidden column still filters the prepared rows', async () => {
  const studio = await renderStudio({ hash: '#/data', project: publication() });

  await chooseColumnAction(studio, 'Region', /^Hide/);

  await showData(studio, 'Prepared data');
  const prepared = studio.getByRole('grid', { name: 'Prepared data', exact: true });
  await expect
    .element(studio.getByText('2 prepared rows. Edit Source data to change values.'))
    .toBeVisible();
  await expect
    .element(prepared.getByRole('columnheader', { name: 'Region' }))
    .not.toBeInTheDocument();
  await expect.poll(() => preparedRows(studio)).toEqual(['2023 0.2 Estimate', '2025 0.3 Final']);
});

test('Hide is refused for a column the chart uses, and the column stays as it was', async () => {
  const studio = await renderStudio({ hash: '#/data', project: publication() });

  await chooseColumnAction(studio, 'Rate', /^Hide/);

  await expect
    .element(
      notification(studio).getByText('Rate is in the chart.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect
    .element(
      notification(studio).getByText('Take it out in Visualize before deleting or hiding it.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect
    .element(header(studio, 'Rate').getByText('Hidden', { exact: true }))
    .not.toBeInTheDocument();
  await expectCell(studio, 'Rate', 1, '0.2');
});

test('Delete removes a column nothing uses', async () => {
  const studio = await renderStudio({ hash: '#/data', project: publication() });
  await expect.element(cell(studio, 'Note', 1)).toBeVisible();

  await chooseColumnAction(studio, 'Note', /^Delete/);

  await expect.element(columnButton(grid(studio), 'Note')).not.toBeInTheDocument();
  await expect.element(columnButton(grid(studio), 'Region')).toBeVisible();
  await expectPublished(
    studio,
    'What leaves with the chart: the Year and Rate columns, 2 rows. The Region column stays in this project.',
  );
});

test('Delete is refused for a column the chart uses and for a column a filter uses, naming the step', async () => {
  const studio = await renderStudio({ hash: '#/data', project: publication() });

  await chooseColumnAction(studio, 'Rate', /^Delete/);
  await expect
    .element(
      notification(studio).getByText('Rate is in the chart.', {
        exact: true,
      }),
    )
    .toBeVisible();

  await expect
    .element(
      notification(studio).getByText('Take it out in Visualize before deleting or hiding it.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await chooseColumnAction(studio, 'Region', /^Delete/);
  await expect
    .element(
      notification(studio).getByText('Region is used by “Filtered: Region = North”.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect
    .element(notification(studio).getByText('Remove that step in Data first.', { exact: true }))
    .toBeVisible();
  await expect.element(columnButton(grid(studio), 'Rate')).toBeVisible();
  await expect.element(columnButton(grid(studio), 'Region')).toBeVisible();
});

test('Download identifies working files before saving and focuses the published CSV on the Data step', async () => {
  const studio = await renderStudio({ hash: '#/data', project: publication() });
  await chooseColumnAction(studio, 'Note', /^Hide/);
  const open = studio.getByRole('button', { name: 'Download', exact: true });
  await open.click();
  const source = studio.getByRole('menuitem', { name: 'Source data as CSV' });
  await expect
    .element(source)
    .toHaveAccessibleDescription('Includes hidden columns (Note) and generated row IDs (_rowId).');
  await expect
    .element(studio.getByRole('menuitem', { name: 'Prepared data as CSV' }))
    .toHaveAccessibleDescription('Includes generated row IDs (_rowId).');
  expect(await downloadText(() => source.click(), 'source.csv')).toBe(
    'Year,Rate,Region,Note,_rowId\n2023,0.2,North,Estimate,row-a\n2024,0.9,South,Private,row-b\n2025,0.3,North,Final,row-c',
  );
  await open.click();
  const published = studio.getByRole('menuitem', { name: 'Published data as CSV', exact: true });
  await expect
    .element(published)
    .toHaveAccessibleDescription(
      'Clean CSV of the columns readers receive, without generated row IDs.',
    );
  await published.click();
  await expect.element(studio.getByRole('group', { name: 'Published data' })).toHaveFocus();
  await studio.userEvent.keyboard('{Tab}');
  await expect
    .element(studio.getByRole('button', { name: 'Download data', exact: true }))
    .toHaveFocus();
  expect(
    await downloadText(
      () => studio.getByRole('button', { name: 'Download data', exact: true }).click(),
      'chart.csv',
    ),
  ).toBe('Year,Rate\n2023,0.2\n2025,0.3');
});

test('Working downloads treat an ordinary _rowId as data and disclose sparse fields only in JSON', async () => {
  const base = filteredPublication();
  const project = prepareProject(
    {
      ...base,
      sourceKey: undefined,
      sourceFields: { _rowId: { type: 'text' } },
      source: base.source.map((row, index) => (index === 1 ? { ...row, Extra: 'private' } : row)),
      columns: { Extra: { hidden: true } },
    },
    base.recipe,
  );
  const studio = await renderStudio({ hash: '#/data', project });
  await studio.getByRole('button', { name: 'Download', exact: true }).click();
  await expect
    .element(studio.getByRole('menuitem', { name: 'Source data as CSV' }))
    .toHaveAccessibleDescription('source.csv');
  await expect
    .element(studio.getByRole('menuitem', { name: 'Source data as JSON' }))
    .toHaveAccessibleDescription('Includes hidden columns (Extra).');
});
