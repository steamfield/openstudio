import { applyOperation } from '@openstudio/core/operations/apply';
import { newProject, parseProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { chartTitle } from '@openstudio/library/chart-record';
import { FOLDER_CHANGED_MESSAGE } from '@openstudio/library/errors';
import { expect, onTestFinished, test, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { claimChart } from '../charts/chart-lock';
import { announceFolderChanged } from '../charts/library-events';
import { holdAutosave, saveStatus } from '../test/autosave';
import { cell } from '../test/grid';
import { renderStudio } from '../test/studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;
function chartId() {
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart');
  return route.id;
}
async function change(studio: Studio, operations: object[]) {
  if (!studio.local) throw new Error('Expected local server');
  const result = await studio.local.mcp('change_chart', {
    id: chartId(),
    operations,
    image: false,
  });
  expect(result).toMatchObject({ result: { resultType: 'complete' } });
}
const titleChange = (text: string) => ({ name: 'text.set', input: { key: 'title', text } });
const axisChange = (title: string) => ({ name: 'axis.setTitle', input: { axis: 'y', title } });
function title(studio: Studio, text: string) {
  return studio.getByRole('button', { name: `${text}, document menu`, exact: true });
}
function undo(studio: Studio) {
  return studio.getByRole('button', { name: 'Undo', exact: true });
}
function tracePresence() {
  const requests: {
    body: { tab: string; chart: string | null; visible: boolean };
    keepalive: boolean;
  }[] = [];
  const original = globalThis.fetch.bind(globalThis);
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    const body =
      request.url.includes('/_studio/v1/presence') && request.method === 'PUT'
        ? await request.clone().json()
        : null;
    const response = await original(input, init);
    if (body && response.ok) requests.push({ body, keepalive: request.keepalive });
    return response;
  });
  onTestFinished(() => spy.mockRestore());
  return { requests, stop: () => spy.mockRestore() };
}

