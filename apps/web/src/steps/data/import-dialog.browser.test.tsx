/** Importing a separate chart on the Data step, including refused writes. */

import { expect, test } from 'vitest';
import { openStore } from '../../store/open-store';
import { assistantChart } from '../../test/assistant-projects';
import { choose, importData, openImport } from '../../test/data-step';
import { SAMPLE_TITLE } from '../../test/document-menu';
import { findDataKeys } from '../../test/find-data';
import { expectCell } from '../../test/grid';
import { accountsServer } from '../../test/local-server';
import { stubFindDataModel } from '../../test/network/models';
import { failChartWrites, holdChartWrites, restoreChartWrites } from '../../test/storage';
import { renderStudio } from '../../test/studio';

test('Start a new chart imports both rows into a new chart and keeps the original', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const original = location.hash;
  const dialog = await openImport(studio);
  await dialog
    .getByRole('textbox', { name: 'Or paste data', exact: true })
    .fill('country,value\nJapan,84.7\nBrazil,75.8');
  await choose(studio, 'Import action', 'Start a new chart', dialog);
  await dialog.getByRole('button', { name: 'Create new chart', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  for (const [index, [country, value]] of Object.entries([
    ['Japan', '84.7'],
    ['Brazil', '75.8'],
  ])) {
    const row = Number(index) + 1;
    await expectCell(studio, 'country', row, country);
    await expectCell(studio, 'value', row, value);
  }
  expect(location.hash.split('/')[2]).not.toBe(original.split('/')[2]);

  location.hash = original;
  await expect
    .element(studio.getByRole('button', { name: `${SAMPLE_TITLE}, document menu` }))
    .toBeVisible();
  await expectCell(studio, 'revenue', 1, '280');
});

test('Start a new chart reads a pasted CSV whose first heading has a brace as a table', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const dialog = await openImport(studio);
  await dialog
    .getByRole('textbox', { name: 'Or paste data', exact: true })
    .fill('{group},value\nJapan,84.7');
  await choose(studio, 'Import action', 'Start a new chart', dialog);
  await dialog.getByRole('button', { name: 'Create new chart', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  await expectCell(studio, '{group}', 1, 'Japan');
  await expectCell(studio, 'value', 1, '84.7');
});

test('an import keeps its dialog open and input locked until the write completes', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const dialog = await openImport(studio);
  const paste = dialog.getByRole('textbox', { name: 'Or paste data', exact: true });
  await choose(studio, 'Import action', 'Start a new chart', dialog);
  const submit = dialog.getByRole('button', { name: 'Create new chart', exact: true });
  await paste.fill('country,value\nJapan,84.7');

  const release = await holdChartWrites();
  try {
    await submit.click();
    await expect.element(submit).toBeDisabled();
    await studio.userEvent.keyboard('{Escape}');
    await expect.element(dialog).toBeVisible();
    await expect.element(paste).toBeDisabled();
  } finally {
    await release();
  }

  await expect.element(dialog).not.toBeInTheDocument();
  await expectCell(studio, 'country', 1, 'Japan');
});

test('a refused chart import keeps the pasted data and shows the reason for retry', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const dialog = await openImport(studio);
  const paste = dialog.getByRole('textbox', { name: 'Or paste data', exact: true });
  await choose(studio, 'Import action', 'Start a new chart', dialog);
  const submit = dialog.getByRole('button', { name: 'Create new chart', exact: true });
  const source = 'country,value\nJapan,84.7\nBrazil,75.8';
  await paste.fill(source);
  failChartWrites();
  await submit.click();

  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent(
      'The chart was not created. This browser is out of space; download a project or delete charts.',
    );
  await expect
    .element(studio.getByRole('region', { name: 'Notification' }))
    .not.toBeInTheDocument();
  await expect.element(paste).toHaveValue(source);

  await dialog.getByRole('button', { name: 'Close Start with your data', exact: true }).click();
  await openImport(studio);
  await expect.element(paste).toHaveValue(source);
  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent(
      'The chart was not created. This browser is out of space; download a project or delete charts.',
    );

  restoreChartWrites();
  await submit.click();
  await expect.element(dialog).not.toBeInTheDocument();
  await expectCell(studio, 'country', 2, 'Brazil');
});

// Malformed chrome must bypass the generator so the import refusal sees the invalid shape.
const MALFORMED_CHROME = JSON.stringify({
  mark: 'bar',
  data: [{ name: 'A', value: 1 }],
  encoding: {
    x: { field: 'name', type: 'nominal' },
    y: { field: 'value', type: 'quantitative' },
  },
  chrome: { title: { text: { bad: true } } },
});

test.each([
  [
    'a table with a repeated heading',
    'value,value\n10,20',
    'Row 1 is the header. Columns 1 and 2 are both called value.',
  ],
  [
    'a chart spec whose title is not text',
    MALFORMED_CHROME,
    'title must be text or an object with a string text property.',
  ],
])('importing %s shows why and keeps the open chart', async (_kind, source, reason) => {
  const studio = await renderStudio({ hash: '#/data' });
  const opened = location.hash;
  const dialog = await openImport(studio);
  await choose(studio, 'Import action', 'Start a new chart', dialog);
  await dialog.getByRole('textbox', { name: 'Or paste data', exact: true }).fill(source);
  await dialog.getByRole('button', { name: 'Create new chart', exact: true }).click();
  const alert = dialog.getByRole('alert');
  await expect.element(alert).toHaveTextContent(reason);
  expect(alert.element().textContent).toBe(reason);
  await dialog.getByRole('button', { name: 'Close Start with your data', exact: true }).click();
  await expect.element(dialog).not.toBeInTheDocument();
  expect(location.hash).toBe(opened);
  await expect
    .element(studio.getByRole('button', { name: `${SAMPLE_TITLE}, document menu`, exact: true }))
    .toBeVisible();
  await expectCell(studio, 'revenue', 1, '280');
});

