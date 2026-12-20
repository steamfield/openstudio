/** A static editor has no session tag. Only the server can confirm a remembered sign-in. */
import { expect, test } from 'vitest';
import { demoMember } from '../test/demo';
import { renderStudio } from '../test/studio';

test('the static editor finds a confirmed member without a server tag', async () => {
  const studio = await renderStudio({
    hash: '#/',
    empty: true,
    beforeMount: async () => {
      await demoMember();
    },
  });
  await expect.element(studio.getByRole('button', { name: 'Ada', exact: true })).toBeVisible();
  await studio.getByRole('button', { name: 'Ada', exact: true }).click();
  await expect.element(studio.getByText('ada@example.org', { exact: true })).toBeVisible();
});
