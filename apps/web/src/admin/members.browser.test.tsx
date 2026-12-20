/** Covers the admin shell, shared member/invite filters and route guards through the real app. */
import { expect, onTestFinished, test } from 'vitest';
import { accountsServer } from '../test/local-server';
import { network } from '../test/network/browser';
import { holdStudioRequest } from '../test/network/studio-server';
import { renderStudio } from '../test/studio';
import { rows } from './admin-rows.test-support';

const ada = ['Ada (you)', 'ada@example.org', 'Admin', 'Now', ''];
const bea = ['Bea', 'bea@example.org', 'Member', 'Never', ''];
const cara = ['Cara', 'cara@example.org', 'Member', 'Never', ''];
const dan = ['Dan', 'dan@example.org', 'Admin', 'Never', ''];

/** Adds the two extra identities used by the filter examples. */
async function extraMembers(server: Awaited<ReturnType<typeof accountsServer>>) {
  await server.addMember({ name: 'Cara', email: 'cara@example.org', role: 'member' });
  await server.addMember({ name: 'Dan', email: 'dan@example.org', role: 'admin' });
}

test('Ada sees the Admin shell and the complete Members table without her own More button', async () => {
  await accountsServer();
  const release = Promise.withResolvers<void>();
  onTestFinished(() => release.resolve());
  network.use(holdStudioRequest('/admin/members', release.promise));
  const studio = await renderStudio({ hash: '#/admin/members' });
  const waiting = studio.getByRole('status', { name: 'Loading members and invitations' });
  await expect.element(waiting).toBeVisible();
  release.resolve();
  await expect.element(studio.getByRole('heading', { name: 'Admin', exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('tab', { name: 'Members', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(studio.getByRole('tab', { name: 'Assistant' })).toBeEnabled();
  await expect.element(studio.getByRole('tab', { name: 'System' })).toBeEnabled();
  await expect
    .element(studio.getByText("2 members. Admins see this page; members don't.", { exact: true }))
    .toBeVisible();
  await rows(studio, 'Members', [ada, bea]);
  await expect.element(waiting).not.toBeInTheDocument();
  expect(
    studio
      .getByRole('table', { name: 'Members', exact: true })
      .getByRole('columnheader')
      .elements()
      .map((cell) => cell.textContent),
  ).toEqual(['Name', 'Email', 'Role', 'Last active', 'Actions']);
  await expect
    .element(studio.getByRole('button', { name: 'More for Ada' }))
    .not.toBeInTheDocument();
  await expect.element(studio.getByRole('button', { name: 'More for Bea' })).toBeVisible();
});

test('name and email filtering is trimmed and case-insensitive and combines with role and live counts', async () => {
  const server = await accountsServer();
  await extraMembers(server);
  const studio = await renderStudio({ hash: '#/admin/members' });
  await rows(studio, 'Members', [ada, dan, bea, cara]);
  const filter = studio.getByRole('textbox', { name: 'Filter members by name or email' });
  const role = studio.getByRole('radiogroup', { name: 'Role' });
  await filter.fill('  CA  ');
  await rows(studio, 'Members', [cara]);
  await expect.element(studio.getByText('1 of 4 members', { exact: true })).toBeVisible();
  await filter.fill('');
  await role.getByText('Admins', { exact: true }).click();
  await rows(studio, 'Members', [ada, dan]);
  await expect.element(studio.getByText('2 of 4 members', { exact: true })).toBeVisible();
  await role.getByText('Members', { exact: true }).click();
  await filter.fill('ex');
  await rows(studio, 'Members', [bea, cara]);
  await expect.element(studio.getByText('2 of 4 members', { exact: true })).toBeVisible();
  await role.getByText('All', { exact: true }).click();
  await filter.fill('   ');
  await rows(studio, 'Members', [ada, dan, bea, cara]);
  await expect
    .element(studio.getByText("4 members. Admins see this page; members don't.", { exact: true }))
    .toBeVisible();
});

test('filtering an empty invite list keeps its whole unfiltered empty-state text', async () => {
  await accountsServer();
  const studio = await renderStudio({ hash: '#/admin/members' });
  const invites = studio.getByRole('region', { name: 'Open invites', exact: true });
  await expect.poll(() => invites.element().textContent).toBe('Open invitesNo open invites.');
  await studio.getByRole('textbox', { name: 'Filter members by name or email' }).fill('zzz');
  await expect.poll(() => invites.element().textContent).toBe('Open invitesNo open invites.');
});

test('shared filters narrow invites, replace unmatched members, and Clear filter restores rows and focus', async () => {
  // One chain on purpose: Clear filter is checked against the text and role filters the steps
  // before it left, and each step alone would repeat the server, members and invites (about 1.5 s).
  const server = await accountsServer();
  await extraMembers(server);
  for (const invite of [
    { email: 'cy@example.org', role: 'member' },
    { email: 'zed@other.org', role: 'admin' },
  ]) {
    expect(
      (
        await server.request('/admin/invites', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(invite),
        })
      ).status,
    ).toBe(201);
  }
  const studio = await renderStudio({ hash: '#/admin/members' });
  const cy = ['cy@example.org', 'Member', 'Ada', 'Expires in 7 days', 'Revoke invite'];
  const zed = ['zed@other.org', 'Admin', 'Ada', 'Expires in 7 days', 'Revoke invite'];
  await rows(studio, 'Open invites', [zed, cy]);
  const filter = studio.getByRole('textbox', { name: 'Filter members by name or email' });
  const role = studio.getByRole('radiogroup', { name: 'Role' });
  await filter.fill('ZED');
  await expect.element(studio.getByText('No members match "ZED".', { exact: true })).toBeVisible();
  await expect
    .element(studio.getByText('Clear the filter to see all 4 members.', { exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('table', { name: 'Members', exact: true }))
    .not.toBeInTheDocument();
  await expect.element(studio.getByText('0 of 4 members', { exact: true })).toBeVisible();
  await rows(studio, 'Open invites', [zed]);
  await expect.element(studio.getByText('1 of 2 match', { exact: true })).toBeVisible();
  await filter.fill('');
  await role.getByText('Members', { exact: true }).click();
  await rows(studio, 'Members', [bea, cara]);
  await rows(studio, 'Open invites', [cy]);
  await filter.fill('missing');
  await expect
    .element(studio.getByText('No members match "missing".', { exact: true }))
    .toBeVisible();
  await expect
    .element(
      studio.getByText(
        'The filter looks at names and emails. Try All roles, or clear the filter to see all 4 members.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .element(studio.getByText('No open invites match "missing".', { exact: true }))
    .toBeVisible();
  await expect.element(studio.getByText('0 of 2 match', { exact: true })).toBeVisible();
  await role.getByText('Admins', { exact: true }).click();
  await expect
    .element(studio.getByText('No admins match "missing".', { exact: true }))
    .toBeVisible();
  await studio.getByRole('button', { name: 'Clear filter' }).click();
  await rows(studio, 'Members', [ada, dan, bea, cara]);
  await rows(studio, 'Open invites', [zed, cy]);
  await expect.element(filter).toHaveValue('');
  await expect.element(filter).toHaveFocus();
  await expect.element(role.getByRole('radio', { name: 'All', exact: true })).toBeChecked();
});

test('a member sees the Members request refusal and no table', async () => {
  await accountsServer({ as: 'member' });
  const studio = await renderStudio({ hash: '#/admin/members' });
  await expect
    .poll(() => studio.getByRole('alert').element().textContent)
    .toBe('Your role does not allow this.');
  await expect
    .element(studio.getByRole('table', { name: 'Members', exact: true }))
    .not.toBeInTheDocument();
});

test.each(['#/admin', '#/admin/members', '#/admin/assistant', '#/admin/system'])(
  'a browser workspace replaces %s with the library route',
  async (hash) => {
    const studio = await renderStudio({ hash });
    await expect
      .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
      .toBeVisible();
    await expect.poll(() => location.hash).toBe('#/');
  },
);

test('the admin root opens Members and reserved tabs can return to Members by changing the hash', async () => {
  await accountsServer();
  const studio = await renderStudio({ hash: '#/admin' });
  await rows(studio, 'Members', [ada, bea]);
  for (const tab of ['assistant', 'system']) {
    location.hash = `#/admin/${tab}`;
    await expect
      .element(studio.getByRole('tab', { name: tab === 'assistant' ? 'Assistant' : 'System' }))
      .toHaveAttribute('aria-selected', 'true');
    await studio.getByRole('tab', { name: 'Members', exact: true }).click();
    await expect.poll(() => location.hash).toBe('#/admin/members');
    await rows(studio, 'Members', [ada, bea]);
  }
});
