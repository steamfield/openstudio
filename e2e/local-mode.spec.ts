import { execFileSync } from 'node:child_process';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type Page, type Request } from '@playwright/test';
import type { LocalServer } from '../apps/web/src/test/local-server-process';
import { documentMenuTrigger } from './support/documentMenu';
import { folderOf } from './support/embed';
import { bytesOf, choose, downloadOf, textOf } from './support/fixtures';
import { decodePng } from './support/table-export';
import { openEditor } from './support/shell';
import { chooseLibraryAction, createSampleChart, libraryChart, openExamples, renameOpenChart, SAMPLE_TITLE } from './support/library';
import { keepPageOnChunkFailure } from './support/maps';
import { goToTab } from './support/steps';
import { commitRenameWithoutSaveWait, expectChartTitle, pauseTimers } from './support/tabs';
import { expect, test } from './support/local';

// Every case below crosses a browser boundary: reload/files, foreign origin,
// independent browser contexts, or a real server process restart.
/** Hold all matching responses, including a library refresh from a store reconnect. */
async function holdRequest(page: Page, pattern: RegExp) {
  const release = Promise.withResolvers<void>();
  const requested = Promise.withResolvers<void>();
  await page.route(pattern, async (route) => {
    requested.resolve();
    await release.promise;
    await route.continue();
  });
  return { requested: requested.promise, release: release.resolve };
}

const renderer = /\/assets\/chart-[\w-]+\.js$/;

test('a direct chart link keeps the workspace logo through the first draw', async ({ page }) => {
  const id = await createSampleChart(page);
  // With no entrance motion, only the unfinished draw can keep the workspace open.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('about:blank');
  const chunk = await holdRequest(page, renderer);
  const opening = page.getByRole('main').getByRole('status', { name: 'Opening workspace' });
  const preview = page.getByRole('region', { name: 'Chart preview', exact: true });
  try {
    await page.goto(`/#/chart/${id}/visualize/refine`, { waitUntil: 'commit' });
    await chunk.requested;
    await expect(opening).toBeVisible();
    await expect(opening.getByRole('img', { name: 'OpenStudio' })).toBeVisible();
    await expect(preview).toBeHidden();
  } finally {
    chunk.release();
  }
  await expect(preview.getByRole('img', { name: /chart showing/ }).first()).toBeVisible();
  await expect(opening).not.toBeAttached();
});

test('a failed renderer download releases the workspace to the error and a reload recovers', async ({ page }) => {
  const id = await createSampleChart(page);
  await keepPageOnChunkFailure(page);
  await page.goto('about:blank');
  await page.route(renderer, (route) => route.abort('failed'), { times: 1 });
  await page.goto(`/#/chart/${id}/visualize/refine`);
  const preview = page.getByRole('region', { name: 'Chart preview', exact: true });
  const failure = preview.getByText('The chart could not be drawn', { exact: true });
  await expect(failure).toBeVisible();
  await expect(page.getByRole('status', { name: 'Opening workspace' })).not.toBeAttached();
  await page.reload();
  await expect(preview.getByRole('img', { name: /chart showing/ }).first()).toBeVisible();
  await expect(failure).not.toBeAttached();
});

test('a cold library keeps the workspace until its project list arrives', async ({ page }) => {
  await createSampleChart(page);
  await page.goto('about:blank');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const projects = await holdRequest(page, /\/v1\/projects$/);
  const workspace = page.getByRole('main').getByRole('status', { name: 'Opening workspace' });
  try {
    await page.goto('/#/examples', { waitUntil: 'commit' });
    await projects.requested;
    await expect(workspace).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Examples' })).toBeHidden();
  } finally {
    projects.release();
  }
  await expect(libraryChart(page, SAMPLE_TITLE)).toBeVisible();
  await expect(workspace).not.toBeAttached();
});

test('opening a chart from the library keeps the frame until the renderer arrives', async ({ page }) => {
  await createSampleChart(page);
  await page.goto('about:blank');
  await page.goto('/#/examples');
  const chart = libraryChart(page, SAMPLE_TITLE);
  await expect(chart).toBeVisible();
  const chunk = await holdRequest(page, renderer);
  const opening = page.getByRole('status', { name: 'Opening chart' });
  const preview = page.getByRole('region', { name: 'Chart preview', exact: true });
  try {
    await chart.click();
    await chunk.requested;
    await expect(opening).toBeVisible();
    await expect(preview).toBeHidden();
  } finally {
    chunk.release();
  }
  await expect(preview.getByRole('img', { name: /chart showing/ }).first()).toBeVisible();
  await expect(opening).not.toBeAttached();
});

