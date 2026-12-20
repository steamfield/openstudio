/** Delivery changes the instructions, but every real invitation and reset remains copyable. */
import { expect, test } from 'vitest';
import { accountsServer } from '../test/local-server';
import { network } from '../test/network/browser';
import { forwardToServer, localRoute, STUDIO_V1 } from '../test/network/studio-server';
import { renderStudio } from '../test/studio';

test.each(['sent', 'failed'])(
  'Members reports %s mail for both one-time links',
  async (delivery) => {
    await accountsServer(
      delivery === 'failed'
        ? {
            env: {
              OPENSTUDIO_SMTP_HOST: '127.0.0.1',
              OPENSTUDIO_SMTP_PORT: '1',
              OPENSTUDIO_SMTP_FROM: 'sender@example.org',
            },
          }
        : {},
    );
    if (delivery === 'sent') {
      // Keep the actual link and recipient. Simulate only the relay acceptance in the HTTP response.
      network.use(
        localRoute(
          'POST',
          (path) => path === `${STUDIO_V1}/admin/invites` || path.endsWith('/reset'),
          async ({ request }) => {
            const response = await forwardToServer(request);
            if (response.status !== 201) return response;
            return Response.json({ ...(await response.json()), delivery }, { status: 201 });
          },
        ),
      );
    }
    const studio = await renderStudio({ hash: '#/admin/members' });
    async function result(label: string, email: string, recipient: string) {
      const dialog = studio.getByRole('dialog', { name: `${label} link for ${recipient}` });
      const message =
        delivery === 'sent'
          ? `Email sent to ${email}.`
          : 'Email delivery could not be confirmed. Copy the link and share it directly.';
      await expect.element(dialog.getByText(message, { exact: false })).toBeVisible();
      const field = dialog.getByRole('textbox', { name: `${label} link` }).element();
      if (!(field instanceof HTMLInputElement)) throw new Error('Missing one-time URL.');
      expect(new URL(field.value).pathname).toMatch(
        new RegExp(`^/${label.toLowerCase()}/[A-Za-z0-9_-]{22}$`),
      );
      await dialog.getByRole('button', { name: 'Copy link' }).click();
      await expect.element(dialog.getByText('Copied.')).toBeVisible();
      expect(await navigator.clipboard.readText()).toBe(field.value);
      await dialog.getByRole('button', { name: 'Done' }).click();
    }
    await studio.getByRole('button', { name: 'Create invite link', exact: true }).click();
    const invite = studio.getByRole('dialog', { name: 'Create invite link' });
    await invite.getByRole('textbox', { name: 'Email' }).fill('sam@example.org');
    await invite.getByRole('button', { name: 'Create link' }).click();
    await result('Invite', 'sam@example.org', 'sam@example.org');
    await studio.getByRole('button', { name: 'More for Bea' }).click();
    await studio.getByRole('menuitem', { name: 'Create reset link' }).click();
    await studio.getByRole('dialog').getByRole('button', { name: 'Create reset link' }).click();
    await result('Reset', 'bea@example.org', 'Bea');
  },
);
