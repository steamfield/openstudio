import { expect, test } from 'vitest';
import { openStore } from '../../store/open-store';
import { goToStep, importData, preview, readAs, type Studio } from '../../test/data-step';
import { SAMPLE_TITLE } from '../../test/document-menu';
import { editCell as editGridCell, expectCell, cell as gridCell } from '../../test/grid';
import { holdChartWrites } from '../../test/storage';
import { renderStudio } from '../../test/studio';

const OBSERVATIONS = 'country,value,code\nJapan,84.7,001\nBrazil,75.8,002';

function grid(studio: Studio) {
  return studio.getByRole('region', { name: 'Data editor' });
}

function cell(studio: Studio, label: string) {
  return grid(studio).getByRole('textbox', { name: label, exact: true });
}

async function editCell(studio: Studio, label: string, value: string) {
  await cell(studio, label).fill(value);
  await studio.userEvent.keyboard('{Enter}');
}

test('editing a source cell updates the chart preview', async () => {
  const studio = await renderStudio();
  await importData(studio, OBSERVATIONS);
  await editCell(studio, 'value, row 1', '90.5');
  await goToStep(studio, 'Visualize');
  await expect
    .element(preview(studio).getByRole('gridcell', { name: '90.50', exact: true }))
    .toBeVisible();
});

test('reading a code column as Number refuses its leading zeros and keeps the codes', async () => {
  const studio = await renderStudio();
  await importData(studio, OBSERVATIONS);
  await readAs(studio, 'code', 'Number');
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect
    .element(
      notice.getByText('“001” is not a number in code. Correct the value or read code as text.', {
        exact: true,
      }),
    )
    .toBeVisible();
  await expect.element(cell(studio, 'code, row 1')).toHaveValue('001');
  await expect.element(cell(studio, 'code, row 2')).toHaveValue('002');
});

test('an invalid number is announced and keeps both committed values', async () => {
  const studio = await renderStudio();
  await importData(studio, OBSERVATIONS);
  await editGridCell(grid(studio), 'value', 1, '90.5');
  await editGridCell(grid(studio), 'value', 2, 'not a number');
  const notice = studio.getByRole('region', { name: 'Notification', exact: true });
  await expect
    .element(
      notice.getByText(
        '“not a number” is not a number in value. Correct the value or read value as text.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await goToStep(studio, 'Visualize');
  await goToStep(studio, 'Data');
  await expectCell(grid(studio), 'value', 1, '90.5');
  await expectCell(grid(studio), 'value', 2, '75.8');
});

test('the grid scrolls to the last row and edits it', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const editor = grid(studio);
  await expectCell(editor, 'revenue', 1, '280');
  await expect.element(gridCell(editor, 'revenue', 30)).not.toBeInTheDocument();
  await editGridCell(editor, 'revenue', 30, '901');
  await expectCell(editor, 'revenue', 30, '901');
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Edit revenue, row 30');
  await expectCell(editor, 'revenue', 1, '280');
});

test('choosing a sample starts a new chart and keeps the original', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const original = location.hash;
  const sample = 'Two countries, more than a billion people each';
  await studio.getByRole('button', { name: 'A clear comparison', exact: true }).click();
  await expect.element(studio.getByRole('tablist', { name: 'Visualize' })).toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: `${sample}, document menu` }))
    .toBeVisible();
  expect(location.hash.split('/')[2]).not.toBe(original.split('/')[2]);
  location.hash = original;
  await expect
    .element(studio.getByRole('button', { name: `${SAMPLE_TITLE}, document menu` }))
    .toBeVisible();
  await expect.element(cell(studio, 'revenue, row 1')).toHaveValue('280');
});

test('choosing two samples before the first saves creates only the first sample', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const release = await holdChartWrites();
  try {
    await studio
      .getByRole('button', { name: 'A clear comparison', exact: true })
      .click({ timeout: 3000 });
    await studio
      .getByRole('button', { name: 'A geographic lens', exact: true })
      .click({ timeout: 3000 });
  } finally {
    await release();
  }

  const title = 'Two countries, more than a billion people each';
  await expect
    .element(studio.getByRole('button', { name: `${title}, document menu`, exact: true }))
    .toBeVisible();
  const { store } = await openStore();
  expect((await store.list()).map((chart) => chart.title).sort()).toEqual([SAMPLE_TITLE, title]);
});
