import { expect, test } from 'vitest';
import { renderStudio } from '../../../test/studio';
import { chooseSample, preview, readDocument, select } from '../../../test/visualize-step';

const chartSections = ['Horizontal axis', 'Vertical axis', 'Colors', 'Labels'];

test.each([
  ['line', 'Change over time', [...chartSections, 'Lines']],
  ['bar', 'A clear comparison', [...chartSections, 'Bars', 'Sorting']],
] as const)('Refine groups the %s chart settings in order', async (_, sample, order) => {
  const studio = await renderStudio();
  await chooseSample(studio, sample);
  const sections = studio.getByRole('tabpanel').getByRole('heading').getByRole('button');
  await expect.element(sections).toHaveLength(order.length);
  for (const [index, title] of order.entries()) {
    const name = title === 'Sorting' ? 'Sorting Data order' : title;
    await expect.element(sections.nth(index)).toHaveAccessibleName(name);
  }
});

test('the vertical axis displays its edited title', async () => {
  const studio = await renderStudio();
  const title = studio.getByRole('textbox', { name: 'Y axis title', exact: true });
  await title.fill('Revenue in billions');
  await studio.userEvent.tab();
  await expect
    .element(preview(studio).getByText('Revenue in billions', { exact: true }))
    .toBeVisible();
});

test('clearing Show axis hides the vertical axis', async () => {
  const studio = await renderStudio();
  const title = preview(studio).getByText('Revenue · $ billions', { exact: true });
  await expect.element(title).toBeVisible();
  const axis = studio.getByRole('group', { name: 'Vertical axis', exact: true });
  (await axis.getByRole('checkbox', { name: 'Show axis', exact: true }).findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect.element(title).not.toBeInTheDocument();
  expect(await readDocument(studio)).toMatchObject({ encoding: { y: { axis: false } } });
});

test('Include zero sets a zero baseline for the vertical axis', async () => {
  const studio = await renderStudio();
  await select(studio, /Zero baseline$/, 'Include zero');
  expect(await readDocument(studio)).toMatchObject({ encoding: { y: { scale: { zero: true } } } });
});

test('Hidden removes data labels from the bars', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  const chart = preview(studio);
  const values = ['1.46B', '1.41B', '347M', '285M', '255M', '240M', '217M', '175M', '144M', '135M'];
  const labels = values.map((value) => chart.getByText(value, { exact: true }));
  for (const label of labels) await expect.element(label).toBeVisible();
  await select(studio, /Data labels$/, 'Hidden');
  for (const label of labels) await expect.element(label).not.toBeInTheDocument();
  expect(await readDocument(studio)).toMatchObject({ labels: false });
});

test('Small multiples splits the chart by company', async () => {
  const studio = await renderStudio();
  await select(studio, /Small multiples$/, 'company');
  expect(await readDocument(studio)).toMatchObject({
    encoding: { facet: { field: 'company', type: 'nominal' } },
  });
});

test('Descending sets the category order for the bars', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  await select(studio, /Y category order$/, 'Descending');
  expect(await readDocument(studio)).toMatchObject({ encoding: { y: { sort: 'descending' } } });
});
