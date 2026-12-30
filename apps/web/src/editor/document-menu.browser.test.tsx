/** The chart menu's name editing, navigation and project download. */
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { expect, test } from 'vitest';
import { openStore } from '../store/open-store';
import { columnButton } from '../test/data-step';
import {
  captureProjectDownload,
  documentTrigger,
  renameDocument,
  SAMPLE_TITLE,
  typeDocumentName,
} from '../test/document-menu';
import { renderStudio } from '../test/studio';

test('closing the menu with its trigger renames the chart and Undo restores it', async () => {
  const studio = await renderStudio();
  const trigger = documentTrigger(studio);
  const preview = studio.getByRole('region', { name: 'Chart preview' });
  await expect.element(trigger).toHaveAccessibleName(`${SAMPLE_TITLE}, document menu`);

  await renameDocument(studio, 'Revenue leaders');
  await expect.element(trigger).toHaveAccessibleName('Revenue leaders, document menu');
  await expect.element(preview.getByText('Revenue leaders', { exact: true })).toBeVisible();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(trigger).toHaveAccessibleName(`${SAMPLE_TITLE}, document menu`);
  await expect.element(preview.getByText(SAMPLE_TITLE, { exact: true })).toBeVisible();
});

test('Enter commits the name and closes the document menu in one undo step', async () => {
  const studio = await renderStudio();
  const menu = await typeDocumentName(studio, 'Revenue leaders');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(menu).not.toBeInTheDocument();
  const trigger = documentTrigger(studio);
  await expect.element(trigger).toHaveAccessibleName('Revenue leaders, document menu');
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(trigger).toHaveAccessibleName(`${SAMPLE_TITLE}, document menu`);
});

test.each([{ isComposing: true }, { keyCode: 229 }])(
  'Enter that confirms an input method composition keeps the document menu open (%o)',
  async (composition) => {
    const studio = await renderStudio();
    const menu = await typeDocumentName(studio, 'Rev');
    const field = menu.getByRole('textbox', { name: 'Name', exact: true });
    field.element().dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
        ...composition,
      }),
    );
    await field.fill('Revenue leaders');
    await studio.userEvent.keyboard('{Enter}');
    await expect.element(menu).not.toBeInTheDocument();
    const trigger = documentTrigger(studio);
    await expect.element(trigger).toHaveAccessibleName('Revenue leaders, document menu');
    await studio.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.element(trigger).toHaveAccessibleName(`${SAMPLE_TITLE}, document menu`);
  },
);

test('Escape that cancels a composition does not discard the name Enter commits', async () => {
  const studio = await renderStudio();
  const menu = await typeDocumentName(studio, 'Revenue leaders');
  menu
    .getByRole('textbox', { name: 'Name', exact: true })
    .element()
    .dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        isComposing: true,
        bubbles: true,
        cancelable: true,
      }),
    );
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(menu).not.toBeInTheDocument();
  await expect
    .element(documentTrigger(studio))
    .toHaveAccessibleName('Revenue leaders, document menu');
});

test('pressing outside the document menu commits the name', async () => {
  const studio = await renderStudio();
  const menu = await typeDocumentName(studio, 'Revenue leaders');
  await studio.getByRole('main', { name: 'Canvas', includeHidden: true }).click({ force: true });
  await expect.element(menu).not.toBeInTheDocument();
  await expect
    .element(documentTrigger(studio))
    .toHaveAccessibleName('Revenue leaders, document menu');
});

test('View JSON commits the typed name and opens the portable JSON document', async () => {
  const studio = await renderStudio();
  const menu = await typeDocumentName(studio, 'Revenue leaders');
  await menu.getByRole('button', { name: 'View JSON', exact: true }).click();
  const json = studio.getByRole('dialog', { name: 'Portable JSON document', exact: true });
  await expect.element(json).toBeVisible();
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(json).not.toBeInTheDocument();
  await expect
    .element(documentTrigger(studio))
    .toHaveAccessibleName('Revenue leaders, document menu');
});

test.each(['from Name', 'after tabbing away from Name'])(
  'Escape %s discards the name and returns focus to the document menu trigger',
  async (from) => {
    const studio = await renderStudio();
    const menu = await typeDocumentName(studio, 'Discarded title');
    if (from.startsWith('after')) {
      await studio.userEvent.tab();
      await expect
        .element(menu.getByRole('textbox', { name: 'Name', exact: true }))
        .not.toHaveFocus();
    }
    await studio.userEvent.keyboard('{Escape}');
    await expect.element(menu).not.toBeInTheDocument();
    const trigger = documentTrigger(studio);
    await expect.element(trigger).toHaveAccessibleName(`${SAMPLE_TITLE}, document menu`);
    await expect.element(trigger).toHaveFocus();
  },
);

test('Download project hands the named project to the browser', async () => {
  const studio = await renderStudio();
  const files = captureProjectDownload();
  const obsoleteDownload = { name: 'Download Studio project', exact: true };
  await expect.element(studio.getByRole('button', obsoleteDownload)).not.toBeInTheDocument();
  await documentTrigger(studio).click();
  const menu = studio.getByRole('dialog');
  await expect.element(menu.getByRole('button', obsoleteDownload)).not.toBeInTheDocument();
  await menu.getByRole('button', { name: 'Download project', exact: true }).click();
  expect(files.map(({ name }) => name)).toEqual(['amazon-pulls-away-from-its-peers.studio.json']);
  expect(JSON.parse(await files[0].text).spec.chrome.title).toBe(SAMPLE_TITLE);
});

