/** Exercises member mutations and one-time invite/reset links against the accounts server. */
import { expect, test } from 'vitest';
import { saveChart, savePublished } from '../library/publication/publication.test-support';
import { accountsServer } from '../test/local-server';
import { network } from '../test/network/browser';
import { answerWith, forwardToServer, localRoute, STUDIO_V1 } from '../test/network/studio-server';
import { renderStudio } from '../test/studio';
import { rows } from './admin-rows.test-support';

type Studio = Awaited<ReturnType<typeof renderStudio>>;
const ada = ['Ada (you)', 'ada@example.org', 'Admin', 'Now', ''];
const bea = ['Bea', 'bea@example.org', 'Member', 'Never', ''];

/** Creates an invite using the page's form and reads its one-time field. */
async function inviteLink(studio: Studio, email: string, admin = false) {
  await studio.getByRole('button', { name: 'Create invite link', exact: true }).click();
  const form = studio.getByRole('dialog', { name: 'Create invite link', exact: true });
  await studio.userEvent.keyboard(email);
  await expect
    .element(form.getByRole('textbox', { name: 'Email', exact: true }))
    .toHaveValue(email);
  await expect.element(form.getByRole('radio', { name: 'Member', exact: true })).toBeChecked();
  if (admin)
    await form
      .getByRole('radiogroup', { name: 'Role' })
      .getByText('Admin', { exact: true })
      .click();
  await form.getByRole('button', { name: 'Create link', exact: true }).click();
  const field = studio.getByRole('textbox', { name: 'Invite link', exact: true });
  await expect.element(field).toBeVisible();
  await expect.element(field).toHaveAttribute('readonly');
  const input = field.element();
  if (!(input instanceof HTMLInputElement)) throw new Error('The invite URL is not an input.');
  expect(input.value).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/invite\/[A-Za-z0-9_-]{22}$/);
  return input.value;
}

test('an Admin invite is shown once, copied, listed after Done, and consumed into a member', async () => {
  const server = await accountsServer();
  const studio = await renderStudio({ hash: '#/admin/members' });
  const url = await inviteLink(studio, 'sam@example.org', true);
  const dialog = studio.getByRole('dialog', { name: 'Invite link for sam@example.org' });
  await expect
    .element(
      dialog.getByText(
        /^Send it to sam@example\.org yourself\. This is the only time the link is shown\. It works once and expires on \d{1,2} [A-Z][a-z]+(?: \d{4})? at \d{2}:\d{2}\.$/,
      ),
    )
    .toBeVisible();
  await dialog.getByRole('button', { name: 'Copy link' }).click();
  await expect.poll(() => dialog.getByRole('status').element().textContent).toBe('Copied.');
  expect(await navigator.clipboard.readText()).toBe(url);
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Invite link', exact: true }))
    .not.toBeInTheDocument();
  await rows(studio, 'Open invites', [
    ['sam@example.org', 'Admin', 'Ada', 'Expires in 7 days', 'Revoke invite'],
  ]);
  // Reopening starts a new blank form rather than redisplaying a secret.
  await studio.getByRole('button', { name: 'Create invite link', exact: true }).click();
  await expect.element(studio.getByRole('textbox', { name: 'Email', exact: true })).toHaveValue('');
  await expect
    .element(studio.getByRole('textbox', { name: 'Invite link', exact: true }))
    .not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(
    await server.useLink(url, { name: 'Sam', password: server.accounts.member.password }),
  ).toEqual({ status: 303, location: '/' });
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  location.hash = '#/admin/members';
  await rows(studio, 'Members', [ada, ['Sam', 'sam@example.org', 'Admin', 'Never', ''], bea]);
  await expect.element(studio.getByText('No open invites.', { exact: true })).toBeVisible();
});

