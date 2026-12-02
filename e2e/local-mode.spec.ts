import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type Page, type Request } from '@playwright/test';
import type { LocalServer } from '../apps/web/src/test/local-server-process';
import { openEditor } from './support/shell';
import { chooseLibraryAction, renameOpenChart } from './support/library';
import { goToTab } from './support/steps';
import { commitRenameWithoutSaveWait, expectChartTitle, pauseTimers } from './support/tabs';
import { expect, test } from './support/local';

test('the local deployment serves a tagged editor and the chart library', async ({
  page,
  local,
}) => {
  await page.goto('/#/');
  await expectLocalEditor(page, local);
  await expect(page.getByRole('heading', { name: 'Charts', exact: true })).toBeVisible();
});

// Every case below crosses a browser boundary: reload/files, foreign origin,
// independent browser contexts, or a real server process restart.
test('a chart created in the editor survives reload as a complete pretty file', async ({
  page,
  local,
}) => {
  const project = JSON.parse(await readFile((await sampleFile(local.folder)).path, 'utf8'));
  await page.goto('/#/');
  await page.getByRole('link', { name: 'New chart', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Or paste data', exact: true })
    .fill(JSON.stringify(project));
  await page.getByRole('button', { name: 'Create chart', exact: true }).click();
  await expectChartTitle(page, 'Amazon pulls away from its peers');
  await expectLocalEditor(page, local);
  await renameOpenChart(page, 'Created on disk');
  const id = new URL(page.url()).hash.split('/')[2];
  const expected = pretty({
    ...project,
    spec: { ...project.spec, chrome: { ...project.spec.chrome, title: 'Created on disk' } },
  });
  expect(await readFile(join(local.folder, 'charts', `${id}.studio.json`), 'utf8')).toBe(expected);
  await page.reload();
  await expectChartTitle(page, 'Created on disk');
  await goToTab(page, 'Annotate');
  await expect(page.getByRole('region', { name: 'Chart preview', exact: true })).toContainText(
    'Created on disk',
  );
  expect(await readFile(join(local.folder, 'charts', `${id}.studio.json`), 'utf8')).toBe(expected);
});

test('another origin cannot read or write the local library and changes no files', async ({
  page,
  local,
  foreignOrigin,
}) => {
  const { path, id } = await sampleFile(local.folder);
  const body = await readFile(path, 'utf8');
  const headers = { 'X-OpenStudio-Token': local.token, Origin: local.origin };
  for (const deleted of ['foreign-restore', 'foreign-purge']) {
    const created = await fetch(`${local.origin}/_studio/v1/charts/${deleted}`, {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'text/plain', 'If-None-Match': '*' },
      body,
    });
    expect(created.status).toBe(200);
    const removed = await fetch(`${local.origin}/_studio/v1/charts/${deleted}?at=0`, {
      method: 'DELETE',
      headers,
    });
    expect(removed.status).toBe(204);
  }
  const before = await snapshot(local.folder);
  const delivered: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().startsWith(`${local.origin}/_studio/v1/`))
      delivered.push(request.url());
  });
  await page.goto(foreignOrigin);
  const outcomes = await page.evaluate(
    async ({ origin, token, body, id }) => {
      const result = [];
      for (const method of ['GET', 'PUT']) {
        try {
          const response = await fetch(`${origin}/_studio/v1/charts/${id}`, {
            method,
            headers: { 'X-OpenStudio-Token': token, 'Content-Type': 'text/plain', 'If-Match': '*' },
            ...(method === 'PUT' ? { body } : {}),
          });
          result.push({ method, readable: true, status: response.status });
        } catch (error) {
          if (!(error instanceof TypeError)) throw error;
          result.push({ method, readable: false });
        }
      }
      for (const [path, payload] of [
        ['/purge', JSON.stringify({ before: Date.now() })],
        ['/charts/foreign-restore/restore', ''],
        [`/charts/${id}`, body],
      ]) {
        try {
          await fetch(`${origin}/_studio/v1${path}`, {
            method: 'POST',
            mode: 'no-cors',
            body: payload,
            headers: { 'Content-Type': 'text/plain' },
          });
        } catch (error) {
          // CORP may hide even an opaque refusal; the browser request still reaches the server.
          if (!(error instanceof TypeError)) throw error;
        }
      }
      try {
        await fetch(`${origin}/_studio/v1/charts/${id}`, { method: 'PUT', mode: 'no-cors', body });
        throw new Error('The browser accepted a no-cors PUT.');
      } catch (error) {
        if (!(error instanceof TypeError)) throw error;
      }
      return result;
    },
    { origin: local.origin, token: local.token, body, id },
  );
  expect(outcomes).toEqual([
    { method: 'GET', readable: false },
    { method: 'PUT', readable: false },
  ]);
  expect(delivered).toEqual([
    `${local.origin}/_studio/v1/purge`,
    `${local.origin}/_studio/v1/charts/foreign-restore/restore`,
    `${local.origin}/_studio/v1/charts/${id}`,
  ]);
  expect(await snapshot(local.folder)).toEqual(before);
});