test.each(['browser', 'local', 'accounts'])(
  'replacing rows keeps the earlier answer through Undo, Redo and reopening in %s',
  async (storage) => {
    if (storage === 'accounts') await accountsServer({ as: 'member', provider: true });
    await findDataKeys();
    stubFindDataModel([]);
    const studio = await renderStudio({
      hash: '#/data',
      project: assistantChart({ title: 'Quarterly sales' }),
      store: storage === 'local' ? 'local' : undefined,
      beforeMount: async () => {
        const { store } = await openStore();
        const [chart] = await store.list();
        await store.putAssistant(chart.id, {
          sendRows: false,
          transcript: {
            entries: [
              { role: 'you', id: 'q', text: 'What was first?' },
              {
                role: 'assistant',
                id: 'a',
                status: 'done',
                changes: [],
                text: 'Amazon came first.',
              },
            ],
          },
        });
      },
    });
    const press = (name: string) => studio.getByRole('button', { name, exact: true }).click();
    await press('Assistant');
    const log = studio.getByRole('log');
    await expect.element(log.getByText('Amazon came first.', { exact: true })).toBeVisible();
    await importData(
      studio,
      'year,company,revenue\n2025-01-01,Apple,400\n2026-01-01,Apple,450',
      {},
    );
    const history = 'What was first?Amazon came first.Data changed: 4 rows to 2 rows.';
    await expectCell(studio, 'company', 1, 'Apple');
    await expect.element(log).toHaveTextContent(history);
    await press('Undo');
    await expectCell(studio, 'company', 1, 'Amazon');
    await expect
      .element(log)
      .toHaveTextContent(
        'What was first?Amazon came first.Data changed: 4 rows to 2 rows. Import undone.',
      );
    await press('Redo');
    await expectCell(studio, 'company', 1, 'Apple');
    await expect.element(log).toHaveTextContent(history);
    await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
    await studio.getByRole('link', { name: 'Quarterly sales', exact: true }).click();
    await press('Assistant');
    await expect.element(log).toHaveTextContent(history);
  },
);

const sales = 'year,company,revenue\n2025-01-01,Apple,400\n2026-01-01,Apple,450';
test('Import data defaults to updating the open chart and Undo restores its rows', async () => {
  const studio = await renderStudio({ hash: '#/data', project: assistantChart() });
  const dialog = await openImport(studio);
  const original = location.hash;
  await dialog.getByRole('textbox', { name: 'Or paste data' }).fill(sales);
  await dialog.getByRole('button', { name: /^(Replace data|Preview your data)$/ }).click();
  await expectCell(studio, 'company', 1, 'Apple');
  expect(location.hash).toBe(original);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Replace data');
  await undo.click();
  await expectCell(studio, 'company', 1, 'Amazon');
});

test.each(['Escape', 'An outside click'])(
  '%s protects the pasted replacement until explicitly discarded',
  async (action) => {
    const studio = await renderStudio({ hash: '#/data', project: assistantChart() });
    const dialog = await openImport(studio);
    await choose(studio, 'Import action', 'Replace data · keep this design', dialog);
    const paste = dialog.getByRole('textbox', { name: 'Or paste data' });
    await paste.fill(sales);
    if (action === 'Escape') await studio.userEvent.keyboard('{Escape}');
    else {
      const frame = window.frameElement?.getBoundingClientRect();
      await studio.userEvent.pointer({
        keys: '[MouseLeft]',
        coords: { x: (frame?.left ?? 0) + 2, y: (frame?.top ?? 0) + 2 },
      });
    }
    const confirm = studio.getByRole('dialog', { name: 'Discard pasted data?' });
    await expect.element(confirm).toBeVisible();
    await confirm.getByRole('button', { name: 'Keep editing' }).click();
    await expect.element(paste).toHaveValue(sales);
    await paste.click();
    await studio.userEvent.keyboard('{Escape}');
    await confirm.getByRole('button', { name: 'Discard data' }).click();
    await openImport(studio);
    await expect.element(paste).toHaveValue('');
  },
);

test('a replacement with duplicate headings keeps its original paste for review and repair', async () => {
  const studio = await renderStudio({ hash: '#/data', project: assistantChart() });
  const dialog = await openImport(studio);
  await choose(studio, 'Import action', 'Replace data · keep this design', dialog);
  const paste = dialog.getByRole('textbox', { name: 'Or paste data' });
  const csv = 'year,company,revenue,revenue\n2025-01-01,Apple,400,410\n2026-01-01,Apple,450,455';
  await paste.fill(csv);
  await expect
    .element(dialog.getByRole('alert'))
    .toHaveTextContent('Row 1 is the header. Columns 3 and 4 are both called revenue.');
  await dialog.getByRole('button', { name: 'Use numbered headings' }).click();
  await expect.element(paste).toHaveValue(csv);
  await expect
    .element(dialog.getByText('Ignored incoming columns: revenue 2.', { exact: true }))
    .toBeVisible();
  await dialog.getByRole('button', { name: 'Replace data', exact: true }).click();
  await expectCell(studio, 'revenue', 1, '400');
  await expectCell(studio, 'revenue', 2, '450');
});
