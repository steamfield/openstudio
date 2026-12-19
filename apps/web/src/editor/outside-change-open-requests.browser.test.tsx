/** Exercises an agent's request to open a chart: saving first, held saves, navigation, Back and pageshow. */

// Historical initial sample title is checked when an open request is ignored/cancelled.
import { pendingTableProject } from '@openstudio/core/new-chart';
import { applyOperation } from '@openstudio/core/operations/apply';
import { newProject, parseProject, serializeProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { chartTitle } from '@openstudio/library/chart-record';
import { FOLDER_CHANGED_MESSAGE, StoreStoppedError } from '@openstudio/library/errors';
import { HttpResponse } from 'msw';
import { expect, onTestFinished, test, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { claimChart } from '../charts/chart-lock';
import { announceFolderChanged } from '../charts/library-events';
import { holdAutosave, saveStatus } from '../test/autosave';
import { cell } from '../test/grid';
import { network } from '../test/network/browser';
import {
  forwardToServer,
  jsonBody,
  localRoute,
  type PresenceReport,
  recordStudioExchanges,
  requestPath,
  STUDIO_V1,
} from '../test/network/studio-server';
import { renderStudio } from '../test/studio';
import {
  change,
  chartId,
  currentId,
  type Studio,
  title,
  titleChange,
} from './outside-change.test-support';

const PRESENCE_PATH = `${STUDIO_V1}/presence`;

test('an open request for this tab saves the current chart before navigating', async () => {
  const reports: {
    body: { tab: string; chart: string | null; visible: boolean };
    keepalive: boolean;
  }[] = [];
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  onTestFinished(() => release.resolve());
  let leavingId: string | null = null;
  let tracing = true;
  // Arm the leave-save gate only after bootstrap's seed writes have finished.
  network.use(
    localRoute(
      '*',
      (path) =>
        path === PRESENCE_PATH ||
        (leavingId !== null && path.includes(`${STUDIO_V1}/charts/${leavingId}`)),
      async ({ request }) => {
        const body =
          tracing && request.method === 'PUT' && requestPath(request) === PRESENCE_PATH
            ? await jsonBody<PresenceReport>(request)
            : null;
        const response = await forwardToServer(request);
        if (body && response.ok) reports.push({ body, keepalive: request.keepalive });
        if (leavingId && request.method === 'PUT' && requestPath(request) !== PRESENCE_PATH) {
          started.resolve();
          await release.promise;
        }
        return response;
      },
    ),
  );
  const studio = await renderStudio({ store: 'local' });
  if (!studio.local) throw new Error('Expected local server');
  const id = chartId();
  await expect
    .poll(() => reports.find(({ body }) => body.chart === id)?.body.tab)
    .toEqual(expect.any(String));
  tracing = false;
  const before = await studio.local.readFile(`charts/${id}.studio.json`);
  leavingId = id;
  holdAutosave();
  const field = studio.getByRole('textbox', { name: 'X axis title', exact: true });
  await field.fill('Saved before leaving');
  field.element().blur();
  expect(await studio.local.readFile(`charts/${id}.studio.json`)).toBe(before);
  const result = await studio.local.mcp('create_chart', {
    csv: 'year,value\n2022,10\n2023,20',
    title: 'New agent chart',
    image: false,
  });
  expect(result).toMatchObject({ result: { resultType: 'complete' } });
  await started.promise;
  expect(chartId()).toBe(id);
  release.resolve();
  await expect.element(title(studio, 'New agent chart')).toBeVisible();
  expect(await studio.local.readFile(`charts/${id}.studio.json`)).toContain('Saved before leaving');
});

test('the latest of two open requests during a held save is the chart that opens', async () => {
  const reports: {
    body: { tab: string; chart: string | null; visible: boolean };
    keepalive: boolean;
  }[] = [];
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  onTestFinished(() => release.resolve());
  let leavingId: string | null = null;
  let tracing = true;
  // Arm the leave-save gate only after bootstrap's seed writes have finished.
  network.use(
    localRoute(
      '*',
      (path) =>
        path === PRESENCE_PATH ||
        (leavingId !== null && path.includes(`${STUDIO_V1}/charts/${leavingId}`)),
      async ({ request }) => {
        const body =
          tracing && request.method === 'PUT' && requestPath(request) === PRESENCE_PATH
            ? await jsonBody<PresenceReport>(request)
            : null;
        const response = await forwardToServer(request);
        if (body && response.ok) reports.push({ body, keepalive: request.keepalive });
        if (leavingId && request.method === 'PUT' && requestPath(request) !== PRESENCE_PATH) {
          started.resolve();
          await release.promise;
        }
        return response;
      },
    ),
  );
  const studio = await renderStudio({ store: 'local' });
  if (!studio.local) throw new Error('Expected local server');
  const id = chartId();
  await expect
    .poll(() => reports.find(({ body }) => body.chart === id)?.body.tab)
    .toEqual(expect.any(String));
  tracing = false;
  const before = await studio.local.readFile(`charts/${id}.studio.json`);
  leavingId = id;
  holdAutosave();
  const field = studio.getByRole('textbox', { name: 'X axis title', exact: true });
  await field.fill('Saved before leaving');
  field.element().blur();
  expect(await studio.local.readFile(`charts/${id}.studio.json`)).toBe(before);
  for (const name of ['First agent chart', 'Second agent chart']) {
    const result = await studio.local.mcp('create_chart', {
      csv: 'year,value\n2022,10\n2023,20',
      title: name,
      image: false,
    });
    expect(result).toMatchObject({ result: { resultType: 'complete' } });
  }
  await started.promise;
  expect(chartId()).toBe(id);
  release.resolve();
  await expect.element(title(studio, 'Second agent chart')).toBeVisible();
  await expect.poll(() => chartId()).not.toBe(id);
  expect(await studio.local.readFile(`charts/${chartId()}.studio.json`)).toContain(
    'Second agent chart',
  );
  expect(await studio.local.readFile(`charts/${id}.studio.json`)).toContain('Saved before leaving');
});

test('an open request for another tab leaves this chart open', async () => {
  const studio = await renderStudio({ store: 'local' });
  if (!studio.local) throw new Error('Expected local server');
  const id = chartId();
  const original = chartTitle(newProject(structuredClone(revenueSpec)).spec);
  await expect.element(title(studio, original)).toBeVisible();
  const response = await studio.local.request('/presence', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ tab: 'another-tab', chart: id, visible: true }),
  });
  expect(response.status).toBe(204);
  const result = await studio.local.mcp('create_chart', {
    csv: 'year,value\n2022,10\n2023,20',
    title: 'Other tab chart',
    image: false,
  });
  expect(result).toMatchObject({ result: { resultType: 'complete' } });
  expect(JSON.stringify(result)).not.toContain('No editor tab is open');
  // A later chart event is an ordering barrier for the earlier open event.
  await change(studio, [titleChange('Still in this tab')]);
  await expect.element(title(studio, 'Still in this tab')).toBeVisible();
  expect(chartId()).toBe(id);
});

