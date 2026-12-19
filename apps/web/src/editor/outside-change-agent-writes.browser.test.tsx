/** Exercises an agent write to the open chart: reload, undo labels, reveal, focus, Data staying put and the tab's presence reports. */
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { chartTitle } from '@openstudio/library/chart-record';
import { expect, onTestFinished, test, vi } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { saveStatus } from '../test/autosave';
import { network } from '../test/network/browser';
import {
  forwardToServer,
  jsonBody,
  localRoute,
  type PresenceReport,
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

const axisChange = (title: string) => ({ name: 'axis.setTitle', input: { axis: 'y', title } });

function undo(studio: Studio) {
  return studio.getByRole('button', { name: 'Undo', exact: true });
}

function tracePresence() {
  const requests: {
    body: { tab: string; chart: string | null; visible: boolean };
    keepalive: boolean;
  }[] = [];
  network.use(
    localRoute(
      'PUT',
      (path) => path === PRESENCE_PATH,
      async ({ request }) => {
        const body = await jsonBody<PresenceReport>(request);
        const response = await forwardToServer(request);
        if (response.ok) requests.push({ body, keepalive: request.keepalive });
        return response;
      },
    ),
  );
  return { requests };
}

function presenceReports() {
  const reports: { tab: string; chart: string | null; visible: boolean }[] = [];
  const sentAt: number[] = [];
  network.use(
    localRoute(
      'PUT',
      (path) => path === PRESENCE_PATH,
      async ({ request }) => {
        sentAt.push(Date.now());
        reports.push(await jsonBody<PresenceReport>(request));
      },
    ),
  );
  return { reports, sentAt };
}

test('an agent write reloads, labels Undo, reveals the section and Undo restores the title', async () => {
  const project = chartProject('line', { title: 'Original chart', refine: 0 });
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
  // Historical initial title and Revenue axis caption are restored by Undo below.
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
  const project = chartProject('line', { title: 'Original chart', refine: 0 });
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
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
});