test('a chart created in the editor survives reload as a complete pretty file', async ({
  page,
  local,
}) => {
  await createSampleChart(page);
  const project = JSON.parse(await readFile((await sampleFile(local.folder)).path, 'utf8'));
  await page.goto('/#/new');
  await page
    .getByRole('textbox', { name: 'Your data', exact: true })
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

function mcp(local: LocalServer) {
  return (tool: string, input: object) =>
    execFileSync(
      'bun',
      [
        'apps/api/scripts/mcp.ts', '--url', `${local.origin}/mcp`, '--folder', local.folder,
        'call', tool, JSON.stringify(input),
      ],
      { encoding: 'utf8' },
    );
}

// Boundary: an independent browser has no live events or editor history from the agent's write.
test('a fresh reviewer sees the last agent batch after a personal theme change', async ({
  page,
  local,
  otherContext,
}) => {
  const call = mcp(local);
  const original = call('create_chart', {
    type: 'bar', title: 'Visits by branch', open: false, image: false,
    csv: 'Branch,Visits\nLake,3200\nCentral,8700\nValley,6700',
  });
  const id = /^Chart: (.+)$/m.exec(original)?.[1];
  if (!id) throw new Error(original);
  const changed = call('change_chart', {id,revision:1,image:false, operations:[
    {name:'sorting.setOrder',input:{axis:'y',by:'value',descending:true}},
    {name:'text.set',input:{key:'subtitle',text:'Annual visits'}},
    {name:'annotation.add',input:{draft:{kind:'text',x:'8700',y:'Central',text:'2,000 ahead'}}},
  ]});
  expect(changed).toContain('Revision: 2');
  await openEditor(page, `#/chart/${id}/visualize/layout`);
  const theme=page.getByRole('row',{name:/^Broadsheet/});
  await theme.click();
  await expect(theme).toHaveAttribute('aria-selected','true');
  await expect(page.getByRole('banner').getByRole('status')).toHaveText('Saved');
  expect(call('read_chart',{id})).toContain('Revision: 3');

  const reviewer = await otherContext.newPage();
  await reviewer.goto(page.url());
  await documentMenuTrigger(reviewer).click();
  await reviewer.getByRole('button',{name:'Last agent edit',exact:true}).click();
  const dialog=reviewer.getByRole('dialog',{name:'Last agent edit',exact:true});
  await expect(dialog.getByRole('definition')).toHaveText(['2','OpenStudio dev client']);
  await expect(dialog.getByRole('listitem')).toHaveText([
    'Changed the sort order','Edited the subtitle','Added an annotation',
  ]);
});

// Boundary: the browser's actual 1x PNG is independent of both MCP tools.
test('the Phone check matches the downloaded PNG and rendered SVG for a wrapped title', async ({
  page,
  local,
}) => {
  const call = mcp(local);
  const title = 'Median household income in Maryland and Utah';
  const created = call('create_chart', {
    type: 'line',
    title,
    csv: `year,state_name,median_household_income
2018,Maryland,83242
2018,Utah,71414
2019,Maryland,86738
2019,Utah,75780
2021,Maryland,90203
2021,Utah,79449
2022,Maryland,94991
2022,Utah,89168
2023,Maryland,98678
2023,Utah,93421
2024,Maryland,102905
2024,Utah,96658`,
    image: false,
    open: false,
  });
  const id = /^Chart: (.+)$/m.exec(created)?.[1];
  if (!id) throw new Error(created);
  const target = { id, revision: 1 };
  await openEditor(page, `#/chart/${id}/publish`);
  await choose(page, 'Size', 'Phone');
  await choose(page, 'Scale', '1x');
  const file = await downloadOf(page, () =>
    page.getByRole('button', { name: 'Export image', exact: true }).click(),
  );
  const { width, height } = await decodePng(page, await bytesOf(file));
  const report = call('check_chart', target);
  const svg = call('render_chart', { ...target, format: 'svg', size: 'phone' });
  // A fallback warning before the SVG also fails this parse. Check the browser loaded its face.
  const { viewBox, family } = await page.evaluate((source) => {
    const root = new DOMParser().parseFromString(source, 'image/svg+xml').documentElement;
    const family = root.getAttribute('font-family')?.split(',')[0].replace(/"/g, '');
    const loaded = [...document.fonts].some(
      (font) => font.status === 'loaded' && font.family.replace(/"/g, '') === family,
    );
    return { viewBox: root.getAttribute('viewBox'), family: loaded ? family : null };
  }, svg);
  expect({ width, height, viewBox, family }).toEqual({
    width: 320,
    height: 547,
    viewBox: '0 0 320 547.1',
    family: 'Inter Variable',
  });
  const [chart, revision, ...sections] = report.split('\n\n');
  expect([chart, revision]).toEqual([`Chart: ${id}`, 'Revision: 1']);
  const phone = sections.find((part) => part.startsWith('phone '));
  const [, , svgWidth, svgHeight] = viewBox?.split(' ') ?? [];
  expect(phone?.split('\n').slice(0, 2)).toEqual([
    `phone · Layout input 320 x 511.9 px (automatic height). SVG ${svgWidth} x ${svgHeight} px. ` +
      `Browser PNG at 1x ${width} x ${height} px. MCP PNG 640 x 1094 px.`,
    `title: "${title}"; 2 lines`,
  ]);
});

// Boundary: compare the MCP answer for the saved revision with the editor's actual ZIP and CSV.
test('read_chart follows the reader download through selection, refresh and turning it off', async ({
  page,
  local,
}) => {
  const call = mcp(local);
  const created = call('create_chart', {
    type: 'bar',
    csv: 'State,2023,2024\nMaryland,98461,101652\nUtah,91750,93421',
    image: false,
  });
  const id = /^Chart: (.+)$/m.exec(created)?.[1];
  if (!id) throw new Error(created);
  const publish = `/#/chart/${id}/publish`;
  const toggle = page
    .getByRole('group', { name: 'Embed', exact: true })
    .getByText('Get the data', { exact: true });
  const checkFiles = async (offer: string, stays: string, expectedCSV?: string) => {
    await expect(page.getByRole('banner').getByRole('status')).toHaveText('Saved');
    const report = call('read_chart', { id })
      .split('\n\n')
      .find((line) => line.startsWith('Publication ('));
    const download = (name: string) =>
      downloadOf(page, () => page.getByRole('button', { name, exact: true }).click());
    const { files, slug } = await folderOf(await download('Download embed'));
    await page.getByRole('link', { name: 'Data', exact: true }).click();
    await page.getByRole('button', { name: 'Download', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Published data as CSV' }).click();
    const main = await textOf(await download('Download data'));
    await page.getByRole('link', { name: /^Publish/ }).click();
    await page.getByRole('button', { name: 'Go to Embed', exact: true }).click();
    expect({
      report,
      main,
      optional: files.get(`/${slug}/data.csv`)?.toString('utf8'),
    }).toEqual({
      report: [
        'Publication (inChart means present in prepared data).',
        'Publish CSV: 2 rows, "2023", "State".',
        'Embed: 2 rows, "2023", "State".',
        `Get the data: ${offer}.`,
        `Stays in the project: ${stays}.`,
      ].join('\n'),
      main: '2023,State\n98461,Maryland\n91750,Utah',
      optional: expectedCSV,
    });
  };

  await page.goto(publish);
  await page.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  await checkFiles('off', '"2024"');
  await toggle.click();
  const fields = page.getByRole('group', { name: 'Columns readers can download' });
  for (const field of ['2024', '2023', 'State']) {
    await fields.getByText(field, { exact: true }).click();
  }
  await checkFiles('2 rows, "2024"', 'none', '2024\n101652\n93421');

  // Only refreshing a saved selection can leave Get the data on without a current column.
  await page.goto('about:blank');
  const revision = Number(/^Revision: (\d+)$/m.exec(call('read_chart', { id }))?.[1]);
  const candidate = { id, revision, csv: 'State,2023\nMaryland,98461\nUtah,91750', image: false };
  const review = call('replace_data', { ...candidate, preview: true });
  const confirmation = JSON.parse(review.trim().split('\n').at(-1) ?? '');
  expect(confirmation).toEqual({ id, revision, accept: ['getTheData:2024'] });
  call('replace_data', { ...candidate, ...confirmation });
  await page.goto(publish);
  await page.getByRole('button', { name: 'Go to Embed', exact: true }).click();
  await checkFiles('configured with no current columns. No reader link', 'none');
  await toggle.click();
  await checkFiles('off', 'none');
});

test('another origin cannot read or write the local library and changes no files', async ({
  page,
  local,
  foreignOrigin,
}) => {
  await createSampleChart(page);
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
    throw new Error('Expected one sample chart file.');
  return { path: join(folder, 'charts', files[0]), id: files[0].replace(/\.studio\.json$/, '') };
}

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
    await createSampleChart(page);
    await openExamples(page);
    const list = (tab: Page) =>
      tab.getByRole('list', { name: 'Charts', exact: true }).getByRole('link');
    await expect(list(page)).toHaveText(['Amazon pulls away from its peers']);
    const other = await context.newPage();
    watch(other, 'second');
    await other.goto(`${local.origin}/#/examples`);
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
    await chooseLibraryAction(page, 'Outside in both tabs', 'Edit chart title');
    const rename = page.getByRole('dialog', { name: 'Edit chart title', exact: true });
    await rename.getByRole('textbox', { name: 'Readers see this title', exact: true }).fill('Saved by the first tab');
    await rename.getByRole('button', { name: 'Save title', exact: true }).click();
    await expect(list(other)).toHaveText(['Saved by the first tab']);
    // The library lists deleted charts too, so its Trash count stays current.
    expect(relists).toEqual([`${local.origin}/_studio/v1/charts?includeDeleted=1`]);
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
