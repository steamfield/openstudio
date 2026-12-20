/** Deciding access requests on the demo's Members page, against a real demo accounts server. */
import { HttpResponse, http } from 'msw';
import { expect, test } from 'vitest';
import { demoMember } from '../test/demo';
import { accountsServer } from '../test/local-server';
import { network } from '../test/network/browser';
import { forwardToServer } from '../test/network/studio-server';
import { renderStudio } from '../test/studio';
import { BEA, CAL, seedAccessRequests } from './requests.test-support';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

/** Opens Members on the demo as Ada and switches to the Requests tab. */
async function openRequests(): Promise<Studio> {
  const studio = await renderStudio({ hash: '#/admin/members' });
  await studio.getByRole('tab', { name: 'Requests', exact: true }).click();
  return studio;
}

/** Each pending request's requester cell (name, email and organization), in table order. */
function requesters(studio: Studio): string[] {
  const table = studio.getByRole('table', { name: 'Pending requests', exact: true });
  return table
    .getByRole('row')
    .all()
    .slice(1)
    .map((row) => row.getByRole('cell').first().element().textContent ?? '');
}

test('the queue shows each pending request with its email, organization and note', async () => {
  await demoMember(true);
  seedAccessRequests([BEA, CAL]);
  const studio = await openRequests();
  const table = studio.getByRole('table', { name: 'Pending requests', exact: true });
  await expect.element(table).toBeVisible();
  expect(
    table
      .getByRole('row')
      .all()
      .slice(1)
      .map((row) =>
        row
          .getByRole('cell')
          .elements()
          .map((cell) => cell.textContent),
      ),
  ).toEqual([
    ['Bea Hallbea@example.orgCity Desk', 'Local election results', 'ApproveDecline'],
    ['Cal Ortizcal@example.orgHarbor News', 'Port traffic by month', 'ApproveDecline'],
  ]);
});

