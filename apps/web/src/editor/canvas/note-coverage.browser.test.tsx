/** Checks for text notes that obscure labels and reference lines outside the plot. */

import { updateSpec } from '@openstudio/core/project';
import { singleLineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { expect, test } from 'vitest';
import { addTypedNote } from '../../test/annotate-step';
import { bar } from '../../test/branches';
import { goToTab } from '../../test/data-step';
import { RENDERED_DOWNLOAD } from '../../test/document-menu';
import { branchesProject } from '../../test/fixtures/branches-projects';
import { readChartDocument, typeNumber } from '../../test/refine-controls';
import { renderStudio } from '../../test/studio';
import { goToStep, preview } from '../../test/visualize-step';
import { publishedCopies } from '../commands/published-copies.test-support';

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

test('a target above the data is drawn in preview, SVG and embed until a fixed range excludes it', async () => {
  const project = singleLineProject();
  const studio = await renderStudio({ project, hash: '#/visualize/annotate' });
  await addTypedNote(studio, { kind: 'Line', anchors: ['400'], text: 'Target' });
  const spec = await readChartDocument(studio);
  const { image, host } = await publishedCopies(updateSpec(project, spec));
  for (const root of [await preview(studio).findElement(), image, host]) {
    const target = Array.from(root.getElementsByTagName('g')).find(
      (g) => g.textContent === 'Target',
    );
    const line = target?.getElementsByTagName('line')[0];
    if (!line) throw new Error('Expected a line labelled Target.');
    const y = Number(line.getAttribute('y1'));
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y).toBeLessThan(line.ownerSVGElement?.viewBox.baseVal.height ?? 0);
    expect(Number(line.getAttribute('y2'))).toBe(y);
  }
  await goToTab(studio, 'Refine');
  await typeNumber(studio, 'Range minimum', '0');
  await typeNumber(studio, 'Range maximum', '100');
  await expect
    .element(preview(studio).getByText('Target', { exact: true }))
    .not.toBeInTheDocument();
  await goToStep(studio, 'Publish');
  await studio.getByRole('button', { name: 'Go to Checks', exact: true }).click();
  const checks = studio.getByRole('region', { name: 'Checks', exact: true });
  await expect
    .element(
      checks.getByText(
        'Annotation 1 ("Target") is not drawn: 400 is outside the y axis domain (0 to 100).',
        { exact: true },
      ),
    )
    .toBeVisible();
  await goToStep(studio, 'Visualize');
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(preview(studio).getByText('Target', { exact: true })).toBeVisible();
});
