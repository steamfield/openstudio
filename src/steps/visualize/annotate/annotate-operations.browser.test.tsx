import { expect, test } from 'vitest';
import { renderStudio } from '../../../test/studio';
import { preview } from '../visualize.browser';

test('adding Peak leaves a named undo step', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate' });
  const callout = studio.getByRole('radio', { name: 'Text callout', exact: true });
  (await callout.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  for (const [name, value] of [
    ['X anchor', '2022-01-01'],
    ['Y anchor', '300'],
    ['Annotation text', 'Peak'],
  ]) {
    await studio.getByRole('textbox', { name, exact: true }).fill(value);
  }
  await studio.getByRole('button', { name: 'Add annotation', exact: true }).click();
  const note = preview(studio).getByText('Peak', { exact: true });
  await expect.element(note).toBeVisible();

  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Add the note “Peak”');
  await undo.click();
  await expect.element(note).not.toBeInTheDocument();
});