test('invite email refusals stay under Email without creating an invite', async () => {
  await accountsServer();
  const studio = await renderStudio({ hash: '#/admin/members' });
  await studio.getByRole('button', { name: 'Create invite link', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Create invite link', exact: true });
  const email = dialog.getByRole('textbox', { name: 'Email', exact: true });
  for (const [value, message] of [
    ['bea@example.org', 'Someone on this server already uses that email.'],
    ['bea', 'Enter an email address like dana@example.org.'],
  ]) {
    await email.fill(value);
    await dialog.getByRole('button', { name: 'Create link', exact: true }).click();
    await expect.poll(() => dialog.getByRole('alert').element().textContent).toBe(message);
    await expect.element(email).toHaveAccessibleDescription(message);
    await expect.element(email).toHaveAttribute('aria-invalid', 'true');
    await expect.element(dialog).toBeVisible();
  }
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect.element(studio.getByText('No open invites.', { exact: true })).toBeVisible();
});

test('revoking an invite removes the row and makes its URL unusable', async () => {
  const server = await accountsServer();
  const studio = await renderStudio({ hash: '#/admin/members' });
  const url = await inviteLink(studio, 'sam@example.org');
  await studio.getByRole('button', { name: 'Done', exact: true }).click();
  await rows(studio, 'Open invites', [
    ['sam@example.org', 'Member', 'Ada', 'Expires in 7 days', 'Revoke invite'],
  ]);
  await studio.getByRole('button', { name: 'Revoke invite', exact: true }).click();
  await expect.element(studio.getByText('No open invites.', { exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('table', { name: 'Open invites', exact: true }))
    .not.toBeInTheDocument();
  expect(
    await server.useLink(url, { name: 'Sam', password: server.accounts.member.password }),
  ).toEqual({ status: 410, location: null });
});

test('role changes refresh Bea immediately and agree with the complete server list', async () => {
  const server = await accountsServer();
  const studio = await renderStudio({ hash: '#/admin/members' });
  await rows(studio, 'Members', [ada, bea]);
  const original = await (await server.request('/admin/members')).json();
  for (const [label, role] of [
    ['Make admin', 'Admin'],
    ['Make member', 'Member'],
  ]) {
    await studio.getByRole('button', { name: 'More for Bea' }).click();
    expect(
      studio
        .getByRole('menuitem')
        .elements()
        .map((item) => item.textContent),
    ).toEqual([label, 'Create reset link', 'Remove Bea']);
    await studio.getByRole('menuitem', { name: label, exact: true }).click();
    await rows(studio, 'Members', [ada, ['Bea', 'bea@example.org', role, 'Never', '']]);
    expect(await (await server.request('/admin/members')).json()).toEqual([
      { ...original[0], lastActiveAt: expect.any(Number) },
      { ...original[1], role: role.toLowerCase() },
    ]);
  }
});

test('a confirmed reset names Bea and produces a link that works exactly once', async () => {
  const server = await accountsServer();
  const studio = await renderStudio({ hash: '#/admin/members' });
  await studio.getByRole('button', { name: 'More for Bea' }).click();
  await studio.getByRole('menuitem', { name: 'Create reset link' }).click();
  const confirm = studio.getByRole('dialog', { name: 'Create a reset link for Bea?' });
  await expect.element(confirm.getByRole('button', { name: 'Cancel', exact: true })).toHaveFocus();
  await expect
    .element(
      confirm.getByText(
        'Bea is signed out everywhere, and their agent tokens stop working, as soon as you create it. Unsaved edits in their open tabs are kept and save after they sign in again.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .element(confirm.getByText('The link works once, for 1 hour.', { exact: true }))
    .toBeVisible();
  await confirm.getByRole('button', { name: 'Create reset link', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Reset link for Bea', exact: true });
  await expect
    .element(
      dialog.getByText(
        /^Send it to Bea yourself\. This is the only time it is shown\. It works once and expires (today|tomorrow) at \d{2}:\d{2}\.$/,
      ),
    )
    .toBeVisible();
  const field = dialog.getByRole('textbox', { name: 'Reset link', exact: true });
  await expect.element(field).toHaveAttribute('readonly');
  const input = field.element();
  if (!(input instanceof HTMLInputElement)) throw new Error('The reset URL is not an input.');
  const url = input.value;
  expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/reset\/[A-Za-z0-9_-]{22}$/);
  expect(await server.useLink(url, { password: 'a replacement password' })).toEqual({
    status: 303,
    location: '/',
  });
  expect(await server.useLink(url, { password: 'a replacement password' })).toEqual({
    status: 410,
    location: null,
  });
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Reset link', exact: true }))
    .not.toBeInTheDocument();
});

test('removing Bea refreshes the singular count and prevents her from signing in', async () => {
  const server = await accountsServer();
  const author = server.as(server.accounts.member.email);
  await saveChart(author, 'draft', 'Draft');
  await saveChart(author, 'filed', 'Filed');
  await savePublished(author, 'live', 'Live');
  const project = await author.request('/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Budget' }),
  });
  const projectId = (project.body as { id: string }).id;
  expect(
    (
      await author.request('/charts/filed/project', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId }),
      })
    ).status,
  ).toBe(204);
  const link = (await author.request('/charts/live/publish')).body as { url: string };
  const studio = await renderStudio({ hash: '#/admin/members', empty: true });
  await studio.getByRole('button', { name: 'More for Bea' }).click();
  await studio.getByRole('menuitem', { name: 'Remove Bea', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Remove Bea?', exact: true });
  await expect.element(dialog.getByRole('button', { name: 'Cancel', exact: true })).toHaveFocus();
  await expect
    .element(
      dialog.getByText(
        "Bea is signed out everywhere and their agent tokens stop working. They can't sign in again unless you invite them.",
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .element(dialog.getByText('Their charts stay in the library.', { exact: true }))
    .toBeVisible();
  await dialog.getByRole('button', { name: 'Remove member', exact: true }).click();
  await rows(studio, 'Members', [ada]);
  await expect
    .element(studio.getByText("1 member. Admins see this page; members don't.", { exact: true }))
    .toBeVisible();
  await expect(server.signIn('bea@example.org')).rejects.toThrow('Sign-in returned 401');
  const { charts } = await server.listCharts();
  expect(charts.map(({ id, title, projectId }) => [id, title, projectId]).sort()).toEqual([
    ['draft', 'Draft', undefined],
    ['filed', 'Filed', projectId],
    ['live', 'Live', undefined],
  ]);
  const published = await server.request('/charts/live/publish');
  expect(await published.json()).toMatchObject({ url: link.url, published: true });
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  const list = studio.getByRole('list', { name: 'Charts', exact: true });
  for (const title of ['Draft', 'Filed', 'Live'])
    await expect.element(list.getByRole('link', { name: title, exact: true })).toBeVisible();
  await studio.getByRole('link', { name: /^Budget/ }).click();
  await expect.element(studio.getByRole('heading', { name: 'Budget', exact: true })).toBeVisible();
  await list.getByRole('link', { name: 'Filed', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Filed, document menu', exact: true }))
    .toBeVisible();
});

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
      const instructions = dialog.getByText(message, { exact: false });
      await expect.element(instructions).toBeVisible();
      const text = instructions.element().textContent ?? '';
      expect(text.slice(0, message.length)).toBe(message);
      expect(text.slice(message.length)).toMatch(
        label === 'Invite'
          ? /^ This is the only time the link is shown\. It works once and expires on \d{1,2} [A-Z][a-z]+(?: \d{4})? at \d{2}:\d{2}\.$/
          : /^ This is the only time it is shown\. It works once and expires (today|tomorrow) at \d{2}:\d{2}\.$/,
      );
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
    await inviteLink(studio, 'sam@example.org');
    await result('Invite', 'sam@example.org', 'sam@example.org');
    await studio.getByRole('button', { name: 'More for Bea' }).click();
    await studio.getByRole('menuitem', { name: 'Create reset link' }).click();
    await studio.getByRole('dialog').getByRole('button', { name: 'Create reset link' }).click();
    await result('Reset', 'bea@example.org', 'Bea');
  },
);

/** Opens Bea's row menu and reads its item names. */
async function beaMenuItems(studio: Studio) {
  await studio.getByRole('button', { name: 'More for Bea' }).click();
  await expect.element(studio.getByRole('menuitem', { name: 'Remove Bea' })).toBeVisible();
  return studio
    .getByRole('menuitem')
    .elements()
    .map((item) => item.textContent);
}

test('a member menu has no Create reset link when the server turned passwords off', async () => {
  await accountsServer();
  network.use(answerWith('/me', (me) => ({ ...me, passwords: false })));
  const studio = await renderStudio({ hash: '#/admin/members' });
  await rows(studio, 'Members', [ada, bea]);
  expect(await beaMenuItems(studio)).toEqual(['Make admin', 'Remove Bea']);
});

test('a server that does not report passwords still offers Create reset link', async () => {
  await accountsServer();
  network.use(answerWith('/me', ({ passwords: _reported, ...me }) => me));
  const studio = await renderStudio({ hash: '#/admin/members' });
  await rows(studio, 'Members', [ada, bea]);
  expect(await beaMenuItems(studio)).toEqual(['Make admin', 'Create reset link', 'Remove Bea']);
});
