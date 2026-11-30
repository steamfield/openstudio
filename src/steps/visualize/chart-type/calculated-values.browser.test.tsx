/** Calculated Values imported through Data, drawn in the preview and undone. */
import { expect, test } from 'vitest';
import { goToTab, importData, preview } from '../../../test/data-step';
import { renderStudio } from '../../../test/studio';

async function openCalculated() {
  const studio = await renderStudio();
  await importData(
    studio,
    JSON.stringify({
      mark: 'line',
      data: [
        { Region: 'West', Sales: 10 },
        { Region: 'East', Sales: 20 },
      ],
      transform: [{ calculate: { op: '*', field: 'Sales', value: 0.2 }, as: 'Margin' }],
      encoding: {
        x: { field: 'Region', type: 'ordinal' },
        y: { field: 'Sales', type: 'quantitative' },
      },
    }),
  );
  await goToTab(studio, 'Chart type');
  return studio;
}

test('source and calculated Values draw one series each and Undo restores one Value', async () => {
  const studio = await openCalculated();
  const values = studio
    .getByRole('tabpanel')
    .getByRole('button', { name: /(^|\s)Values(?:, \d+ columns?)?$/ });
  await expect.element(values).toHaveTextContent('Sales');
  await values.click();
  const list = studio.getByRole('listbox', { name: 'Values', exact: true });
  await expect
    .element(list.getByRole('option', { name: 'Sales', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await list.getByRole('option', { name: 'Margin', exact: true }).click();
  await expect
    .element(list.getByRole('option', { name: 'Margin', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await studio.userEvent.keyboard('{Escape}');
  const lines = preview(studio).getByLabelText(/^(?:.*: line|Line) with \d+ data points$/);
  await expect
    .poll(() =>
      lines
        .elements()
        .map((line) => line.getAttribute('aria-label'))
        .sort(),
    )
    .toEqual(['Margin: line with 2 data points', 'Sales: line with 2 data points']);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Show Sales and Margin as values');
  await undo.click();
  await expect.element(values).toHaveTextContent('Sales');
  await expect
    .poll(() => lines.elements().map((line) => line.getAttribute('aria-label')))
    .toEqual(['Line with 2 data points']);
  await values.click();
  await expect
    .element(list.getByRole('option', { name: 'Sales', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expect
    .element(list.getByRole('option', { name: 'Margin', exact: true }))
    .toHaveAttribute('aria-selected', 'false');
  await studio.userEvent.keyboard('{Escape}');
});
