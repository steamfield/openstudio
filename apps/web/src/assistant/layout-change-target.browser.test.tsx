/** Reveals saved change destinations, including stale refs and tools no longer exposed. */
import { newProject } from '@openstudio/core/project';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { expect, test } from 'vitest';
import { openStore } from '../store/open-store';
import { renderStudio } from '../test/studio';
import { sectionHead } from '../test/visualize-step';

test.each([
  { operation: 'theme.apply', section: 'Theme' },
  { operation: 'theme.setLocale', section: 'Output' },
] as const)(
  'a saved $operation change reopens and marks $section',
  async ({ operation, section }) => {
    const studio = await renderStudio({
      project: chartProject('line'),
      hash: '#/',
      viewport: { width: 1440, height: 900 },
    });
    const { store } = await openStore();
    const [chart] = await store.list();
    await store.putAssistant(chart.id, {
      sendRows: false,
      transcript: {
        entries: [
          {
            role: 'assistant',
            id: 'saved',
            text: 'Updated the presentation.',
            status: 'done',
            changes: [{ operation, label: `Change ${section}` }],
          },
        ],
      },
    });
    await studio.getByRole('link', { name: chart.title, exact: true }).click();
    await studio.getByRole('tab', { name: 'Layout', exact: true }).click();
    const head = sectionHead(studio, section);
    await head.click();
    await expect.element(head).toHaveAttribute('aria-expanded', 'false');
    await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
    await studio
      .getByRole('list', { name: 'What changed', exact: true })
      .getByRole('button', { name: `Change ${section}`, exact: true })
      .click();
    await expect.element(head).toHaveAttribute('aria-expanded', 'true');
    await expect
      .element(studio.getByRole('button', { name: 'Clear the mark', exact: true }))
      .toHaveLength(1);
    await expect
      .element(
        studio
          .getByRole('heading', { name: `${section} Clear the mark`, exact: true })
          .getByRole('button', { name: 'Clear the mark', exact: true }),
      )
      .toBeVisible();
    const panel = studio.getByRole('group', { name: section, exact: true });
    if (section === 'Theme')
      await expect.element(panel.getByRole('grid', { name: 'Theme', exact: true })).toBeVisible();
    else await expect.element(panel.getByRole('button', { name: / Output locale$/ })).toBeVisible();
  },
);

test('a saved change for a missing column preserves the open settings without marking them', async () => {
  const studio = await renderStudio({
    project: newProject(tableSpec([{ Year: '2024', Rate: 10 }], { columns: [{ key: 'Year' }] })),
    hash: '#/',
    viewport: { width: 1440, height: 900 },
  });
  const { store } = await openStore();
  const [chart] = await store.list();
  await store.putAssistant(chart.id, {
    sendRows: false,
    transcript: {
      entries: [
        {
          role: 'assistant',
          id: 'saved',
          text: 'Updated the width.',
          status: 'done',
          changes: [
            {
              operation: 'tableColumn.setWidth',
              ref: 'column:Rate',
              label: 'Set Rate width to 160',
            },
          ],
        },
      ],
    },
  });
  await studio.getByRole('link', { name: chart.title, exact: true }).click();
  const columns = studio.getByRole('grid', { name: 'Columns', exact: true });
  await columns.getByRole('button', { name: 'Year', exact: true }).click();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  await studio.getByRole('list', { name: 'What changed', exact: true }).getByRole('button').click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Column heading', exact: true }))
    .toHaveValue('Year');
  await expect.element(studio.getByRole('textbox', { name: 'Width', exact: true })).toHaveValue('');
  const rows = columns.getByRole('row');
  await expect.element(rows).toHaveLength(2);
  await expect.element(rows.nth(0)).toHaveAccessibleName('Year');
  await expect.element(rows.nth(0)).toHaveAttribute('aria-selected', 'true');
  await expect.element(rows.nth(1)).toHaveAccessibleName('Rate');
  await expect
    .element(columns.getByRole('button', { name: 'Rate', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(columns.getByRole('checkbox', { name: 'Show Rate', exact: true }))
    .not.toBeChecked();
  await expect
    .element(studio.getByRole('button', { name: 'Clear the mark', exact: true }))
    .not.toBeInTheDocument();
});
