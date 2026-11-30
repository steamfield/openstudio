import { expect, test } from 'vitest';
import { renderStudio } from '../../../test/studio';
import { goToStep, preview, readDocument, type Studio, select } from '../../../test/visualize-step';

const chartType = '#/visualize/chart-type';
const groups = [
  ['Bars and columns', ['Bars', 'Lollipop', 'Interval']],
  ['Lines and areas', ['Lines', 'Area']],
  ['Distribution', ['Histogram']],
  ['Correlation', ['Scatter']],
  ['Tables and maps', ['Table']],
] as const;

function tile(studio: Studio, name: string) {
  return studio.getByRole('tabpanel').getByRole('button', { name, exact: true });
}

function suggestions(studio: Studio) {
  return studio.getByRole('group', { name: 'Suggested for your data', exact: true });
}

test('composition tiles are grouped in gallery order', async () => {
  const studio = await renderStudio({ hash: chartType });
  const panel = studio.getByRole('tabpanel');
  const headings = panel.getByRole('heading', {
    level: 2,
    name: /^(?!Suggested for your data$).+/,
  });
  await expect.element(headings).toHaveLength(groups.length);
  for (const [index, [name, names]] of groups.entries()) {
    await expect.element(headings.nth(index)).toHaveAccessibleName(name);
    const group = panel.getByRole('group', { name, exact: true });
    await expect.element(group.getByRole('button')).toHaveLength(names.length);
    for (const tileName of names) {
      await expect
        .element(group.getByRole('button', { name: tileName, exact: true }))
        .toBeVisible();
    }
  }
});

test('only the current composition tile is pressed', async () => {
  const studio = await renderStudio({ hash: chartType });
  const pressed = studio.getByRole('tabpanel').getByRole('button', { pressed: true });
  await expect.element(pressed).toHaveLength(1);
  await expect.element(pressed).toHaveAccessibleName('Lines');
  await expect.element(tile(studio, 'Area')).toHaveAttribute('aria-pressed', 'false');
});

test('Scatter is disabled with a reason when only one column is numeric', async () => {
  const studio = await renderStudio({ hash: chartType });
  const scatter = tile(studio, 'Scatter');
  await expect.element(scatter).toHaveAccessibleDescription(/Needs two numeric columns/);
  await expect.element(scatter).toBeDisabled();
  await expect.element(tile(studio, 'Lines')).toHaveAttribute('aria-pressed', 'true');
  await expect
    .element(preview(studio).getByRole('img', { name: /^Line chart showing/ }))
    .toBeVisible();
});

test('the suggestions row precedes the gallery', async () => {
  const studio = await renderStudio({ hash: chartType });
  const row = await suggestions(studio).findElement();
  const firstGroup = await studio.getByRole('group', { name: 'Bars and columns' }).findElement();
  expect(row.getBoundingClientRect().top).toBeLessThan(firstGroup.getBoundingClientRect().top);
});

test('a suggestion applies its encoding and preserves the chart text', async () => {
  const studio = await renderStudio({ hash: chartType });
  const before = await readDocument(studio);
  await select(studio, /What do you want to show\?$/, 'Change over time');
  await select(studio, /\bDate$/, 'year');
  await select(studio, /\bMeasure$/, 'revenue');
  await select(studio, /Series \(optional\)$/, 'company');
  await suggestions(studio)
    .getByRole('button', { name: 'Give every series its own space', exact: true })
    .click();
  const after = await readDocument(studio);
  expect(after).toMatchObject({ encoding: { facet: { field: 'company' } } });
  expect(after.chrome).toEqual(before.chrome);
});

test('choosing Area changes the chart and Undo restores Lines', async () => {
  const studio = await renderStudio({ hash: chartType });
  await tile(studio, 'Area').click();
  await expect.element(tile(studio, 'Area')).toHaveAttribute('aria-pressed', 'true');
  await expect
    .element(preview(studio).getByRole('img', { name: /^Area chart showing/ }))
    .toBeVisible();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(tile(studio, 'Lines')).toHaveAttribute('aria-pressed', 'true');
  await expect
    .element(preview(studio).getByRole('img', { name: /^Line chart showing/ }))
    .toBeVisible();
});

test('choosing a new composition preserves the chart title and data', async () => {
  const studio = await renderStudio({ hash: chartType });
  const { chrome, data } = await readDocument(studio);
  await tile(studio, 'Area').click();
  await expect.element(tile(studio, 'Area')).toHaveAttribute('aria-pressed', 'true');
  await expect
    .element(preview(studio).getByText('Amazon pulls away from its peers', { exact: true }))
    .toBeVisible();
  const after = await readDocument(studio);
  expect(after.chrome?.title).toEqual(chrome?.title);
  expect(after.data).toEqual(data);
});

test('Bars explains why the chosen fields cannot make a bar chart', async () => {
  const studio = await renderStudio({ hash: chartType });
  await select(studio, /Horizontal field$/, 'company');
  await select(studio, /Vertical field$/, 'company');
  await tile(studio, 'Bars').click();
  await expect
    .element(studio.getByRole('tabpanel').getByRole('alert'))
    .toHaveTextContent('Choose at least one numeric measure.');
  await expect.element(tile(studio, 'Bars')).toHaveAttribute('aria-pressed', 'false');
  await expect
    .element(preview(studio).getByRole('img', { name: /^Line chart showing/ }))
    .toBeVisible();
});

test('Apply composition updates the fields of the current Bars chart', async () => {
  const studio = await renderStudio();
  await goToStep(studio, 'Data');
  await studio.getByRole('button', { name: 'Import data', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Start with your data', exact: true });
  await dialog
    .getByRole('textbox', { name: 'Or paste data', exact: true })
    .fill('region,value,other\nA,10,5\nB,30,7');
  await select(studio, /Import action$/, 'Start a new chart');
  await dialog.getByRole('button', { name: 'Preview your data', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await goToStep(studio, 'Visualize');
  await studio.getByRole('tab', { name: 'Chart type', exact: true }).click();
  await tile(studio, 'Bars').click();
  await select(studio, /Vertical field$/, 'other');
  await studio.getByRole('button', { name: 'Apply composition', exact: true }).click();
  expect(await readDocument(studio)).toMatchObject({
    encoding: { y: { field: 'other' } },
  });
  await expect.element(tile(studio, 'Bars')).toHaveAttribute('aria-pressed', 'true');
  await expect
    .element(preview(studio).getByRole('img', { name: /^Bar chart showing/ }))
    .toBeVisible();
});

test('chart type choices survive leaving for Data and coming back', async () => {
  const studio = await renderStudio({ hash: chartType });
  await select(studio, /What do you want to show\?$/, 'Change over time');
  await select(studio, /\bDate$/, 'year');
  await goToStep(studio, 'Data');
  await goToStep(studio, 'Visualize');
  await expect
    .element(studio.getByRole('button', { name: /What do you want to show\?$/ }))
    .toHaveTextContent('Change over time');
  await expect.element(studio.getByRole('button', { name: /\bDate$/ })).toHaveTextContent('year');
});
