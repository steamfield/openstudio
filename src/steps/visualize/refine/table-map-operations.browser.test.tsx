/** Named undo for table and map Refine controls in the rendered editor. */

import { expect, test } from 'vitest';
import { newProject } from '../../../core/project';
import { ratesTable } from '../../../test/fixtures/phase-3-projects';
import { renderStudio } from '../../../test/studio';
import {
  chooseSample,
  preview,
  readDocument,
  sectionHead,
  select,
} from '../../../test/visualize-step';

const repeatedRateTable = {
  ...ratesTable,
  columns: [...ratesTable.columns, { key: 'Rate', label: 'Change rate' }],
};

test('moving Rate before Year leaves a named undo step', async () => {
  const studio = await renderStudio({ project: newProject(ratesTable) });
  const headings = preview(studio).getByRole('columnheader');
  await expect.element(headings.nth(0)).toHaveAccessibleName(/^Year\b/);
  await sectionHead(studio, 'Rate Column').click();
  await studio.getByRole('button', { name: 'Move column earlier', exact: true }).click();
  await expect.element(headings.nth(0)).toHaveAccessibleName(/^Rate\b/);

  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Move the Rate column earlier');
  await undo.click();
  await expect.element(headings.nth(0)).toHaveAccessibleName(/^Year\b/);
});

test('renaming a second column for Rate leaves the first heading alone', async () => {
  const studio = await renderStudio({ project: newProject(repeatedRateTable) });
  const headings = preview(studio).getByRole('columnheader');
  await expect.element(headings.nth(1)).toHaveAccessibleName(/^Rate\b/);
  await expect.element(headings.nth(2)).toHaveAccessibleName(/^Change rate\b/);

  await sectionHead(studio, 'Change rate Column').click();
  await studio.getByRole('textbox', { name: 'Column heading', exact: true }).fill('Rate change');
  await studio.userEvent.tab();

  await expect.element(headings.nth(1)).toHaveAccessibleName(/^Rate$/);
  await expect.element(headings.nth(2)).toHaveAccessibleName(/^Rate change\b/);
});

test('an open column keeps its controls open when moved ahead of a column for the same field', async () => {
  const studio = await renderStudio({ project: newProject(repeatedRateTable) });
  const headings = preview(studio).getByRole('columnheader');
  const rate = sectionHead(studio, 'Rate Column');
  const changeRate = sectionHead(studio, 'Change rate Column');
  const headingInput = studio.getByRole('textbox', { name: 'Column heading', exact: true });
  await expect.element(headings.nth(1)).toHaveAccessibleName(/^Rate$/);
  await expect.element(headings.nth(2)).toHaveAccessibleName(/^Change rate\b/);
  await changeRate.click();
  await expect.element(headingInput).toHaveValue('Change rate');
  await expect.element(rate).toHaveAttribute('aria-expanded', 'false');

  await studio.getByRole('button', { name: 'Move column earlier', exact: true }).click();

  await expect.element(headings.nth(1)).toHaveAccessibleName(/^Change rate\b/);
  await expect.element(headings.nth(2)).toHaveAccessibleName(/^Rate$/);
  await expect.element(changeRate).toHaveAttribute('aria-expanded', 'true');
  await expect.element(rate).toHaveAttribute('aria-expanded', 'false');
  await expect.element(headingInput).toHaveValue('Change rate');

  await headingInput.fill('Rate change');
  await studio.userEvent.tab();
  await expect.element(headings.nth(1)).toHaveAccessibleName(/^Rate change\b/);
  await expect.element(headings.nth(2)).toHaveAccessibleName(/^Rate$/);
  await expect
    .element(sectionHead(studio, 'Rate change Column'))
    .toHaveAttribute('aria-expanded', 'true');
});

test('restoring automatic map number format leaves a named undo step', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A geographic lens');
  const before = await readDocument(studio);
  if (!('type' in before) || before.type !== 'map' || !before.encoding.color)
    throw new Error('Expected a map with a color encoding.');
  const { format, ...color } = before.encoding.color;
  expect(format).toBe('$,.0f');

  await select(studio, /Number format$/, 'Automatic');
  expect(await readDocument(studio)).toEqual({
    ...before,
    encoding: { ...before.encoding, color },
  });

  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Use the automatic map number format');
  await undo.click();
  expect(await readDocument(studio)).toEqual(before);
});
