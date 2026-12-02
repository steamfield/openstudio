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
  vi.useRealTimers();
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
  vi.useRealTimers();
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
  vi.useRealTimers();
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
    vi.useRealTimers();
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
  vi.useRealTimers();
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
