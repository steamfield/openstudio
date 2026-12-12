import { expect, onTestFinished, test, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { holdAutosave, saveStatus } from '../test/autosave';
import { cell } from '../test/grid';
import { renderStudio } from '../test/studio';

function currentId() {
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart');
  return route.id;
}

test('an outside batch on Data does not switch to Visualize', async () => {
  const studio = await renderStudio({ store: 'local', hash: '#/data' });
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  if (!studio.local) throw new Error('Expected local mode');
  expect(
    await studio.local.mcp('change_chart', {
      id: currentId(),
      image: false,
      operations: [
        { name: 'text.set', input: { key: 'title', text: 'Changed on Data' } },
        { name: 'axis.setTitle', input: { axis: 'y', title: 'Agent axis' } },
      ],
    }),
  ).toMatchObject({ result: { resultType: 'complete' } });
  await expect
    .element(studio.getByRole('button', { name: 'Changed on Data, document menu', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Undo', exact: true }))
    .toHaveAccessibleDescription('2 changes (Claude Code)');
  expect(parseAppRoute(location.hash)).toEqual({
    name: 'chart',
    id: currentId(),
    route: { name: 'data' },
  });
});

function presenceReports() {
  const reports: { tab: string; chart: string | null; visible: boolean }[] = [];
  const sentAt: number[] = [];
  const network = globalThis.fetch.bind(globalThis);
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    const body =
      String(input).endsWith('/_studio/v1/presence') && typeof init?.body === 'string'
        ? JSON.parse(init.body)
        : null;
    if (body) {
      reports.push(body);
      sentAt.push(Date.now());
    }
    return network(input, init);
  });
  onTestFinished(() => spy.mockRestore());
  return { reports, sentAt };
}

test('presence follows routes, visibility and the visible heartbeat', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const { reports, sentAt } = presenceReports();
  const studio = await renderStudio({ store: 'local' });
  const id = currentId();
  await expect
    .poll(() => reports.at(-1))
    .toEqual({ tab: expect.any(String), chart: id, visible: true });
  const tab = reports.at(-1)?.tab;
  const before = [...reports];
  await vi.advanceTimersByTimeAsync(19_999 - (Date.now() - sentAt[0]));
  expect(reports).toEqual(before);
  await vi.advanceTimersByTimeAsync(1);
  await expect
    .poll(() => reports.slice(before.length))
    .toEqual([{ tab, chart: id, visible: true }]);
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  onTestFinished(() => visibility.mockRestore());
  document.dispatchEvent(new Event('visibilitychange'));
  await expect.poll(() => reports.at(-1)).toEqual({ tab, chart: id, visible: false });
  const hidden = [...reports];
  await vi.advanceTimersByTimeAsync(40_000);
  expect(reports).toEqual(hidden);
  visibility.mockReturnValue('visible');
  document.dispatchEvent(new Event('visibilitychange'));
  await expect.poll(() => reports.at(-1)).toEqual({ tab, chart: id, visible: true });
  location.hash = '#/';
  await expect.poll(() => reports.at(-1)).toEqual({ tab, chart: null, visible: true });
  await expect.element(studio.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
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

test.each([
  'library',
  'specimen',
])('a delayed presence refusal cannot restore the old chart after leaving for %s', async (target) => {
  const network = globalThis.fetch.bind(globalThis);
  const entered = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  onTestFinished(() => release.resolve());
  let rejected = false;
  let tokenPage: string | undefined;
  let status: number | undefined;
  const successful: { tab: string; chart: string | null; visible: boolean }[] = [];
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (String(input) === './' && tokenPage) return new Response(tokenPage);
    const presence = String(input).endsWith('/_studio/v1/presence');
    const body = presence && typeof init?.body === 'string' ? JSON.parse(init.body) : null;
    if (presence && !rejected) {
      rejected = true;
      const response = new Response(null, { status: 403 });
      status = response.status;
      entered.resolve();
      await release.promise;
      return response;
    }
    const response = await network(input, init);
    if (body && response.ok) successful.push(body);
    return response;
  });
  onTestFinished(() => spy.mockRestore());
  const studio = await renderStudio({ store: 'local' });
  if (!studio.local) throw new Error('Expected local mode');
  tokenPage = `<meta name="openstudio-server" content='${JSON.stringify({ token: studio.local.token, folder: studio.local.folder, version: studio.local.version })}'>`;
  await entered.promise;
  expect(status).toBe(403);
  location.hash = target === 'library' ? '#/' : '#/specimen';
  await expect
    .element(
      studio.getByRole('heading', {
        name: target === 'library' ? 'Charts' : 'Primitives',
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
      content: [{ type: 'text', text: 'No chart is open in the editor. Name one with id.' }],
    },
  });
});
