/** Verifies limit edge cases and partial or refused admin requests with the real server. */
import { HttpResponse, http, passthrough } from 'msw';
import { expect, onTestFinished, test } from 'vitest';
import { accountsServer } from '../../../test/local-server';
import { network } from '../../../test/network/browser';
import { forwardToServer, holdStudioRequest, STUDIO_V1 } from '../../../test/network/studio-server';
import { enableAssistant, json, spend } from '../../../test/organization-assistant';
import { renderStudio } from '../../../test/studio';
import { rows } from '../../admin-rows.test-support';

const kimi = 'moonshotai/kimi-k3.1-pro';

/** Starts a workspace with one real priced turn and returns Bea's identifier. */
async function workspace() {
  const server = await accountsServer({ provider: true });
  await enableAssistant(server, {
    defaultModel: { provider: 'openrouter', id: kimi },
    defaultWeeklyLimitUsd: 0.5,
  });
  await spend(server, server.accounts.member.email, kimi, 100000, 10000);
  const members = await server.request('/admin/members');
  const memberId: string = (await members.json()).find(
    (member: { name: string }) => member.name === 'Bea',
  ).id;
  return { server, memberId };
}

/** Sets Bea's weekly limit, opens the Usage table and checks both members' cells. */
async function openUsageWithLimit(limit: number) {
  const { server, memberId } = await workspace();
  const admin = server.as(server.accounts.admin.email);
  expect(
    await admin.request(`/admin/assistant/limits/${memberId}`, json('PUT', { weeklyUsd: limit })),
  ).toEqual({ status: 200, body: { memberId, weeklyUsd: limit } });
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  await rows(studio, 'Usage', [
    [
      'Bea',
      'Kimi K3.1 Pro',
      '$0.45',
      '110k',
      `$${limit.toFixed(2)} for Bea`,
      '',
      'ChangeUse default',
    ],
    ['Ada', '', '$0.00', '0', '$0.50 default', '', 'Set limit'],
  ]);
  return studio;
}

// The meter for a limit of 0 is checked by the last test in this file, and limitPercent by usage-report.test.ts.
test('a weekly limit of 0 shows its cells beside the default row', async () => {
  await openUsageWithLimit(0);
});

test('spend over a weekly limit of 0.1 shows a bounded 100 percent meter', async () => {
  const studio = await openUsageWithLimit(0.1);
  const meter = studio.getByRole('meter', { name: '100% of weekly limit' });
  await expect.element(meter).toHaveAttribute('aria-valuenow', '100');
  await expect.element(meter).toHaveAttribute('aria-valuemax', '100');
});

