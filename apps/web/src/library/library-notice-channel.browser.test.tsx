/** A notice posted to the app channel reaches the library already on screen. */

import { expect, test } from 'vitest';
import { showAppNotice } from '../app/notices';
import { renderStudio } from '../test/studio';

test('a notice posted while the library is open shows without losing the typed search', async () => {
  const studio = await renderStudio({ hash: '#/' });
  const search = studio.getByRole('textbox', { name: 'Search by title' });
  await studio.userEvent.type(search, 'rev');

  showAppNotice({ message: 'Your latest edits to Annual Revenue were not saved.' });

  await expect
    .element(studio.getByText('Your latest edits to Annual Revenue were not saved.'))
    .toBeVisible();
  await expect.element(search).toHaveValue('rev');
});
