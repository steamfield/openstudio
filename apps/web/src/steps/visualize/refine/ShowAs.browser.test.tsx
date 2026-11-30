import { newProject } from '@openstudio/core/project';
import {
  BROKEN_LOGO,
  countriesProject,
  countriesTable,
} from '@openstudio/core/test/table-fixtures';
import { expect, test } from 'vitest';
import { renderStudio } from '../../../test/studio';
import { chooseSample, preview, type Studio, select } from '../../../test/visualize-step';

const tableSample = 'The details matter';
const showAs = /Show as$/;

/** Opens a column's settings by pressing its heading in the Columns list. */
async function openColumn(studio: Studio, heading: string) {
  await studio
    .getByRole('grid', { name: 'Columns', exact: true })
    .getByRole('row', { name: heading, exact: true })
    .getByRole('button', { name: heading, exact: true })
    .click();
}

/** The "Show as" trigger of the column section that is open. */
function showAsControl(studio: Studio) {
  return studio.getByRole('button', { name: showAs });
}

/** The computed background of the first element the locator finds. */
async function backgroundOf(cell: { findElement(): Promise<Element> }): Promise<string> {
  return getComputedStyle(await cell.findElement()).backgroundColor;
}

test('Show as on the Price column lists the eight options and disables the four its numbers cannot support', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, tableSample);
  await openColumn(studio, 'Price');
  await showAsControl(studio).click();

  const options = studio.getByRole('listbox').getByRole('option');
  await expect.element(options).toHaveLength(8);
  const expected = [
    ['Text', null],
    ['Bar', null],
    ['Heatmap', null],
    ['Change', null],
    ['Sparkline', 'Needs number lists'],
    ['Image', 'Needs image links'],
    ['Flag', 'Needs country codes'],
    ['Colored category', 'Needs 6 or fewer values'],
  ] as const;
  for (const [index, [label, hint]] of expected.entries()) {
    const option = options.nth(index);
    await expect.element(option).toHaveAccessibleName(label);
    if (hint === null) {
      await expect.element(option).not.toHaveAttribute('aria-disabled', 'true');
    } else {
      await expect.element(option).toHaveAttribute('aria-disabled', 'true');
      await expect.element(option).toHaveAccessibleDescription(hint);
      await expect
        .element(studio.getByRole('listbox').getByText(hint, { exact: true }))
        .toBeVisible();
    }
  }
});

test('choosing Colored category for Sector colors the Technology chips and leaves a named undo step', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, tableSample);
  const technology = preview(studio)
    .getByRole('gridcell', { name: 'Technology', exact: true })
    .first()
    .getByText('Technology', { exact: true });
  await expect.element(technology).toBeVisible();
  const before = await backgroundOf(technology);

  await openColumn(studio, 'Sector');
  await select(studio, showAs, 'Colored category');

  await expect.poll(() => backgroundOf(technology)).not.toBe(before);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect
    .element(undo)
    .toHaveAccessibleDescription('Show the Sector column as colored categories');
});

test('choosing Image for Logo draws an image per loadable Logo link in place of the link text', async () => {
  const studio = await renderStudio({ project: countriesProject() });
  const logoText = preview(studio).getByText(/^data:image\/png;base64,/);
  await expect.element(logoText.first()).toBeVisible();
  await expect.element(preview(studio).getByRole('gridcell').getByRole('img')).toHaveLength(0);

  await openColumn(studio, 'Logo');
  await select(studio, showAs, 'Image');

  // The one undecodable link draws OpenChart's empty placeholder rather than a broken image.
  const loadable = countriesTable.data.filter(({ logo }) => logo !== BROKEN_LOGO);
  await expect
    .element(preview(studio).getByRole('gridcell').getByRole('img'))
    .toHaveLength(loadable.length);
  await expect.element(logoText).toHaveLength(0);
});

test('choosing Flag for Code shows the flag emoji in place of the code', async () => {
  const studio = await renderStudio({ project: countriesProject() });
  const code = preview(studio).getByText('FR', { exact: true });
  await expect.element(code).toBeVisible();

  await openColumn(studio, 'Code');
  await select(studio, showAs, 'Flag');

  await expect.element(preview(studio).getByText('🇫🇷', { exact: true })).toBeVisible();
  await expect.element(code).not.toBeInTheDocument();
});

test('the Recent trend column reads Sparkline as chosen', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, tableSample);
  await openColumn(studio, 'Recent trend');
  await expect.element(showAsControl(studio)).toHaveTextContent('Sparkline');
});

test('a Bar column over text shows Bar chosen with its reason, and choosing Text clears the reason', async () => {
  const seeded = newProject({
    ...countriesTable,
    columns: countriesTable.columns.map((column) =>
      column.key === 'country' ? { ...column, bar: {} } : column,
    ),
  });
  const studio = await renderStudio({ project: seeded });
  await openColumn(studio, 'Country');
  const reason = studio.getByText('Bar needs a column of numbers.', { exact: true });

  await expect.element(showAsControl(studio)).toHaveTextContent('Bar');
  await expect.element(reason).toBeVisible();

  await select(studio, showAs, 'Text');

  await expect.element(showAsControl(studio)).toHaveTextContent('Text');
  await expect.element(reason).not.toBeInTheDocument();
});