test('an unlimited default has no meter and its edit help names no limit', async () => {
  const server = await accountsServer({ provider: true });
  await enableAssistant(server, { defaultModel: { provider: 'openrouter', id: kimi } });
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  await rows(studio, 'Usage', [
    ['Ada', '', '$0.00', '0', 'No limit', '', 'Set limit'],
    ['Bea', '', '$0.00', '0', 'No limit', '', 'Set limit'],
  ]);
  await expect
    .element(studio.getByRole('table', { name: 'Usage', exact: true }).getByRole('meter'))
    .not.toBeInTheDocument();
  await studio
    .getByRole('table', { name: 'Usage', exact: true })
    .getByRole('row', { name: /^Bea / })
    .getByRole('button', { name: 'Set limit' })
    .click();
  await expect
    .element(
      studio.getByText(
        'Clear the field for no limit. Use default puts Bea back on the default, no limit.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect
    .element(studio.getByRole('textbox', { name: "Bea's weekly limit, US dollars" }))
    .toHaveValue('');
});

test('a member sees the role refusal and no usage tables', async () => {
  const server = await accountsServer({ provider: true, as: 'member' });
  await enableAssistant(server, {
    defaultModel: { provider: 'openrouter', id: kimi },
    defaultWeeklyLimitUsd: 0.5,
  });
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  await expect
    .poll(() =>
      studio
        .getByRole('alert')
        .elements()
        .map((alert) => alert.textContent),
    )
    .toEqual(['Your role does not allow this.']);
  await expect
    .element(studio.getByRole('heading', { name: 'Usage', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('table', { name: 'Usage', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('table', { name: 'By model', exact: true }))
    .not.toBeInTheDocument();
});

test('a signed-out Assistant load shows exactly one settings notice', async () => {
  const server = await accountsServer();
  const held = Promise.withResolvers<void>();
  const requested = Promise.withResolvers<void>();
  onTestFinished(() => held.resolve());
  network.use(
    holdStudioRequest('/admin/assistant*', held.promise, { onHeld: () => requested.resolve() }),
  );
  const studio = await renderStudio({ hash: '#/admin/members' });
  await expect.element(studio.getByRole('table', { name: 'Members', exact: true })).toBeVisible();
  await requested.promise;
  await server.signOut(server.accounts.admin.email);
  await studio.getByRole('tab', { name: 'Assistant', exact: true }).click();
  held.resolve();
  await expect
    .poll(() =>
      studio
        .getByRole('alert')
        .elements()
        .map((alert) => alert.textContent),
    )
    .toEqual(['Signed out. Sign in again to save.']);
  await expect
    .element(studio.getByRole('heading', { name: 'Usage', exact: true }))
    .not.toBeInTheDocument();
});

test('a last-week refusal leaves this week visible with empty prior cells and one notice', async () => {
  await workspace();
  network.use(
    http.get(`${STUDIO_V1}/admin/assistant/usage`, ({ request }) => {
      const url = new URL(request.url);
      if (!url.searchParams.has('week')) return passthrough();
      url.searchParams.set('week', String(Number(url.searchParams.get('week')) + 1));
      return forwardToServer(new Request(url, request));
    }),
  );
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  await expect
    .poll(() =>
      studio
        .getByRole('alert')
        .elements()
        .map((alert) => alert.textContent),
    )
    .toEqual(['Choose a week starting Monday 00:00 UTC.']);
  await rows(studio, 'Usage', [
    ['Bea', 'Kimi K3.1 Pro', '$0.45', '110k', '$0.50 default', '', 'Set limit'],
    ['Ada', '', '$0.00', '0', '$0.50 default', '', 'Set limit'],
  ]);
  await rows(studio, 'By model', [['Bea', 'Kimi K3.1 Pro', '', '0.45', '110k']]);
  await studio
    .getByRole('radiogroup', { name: 'Show usage as' })
    .getByText('Tokens', { exact: true })
    .click();
  await rows(studio, 'By model', [['Bea', 'Kimi K3.1 Pro', '', '110k', '110k']]);
});

test('a weeklyUsd refusal stays under the input and a signed-out save can recover', async () => {
  const { server } = await workspace();
  let refuseValue = true;
  network.use(
    http.put(`${STUDIO_V1}/admin/assistant/limits/*`, ({ request }) =>
      refuseValue
        ? forwardToServer(new Request(request, { body: JSON.stringify({ weeklyUsd: 25.555 }) }))
        : passthrough(),
    ),
  );
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  const table = studio.getByRole('table', { name: 'Usage', exact: true });
  await table
    .getByRole('row', { name: /^Bea / })
    .getByRole('button', { name: 'Set limit' })
    .click();
  const field = studio.getByRole('textbox', { name: "Bea's weekly limit, US dollars" });
  await field.fill('25');
  await studio.getByRole('button', { name: 'Save limit' }).click();
  await expect.element(field).toHaveAttribute('aria-invalid', 'true');
  await expect
    .element(table.getByRole('alert'))
    .toHaveTextContent('Use at most two decimal places for cents, such as 25.50.');
  await expect
    .element(field)
    .toHaveAccessibleDescription(
      'Clear the field for no limit. Use default puts Bea back on the $0.50 default. Use at most two decimal places for cents, such as 25.50.',
    );
  refuseValue = false;
  await server.signOut(server.accounts.admin.email);
  await studio.getByRole('button', { name: 'Save limit' }).click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent('Signed out. Sign in again to save.');
  await expect.element(field).not.toHaveAttribute('aria-invalid', 'true');
  await server.signIn(server.accounts.admin.email);
  await field.fill('5');
  await studio.getByRole('button', { name: 'Save limit' }).click();
  await rows(studio, 'Usage', [
    ['Bea', 'Kimi K3.1 Pro', '$0.45', '110k', '$5.00 for Bea', '', 'ChangeUse default'],
    ['Ada', '', '$0.00', '0', '$0.50 default', '', 'Set limit'],
  ]);
  await expect
    .poll(() =>
      studio
        .getByRole('alert')
        .elements()
        .map((alert) => alert.textContent),
    )
    .toEqual([]);
});

test('a zero limit with no spend is still an exhausted 100 percent budget', async () => {
  const server = await accountsServer({ provider: true });
  await enableAssistant(server, {
    defaultModel: { provider: 'openrouter', id: kimi },
    defaultWeeklyLimitUsd: 0,
  });
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  await rows(studio, 'Usage', [
    ['Ada', '', '$0.00', '0', '$0.00 default', '', 'Set limit'],
    ['Bea', '', '$0.00', '0', '$0.00 default', '', 'Set limit'],
  ]);
  await expect
    .poll(() =>
      studio
        .getByRole('table', { name: 'Usage', exact: true })
        .getByRole('meter')
        .elements()
        .map((meter) => ({
          name: meter.getAttribute('aria-label'),
          value: meter.getAttribute('aria-valuenow'),
          max: meter.getAttribute('aria-valuemax'),
        })),
    )
    .toEqual([
      { name: '100% of weekly limit', value: '100', max: '100' },
      { name: '100% of weekly limit', value: '100', max: '100' },
    ]);
});

test('a saved member limit is acknowledged when the usage refresh fails', async () => {
  const { server, memberId } = await workspace();
  const studio = await renderStudio({ hash: '#/admin/assistant' });
  const usage = studio.getByRole('region', { name: 'Usage' });
  await usage
    .getByRole('row', { name: /^Bea / })
    .getByRole('button', { name: 'Set limit' })
    .click();
  await usage.getByRole('textbox', { name: "Bea's weekly limit, US dollars" }).fill('25');
  network.use(
    http.get(`${STUDIO_V1}/admin/assistant/usage`, () => HttpResponse.error(), { once: true }),
  );
  await usage.getByRole('button', { name: 'Save limit' }).click();
  await expect
    .element(usage.getByRole('alert'))
    .toHaveTextContent('Weekly limit saved. The page could not refresh usage.');
  expect((await (await server.request('/admin/assistant')).json()).limits).toEqual([
    { memberId, weeklyUsd: 25 },
  ]);
});