test('two independent browser contexts conflict on the same file', async ({
  page,
  local,
  otherContext,
}) => {
  await openEditor(page);
  await expectChartTitle(page, 'Amazon pulls away from its peers');
  await expectLocalEditor(page, local);
  const other = await otherContext.newPage();
  await other.goto(page.url());
  await expectChartTitle(other, 'Amazon pulls away from its peers');
  await pauseTimers(other);
  await commitRenameWithoutSaveWait(other, 'Unsaved in the second browser');
  await renameOpenChart(page, 'Saved in the first browser');
  const { path } = await sampleFile(local.folder);
  const first = await readFile(path, 'utf8');
  await other.clock.runFor(350);
  const notice = other.getByRole('region', { name: 'Notification' });
  await expect(
    notice.getByRole('button', { name: "Keep this tab's version", exact: true }),
  ).toBeVisible();
  expect(await readFile(path, 'utf8')).toBe(first);
  await expect(
    notice.getByText("This chart's file was changed outside this tab.", { exact: true }),
  ).toBeVisible();
});

test('a restarted server keeps the open tab saving with the persisted token', async ({
  page,
  local,
}) => {
  await openEditor(page);
  await expectChartTitle(page, 'Amazon pulls away from its peers');
  await expectLocalEditor(page, local);
  const { path } = await sampleFile(local.folder);
  const initial = JSON.parse(await readFile(path, 'utf8'));
  await local.stop();
  await commitRenameWithoutSaveWait(page, 'Kept through a restart');
  await expect(page.getByRole('banner').getByRole('status')).toHaveText('Not saved');
  await expectChartTitle(page, 'Kept through a restart');
  expect(await readFile(path, 'utf8')).toBe(pretty(initial));
  await local.restart();
  expect((await readFile(join(local.folder, '.openstudio/token'), 'utf8')).trim()).toBe(
    local.token,
  );
  await goToTab(page, 'Annotate');
  await page.getByRole('textbox', { name: 'Description', exact: true }).fill('A second edit');
  await page.getByRole('textbox', { name: 'Description', exact: true }).press('Tab');
  await expect(page.getByRole('banner').getByRole('status')).toHaveText('Saved');
  expect(await readFile(path, 'utf8')).toBe(
    pretty({
      ...initial,
      spec: {
        ...initial.spec,
        chrome: {
          ...initial.spec.chrome,
          title: 'Kept through a restart',
          subtitle: 'A second edit',
        },
      },
    }),
  );
});

test('a refused token refreshes from the served page before retrying the save', async ({
  page,
  local,
}) => {
  await openEditor(page);
  await expectChartTitle(page, 'Amazon pulls away from its peers');
  await expectLocalEditor(page, local);
  const { path } = await sampleFile(local.folder);
  const initial = JSON.parse(await readFile(path, 'utf8'));
  await local.stop();
  const token = 'a'.repeat(64);
  await writeFile(join(local.folder, '.openstudio/token'), `${token}\n`);
  await local.restart();
  await commitRenameWithoutSaveWait(page, 'Saved with the refreshed token');
  await expect(page.getByRole('banner').getByRole('status')).toHaveText('Saved');
  expect(await readFile(path, 'utf8')).toBe(
    pretty({
      ...initial,
      spec: {
        ...initial.spec,
        chrome: { ...initial.spec.chrome, title: 'Saved with the refreshed token' },
      },
    }),
  );
  const external = pretty({
    ...initial,
    spec: {
      ...initial.spec,
      chrome: { ...initial.spec.chrome, title: 'Outside after token refresh' },
    },
  });
  await writeFile(path, external);
  await expectChartTitle(page, 'Outside after token refresh');
});

