/** Attribution across the accounts server, library, editor and private conversations. */
import { sseResponse } from '@openstudio/assistant/test/sse';
import { parseProject, serializeProject } from '@openstudio/core/project';
import type { AssistantRecord } from '@openstudio/library/assistant-record';
import { chartFixture, titledChart } from '@openstudio/library/test/chart-fixtures';
import { beforeAll, expect, onTestFinished, test, vi } from 'vitest';
import { connectEndpoint, WARM_ASSISTANT_TIMEOUT, warmAssistantPanel } from '../test/assistant';
import { holdAutosave, saveStatus } from '../test/autosave';
import { accountsServer } from '../test/local-server';
import { network } from '../test/network/browser';
import { stubCustomModel } from '../test/network/models';
import { holdStudioRequest } from '../test/network/studio-server';
import { renderStudio } from '../test/studio';
import { preview } from '../test/visualize-step';

type Server = Awaited<ReturnType<typeof accountsServer>>;
type Studio = Awaited<ReturnType<typeof renderStudio>>;
const rainfall = chartFixture('rainfall', { title: 'Rainfall' });

beforeAll(warmAssistantPanel, WARM_ASSISTANT_TIMEOUT);

async function createRainfall(server: Server) {
  expect(
    await server.as(server.accounts.member.email).request('/charts/rainfall', {
      method: 'PUT',
      headers: { 'Content-Type': 'text/plain', 'If-None-Match': '*' },
      body: rainfall.body,
    }),
  ).toMatchObject({ status: 200, body: { id: 'rainfall', revision: 1 } });
}

async function beaTitle(server: Server, title: string) {
  const response = await server.request('/charts/rainfall');
  expect(response.status).toBe(200);
  const record = await response.json();
  const project = parseProject(record.body);
  project.spec.chrome = { ...project.spec.chrome, title };
  expect(
    await server.as(server.accounts.member.email).request('/charts/rainfall', {
      method: 'PUT',
      headers: { 'Content-Type': 'text/plain', 'If-Match': `"${record.meta.revision}"` },
      body: serializeProject(project),
    }),
  ).toMatchObject({ status: 200, body: { title, revision: record.meta.revision + 1 } });
}

function undo(studio: Studio) {
  return studio.getByRole('button', { name: 'Undo', exact: true });
}

async function openRainfall(server: Server) {
  await createRainfall(server);
  const studio = await renderStudio({ hash: '#/' });
  await studio.getByRole('link', { name: 'Rainfall', exact: true }).click();
  await expect.element(preview(studio).getByText('Rainfall', { exact: true })).toBeVisible();
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  return studio;
}

test('library rows name their creators and editors, then name a removed member as former', async () => {
  const server = await accountsServer();
  await createRainfall(server);
  const studio = await renderStudio({ hash: '#/', project: titledChart('River levels') });
  const row = (title: string) =>
    studio
      .getByRole('list', { name: 'Charts', exact: true })
      .getByRole('listitem')
      .filter({ hasText: new RegExp(`^${title}Line chart`) });
  await expect
    .poll(() => row('Rainfall').element().textContent)
    .toBe('RainfallLine chartCreated by BeaNo projectDraftEdited just now by Bea');
  await expect
    .poll(() => row('River levels').element().textContent)
    .toBe('River levelsLine chartCreated by AdaNo projectDraftEdited just now by Ada');

  location.hash = '#/admin/members';
  await expect.element(studio.getByRole('button', { name: 'More for Bea' })).toBeVisible();
  const { charts } = await server.listCharts();
  const bea = charts.find(({ id }) => id === 'rainfall')?.createdBy;
  if (!bea) throw new Error('Expected Rainfall to name its creator.');
  const removed = await server.request(`/admin/members/${bea.id}`, { method: 'DELETE' });
  expect(removed.status).toBe(204);
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await expect
    .poll(() => row('Rainfall').element().textContent)
    .toBe(
      'RainfallLine chartCreated by a former memberNo projectDraftEdited just now by a former member',
    );
  await expect
    .poll(() => row('River levels').element().textContent)
    .toBe('River levelsLine chartCreated by AdaNo projectDraftEdited just now by Ada');
});

/** Opens Rainfall and saves Ada's own title, so the next outside write replaces her Undo label. */
async function adaTitled(server: Server) {
  const studio = await openRainfall(server);
  await studio.getByRole('tab', { name: 'Annotate', exact: true }).click();
  await studio.getByRole('textbox', { name: 'Title', exact: true }).fill('Ada’s title');
  await studio.userEvent.tab();
  await expect.element(undo(studio)).toHaveAccessibleDescription('Set the title to “Ada’s title”');
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  return studio;
}

test('a member’s write updates the preview and replaces Ada’s own Undo label', async () => {
  const server = await accountsServer();
  const studio = await adaTitled(server);
  await beaTitle(server, 'Bea’s title');
  await expect.element(preview(studio).getByText('Bea’s title', { exact: true })).toBeVisible();
  await expect.element(undo(studio)).toHaveAccessibleDescription('Change by Bea');
});

