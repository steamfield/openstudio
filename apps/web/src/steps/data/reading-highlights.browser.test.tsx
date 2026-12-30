/** What the chart draws after changing the rows under a highlighted mark. */
import { chartProject } from '@openstudio/core/test/generate/charts';
import { channelSales } from '@openstudio/core/test/generate/data-changes';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { expect, test } from 'vitest';
import {
  downloadProject,
  filterRows,
  goToStep,
  goToTab,
  importData,
  openImport,
  preview,
  type Studio,
} from '../../test/data-step';
import {
  notification,
  removeStep,
  setHeaderRow,
  swapRowsAndColumns,
} from '../../test/recipe-controls';
import { expectUndo } from '../../test/refine-controls';
import { renderStudio } from '../../test/studio';

function bars(custom = true, east = 'East') {
  return chartProject('bar', {
    refine: 0,
    table: dataTable(
      [
        { Region: 'West', Sales: 8, Cost: 3 },
        { Region: east, Sales: 15, Cost: 9 },
        { Region: 'North', Sales: 5, Cost: 1 },
      ],
      { roles: { labels: ['Region'], values: ['Sales'] } },
    ),
    edits: [
      {
        name: 'colors.setHighlight',
        input: { values: [east], ...(custom && { color: '#ff8800' }) },
      },
      {
        name: 'annotation.add',
        input: { draft: { kind: 'text', x: '15', y: east, text: 'Largest' } },
      },
      { name: 'layout.setMotion', input: { choice: 'off' } },
    ],
  });
}
async function orange(studio: Studio) {
  await goToTab(studio, 'Refine');
  const bar = preview(studio).getByLabelText(/^East, East:/);
  await expect.element(bar).toBeVisible();
  await expect
    .poll(() => bar.element().getElementsByTagName('path')[0]?.getAttribute('fill'))
    .toBe('#ff8800');
  await expect.element(preview(studio).getByText('Largest', { exact: true })).toBeVisible();
}
const loss = 'Removes the highlight on East.';
test('Replace reviews a missing highlight and names it after applying', async () => {
  const studio = await renderStudio({ project: bars(), hash: '#/data' });
  const before = await downloadProject(studio);
  const dialog = await openImport(studio);
  await dialog
    .getByRole('textbox', { name: 'Or paste data' })
    .fill('Region,Sales,Cost\nWest,9,4\nSouth,16,7');
  await expect.element(dialog.getByText(loss, { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Replace data', exact: true }).click();
  await expectUndo(studio, 'Replace data');
  await expect.element(notification(studio)).toMatchTextContent(loss);
  expect((await downloadProject(studio)).spec.encoding.color).toBeUndefined();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await downloadProject(studio)).toEqual(before);
  await orange(studio);
});

test('Swap reviews a missing highlight and names it after applying', async () => {
  const studio = await renderStudio({ project: bars(), hash: '#/data' });
  const before = await downloadProject(studio);
  await swapRowsAndColumns(studio);
  const dialog = studio.getByRole('dialog', { name: 'Swap rows and columns?' });
  await expect.element(dialog).toMatchTextContent(loss);
  await dialog.getByRole('button', { name: 'Swap rows and columns' }).click();
  await expectUndo(studio, 'Swap rows and columns');
  await expect.element(notification(studio)).toMatchTextContent(loss);
  expect((await downloadProject(studio)).spec.encoding.color).toBeUndefined();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await downloadProject(studio)).toEqual(before);
  await orange(studio);
});

test('filtering to the highlighted bar keeps the chosen color', async () => {
  const studio = await renderStudio({ project: bars(false) });
  await goToTab(studio, 'Refine');
  const bar = preview(studio).getByLabelText(/^East, East:/);
  const fill = () => bar.element().getElementsByTagName('path')[0]?.getAttribute('fill');
  await expect.element(bar).toBeVisible();
  await expect.poll(fill).toBe('#be0600');
  await expect.element(preview(studio).getByLabelText(/^West, West:/)).toBeVisible();
  await goToStep(studio, 'Data');
  await filterRows(studio, [{ column: 'Region', op: 'equals', value: 'East' }]);
  await expectUndo(studio, 'Filter rows: Region = East');
  await goToTab(studio, 'Refine');
  await expect.poll(fill).toBe('#be0600');
  await expect.element(preview(studio).getByLabelText(/^West, West:/)).not.toBeInTheDocument();
  expect((await downloadProject(studio)).spec.encoding.color.scale.domain).toEqual(['East']);
  await goToStep(studio, 'Data');
  await removeStep(studio, 'Filtered: Region = East');
  await expectUndo(studio, 'Remove the step “Filtered: Region = East”');
  await goToTab(studio, 'Refine');
  await expect.element(preview(studio).getByLabelText(/^West, West:/)).toBeVisible();
  await expect.poll(fill).toBe('#be0600');
});

test('a header that would leave no numbers gives a working way to read it as data', async () => {
  const studio = await renderStudio({ project: bars(), hash: '#/data' });
  await studio.getByText('First row is header', { exact: true }).click();
  await expect
    .element(
      notification(studio).getByText('Reading the headings as data leaves no numeric Values.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect
    .element(
      notification(studio).getByText(
        'Choose Table in Chart type, then turn off First row is header.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await goToTab(studio, 'Chart type');
  await studio
    .getByRole('grid', { name: 'Tables and maps' })
    .getByRole('row', { name: 'Table', exact: true })
    .click();
  await setHeaderRow(studio, false);
  await expectUndo(studio, 'Read the first row as data');
  await expect
    .element(studio.getByRole('gridcell', { name: 'Column 2, row 1' }))
    .toHaveTextContent('Sales');
});

async function reviewStack() {
  const studio = await renderStudio({ project: channelSales(), hash: '#/data' });
  await importData(studio, 'Month,Online,Retail\n2024-01-01,12,18\n2024-02-01,22,16', {});
  await studio.getByRole('button', { name: 'Review stack', exact: true }).click();
  await studio.getByRole('button', { name: 'Edit in Columns' }).click();
  await studio
    .getByRole('tabpanel')
    .getByRole('button', { name: /Values$/ })
    .click();
  return studio;
}

test('reducing a broken stack to a single Value names the lost highlight', async () => {
  const studio = await reviewStack();
  await studio
    .getByRole('listbox', { name: 'Values' })
    .getByRole('option', { name: 'Retail' })
    .click();
  await studio.userEvent.keyboard('{Escape}');
  await expectUndo(studio, 'Show Online as values');
  await expect.element(notification(studio)).toMatchTextContent('Removes the highlight on Online.');
});

test('repairing a broken Values stack keeps the surviving orange line', async () => {
  const studio = await reviewStack();
  const missing = studio
    .getByRole('listbox', { name: 'Values' })
    .getByRole('option', { name: 'Wholesale (missing)' });
  await expect.element(missing).toHaveAttribute('aria-selected', 'true');
  await missing.click();
  await studio.userEvent.keyboard('{Escape}');
  await expectUndo(studio, 'Show Online and Retail as values');
  await goToTab(studio, 'Refine');
  await expect
    .poll(
      () =>
        Array.from(preview(studio).element().getElementsByTagName('path')).filter(
          (path) =>
            path.getAttribute('stroke') === '#ff8800' && path.hasAttribute('stroke-dasharray'),
        ).length,
    )
    .toBe(1);
  await expect.element(studio.getByText('Online highlighted', { exact: true })).toBeVisible();
});

test('a replacement and a filter keep the orange highlighted bar while East remains', async () => {
  const studio = await renderStudio({ project: bars(), hash: '#/data' });
  await importData(studio, 'Region,Sales,Cost\nWest,9,4\nEast,16,7', {});
  await expectUndo(studio, 'Replace data');
  await orange(studio);
  await goToStep(studio, 'Data');
  await filterRows(studio, [{ column: 'Region', op: 'equals', value: 'East' }]);
  await expectUndo(studio, 'Filter rows: Region = East');
  await orange(studio);
});

test('Swap keeps the highlight when its category is still present', async () => {
  const studio = await renderStudio({ project: bars(true, 'Cost'), hash: '#/data' });
  await swapRowsAndColumns(studio);
  await expectUndo(studio, 'Swap rows and columns');
  await goToTab(studio, 'Refine');
  const bar = preview(studio).getByLabelText(/^Cost, Cost:/);
  await expect.element(bar).toBeVisible();
  await expect
    .poll(() => bar.element().getElementsByTagName('path')[0]?.getAttribute('fill'))
    .toBe('#ff8800');
});
