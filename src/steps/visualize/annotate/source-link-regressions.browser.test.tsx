/** Undo removes the source hyperlink without changing its name. */
import { expect, test } from 'vitest';
import { renderStudio } from '../../../test/studio';
import { preview } from '../../../test/visualize-step';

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
