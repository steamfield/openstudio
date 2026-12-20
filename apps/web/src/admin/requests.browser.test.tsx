/** The request queue belongs to Members on the demo only. */
import { expect, test } from 'vitest';
import { demoMember } from '../test/demo';
import { renderStudio } from '../test/studio';

test('a demo administrator can open the empty queue on Members', async () => {
  await demoMember(true);
  const studio = await renderStudio({ hash: '#/admin/members' });
  await studio.getByRole('tab', { name: 'Requests', exact: true }).click();
  await expect.element(studio.getByText('No pending requests.', { exact: true })).toBeVisible();
});
