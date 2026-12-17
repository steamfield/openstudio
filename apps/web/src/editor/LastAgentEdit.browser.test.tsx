/**
 * The document menu's Last agent edit dialog on a server-backed chart: what it shows for a batch,
 * for none and for a failed read, and that it reads afresh, only for the open chart, without
 * writing anything. The route belongs to the server; these tests answer it through the network.
 */
import { titledChart } from '@openstudio/library/test/chart-fixtures';
import { expect, test } from 'vitest';
import { openStore } from '../store/open-store';
import { saveStatus } from '../test/autosave';
import { holdChartLock } from '../test/chart-lock';
import { documentTrigger, SAMPLE_TITLE } from '../test/document-menu';
import { network } from '../test/network/browser';
import {
  answerLastAgentEdit,
  recordStudioExchanges,
  refusalAnswer,
  STUDIO_V1,
} from '../test/network/studio-server';
import { openedChartId } from '../test/opened-chart-id';
import { renderStudio } from '../test/studio';

type Studio = Awaited<ReturnType<typeof renderStudio>>;

const BATCH = {
  revision: 12,
  client: 'Claude Code',
  changes: ['Changed the sort order', 'Edited the subtitle', 'Added an annotation'],
};

const editPath = (id: string) => `${STUDIO_V1}/charts/${id}/last-agent-edit`;

/** Opens the document menu and presses Last agent edit, returning the dialog. */
async function openLastAgentEdit(studio: Studio) {
  await documentTrigger(studio).click();
  await studio
    .getByRole('dialog')
    .getByRole('button', { name: 'Last agent edit', exact: true })
    .click();
  return studio.getByRole('dialog', { name: 'Last agent edit', exact: true });
}

/** The dialog's facts and changes as a reader sees them. */
function shownEdit(dialog: ReturnType<Studio['getByRole']>) {
  const text = (element: Element) => element.textContent;
  return {
    terms: dialog.getByRole('term').elements().map(text),
    values: dialog.getByRole('definition').elements().map(text),
    changes: dialog
      .getByRole('list', { name: 'Changes in this edit', exact: true })
      .getByRole('listitem')
      .elements()
      .map(text),
  };
}

test('the dialog shows the batch revision, the self-reported client and every change in order, writing nothing', async () => {
  const studio = await renderStudio({ store: 'local' });
  const id = openedChartId();
  network.use(answerLastAgentEdit((asked) => Response.json({ edit: asked === id ? BATCH : null })));
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  const charts = recordStudioExchanges((path) => path.startsWith(`${STUDIO_V1}/charts`));

  const dialog = await openLastAgentEdit(studio);
  const changes = dialog.getByRole('list', { name: 'Changes in this edit', exact: true });
  await expect.element(changes).toBeVisible();
  expect(shownEdit(dialog)).toEqual({
    terms: ['Saved as revision', 'Client, as it reported itself'],
    values: ['12', 'Claude Code'],
    changes: BATCH.changes,
  });
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();

  // Opening a chart also reads its assistant record, so only writes and this route count.
  const readsAndWrites = charts.filter(
    ({ method, path }) => method !== 'GET' || path.endsWith('/last-agent-edit'),
  );
  expect(readsAndWrites.map(({ method, path, status }) => ({ method, path, status }))).toEqual([
    { method: 'GET', path: editPath(id), status: 200 },
  ]);
  await expect.element(saveStatus(studio)).toMatchTextContent(/^Saved$/);
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await expect
    .element(documentTrigger(studio))
    .toHaveAccessibleName(`${SAMPLE_TITLE}, document menu`);
});

test('a chart with no recent agent batch says so', async () => {
  const studio = await renderStudio({ store: 'local' });
  network.use(answerLastAgentEdit(() => Response.json({ edit: null })));
  const dialog = await openLastAgentEdit(studio);
  await expect.element(dialog.getByText('No recent edit available', { exact: true })).toBeVisible();
  await expect.element(dialog.getByRole('term')).not.toBeInTheDocument();
  await expect.element(dialog.getByRole('list')).not.toBeInTheDocument();
});

test.each([
  {
    read: 'a refused member',
    answer: () =>
      refusalAnswer({
        status: 403,
        code: 'forbidden',
        message: 'You no longer have access to this chart.',
      }),
    shown: 'You no longer have access to this chart.',
  },
  {
    read: 'an answer the editor cannot read',
    answer: () => Response.json({ edit: { ...BATCH, revision: '12' } }),
    shown: 'OpenStudio sent a last agent edit it could not read. Try again.',
  },
])('$read shows its sentence and no batch', async ({ answer, shown }) => {
  const studio = await renderStudio({ store: 'local' });
  network.use(answerLastAgentEdit(answer));
  const dialog = await openLastAgentEdit(studio);
  await expect.element(dialog.getByRole('alert')).toHaveTextContent(shown);
  await expect.element(dialog.getByRole('term')).not.toBeInTheDocument();
  await expect.element(dialog.getByRole('list')).not.toBeInTheDocument();
});

