/** The JSON dialog shows fixed sentences for text it cannot use, never the parser's own message. */

import { expect, test } from 'vitest';
import { documentTrigger } from '../test/document-menu';
import { renderStudio } from '../test/studio';

test('malformed JSON shows a fixed sentence and keeps the typed text', async () => {
  const studio = await renderStudio();
  await documentTrigger(studio).click();
  await studio.getByRole('button', { name: 'View JSON', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Portable JSON document', exact: true });
  const json = dialog.getByRole('textbox', { name: 'JSON spec', exact: true });
  await json.fill('{"type": "line", ');

  await dialog.getByRole('button', { name: 'Apply document', exact: true }).click();

  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent('This is not valid JSON. Check it and try again.');
  await expect.element(json).toHaveValue('{"type": "line", ');
});
