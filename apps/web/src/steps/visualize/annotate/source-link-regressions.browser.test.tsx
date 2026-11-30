/** Undo removes the source hyperlink without changing its name. */
import { expect, test } from 'vitest';
import { expectUndo, readChartDocument } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { preview } from '../../../test/visualize-step';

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
  await studio.getByRole('textbox', { name: 'Source link', exact: true }).fill('https://ex.org/a');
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
