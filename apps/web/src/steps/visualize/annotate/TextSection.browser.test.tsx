/** Source links and accessible descriptions are edited in the Text section. */

import { newProject } from '@openstudio/core/project';
import { ratesTable } from '@openstudio/core/test/fixtures/phase-3-projects';
import { describe, expect, test } from 'vitest';
import { paste } from '../../../test/clipboard';
import { expectUndo, readChartDocument } from '../../../test/refine-controls';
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

/** Undo removes the source hyperlink without changing its name. */
describe('source hyperlink undo and refusal', () => {
  test('a project change resets a rejected source link together with its error', async () => {
    const studio = await renderStudio({ hash: '#/visualize/annotate' });
    const before = await readChartDocument(studio);
    const link = studio.getByRole('textbox', { name: 'Source link', exact: true });
    await link.fill('ftp://x');
    await studio.userEvent.tab();
    await expect
      .element(studio.getByRole('alert'))
      .toHaveTextContent('Enter a link that starts with http:// or https://.');
    await studio.getByRole('textbox', { name: 'Byline', exact: true }).fill('Graphics desk');
    await studio.userEvent.tab();
    await expect.element(link).toHaveValue('');
    await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
    await expect.element(link).not.toHaveAttribute('aria-invalid', 'true');
    await expectUndo(studio, 'Set the byline to “Graphics desk”');
    expect(await readChartDocument(studio)).toEqual({
      ...before,
      chrome: { ...before.chrome, byline: 'Graphics desk' },
    });
  });

  test('undoing a source link restores plain source text', async () => {
    const studio = await renderStudio({ hash: '#/visualize/annotate' });
    await expect
      .element(studio.getByRole('textbox', { name: 'Source link', exact: true }))
      .toBeVisible();
    await studio
      .getByRole('textbox', { name: 'Source link', exact: true })
      .fill('https://ex.org/a');
    await studio.userEvent.tab();
    const source = preview(studio).getByRole('link', { name: /Source:/ });
    await expect.element(source).toHaveAttribute('href', 'https://ex.org/a');
    const text = (await source.findElement()).textContent ?? '';
    await studio.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.element(source).not.toBeInTheDocument();
    await expect.element(preview(studio).getByText(text, { exact: true })).toBeVisible();
  });

  test('restoring the saved source link clears a refusal', async () => {
    const studio = await renderStudio({ hash: '#/visualize/annotate' });
    const link = studio.getByRole('textbox', { name: 'Source link', exact: true });
    await expect.element(link).toBeVisible();
    await link.fill('ftp://x');
    await studio.userEvent.tab();
    await expect
      .element(studio.getByRole('alert'))
      .toHaveTextContent('Enter a link that starts with http:// or https://.');
    await link.fill('');
    await studio.userEvent.tab();
    await expect.element(studio.getByRole('alert')).not.toBeInTheDocument();
  });
});

describe('text normalization and alt text', () => {
  test('multiline text is normalized when committed', async () => {
    const studio = await renderStudio({ hash: '#/visualize/annotate' });
    for (const name of ['Description', 'Notes', 'Alt text']) {
      await studio.getByRole('textbox', { name, exact: true }).fill('First\r\nSecond');
      await studio.userEvent.tab();
    }
    expect(await readDocument(studio)).toMatchObject({
      chrome: { subtitle: 'First\nSecond', footer: 'First\nSecond' },
      a11y: { description: 'First\nSecond' },
    });
  });

  test('pasted line breaks in single-line fields become spaces', async () => {
    const studio = await renderStudio({ hash: '#/visualize/annotate' });
    for (const name of ['Title', 'Source name', 'Byline']) {
      const field = studio.getByRole('textbox', { name, exact: true });
      await field.fill('');
      const element = await field.findElement();
      element.focus();
      await paste(element, 'First\r\nSecond\nThird');
      await studio.userEvent.tab();
    }
    expect(await readDocument(studio)).toMatchObject({
      chrome: {
        title: 'First Second Third',
        source: 'First Second Third',
        byline: 'First Second Third',
      },
    });
  });

  test('whitespace alt text resets the field to its automatic placeholder', async () => {
    const studio = await renderStudio({ hash: '#/visualize/annotate' });
    const alt = studio.getByRole('textbox', { name: 'Alt text', exact: true });
    await expect.element(alt).toHaveValue('');
    await alt.fill('   ');
    await studio.userEvent.tab();
    await expect.element(alt).toHaveValue('');
  });
});