test('Download project includes the name typed in the open menu', async () => {
  const studio = await renderStudio();
  const files = captureProjectDownload();
  const menu = await typeDocumentName(studio, 'Q3: Revenue / Costs?');
  await menu.getByRole('button', { name: 'Download project', exact: true }).click();
  expect(files.map(({ name }) => name)).toEqual(['q3-revenue-costs.studio.json']);
  expect(JSON.parse(await files[0].text).spec.chrome.title).toBe('Q3: Revenue / Costs?');
});

test('using the menu on an untitled chart leaves its title empty', async () => {
  // Authored absent chrome tests the untitled filename fallback.
  const studio = await renderStudio({ project: newProject({ ...revenueSpec, chrome: {} }) });
  const files = captureProjectDownload();
  await documentTrigger(studio).click();
  const menu = studio.getByRole('dialog');
  await expect
    .element(menu.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue('Untitled chart');
  await menu.getByRole('button', { name: 'Download project', exact: true }).click();
  expect(files.map(({ name }) => name)).toEqual(['untitled-chart.studio.json']);
  expect(JSON.parse(await files[0].text).spec.chrome?.title).toBeUndefined();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
});

test('the document menu offers the six chart controls in order', async () => {
  const studio = await renderStudio();
  await documentTrigger(studio).click();
  const menu = studio.getByRole('dialog');
  await expect
    .element(menu.getByRole('textbox', { name: 'Name', exact: true }))
    .toHaveValue(SAMPLE_TITLE);
  await expect.element(menu.getByText('.studio.json', { exact: true })).toBeVisible();
  await expect.element(menu.getByRole('separator')).toBeVisible();
  const actions = menu.getByRole('button');
  await expect.element(actions).toHaveLength(5);
  for (const [index, name] of [
    'Duplicate',
    'Download project',
    'View JSON',
    'Back to all charts',
    'Delete chart',
  ].entries()) {
    await expect.element(actions.nth(index)).toHaveAccessibleName(name);
  }
});

test('the Name field says readers see the title it sets', async () => {
  const studio = await renderStudio();
  await documentTrigger(studio).click();
  const menu = studio.getByRole('dialog');
  const name = menu.getByRole('textbox', { name: 'Name', exact: true });
  await expect.element(name).toHaveAccessibleDescription('Readers see this title');
  await expect.element(menu.getByText('Readers see this title', { exact: true })).toBeVisible();
});

test('Import projects lives in the library instead of the document menu', async () => {
  const studio = await renderStudio();
  await documentTrigger(studio).click();
  const menu = studio.getByRole('dialog');
  await expect
    .element(menu.getByRole('button', { name: 'Import project', exact: true }))
    .not.toBeInTheDocument();
  await menu.getByRole('button', { name: 'Back to all charts', exact: true }).click();
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Import projects', exact: true }))
    .toBeEnabled();
});

test('an oversized download leads to Data where removing the extra column makes the file fit', async () => {
  // A compact saved file fits. Preparing its source rows on open doubles the large column.
  const rows = Array.from({ length: 300 }, (_, index) => ({
    id: `amazon-${index}`,
    company: 'Amazon',
    year: new Date(Date.UTC(2000, index, 1)).toISOString().slice(0, 10),
    revenue: index,
  }));
  const studio = await renderStudio({
    beforeMount: async () => {
      const { store } = await openStore();
      const [meta] = await store.list();
      // Keep the large cells outside the visible grid. The limit applies to the entire file.
      const source = rows.map((row, index) => ({
        ...row,
        note: index < 100 ? 'Note' : 'x'.repeat(53000),
      }));
      const body = JSON.stringify({ ...newProject(revenueSpec), source });
      await store.put({ meta, body }, { expectedRevision: meta.revision });
    },
  });
  const files = captureProjectDownload();
  await documentTrigger(studio).click();
  await studio.getByRole('dialog').getByRole('button', { name: 'Download project' }).click();
  const notice = studio.getByRole('region', { name: 'Notification' });
  await expect
    .element(notice)
    .toHaveTextContent(
      'This project exceeds 20 MB.Reduce the source data before saving.Go to DataView JSON',
    );
  expect(files).toEqual([]);
  await notice.getByRole('button', { name: 'Go to Data' }).click();
  await columnButton(studio, 'note').click();
  await studio.getByRole('menuitem', { name: /^Delete/ }).click();
  await expect.element(columnButton(studio, 'note')).not.toBeInTheDocument();
  await documentTrigger(studio).click();
  await studio.getByRole('dialog').getByRole('button', { name: 'Download project' }).click();
  expect(files.map((file) => file.name)).toEqual(['amazon-pulls-away-from-its-peers.studio.json']);
  expect(JSON.parse(await files[0].text).source).toEqual(rows);
});
