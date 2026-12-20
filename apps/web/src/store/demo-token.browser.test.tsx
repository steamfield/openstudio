/**
 * The demo's static page has no tag to read again, so a refused CSRF value is replaced from
 * `GET /me`, and only for the member the tab opened with.
 */
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import { expect, test } from 'vitest';
import { saveStatus } from '../test/autosave';
import { demoMember } from '../test/demo';
import { renameDocument } from '../test/document-menu';
import { network } from '../test/network/browser';
import { forwardToServer, localRoute, recordStudioExchanges } from '../test/network/studio-server';
import { renderStudio } from '../test/studio';
import { ME_PATH } from './demo-session';
import { openStore } from './open-store';

const CHART_ID = 'demo-chart';
const CHART_PATH = `/_studio/v1/charts/${CHART_ID}`;

/** Opens the member's chart from the static page, the way a signed-in member would. */
async function openMemberChart() {
  let member!: Awaited<ReturnType<typeof demoMember>>;
  const studio = await renderStudio({
    hash: `#/chart/${CHART_ID}/data`,
    empty: true,
    beforeMount: async () => {
      member = await demoMember();
      const { store } = await openStore();
      await store.put(chartFixture(CHART_ID));
    },
  });
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  return { studio, member };
}

async function serverTitle(member: Awaited<ReturnType<typeof demoMember>>) {
  const { charts } = await member.listCharts();
  return charts.find((chart) => chart.id === CHART_ID)?.title;
}

test('a save after the session rotates refreshes its CSRF value from me and lands', async () => {
  const { studio, member } = await openMemberChart();
  const sent = recordStudioExchanges(
    (path) => path === './' || path === ME_PATH || path === CHART_PATH,
  );
  await member.restart();
  await renameDocument(studio, 'After rotation');
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  expect(await serverTitle(member)).toBe('After rotation');
  expect(
    sent
      .filter((exchange) => exchange.method !== 'GET' || exchange.token === null)
      .map(({ method, path, status }) => [method, path, status]),
  ).toEqual([
    ['PUT', CHART_PATH, 403],
    ['GET', ME_PATH, 200],
    ['PUT', CHART_PATH, 200],
  ]);
});

test('a refresh that finds another member signed in stops saving instead of switching', async () => {
  const { studio, member } = await openMemberChart();
  const before = await serverTitle(member);
  await member.restart();
  network.use(
    localRoute(
      'GET',
      (path) => path === ME_PATH,
      async ({ request }) => {
        if (request.headers.has('X-OpenStudio-Token')) return;
        const headers = new Headers(request.headers);
        headers.set('X-OpenStudio-Token', member.key);
        const answer = await (await forwardToServer(request, headers)).json();
        return Response.json({ ...answer, id: 'someone-else' });
      },
    ),
  );
  await renameDocument(studio, 'Saved as someone else');
  await expect
    .element(studio.getByRole('region', { name: 'Application notice' }))
    .toHaveTextContent(
      'Someone else signed in on this browser. Reload the page to see their charts.',
    );
  expect(before).toEqual(expect.any(String));
  expect(await serverTitle(member)).toBe(before);
});
