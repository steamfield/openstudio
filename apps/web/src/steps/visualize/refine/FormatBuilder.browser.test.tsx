/** Number formats keep precision, affixes and custom drafts in one operation path. */
import { authored } from '@openstudio/core/test/fixtures/refine-assertions';
import { expect, test } from 'vitest';
import { expectUndo, readChartDocument, typeNumber } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { chooseSample, preview } from '../../../test/visualize-step';

test('precision, grouping and affixes update the sample and exact undo labels', async () => {
  const studio = await renderStudio();
  await expect
    .element(studio.getByRole('button', { name: 'Write a custom format', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('textbox', { name: 'Decimals', exact: true }))
    .toHaveValue('0');
  await expect
    .element(studio.getByRole('checkbox', { name: 'Thousands separator', exact: true }))
    .toBeChecked();
  await expect
    .element(studio.getByText('In your data, 280 is shown as 280.', { exact: true }))
    .toBeVisible();
  await typeNumber(studio, 'Decimals', '1');
  await expectUndo(studio, 'Set the vertical axis format to “,.1f”');
  await expect
    .element(studio.getByText('In your data, 280 is shown as 280.0.', { exact: true }))
    .toBeVisible();
  await studio.getByText('Thousands separator', { exact: true }).click();
  await expectUndo(studio, 'Set the vertical axis format to “.1f”');
  await studio.getByRole('textbox', { name: 'Axis prefix', exact: true }).fill('$');
  await studio.getByRole('textbox', { name: 'Axis suffix', exact: true }).click();
  await expectUndo(studio, 'Set the vertical axis prefix to “$”');
  await expect
    .element(studio.getByText('In your data, 280 is shown as $280.0.', { exact: true }))
    .toBeVisible();
  await studio.getByRole('textbox', { name: 'Axis suffix', exact: true }).fill('bn');
  await studio.userEvent.keyboard('{Enter}');
  await expectUndo(studio, 'Set the vertical axis prefix to “$” and suffix to “bn”');
  expect((await readChartDocument(studio)).encoding.y?.axis).toMatchObject({
    format: '.1f',
    labelPrefix: '$',
    labelSuffix: 'bn',
  });
});
test('custom formats retain refused drafts and clearing returns to automatic builder rows', async () => {
  const studio = await renderStudio();
  await expect
    .element(studio.getByRole('button', { name: 'Write a custom format', exact: true }))
    .toBeVisible();
  await studio.getByRole('button', { name: 'Write a custom format', exact: true }).click();
  const format = studio.getByRole('textbox', { name: 'Number format', exact: true });
  await expect.element(format).toHaveValue(',.0f');
  await expect
    .element(studio.getByRole('textbox', { name: 'Decimals', exact: true }))
    .not.toBeInTheDocument();
  const before = await readChartDocument(studio);
  await format.fill('.1%%');
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .element(studio.getByText('“.1%%” is not a number format, such as ,.1f.', { exact: true }))
    .toBeVisible();
  expect(await readChartDocument(studio)).toEqual(before);
  await format.fill('~s');
  await studio.userEvent.keyboard('{Enter}');
  await expectUndo(studio, 'Set the vertical axis format to “~s”');
  await expect.element(format).toHaveValue('~s');
  await format.fill('');
  await studio.userEvent.keyboard('{Enter}');
  await expectUndo(studio, 'Use automatic formatting on the vertical axis');
  await expect.element(format).not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('textbox', { name: 'Decimals', exact: true }))
    .toHaveAttribute('placeholder', '0');
});
test('an authored SI format starts in custom mode', async () => {
  const studio = await renderStudio();
  await expect
    .element(studio.getByRole('button', { name: 'Write a custom format', exact: true }))
    .toBeVisible();
  await chooseSample(studio, 'A clear comparison');
  await expect
    .element(studio.getByRole('textbox', { name: 'Number format', exact: true }))
    .toHaveValue('.2~s');
  await expect
    .element(studio.getByRole('textbox', { name: 'Decimals', exact: true }))
    .not.toBeInTheDocument();
});

test('the automatic example matches the label the chart draws', async () => {
  const project = authored(
    'bar',
    (chart) => {
      chart.labels = { density: 'all' };
    },
    'company,revenue\nAcme,40\nBeta,12.25\nCore,163.5',
  );
  const studio = await renderStudio({ project });
  await expect
    .element(studio.getByText('In your data, 40 is shown as 40.00.', { exact: true }))
    .toBeVisible();
  await expect.element(preview(studio).getByText('40.00', { exact: true })).toBeVisible();
});
