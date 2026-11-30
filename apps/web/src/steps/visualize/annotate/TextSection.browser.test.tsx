/** Source links and accessible descriptions are edited in the Text section. */

import { newProject } from '@openstudio/core/project';
import { ratesTable } from '@openstudio/core/test/fixtures/phase-3-projects';
import { expect, test } from 'vitest';
import { renderStudio } from '../../../test/studio';
import { goToStep, preview, readDocument } from '../../../test/visualize-step';

test('Source link follows Source name with help and renders as a link on Publish', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  await expect
    .element(studio.getByRole('textbox', { name: 'Alt text', exact: true }))
    .toBeVisible();
  const source = studio.getByRole('textbox', { name: 'Source name', exact: true });
  const link = studio.getByRole('textbox', { name: 'Source link', exact: true });
  await expect.element(link).toBeVisible();
  const sourceElement = await source.findElement();
  const linkElement = await link.findElement();
  expect(
    sourceElement.compareDocumentPosition(linkElement) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  await expect
    .element(link)
    .toHaveAccessibleDescription('Readers can follow the source name to this page.');
  await source.fill('BLS');
  await link.fill('https://ex.org/a');
  await studio.userEvent.tab();
  await goToStep(studio, 'Publish');
  await expect
    .element(preview(studio).getByRole('link', { name: /BLS/ }))
    .toHaveAttribute('href', 'https://ex.org/a');
});
test('a source protocol refusal is inline and keeps the document', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  await expect
    .element(studio.getByRole('textbox', { name: 'Alt text', exact: true }))
    .toBeVisible();
  const before = await readDocument(studio);
  await expect
    .element(studio.getByRole('textbox', { name: 'Source link', exact: true }))
    .toBeVisible();
  await studio.getByRole('textbox', { name: 'Source link', exact: true }).fill('ftp://x');
  await studio.userEvent.tab();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent('Enter a link that starts with http:// or https://.');
  expect(await readDocument(studio)).toEqual(before);
});
test('table alt text has no generated placeholder and does not add chart advice to Publish', async () => {
  const studio = await renderStudio({
    hash: '#/visualize/annotate',
    project: newProject(ratesTable),
  });
  await expect
    .element(studio.getByRole('textbox', { name: 'Alt text', exact: true }))
    .toBeVisible();
  const alt = studio.getByRole('textbox', { name: 'Alt text', exact: true });
  await expect.element(alt).not.toHaveAttribute('placeholder');
  await expect
    .element(alt)
    .toHaveAccessibleDescription('Screen readers read this before the table.');
  await alt.fill('Rates by year');
  await studio.userEvent.tab();
  expect(await readDocument(studio)).toMatchObject({ a11y: { description: 'Rates by year' } });
  await goToStep(studio, 'Publish');
  await expect
    .element(studio.getByText('Alt text is automatic. Write one in Annotate.', { exact: true }))
    .not.toBeInTheDocument();
});