test('opening again reads afresh and shows nothing from the earlier open while it waits', async () => {
  const studio = await renderStudio({ store: 'local' });
  const secondAnswer = Promise.withResolvers<void>();
  let asked = 0;
  network.use(
    answerLastAgentEdit(async () => {
      asked += 1;
      if (asked === 1) return Response.json({ edit: BATCH });
      await secondAnswer.promise;
      return Response.json({ edit: null });
    }),
  );
  let dialog = await openLastAgentEdit(studio);
  await expect.element(dialog.getByRole('definition').first()).toHaveTextContent('12');
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(dialog).not.toBeInTheDocument();

  dialog = await openLastAgentEdit(studio);
  await expect
    .element(dialog.getByRole('status', { name: 'Reading the last agent edit' }))
    .toBeVisible();
  await expect.element(dialog.getByRole('term')).not.toBeInTheDocument();
  secondAnswer.resolve();
  await expect.element(dialog.getByText('No recent edit available', { exact: true })).toBeVisible();
  expect(asked).toBe(2);
});

test('a read still pending for the previous chart never shows on the next chart', async () => {
  const studio = await renderStudio({ store: 'local', charts: [titledChart('Second chart')] });
  const first = openedChartId();
  const firstAnswer = Promise.withResolvers<void>();
  let answeredFirst = false;
  network.use(
    answerLastAgentEdit(async (id) => {
      if (id !== first) return Response.json({ edit: null });
      await firstAnswer.promise;
      answeredFirst = true;
      return Response.json({ edit: BATCH });
    }),
  );
  const charts = recordStudioExchanges((path) => path.endsWith('/last-agent-edit'));
  let dialog = await openLastAgentEdit(studio);
  await expect.poll(() => charts.length).toBe(1);
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(dialog).not.toBeInTheDocument();

  await documentTrigger(studio).click();
  await studio.getByRole('button', { name: 'Back to all charts', exact: true }).click();
  await studio.getByRole('link', { name: 'Second chart', exact: true }).click();
  await expect.element(documentTrigger(studio)).toHaveAccessibleName('Second chart, document menu');
  const second = openedChartId();
  dialog = await openLastAgentEdit(studio);
  await expect.element(dialog.getByText('No recent edit available', { exact: true })).toBeVisible();

  firstAnswer.resolve();
  await expect.poll(() => answeredFirst).toBe(true);
  expect(charts[0]?.signal.aborted).toBe(true);
  await expect.element(dialog.getByText('No recent edit available', { exact: true })).toBeVisible();
  await expect.element(dialog.getByRole('term')).not.toBeInTheDocument();
  expect(charts.map(({ path }) => path)).toEqual([editPath(first), editPath(second)]);
});

test('a viewer tab can read the last agent edit', async () => {
  const studio = await renderStudio({ store: 'local', hash: '#/' });
  network.use(answerLastAgentEdit(() => Response.json({ edit: BATCH })));
  const { store } = await openStore();
  const [chart] = await store.list();
  if (!chart) throw new Error('Expected the seeded chart in the library.');
  await holdChartLock(chart.id);
  // The server seeds its own sample beside the test's, so pick the held chart's link.
  const links = studio.getByRole('link', { name: SAMPLE_TITLE, exact: true });
  await expect.element(links.first()).toBeVisible();
  const held = links
    .elements()
    .findIndex((link) => link.getAttribute('href')?.includes(`/chart/${chart.id}/`));
  await links.nth(held).click();
  await expect
    .element(studio.getByText('This chart is open in another tab.', { exact: true }))
    .toBeVisible();

  const dialog = await openLastAgentEdit(studio);
  await expect.element(dialog.getByRole('list', { name: 'Changes in this edit' })).toBeVisible();
  expect(shownEdit(dialog).changes).toEqual(BATCH.changes);
});

test('the menu lists Last agent edit after View JSON on a server-backed chart', async () => {
  const studio = await renderStudio({ store: 'local' });
  await documentTrigger(studio).click();
  const actions = studio.getByRole('dialog').getByRole('button');
  await expect.element(actions).toHaveLength(6);
  expect(
    actions.elements().map((button) => button.getAttribute('aria-label') ?? button.textContent),
  ).toEqual([
    'Duplicate',
    'Download project',
    'View JSON',
    'Last agent edit',
    'Back to all charts',
    'Delete chart',
  ]);
});