test('an agent write reloads, labels Undo, reveals the section and Undo restores the title', async () => {
  const project = newProject(structuredClone(revenueSpec));
  const original = chartTitle(project.spec);
  const studio = await renderStudio({ store: 'local', project });
  await expect.element(title(studio, original)).toBeVisible();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  const section = studio
    .getByRole('complementary', { name: 'Inspector' })
    .getByRole('heading', { name: /^Vertical axis/ });
  const button = section.getByRole('button');
  if (button.query()?.getAttribute('aria-expanded') === 'true') await button.click();
  await expect.element(button).toHaveAttribute('aria-expanded', 'false');
  await studio.getByRole('tab', { name: 'Annotate', exact: true }).click();
  (document.activeElement as HTMLElement).blur();
  await change(studio, [titleChange('Agent title'), axisChange('Amount')]);
  await expect.element(title(studio, 'Agent title')).toBeVisible();
  await expect.element(undo(studio)).toHaveAccessibleDescription('2 changes (Claude Code)');
  await expect
    .element(studio.getByRole('tab', { name: 'Refine', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  await expect.element(button).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => getComputedStyle(section.element()).animationName).toBe('change-flash');
  await undo(studio).click();
  await expect.element(title(studio, original)).toBeVisible();
});

test('two agent writes create independently labelled Undo steps', async () => {
  const studio = await renderStudio({ store: 'local' });
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  const original = chartTitle(newProject(structuredClone(revenueSpec)).spec);
  await change(studio, [titleChange('First agent title')]);
  // An agent's next call follows the editor's reload of the last one; a reload that lags
  // behind both writes is the coalesced case in outside-change-regressions.
  await expect.element(title(studio, 'First agent title')).toBeVisible();
  await change(studio, [axisChange('Second agent axis')]);
  await expect
    .element(undo(studio))
    .toHaveAccessibleDescription(
      'Set the vertical axis title to “Second agent axis” (Claude Code)',
    );
  await undo(studio).click();
  await expect.element(title(studio, 'First agent title')).toBeVisible();
  await expect
    .element(studio.getByRole('textbox', { name: 'Y axis title', exact: true }))
    .toHaveValue('Revenue · $ billions');
  await expect
    .element(undo(studio))
    .toHaveAccessibleDescription('Set the title to “First agent title” (Claude Code)');
  await undo(studio).click();
  await expect.element(title(studio, original)).toBeVisible();
});

test('a file edit after an agent write uses the outside-edit label', async () => {
  const project = newProject(structuredClone(revenueSpec));
  const studio = await renderStudio({ store: 'local', project });
  if (!studio.local) throw new Error('Expected local server');
  await change(studio, [titleChange('Agent title')]);
  await expect.element(title(studio, 'Agent title')).toBeVisible();
  await expect
    .element(undo(studio))
    .toHaveAccessibleDescription('Set the title to “Agent title” (Claude Code)');
  const id = chartId();
  const edited = {
    ...project,
    spec: { ...project.spec, chrome: { ...project.spec.chrome, title: 'File title' } },
  };
  await studio.local.writeFile(`charts/${id}.studio.json`, JSON.stringify(edited, null, 2));
  expect((await studio.local.request('/charts')).status).toBe(200);
  await expect.element(title(studio, 'File title')).toBeVisible();
  await expect.element(undo(studio)).toHaveAccessibleDescription('change made outside the editor');
});

test('focus in the inspector is retained and prevents a reveal', async () => {
  const studio = await renderStudio({ store: 'local' });
  const field = studio.getByRole('textbox', { name: 'X axis title', exact: true });
  await field.click();
  await expect.element(field).toHaveFocus();
  const section = studio
    .getByRole('complementary', { name: 'Inspector' })
    .getByRole('heading', { name: /^Vertical axis/ });
  const button = section.getByRole('button');
  if (button.query()?.getAttribute('aria-expanded') === 'true') await button.click();
  await field.click();
  await change(studio, [titleChange('Focused title'), axisChange('Changed axis')]);
  await expect.element(title(studio, 'Focused title')).toBeVisible();
  await expect.element(undo(studio)).toHaveAccessibleDescription('2 changes (Claude Code)');
  await expect.element(field).toHaveFocus();
  await expect.element(button).toHaveAttribute('aria-expanded', 'false');
  await expect
    .element(studio.getByRole('tab', { name: 'Refine', exact: true }))
    .toHaveAttribute('aria-selected', 'true');
  expect(
    studio
      .getByRole('complementary', { name: 'Inspector' })
      .getByRole('heading')
      .elements()
      .map((element) => getComputedStyle(element).animationName),
  ).toEqual(
    studio
      .getByRole('complementary', { name: 'Inspector' })
      .getByRole('heading')
      .elements()
      .map(() => 'none'),
  );
});

test('the tab withdraws on pagehide and reports again on pageshow', async () => {
  const { requests } = tracePresence();
  const studio = await renderStudio({ store: 'local' });
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  const id = chartId();
  await expect
    .poll(() => requests)
    .toContainEqual({
      body: { tab: expect.any(String), chart: id, visible: true },
      keepalive: false,
    });
  const tab = requests.find(({ body }) => body.chart === id)?.body.tab;
  const previous = requests.length;
  window.dispatchEvent(new PageTransitionEvent('pagehide'));
  await expect
    .poll(() => requests.slice(previous))
    .toContainEqual({ body: { tab, chart: null, visible: false }, keepalive: true });
  const withdrawn = requests.length;
  window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  await expect
    .poll(() => requests.slice(withdrawn))
    .toEqual([{ body: { tab, chart: id, visible: true }, keepalive: false }]);
});

test('an open request for this tab saves the current chart before navigating', async () => {
  const reports: {
    body: { tab: string; chart: string | null; visible: boolean };
    keepalive: boolean;
  }[] = [];
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  onTestFinished(() => release.resolve());
  const network = globalThis.fetch.bind(globalThis);
  let leavingId: string | null = null;
  let tracing = true;
  // The HTTP store captures fetch at bootstrap. Install the leave-save gate before mounting,
  // and arm it only after bootstrap's seed writes have finished.
  const gate = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    const body =
      tracing && request.url.includes('/_studio/v1/presence') && request.method === 'PUT'
        ? await request.clone().json()
        : null;
    const response = await network(input, init);
    if (body && response.ok) reports.push({ body, keepalive: request.keepalive });
    if (
      leavingId &&
      String(input).includes(`/_studio/v1/charts/${leavingId}`) &&
      init?.method === 'PUT'
    ) {
      started.resolve();
      await release.promise;
    }
    return response;
  });
  onTestFinished(() => gate.mockRestore());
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
  const network = globalThis.fetch.bind(globalThis);
  let leavingId: string | null = null;
  let tracing = true;
  // The HTTP store captures fetch at bootstrap. Install the leave-save gate before mounting,
  // and arm it only after bootstrap's seed writes have finished.
  const gate = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    const body =
      tracing && request.url.includes('/_studio/v1/presence') && request.method === 'PUT'
        ? await request.clone().json()
        : null;
    const response = await network(input, init);
    if (body && response.ok) reports.push({ body, keepalive: request.keepalive });
    if (
      leavingId &&
      String(input).includes(`/_studio/v1/charts/${leavingId}`) &&
      init?.method === 'PUT'
    ) {
      started.resolve();
      await release.promise;
    }
    return response;
  });
  onTestFinished(() => gate.mockRestore());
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
  const network = globalThis.fetch.bind(globalThis);
  let leavingId: string | null = null;
  const gate = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (
      leavingId &&
      String(input).includes(`/_studio/v1/charts/${leavingId}`) &&
      init?.method === 'PUT'
    ) {
      started.resolve();
      await release.promise;
    }
    return network(input, init);
  });
  onTestFinished(() => gate.mockRestore());
  const project = newProject({
    ...structuredClone(revenueSpec),
    chrome: { title: 'Back save chart' },
  });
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
  await expect.element(studio.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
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

test.each([
  'manual navigation',
  'a folder change',
])('%s cancels an agent open waiting on a save', async (cause) => {
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  onTestFinished(() => release.resolve());
  const network = globalThis.fetch.bind(globalThis);
  let leavingId: string | null = null;
  const gate = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const response = await network(input, init);
    if (
      leavingId &&
      String(input).includes(`/_studio/v1/charts/${leavingId}`) &&
      init?.method === 'PUT'
    ) {
      started.resolve();
      await release.promise;
    }
    return response;
  });
  onTestFinished(() => gate.mockRestore());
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
  await expect.element(studio.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
  // Lock handoff follows the pending save's completion, so it bounds the delayed callback.
  const claim = await claimChart(id);
  onTestFinished(() => claim.release());
  expect(claim.role).toBe('viewer');
  const gained = Promise.withResolvers<void>();
  claim.onGained(() => gained.resolve());
  release.resolve();
  await gained.promise;
  await expect.element(studio.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
  expect(parseAppRoute(location.hash)).toEqual({ name: 'library' });
});

test('pageshow waits for the pagehide withdrawal before restoring the selected chart', async () => {
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  onTestFinished(() => release.resolve());
  const network = globalThis.fetch.bind(globalThis);
  const attempted: { tab: string; chart: string | null; visible: boolean }[] = [];
  const landed: { tab: string; chart: string | null; visible: boolean }[] = [];
  let hold = false;
  const gate = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const body =
      String(input).endsWith('/_studio/v1/presence') && typeof init?.body === 'string'
        ? JSON.parse(init.body)
        : null;
    if (body) attempted.push(body);
    if (hold && body?.chart === null && body.visible === false) {
      started.resolve();
      await release.promise;
    }
    const response = await network(input, init);
    if (body && response.ok) landed.push(body);
    return response;
  });
  onTestFinished(() => gate.mockRestore());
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
  expect(attempted.slice(before)).toEqual([{ tab, chart: null, visible: false }]);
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
