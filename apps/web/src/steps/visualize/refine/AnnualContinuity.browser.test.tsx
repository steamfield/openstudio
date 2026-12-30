/** An annual check reads the plotted series. Only adding the note edits the document. */
import { refineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { expect, test } from 'vitest';
import { expectUndo, readChartDocument } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';

const rows = 'year,company,revenue\n2019,Maryland,3\n2021,Maryland,6\n2019,Utah,4\n2021,Utah,9';
const gap = 'Maryland is missing 2020. Utah is missing 2020.';

test('Checking annual observations from the keyboard lists each gap without editing the chart', async () => {
  const studio = await renderStudio({ project: refineProject('line', rows) });
  await expect
    .element(studio.getByText('Horizontal spacing follows elapsed time.', { exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByText('Maryland is missing 2020.', { exact: true }))
    .not.toBeInTheDocument();
  const check = studio.getByRole('button', { name: 'Check for missing years' });
  ((await check.findElement()) as HTMLElement).focus();
  await studio.userEvent.keyboard('{Enter}');
  await expect
    .element(studio.getByRole('button', { name: 'Hide annual check' }))
    .toHaveAttribute('aria-pressed', 'true');
  await expect
    .element(studio.getByText('Maryland is missing 2020.', { exact: true }))
    .toBeVisible();
  await expect.element(studio.getByText('Utah is missing 2020.', { exact: true })).toBeVisible();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('Adding the disclosure preserves the authored footer, rows and settings through Undo', async () => {
  const project = refineProject('line', rows);
  project.spec.chrome = {
    ...project.spec.chrome,
    footer: { text: 'Survey.\n', style: { color: '#123456' } },
  };
  const studio = await renderStudio({ project });
  const before = await readChartDocument(studio);
  await studio.getByRole('button', { name: 'Check for missing years' }).click();
  const add = studio.getByRole('button', { name: 'Add to chart notes' });
  await add.click();
  const text = `Survey.\n${gap}`;
  await expectUndo(studio, `Set the notes to “Survey. ${gap}”`);
  await expect.element(add).toBeDisabled();
  expect(await readChartDocument(studio)).toEqual({
    ...before,
    chrome: { ...before.chrome, footer: { text, style: { color: '#123456' } } },
  });
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await readChartDocument(studio)).toEqual(before);
});

test('a source identity cannot become a proposed public note', async () => {
  const project = refineProject('line', rows);
  project.sourceFields = { ...project.sourceFields, company: { type: 'text', role: 'identity' } };
  const studio = await renderStudio({ project });
  await studio.getByRole('button', { name: 'Check for missing years' }).click();
  await expect
    .element(
      studio.getByText(
        'The annual check is withheld because the chart uses a hidden or identity column.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Add to chart notes' }))
    .not.toBeInTheDocument();
});

test.each([
  '2024-01,A,2\n2024-02,A,4\n2024-03,A,3',
  '2024-01-01,A,2\n2024-02-01,A,4\n2024-03-01,A,3',
])('a monthly line explains spacing without offering an annual check (%#)', async (data) => {
  const studio = await renderStudio({
    project: refineProject('line', `year,company,revenue\n${data}`),
  });
  await expect
    .element(studio.getByText('Horizontal spacing follows elapsed time.', { exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Check for missing years' }))
    .not.toBeInTheDocument();
});
