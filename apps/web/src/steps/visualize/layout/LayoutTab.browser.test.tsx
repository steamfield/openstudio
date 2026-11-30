import { expect, test } from 'vitest';
import { renderStudio } from '../../../test/studio';
import { readDocument, select } from '../../../test/visualize-step';

test('turning Motion off disables document animation', async () => {
  const studio = await renderStudio({ hash: '#/visualize/layout' });
  await select(studio, /\bMotion$/, 'Off');
  expect(await readDocument(studio)).toMatchObject({ animation: false });
});

test('turning attribution on adds it to the document', async () => {
  const studio = await renderStudio({ hash: '#/visualize/layout' });
  const attribution = studio.getByRole('switch', { name: 'Include OpenChart attribution' });
  await expect.element(attribution).not.toBeChecked();
  (await attribution.findElement()).focus();
  await studio.userEvent.keyboard(' ');
  await expect.element(attribution).toBeChecked();
  expect(await readDocument(studio)).toMatchObject({ watermark: true });
});