function pretty(project: unknown) {
  return JSON.stringify(project, null, 2);
}

async function snapshot(folder: string): Promise<Record<string, string>> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  // The server's own log files record the refused requests; only library files count.
  const logs = join(folder, '.openstudio', 'logs');
  const files = await Promise.all(
    entries
      .filter((entry) => entry.isFile() && entry.parentPath !== logs)
      .map(async (entry) => {
        const path = join(entry.parentPath, entry.name);
        return [path.slice(folder.length + 1), (await readFile(path)).toString('base64')];
      }),
  );
  return Object.fromEntries(files);
}

async function sampleFile(folder: string) {
  const files = await readdir(join(folder, 'charts'));
  if (files.length !== 1 || !files[0].endsWith('.studio.json'))
    throw new Error('Expected one seeded chart file.');
  return { path: join(folder, 'charts', files[0]), id: files[0].replace(/\.studio\.json$/, '') };
}

// Real filesystem permissions make the running server refuse its atomic rename with HTTP 500.
test('a running server write failure shows failed-save recovery rather than stopped state', async ({
  page,
  local,
  blockChartWrites,
}) => {
  await openEditor(page);
  await expectChartTitle(page, 'Amazon pulls away from its peers');
  await expectLocalEditor(page, local);
  const { path } = await sampleFile(local.folder);
  const before = await readFile(path, 'utf8');
  await blockChartWrites();
  const response = page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' &&
      response.url().startsWith(`${local.origin}/_studio/v1/charts/`),
  );
  await commitRenameWithoutSaveWait(page, 'Kept after the write failure');
  expect((await response).status()).toBe(500);
  await expect(page.getByRole('banner').getByRole('status')).toHaveText('Not saved');
  const notice = page.getByRole('region', { name: 'Notification', exact: true });
  await expect(
    notice
      .getByRole('alert')
      .getByText(
        "OpenStudio could not write the chart's file. Try again, or download the project.",
        { exact: true },
      ),
  ).toBeVisible();
  expect(
    await notice
      .getByRole('button')
      .evaluateAll((buttons) =>
        buttons.map((button) => button.getAttribute('aria-label') ?? button.textContent),
      ),
  ).toEqual(['Download project', 'Dismiss notification']);
  expect(await readFile(path, 'utf8')).toBe(before);
});

test('restarting on another folder refuses the open tab save and leaves both folders unchanged', async ({
  page,
  local,
  otherFolder,
}) => {
  await openEditor(page);
  await expectChartTitle(page, 'Amazon pulls away from its peers');
  await expectLocalEditor(page, local);
  const { path, id } = await sampleFile(local.folder);
  const first = await readFile(path, 'utf8');
  await local.restart({ folder: otherFolder });
  await expect(
    page
      .getByRole('region', { name: 'Application notice' })
      .getByText('OpenStudio is now serving another folder. Reload the page.', { exact: true }),
  ).toBeVisible();
  await expect.poll(() => page.evaluate(async () => {
    const locks = await navigator.locks.query();
    return (locks.held ?? []).filter((lock) => lock.name === 'openstudio.events');
  })).toEqual([]);
  // Copied chart folders can contain the same id and revision; the folder guard must stop
  // this otherwise-valid conditional save from overwriting the other copy.
  const token = (await readFile(join(otherFolder, '.openstudio/token'), 'utf8')).trim();
  const copied = await fetch(`${local.origin}/_studio/v1/charts/${id}`, {
    method: 'PUT',
    headers: {
      'X-OpenStudio-Token': token,
      Origin: local.origin,
      'Content-Type': 'text/plain',
      'If-None-Match': '*',
    },
    body: first,
  });
  expect(copied.status).toBe(200);
  const second = await snapshot(otherFolder);
  await commitRenameWithoutSaveWait(page, 'Must stay in the first folder');
  await expect(page.getByRole('banner').getByRole('status')).toHaveText('Not saved');
  await expectChartTitle(page, 'Must stay in the first folder');
  expect(await readFile(path, 'utf8')).toBe(first);
  expect(await snapshot(otherFolder)).toEqual(second);
});

