import type { TableSpec } from '@opendata-ai/openchart-core';
import { updateSpec } from '@openstudio/core/project';
import { countriesProject } from '@openstudio/core/test/table-fixtures';
import { expect, test } from 'vitest';
import { renderStudio } from '../../../test/studio';
import { preview, readDocument, type Studio, select } from '../../../test/visualize-step';

const dateFormat = /Date format$/;
const numberFormat = /Number format$/;

/** Opens a column's settings by pressing its heading in the Columns list. */
async function openColumn(studio: Studio, heading: string) {
  await studio
    .getByRole('grid', { name: 'Columns', exact: true })
    .getByRole('row', { name: heading, exact: true })
    .getByRole('button', { name: heading, exact: true })
    .click();
}

/** The first Joined cell, whose France row is 1958-01-01 in the fixture. */
function firstJoinedCell(studio: Studio, text: string) {
  return preview(studio).getByRole('gridcell', { name: text, exact: true }).first();
}

test('the Joined column offers Automatic and four date formats', async () => {
  const studio = await renderStudio({ project: countriesProject() });
  await openColumn(studio, 'Joined');
  await studio.getByRole('button', { name: dateFormat }).click();

  const options = studio.getByRole('listbox').getByRole('option');
  await expect.element(options).toHaveLength(5);
  const labels = ['Automatic', '2024-03-15', 'Mar 15, 2024', 'Mar 2024', '2024'];
  for (const [index, label] of labels.entries()) {
    await expect.element(options.nth(index)).toHaveAccessibleName(label);
  }
});

test('choosing Mar 2024 formats the Joined cells, names the undo step, and Automatic restores the cells', async () => {
  const studio = await renderStudio({ project: countriesProject() });
  await expect.element(firstJoinedCell(studio, '1958-01-01')).toBeVisible();

  await openColumn(studio, 'Joined');
  await select(studio, dateFormat, 'Mar 2024');

  await expect.element(firstJoinedCell(studio, 'Jan 1958')).toBeVisible();
  const joined = (await readDocument(studio)) as { columns: { key: string }[] };
  expect(joined.columns.find(({ key }) => key === 'joined')).toEqual({
    key: 'joined',
    label: 'Joined',
    priority: 2,
    format: '%b %Y',
    type: 'temporal',
  });
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('Set the Joined column format to “%b %Y”');

  await select(studio, dateFormat, 'Automatic');

  await expect.element(firstJoinedCell(studio, '1958-01-01')).toBeVisible();
  const restored = (await readDocument(studio)) as { columns: { key: string }[] };
  expect(restored.columns.find(({ key }) => key === 'joined')).toEqual({
    key: 'joined',
    label: 'Joined',
    priority: 2,
  });
});

test('a number column keeps Number format and shows no Date format', async () => {
  const studio = await renderStudio({ project: countriesProject() });
  await openColumn(studio, 'Population');

  await expect.element(studio.getByRole('button', { name: numberFormat })).toBeVisible();
  await expect.element(studio.getByRole('button', { name: dateFormat })).not.toBeInTheDocument();
});

test('a text column shows neither Number format nor Date format', async () => {
  const studio = await renderStudio({ project: countriesProject() });
  await openColumn(studio, 'Country');

  await expect.element(studio.getByRole('button', { name: /Show as$/ })).toBeVisible();
  await expect.element(studio.getByRole('button', { name: numberFormat })).not.toBeInTheDocument();
  await expect.element(studio.getByRole('button', { name: dateFormat })).not.toBeInTheDocument();
});

test('the Joined column shows Date format in place of Number format', async () => {
  const studio = await renderStudio({ project: countriesProject() });
  await openColumn(studio, 'Joined');

  await expect.element(studio.getByRole('button', { name: dateFormat })).toBeVisible();
  await expect.element(studio.getByRole('button', { name: numberFormat })).not.toBeInTheDocument();
});

test('a number format left on a date column shows as Automatic, with no Custom option', async () => {
  const project = countriesProject();
  const spec = project.spec as TableSpec;
  const columns = spec.columns.map((column) =>
    column.key === 'joined' ? { ...column, format: ',.0f' } : column,
  );
  const studio = await renderStudio({ project: updateSpec(project, { ...spec, columns }) });
  await openColumn(studio, 'Joined');

  const trigger = studio.getByRole('button', { name: dateFormat });
  await expect.element(trigger).toHaveTextContent('Automatic');
  await trigger.click();
  await expect.element(studio.getByRole('listbox').getByRole('option')).toHaveLength(5);
});