test('an agent’s write updates the preview and replaces Ada’s own Undo label', async () => {
  const server = await accountsServer();
  const studio = await adaTitled(server);
  expect(
    await server.as(server.accounts.member.email).mcp('change_chart', {
      id: 'rainfall',
      operations: [{ name: 'text.set', input: { key: 'title', text: 'Agent rainfall' } }],
      image: false,
    }),
  ).toMatchObject({ result: { resultType: 'complete' } });
  await expect.element(preview(studio).getByText('Agent rainfall', { exact: true })).toBeVisible();
  await expect
    .element(undo(studio))
    .toHaveAccessibleDescription('Set the title to “Agent rainfall” (Claude Code for Bea)');
});

test('conflict notices name the saved editor and time, including after Bea renames herself', async () => {
  const server = await accountsServer();
  const studio = await openRainfall(server);
  await studio.getByRole('tab', { name: 'Annotate', exact: true }).click();
  const field = studio.getByRole('textbox', { name: 'Title', exact: true });
  const notice = studio.getByRole('region', { name: 'Notification' });
  holdAutosave();
  // The second conflict follows the first on purpose: it shows the renamed editor's new name is
  // read again rather than reused from the earlier notice.
  for (const [name, before, saved] of [
    ['Bea', 'Rainfall', 'Bea’s first save'],
    ['Bea Lind', 'Bea’s first save', 'Bea’s second save'],
  ]) {
    // Server commands can advance the held debounce on a slow host. The outside member's
    // command bypasses this page's MSW network, so their revision always reaches the server first.
    const draftRelease = Promise.withResolvers<void>();
    onTestFinished(() => draftRelease.resolve());
    network.use(holdStudioRequest('/charts/rainfall', draftRelease.promise, { method: 'PUT' }));
    if (name === 'Bea Lind') {
      expect(
        await server.as(server.accounts.member.email).request('/me', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name }),
        }),
      ).toMatchObject({ status: 200, body: { name } });
    }
    await field.click();
    // Ada appends one character: each keystroke redraws the chart, so a slow host stays fast.
    expect(field.element()).toHaveValue(before);
    const draft = `${before}!`;
    // Keyboard commands do not advance the held delay while waiting for an element.
    await studio.userEvent.keyboard('{End}!{Tab}');
    expect(field.element()).toHaveValue(draft);
    await beaTitle(server, saved);
    const { charts } = await server.listCharts();
    const current = charts.find(({ id }) => id === 'rainfall');
    if (!current) throw new Error('Expected the saved Rainfall metadata.');
    expect(current.title).toBe(saved);
    expect(field.element()).toHaveValue(draft);
    draftRelease.resolve();
    await vi.advanceTimersByTimeAsync(350);
    const time = new Intl.DateTimeFormat(undefined, {
      hour: '2-digit',
      minute: '2-digit',
    }).format(current.updatedAt);
    // Read the rendered title as part of the whole notice, including both choices. `query()`
    // returns null until the notice shows; `element()` would throw on each check, and building
    // that error's page snapshot competes with the save under load.
    await expect
      .poll(() => notice.query()?.textContent)
      .toBe(
        `${name} changed this chart at ${time}.Loading the latest chart discards this tab’s edits. Keeping this tab replaces the entire chart at revision ${current.revision}.Load the newer versionKeep this tab's version`,
      );
    await notice.getByRole('button', { name: 'Load the newer version', exact: true }).click();
    await expect.element(preview(studio).getByText(saved, { exact: true })).toBeVisible();
    await expect.element(notice).not.toBeInTheDocument();
    await expect.element(saveStatus(studio)).toHaveTextContent('Saved');
  }
});

test('Ada’s saved panel conversation stays private and unchanged when Bea saves her own', async () => {
  const server = await accountsServer();
  stubCustomModel([
    () =>
      sseResponse([
        'data: {"choices":[{"index":0,"delta":{"content":"Rainfall varies by year."},"finish_reason":null}]}\n\n',
        'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\n',
        'data: [DONE]\n\n',
      ]),
  ]);
  const studio = await openRainfall(server);
  await connectEndpoint(studio);
  await studio.getByRole('textbox', { name: 'Request', exact: true }).fill('Describe my rainfall');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.getByRole('log').getByText('Rainfall varies by year.', { exact: true }))
    .toBeVisible();
  const ada: AssistantRecord = {
    sendRows: false,
    transcript: {
      entries: [
        { role: 'you', id: expect.any(String), text: 'Describe my rainfall' },
        {
          role: 'assistant',
          id: expect.any(String),
          text: 'Rainfall varies by year.',
          changes: [],
          status: 'done',
        },
      ],
    },
  };
  const admin = server.as(server.accounts.admin.email);
  const bea = server.as(server.accounts.member.email);
  await expect
    .poll(() => admin.request('/charts/rainfall/assistant'))
    .toEqual({ status: 200, body: ada });
  const saved = await admin.request('/charts/rainfall/assistant');
  expect(await bea.request('/charts/rainfall/assistant')).toEqual({ status: 200, body: null });
  const beaRecord: AssistantRecord = {
    sendRows: true,
    transcript: { entries: [{ role: 'you', id: 'bea-request', text: 'Bea’s private question' }] },
  };
  expect(
    await bea.request('/charts/rainfall/assistant', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(beaRecord),
    }),
  ).toEqual({ status: 204, body: null });
  expect(await bea.request('/charts/rainfall/assistant')).toEqual({ status: 200, body: beaRecord });
  expect(await admin.request('/charts/rainfall/assistant')).toEqual(saved);
});