async function expectLocalEditor(page: Page, local: LocalServer) {
  expect(page.url().startsWith(`${local.origin}/`)).toBe(true);
  const tag = page.locator('meta[name="openstudio-server"]');
  await expect(tag).toHaveAttribute('content', /.+/);
  expect(JSON.parse((await tag.getAttribute('content')) ?? 'null')).toEqual({
    token: local.token,
    folder: local.folder,
    version: local.version,
  });
}

// Boundary: two real tabs share a single SSE connection and transfer the Web Lock on close.
test(
  'two tabs follow outside library writes through one stream and closing its holder hands it over',
  async ({ page, context, local }) => {
    const active = new Map<Request, string>();
    const opened: string[] = [];
    function watch(tab: Page, name: string) {
      tab.on('response', (response) => {
        if (new URL(response.url()).pathname !== '/_studio/v1/events' || !response.ok()) return;
        active.set(response.request(), name);
        opened.push(name);
      });
      const finished = (request: Request) => active.delete(request);
      tab.on('requestfinished', finished);
      tab.on('requestfailed', finished);
      tab.on('close', () => {
        for (const [request, owner] of active) if (owner === name) active.delete(request);
      });
    }
    watch(page, 'first');
    await page.goto('/#/');
    const list = (tab: Page) =>
      tab.getByRole('list', { name: 'Charts', exact: true }).getByRole('link');
    await expect(list(page)).toHaveText(['Amazon pulls away from its peers']);
    const other = await context.newPage();
    watch(other, 'second');
    await other.goto(`${local.origin}/#/`);
    await expect(list(other)).toHaveText(['Amazon pulls away from its peers']);
    const { path } = await sampleFile(local.folder);
    const initial = JSON.parse(await readFile(path, 'utf8'));
    const writeTitle = async (title: string) =>
      writeFile(path, pretty({
        ...initial,
        spec: { ...initial.spec, chrome: { ...initial.spec.chrome, title } },
      }));
    await writeTitle('Outside in both tabs');
    await expect(list(page)).toHaveText(['Outside in both tabs']);
    await expect(list(other)).toHaveText(['Outside in both tabs']);
    expect([...active.values()]).toEqual(['first']);
    expect(opened).toEqual(['first']);

    const relists: string[] = [];
    other.on('request', (request) => {
      if (new URL(request.url()).pathname === '/_studio/v1/charts' && request.method() === 'GET')
        relists.push(request.url());
    });
    await chooseLibraryAction(page, 'Outside in both tabs', 'Rename');
    const rename = page.getByRole('dialog', { name: 'Rename chart', exact: true });
    await rename.getByRole('textbox', { name: 'Name', exact: true }).fill('Saved by the first tab');
    await rename.getByRole('button', { name: 'Rename', exact: true }).click();
    await expect(list(other)).toHaveText(['Saved by the first tab']);
    expect(relists).toEqual([`${local.origin}/_studio/v1/charts`]);
    await local.stop();
    await writeTitle('Outside while disconnected');
    await local.restart();
    await expect(list(page)).toHaveText(['Outside while disconnected']);
    await expect(list(other)).toHaveText(['Outside while disconnected']);
    expect([...active.values()]).toEqual(['first']);
    expect(opened).toEqual(['first', 'first']);

    const connecting = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    await other.route('**/_studio/v1/events', async (route) => {
      connecting.resolve();
      await release.promise;
      await route.continue();
    });
    try {
      await page.close();
      await connecting.promise;
      await writeTitle('Outside before the new stream');
      // Reconcile the file while no stream is connected, so its event is lost in the gap.
      const response = await fetch(`${local.origin}/_studio/v1/charts`, {
        headers: { 'X-OpenStudio-Token': local.token },
      });
      expect(response.status).toBe(200);
      expect((await response.json()).charts.map((chart: { title: string }) => chart.title))
        .toEqual(['Outside before the new stream']);
      release.resolve();
      await expect(list(other)).toHaveText(['Outside before the new stream']);
      expect([...active.values()]).toEqual(['second']);
      await writeTitle('Outside after handoff');
      await expect(list(other)).toHaveText(['Outside after handoff']);
      expect([...active.values()]).toEqual(['second']);
      expect(opened).toEqual(['first', 'first', 'second']);
    } finally {
      release.resolve();
    }
  },
);
