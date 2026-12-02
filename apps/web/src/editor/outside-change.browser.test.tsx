import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { chartTitle } from '@openstudio/library/chart-record';
import { expect, onTestFinished, test, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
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

test('the tab reports its chart and clears it on pagehide', async () => {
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
    .toContainEqual({ body: { tab, chart: null, visible: expect.any(Boolean) }, keepalive: true });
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
