/** Checks for labels hidden by text notes on the drawn chart. */
import { expect, test } from 'vitest';
import { bar } from '../../test/branches';
import { RENDERED_DOWNLOAD } from '../../test/document-menu';
import { branchesProject } from '../../test/fixtures/branches-projects';
import { renderStudio } from '../../test/studio';
import { goToStep, preview } from '../../test/visualize-step';

const message = 'North rebounded after the new store opened in March, the biggest since 2019';
const rows = [
  { Branch: 'North', Visits: 80 },
  { Branch: 'South', Visits: 100 },
  { Branch: 'East', Visits: 40 },
  { Branch: 'West', Visits: null },
];

test('Checks names a note covering the next column', async () => {
  const studio = await renderStudio({ project: branchesProject('column', rows) });
  await bar(studio, 'North: 80').click();
  await studio.getByRole('textbox', { name: 'Note on North' }).fill(message);
  await studio.getByRole('button', { name: 'Add note to North' }).click();
  await expect.element(preview(studio).getByText(/North rebounded/)).toBeInTheDocument();
  await goToStep(studio, 'Publish');
  await studio.getByRole('button', { name: /^Checks/ }).click();
  await expect
    .element(
      studio.getByText(`The note “${message}” covers a mark. Move the note or shorten it.`, {
        exact: true,
      }),
    )
    .toBeVisible();
});

test('Instagram portrait names a note covering a data label in the live and exported previews', async () => {
  const studio = await renderStudio({ project: branchesProject('bar', rows) });
  await bar(studio, 'East: 40').click();
  await studio.getByRole('textbox', { name: 'Note on East' }).fill(message);
  await studio.getByRole('button', { name: 'Add note to East' }).click();
  await studio
    .getByRole('radiogroup', { name: 'Preview mode' })
    .getByText('Social', { exact: true })
    .click();
  await studio.getByRole('button', { name: /^Move label North rebounded/ }).click();
  await studio.userEvent.keyboard('{Shift>}{ArrowRight>5/}{ArrowUp>4/}{/Shift}');
  const warning = studio.getByText(
    `Instagram portrait. The note “${message}” covers a data label. Move the note or shorten it.`,
    { exact: true },
  );
  await expect.element(warning).toBeVisible();
  await goToStep(studio, 'Publish');
  // The export preview is an image rendered off screen.
  await expect
    .element(
      studio.getByRole('img', { name: 'Instagram portrait export preview' }),
      RENDERED_DOWNLOAD,
    )
    .toBeVisible();
  await expect.element(warning).toBeVisible();
});
