/** The Publish check for table image links that do not load, in the rendered editor. */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { newProject } from '@openstudio/core/project';
import { BROKEN_LOGO, countriesTable } from '@openstudio/core/test/table-fixtures';
import { expect, test } from 'vitest';
import { editCell } from '../../test/grid';
import { renderStudio } from '../../test/studio';

const NOT_LOADED = '1 of 8 images in the Logo column did not load. Fix the links in Data.';
const GEOMETRY_REVIEW =
  'Check this map or table at each preview size and try navigating it with the keyboard.';
const BROKEN_LOGO_ROW = countriesTable.data.findIndex((row) => row.logo === BROKEN_LOGO) + 1;
const VALID_LOGO = String(countriesTable.data[0].logo);

/** The countries table with Logo shown as Image, or as plain text when `asImage` is false. */
function countries(asImage: boolean): TableSpec {
  return {
    ...structuredClone(countriesTable),
    columns: countriesTable.columns.map((column) =>
      column.key === 'logo' && asImage ? { ...column, image: {} } : column,
    ),
  };
}

async function openPublish(spec: TableSpec) {
  const studio = await renderStudio({ project: newProject(spec), hash: '#/publish' });
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  return studio;
}

type Studio = Awaited<ReturnType<typeof openPublish>>;

function checks(studio: Studio) {
  return studio.getByRole('region', { name: 'Checks', exact: true });
}

test('Publish lists the image that does not load, and drops it once the link is fixed', async () => {
  const studio = await openPublish(countries(true));
  await expect.element(checks(studio).getByText(GEOMETRY_REVIEW)).toBeVisible();
  await expect.element(checks(studio).getByText(NOT_LOADED)).toBeVisible();

  await studio.getByRole('link', { name: 'Data', exact: true }).click();
  await editCell(studio, 'logo', BROKEN_LOGO_ROW, VALID_LOGO);
  await studio.getByRole('link', { name: /^Publish/ }).click();
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();

  await expect.element(checks(studio).getByText(GEOMETRY_REVIEW)).toBeVisible();
  await expect.element(checks(studio).getByText(NOT_LOADED)).not.toBeInTheDocument();
});

test('Publish does not say no issues were found while it lists an image warning', async () => {
  const studio = await openPublish(countries(true));
  await expect.element(checks(studio).getByText(NOT_LOADED)).toBeVisible();
  await expect.element(checks(studio).getByText(/^No issues found/)).not.toBeInTheDocument();
});

test('Publish lists no image check for a table with no Image column', async () => {
  const studio = await openPublish(countries(false));
  await expect.element(checks(studio).getByText(/Check this map or table/)).toBeVisible();
  expect(
    checks(studio)
      .getByText(/Check this map or table/)
      .element().textContent,
  ).not.toContain('Cartesian');
  await expect.element(checks(studio).getByText(GEOMETRY_REVIEW)).toBeVisible();
  await expect.element(checks(studio).getByText(/images in the/)).not.toBeInTheDocument();
});