test('Approve records an approval and leaves the other request pending', async () => {
  await demoMember(true);
  const seeded = seedAccessRequests([BEA, CAL]);
  const studio = await openRequests();
  await studio.getByRole('button', { name: 'Approve Bea Hall', exact: true }).click();
  await expect
    .element(
      studio.getByText(
        'Approved Bea Hall. They can create an account from their private request page.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect.poll(() => requesters(studio)).toEqual(['Cal Ortizcal@example.orgHarbor News']);
  expect(seeded.decisions()).toEqual([{ id: BEA.id, decision: 'approve' }]);
});

test('Decline records a decline and removes the row', async () => {
  await demoMember(true);
  const seeded = seedAccessRequests([BEA, CAL]);
  const studio = await openRequests();
  await studio.getByRole('button', { name: 'Decline Cal Ortiz', exact: true }).click();
  await expect.element(studio.getByText('Declined Cal Ortiz.', { exact: true })).toBeVisible();
  await expect.poll(() => requesters(studio)).toEqual(['Bea Hallbea@example.orgCity Desk']);
  expect(seeded.decisions()).toEqual([{ id: CAL.id, decision: 'decline' }]);
});

test('Decline all asks first, then declines every pending request', async () => {
  await demoMember(true);
  const seeded = seedAccessRequests([BEA, CAL]);
  const studio = await openRequests();
  await studio.getByRole('button', { name: 'Decline all', exact: true }).click();
  const dialog = studio.getByRole('dialog', { name: 'Decline all 2 requests?', exact: true });
  await expect.element(dialog).toBeVisible();
  expect(seeded.decisions()).toEqual([]);
  await dialog.getByRole('button', { name: 'Decline all', exact: true }).click();
  await expect.element(studio.getByText('No pending requests.', { exact: true })).toBeVisible();
  await expect.element(studio.getByText('Declined 2 requests.', { exact: true })).toBeVisible();
  expect(seeded.decisions()).toEqual([
    { id: BEA.id, decision: 'decline' },
    { id: CAL.id, decision: 'decline' },
  ]);
});

test('a request someone else decided says so and drops out of the list', async () => {
  await demoMember(true);
  const seeded = seedAccessRequests([BEA, CAL]);
  const studio = await openRequests();
  await expect
    .poll(() => requesters(studio))
    .toEqual(['Bea Hallbea@example.orgCity Desk', 'Cal Ortizcal@example.orgHarbor News']);
  seeded.decidedElsewhere(BEA.id);
  await studio.getByRole('button', { name: 'Approve Bea Hall', exact: true }).click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent(
      'Someone already decided this request, or it was deleted. The list now shows what is still pending.',
    );
  await expect.poll(() => requesters(studio)).toEqual(['Cal Ortizcal@example.orgHarbor News']);
  expect(seeded.decisions()).toEqual([]);
});

test('a decision after the session ended shows Signed out and keeps the request', async () => {
  const server = await demoMember(true);
  const seeded = seedAccessRequests([BEA]);
  const studio = await openRequests();
  await expect.poll(() => requesters(studio)).toEqual(['Bea Hallbea@example.orgCity Desk']);
  await server.signOut(server.accounts.admin.email);
  await studio.getByRole('button', { name: 'Approve Bea Hall', exact: true }).click();
  await expect
    .element(studio.getByRole('alert').filter({ hasText: 'Signed out' }))
    .toHaveTextContent('Signed out. Sign in again to save.');
  expect(requesters(studio)).toEqual(['Bea Hallbea@example.orgCity Desk']);
  await expect
    .element(studio.getByRole('button', { name: 'Approve Bea Hall', exact: true }))
    .toBeEnabled();
  expect(seeded.decisions()).toEqual([]);
});

test('a decision answer that names another outcome is reported as a failure', async () => {
  await demoMember(true);
  seedAccessRequests([BEA]);
  network.use(
    http.post(`*/admin/access-requests/${BEA.id}/approve`, () =>
      HttpResponse.json({ id: BEA.id, status: 'declined' }),
    ),
  );
  const studio = await openRequests();
  await studio.getByRole('button', { name: 'Approve Bea Hall', exact: true }).click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent('OpenStudio could not complete the request. Try again, or reload the page.');
  expect(requesters(studio)).toEqual(['Bea Hallbea@example.orgCity Desk']);
});

test('a malformed list shows a failure, and Try again loads the queue', async () => {
  await demoMember(true);
  seedAccessRequests([BEA]);
  let malformed = true;
  network.use(
    http.get('*/admin/access-requests', async ({ request }) => {
      if (!malformed) return;
      const answer = await forwardToServer(request);
      expect(answer.status).toBe(200);
      return HttpResponse.json({ requests: [{ ...BEA, email: undefined }] });
    }),
  );
  const studio = await openRequests();
  const notice = studio.getByRole('alert');
  await expect
    .element(notice)
    .toHaveTextContent(
      'Could not load the requests.OpenStudio could not complete the request. Try again, or reload the page.Try again',
    );
  malformed = false;
  await notice.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect.poll(() => requesters(studio)).toEqual(['Bea Hallbea@example.orgCity Desk']);
});

test('an ordinary install keeps Members without a Requests tab', async () => {
  await accountsServer();
  const studio = await renderStudio({ hash: '#/admin/members' });
  await expect.element(studio.getByRole('table', { name: 'Members', exact: true })).toBeVisible();
  await expect.element(studio.getByRole('tab', { name: 'Members', exact: true })).toBeVisible();
  await expect
    .element(studio.getByRole('tab', { name: 'Requests', exact: true }))
    .not.toBeInTheDocument();
});

test('Decline all reports partial progress when the next decision fails', async () => {
  await demoMember(true);
  const seeded = seedAccessRequests([BEA, CAL]);
  network.use(
    http.post(`/_studio/v1/admin/access-requests/${CAL.id}/decline`, () =>
      HttpResponse.json({}, { status: 503 }),
    ),
  );
  const studio = await openRequests();
  await studio.getByRole('button', { name: 'Decline all', exact: true }).click();
  await studio
    .getByRole('dialog')
    .getByRole('button', { name: 'Decline all', exact: true })
    .click();
  await expect
    .element(studio.getByRole('alert'))
    .toHaveTextContent(
      'Declined 1 of 2 requests. OpenStudio could not complete the request. Try again, or reload the page.',
    );
  expect(seeded.decisions()).toEqual([{ id: BEA.id, decision: 'decline' }]);
  await expect.element(studio.getByRole('button', { name: `Approve ${CAL.name}` })).toBeEnabled();
});