test('Back leaves during a held save and the unmount save still lands', async () => {
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  onTestFinished(() => release.resolve());
  let leavingId: string | null = null;
  network.use(
    localRoute(
      'PUT',
      (path) => leavingId !== null && path.includes(`${STUDIO_V1}/charts/${leavingId}`),
      async ({ request }) => {
        started.resolve();
        await release.promise;
        return forwardToServer(request);
      },
    ),
  );
  const project = chartProject('line', { title: 'Back save chart', refine: 0 });
  const studio = await renderStudio({ store: 'local', hash: '#/', project });
  if (!studio.local) throw new Error('Expected local server');
  await studio.getByRole('link', { name: 'Back save chart', exact: true }).click();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  const id = chartId();
  const before = await studio.local.readFile(`charts/${id}.studio.json`);
  leavingId = id;
  holdAutosave();
  const field = studio.getByRole('textbox', { name: 'X axis title', exact: true });
  await field.fill('Saved after Back');
  field.element().blur();
  expect(await studio.local.readFile(`charts/${id}.studio.json`)).toBe(before);
  history.back();
  await started.promise;
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  expect(parseAppRoute(location.hash)).toEqual({ name: 'library' });
  expect(await studio.local.readFile(`charts/${id}.studio.json`)).toBe(before);
  const expected = applyOperation(
    parseProject(before),
    {
      name: 'axis.setTitle',
      input: { axis: 'x', title: 'Saved after Back' },
    },
    { now: Date.now, newId: () => crypto.randomUUID() },
  );
  if (!expected.ok) throw new Error(expected.message);
  release.resolve();
  const local = studio.local;
  await expect
    .poll(async () => parseProject(await local.readFile(`charts/${id}.studio.json`)))
    .toEqual(expected.project);
});

test.each(['manual navigation', 'a folder change'])(
  '%s cancels an agent open waiting on a save',
  async (cause) => {
    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    onTestFinished(() => release.resolve());
    let leavingId: string | null = null;
    network.use(
      localRoute(
        'PUT',
        (path) => leavingId !== null && path.includes(`${STUDIO_V1}/charts/${leavingId}`),
        async ({ request }) => {
          const response = await forwardToServer(request);
          started.resolve();
          await release.promise;
          return response;
        },
      ),
    );
    const studio = await renderStudio({ store: 'local' });
    if (!studio.local) throw new Error('Expected local server');
    await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
    const id = chartId();
    leavingId = id;
    holdAutosave();
    const field = studio.getByRole('textbox', { name: 'X axis title', exact: true });
    await field.fill('Saved after manual navigation');
    field.element().blur();
    expect(
      await studio.local.mcp('create_chart', {
        csv: 'year,value\n2022,10\n2023,20',
        title: 'Cancelled agent open',
        image: false,
      }),
    ).toMatchObject({ result: { resultType: 'complete' } });
    await started.promise;
    if (cause === 'a folder change') {
      announceFolderChanged();
      await expect.element(studio.getByText(FOLDER_CHANGED_MESSAGE, { exact: true })).toBeVisible();
      await expect.element(saveStatus(studio)).toHaveTextContent('Saving');
      release.resolve();
      await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
      await expect
        .element(title(studio, chartTitle(newProject(structuredClone(revenueSpec)).spec)))
        .toBeVisible();
      expect(chartId()).toBe(id);
      return;
    }
    await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
    await expect
      .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
      .toBeVisible();
    // Lock handoff follows the pending save's completion, so it bounds the delayed callback.
    const claim = await claimChart(id);
    onTestFinished(() => claim.release());
    expect(claim.role).toBe('viewer');
    const gained = Promise.withResolvers<void>();
    claim.onGained(() => gained.resolve());
    release.resolve();
    await gained.promise;
    await expect
      .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
      .toBeVisible();
    expect(parseAppRoute(location.hash)).toEqual({ name: 'library' });
  },
);

test('pageshow waits for the pagehide withdrawal before restoring the selected chart', async () => {
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  onTestFinished(() => release.resolve());
  // Capture the send boundary synchronously; decoding a cloned body can finish after a later
  // report, even when the earlier request was already in flight at the baseline.
  const attempted = recordStudioExchanges((path) => path === PRESENCE_PATH);
  const landed: { tab: string; chart: string | null; visible: boolean }[] = [];
  let hold = false;
  network.use(
    localRoute(
      'PUT',
      (path) => path === PRESENCE_PATH,
      async ({ request }) => {
        const body = await jsonBody<PresenceReport>(request);
        if (hold && body.chart === null && body.visible === false) {
          started.resolve();
          await release.promise;
        }
        const response = await forwardToServer(request);
        if (response.ok) landed.push(body);
        return response;
      },
    ),
  );
  const studio = await renderStudio({ store: 'local' });
  if (!studio.local) throw new Error('Expected local server');
  const id = chartId();
  await expect
    .poll(() => landed.at(-1))
    .toEqual({ tab: expect.any(String), chart: id, visible: true });
  const tab = landed.at(-1)?.tab;
  const before = attempted.length;
  const completed = landed.length;
  hold = true;
  window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
  await started.promise;
  window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  await expect
    .poll(() => attempted.slice(before).map(({ body }) => body))
    .toEqual([{ tab, chart: null, visible: false }]);
  release.resolve();
  await expect
    .poll(() => landed.slice(completed))
    .toEqual([
      { tab, chart: null, visible: false },
      { tab, chart: id, visible: true },
    ]);
  expect(await studio.local.mcp('read_chart', {})).toEqual(
    await studio.local.mcp('read_chart', { id }),
  );
});

test('an open request commits a focused grid draft before leaving the chart', async () => {
  const studio = await renderStudio({ store: 'local', hash: '#/data' });
  if (!studio.local) throw new Error('Expected local mode');
  const id = currentId();
  const before = JSON.parse(await studio.local.readFile(`charts/${id}.studio.json`));
  holdAutosave();
  await cell(studio, 'revenue', 1).dblClick();
  const field = studio.getByRole('textbox', { name: 'revenue, row 1', exact: true });
  await field.fill('12345');
  await expect.element(field).toHaveFocus();
  expect(JSON.parse(await studio.local.readFile(`charts/${id}.studio.json`)).source).toEqual(
    before.source,
  );
  expect(
    await studio.local.mcp('create_chart', {
      csv: 'year,value\n2022,10\n2023,20',
      title: 'Focused draft saved',
      image: false,
    }),
  ).toMatchObject({ result: { resultType: 'complete' } });
  await expect
    .element(
      studio.getByRole('button', { name: 'Focused draft saved, document menu', exact: true }),
    )
    .toBeVisible();
  const saved = JSON.parse(await studio.local.readFile(`charts/${id}.studio.json`));
  expect(saved.source).toEqual(
    before.source.map((row: Record<string, unknown>, index: number) =>
      index === 0 ? { ...row, revenue: 12345 } : row,
    ),
  );
});

test.each(['library', 'specimen'])(
  'a delayed presence refusal cannot restore the old chart after leaving for %s',
  async (target) => {
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    onTestFinished(() => release.resolve());
    let rejected = false;
    let tokenPage: string | undefined;
    let status: number | undefined;
    const successful: { tab: string; chart: string | null; visible: boolean }[] = [];
    network.use(
      localRoute(
        '*',
        (path) => path === './' && tokenPage !== undefined,
        () => new Response(tokenPage),
      ),
      localRoute(
        'PUT',
        (path) => path === PRESENCE_PATH,
        async ({ request }) => {
          const body = await jsonBody<PresenceReport>(request);
          if (!rejected) {
            rejected = true;
            const response = new Response(null, { status: 403 });
            status = response.status;
            entered.resolve();
            await release.promise;
            return response;
          }
          const response = await forwardToServer(request);
          if (response.ok) successful.push(body);
          return response;
        },
      ),
    );
    const studio = await renderStudio({ store: 'local' });
    if (!studio.local) throw new Error('Expected local mode');
    tokenPage = `<meta name="openstudio-server" content='${JSON.stringify({ token: studio.local.token, folder: studio.local.folder, version: studio.local.version })}'>`;
    await entered.promise;
    expect(status).toBe(403);
    location.hash = target === 'library' ? '#/' : '#/specimen';
    await expect
      .element(
        studio.getByRole('heading', {
          name: target === 'library' ? 'All charts' : 'Primitives',
          exact: true,
        }),
      )
      .toBeVisible();
    release.resolve();
    await expect
      .poll(() => successful)
      .toEqual([{ tab: expect.any(String), chart: null, visible: target === 'library' }]);
    expect(await studio.local.mcp('read_chart', {})).toMatchObject({
      result: {
        isError: true,
        content: [
          {
            type: 'text',
            text: 'No visible editor tab. Bring the chart forward or use list_charts and supply its ID.',
          },
        ],
      },
    });
  },
);

async function openFromAgent(studio: Studio, csv: string, name: string) {
  if (!studio.local) throw new Error('Expected local server');
  const id = chartId();
  expect(await studio.local.mcp('create_chart', { csv, title: name, image: false })).toMatchObject({
    result: { resultType: 'complete' },
  });
  await expect.element(title(studio, name)).toBeVisible();
  expect(chartId()).not.toBe(id);
  return parseAppRoute(location.hash);
}

test.each([
  {
    kind: 'a chart waiting for data',
    csv: () => serializeProject(pendingTableProject('Rent by state')),
    route: { name: 'data' },
  },
  {
    kind: 'a chart with data',
    csv: () => 'year,value\n2022,10\n2023,20',
    route: { name: 'visualize', tab: 'refine' },
  },
])('an open request for $kind lands on its library step', async ({ csv, route }) => {
  const studio = await renderStudio({ store: 'local' });
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  const name = 'Rent by state';
  expect(await openFromAgent(studio, csv(), name)).toEqual({
    name: 'chart',
    id: chartId(),
    route,
  });
});

test('an open request still opens the chart when its details cannot be read', async () => {
  const studio = await renderStudio({ store: 'local' });
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  const refused: string[] = [];
  network.use(
    localRoute(
      'GET',
      (path) => path.startsWith(`${STUDIO_V1}/charts/`) && path.endsWith('/meta'),
      ({ request }) => {
        refused.push(requestPath(request));
        return HttpResponse.error();
      },
    ),
  );
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  const route = await openFromAgent(
    studio,
    serializeProject(pendingTableProject('Rent by state')),
    'Rent by state',
  );
  expect(route).toEqual({
    name: 'chart',
    id: chartId(),
    route: { name: 'visualize', tab: 'refine' },
  });
  expect(refused).toEqual([`${STUDIO_V1}/charts/${chartId()}/meta`]);
  expect(errors.mock.calls).toEqual([
    ['Could not read the requested chart.', expect.any(StoreStoppedError)],
  ]);
});
