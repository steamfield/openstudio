/** Canvas/list selection and notes filtered out of the chart. */

import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { chartOf } from '@openstudio/core/spec-kind';
import { describe, expect, test } from 'vitest';
import { annotationRow } from '../../../test/annotate-step';
import { filterRows, goToTab } from '../../../test/data-step';
import { annotatedProject } from '../../../test/fixtures/annotate-projects';
import { renderStudio } from '../../../test/studio';
import { preview, readDocument, sectionHead } from '../../../test/visualize-step';

const hash = '#/visualize/annotate';

test('clicking a chart note moves the row selection from the first to the second note', async () => {
  const studio = await renderStudio({ hash: '#/visualize/annotate', project: annotatedProject() });
  await annotationRow(studio, 'Peak').click();
  await expect.element(annotationRow(studio, 'Peak')).toHaveAttribute('aria-selected', 'true');
  await preview(studio).getByText('Later', { exact: true }).click();
  await expect.element(annotationRow(studio, 'Later')).toHaveAttribute('aria-selected', 'true');
  await expect.element(annotationRow(studio, 'Peak')).toHaveAttribute('aria-selected', 'false');
});
test('a filtered-out note remains selectable and editable and Undo clears its status', async () => {
  const project = annotatedProject([
    { id: 'old', type: 'text', x: '2019-01-01', y: 280, text: 'Old note' },
  ]);
  const chart = chartOf(project.spec);
  if (!chart?.encoding.x) throw new Error('Expected x axis');
  chart.encoding.x.type = 'ordinal';
  const studio = await renderStudio({ hash: '#/visualize/annotate', project });
  await expect.element(annotationRow(studio, 'Old note')).toHaveAccessibleName('Old note, Text');
  await filterRows(studio, [{ column: 'year', op: 'notEquals', value: '2019-01-01' }]);
  await goToTab(studio, 'Annotate');
  await expect
    .element(annotationRow(studio, 'Old note'))
    .toHaveAccessibleName('Old note, Not on the chart');
  await annotationRow(studio, 'Old note').click();
  const anchor = studio.getByRole('textbox', { name: 'Anchor revenue', exact: true });
  await anchor.fill('290');
  await studio.userEvent.tab();
  await expect.element(anchor).toHaveValue('290');
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await undo.click();
  await undo.click();
  await expect.element(annotationRow(studio, 'Old note')).toHaveAccessibleName('Old note, Text');
});

/** Less common note selections and authored tooltip shapes. */
describe('less common note selections and authored tooltip shapes', () => {
  test('Space selects a note and removing another note keeps its settings selected', async () => {
    const studio = await renderStudio({ hash, project: annotatedProject() });
    const later = annotationRow(studio, 'Later');
    (await later.findElement()).focus();
    await studio.userEvent.keyboard(' ');
    await expect.element(later).toHaveAttribute('aria-selected', 'true');
    await expect.element(annotationRow(studio, 'Peak')).toHaveAttribute('aria-selected', 'false');
    await studio.getByRole('button', { name: 'Remove Peak', exact: true }).click();
    await expect.element(later).toHaveAttribute('aria-selected', 'true');
    await expect
      .element(studio.getByRole('textbox', { name: 'Text', exact: true }))
      .toHaveValue('Later');
    expect(chartOf(await readDocument(studio))?.annotations).toEqual([
      { id: 'later', type: 'text', x: '2023-01-01', y: 450, text: 'Later' },
    ]);
  });

  test('editing an imported vertical line keeps its x anchor and the other notes', async () => {
    const project = annotatedProject([
      { id: 'launch', type: 'refline', x: '2021-01-01', label: 'Launch', style: 'dotted' },
      { id: 'peak', type: 'text', x: '2022-01-01', y: 300, text: 'Peak' },
    ]);
    const studio = await renderStudio({ hash, project });
    await annotationRow(studio, 'Launch').click();
    const anchor = studio.getByRole('textbox', { name: 'Line value', exact: true });
    await expect.element(anchor).toHaveValue('2021-01-01');
    await anchor.fill('2023-01-01');
    await studio.userEvent.tab();
    await expect
      .element(studio.getByRole('button', { name: 'Undo', exact: true }))
      .toHaveAccessibleDescription('Move the note “Launch”');
    expect(chartOf(await readDocument(studio))?.annotations).toEqual([
      { id: 'launch', type: 'refline', x: '2023-01-01', label: 'Launch', style: 'dotted' },
      { id: 'peak', type: 'text', x: '2022-01-01', y: 300, text: 'Peak' },
    ]);
  });

  test('a single authored tooltip channel clears its custom title back to the column name', async () => {
    const spec = structuredClone(revenueSpec);
    spec.encoding.tooltip = {
      field: 'revenue',
      type: 'quantitative',
      title: 'Revenue ($bn)',
      format: ',.0f',
    };
    const project = newProject(spec);
    const studio = await renderStudio({ hash, project });
    await sectionHead(studio, 'Tooltips revenue').click();
    await studio
      .getByRole('textbox', { name: 'revenue label in the tooltip', exact: true })
      .fill('revenue');
    await studio.userEvent.tab();
    expect(chartOf(await readDocument(studio))?.encoding.tooltip).toEqual([
      { field: 'revenue', type: 'quantitative', format: ',.0f' },
    ]);
    await studio.getByRole('button', { name: 'Add a column', exact: true }).click();
    const items = studio.getByRole('menu').getByRole('menuitem');
    await expect.element(items).toHaveLength(2);
    await expect.element(items.nth(0)).toHaveAccessibleName('year');
    await expect.element(items.nth(1)).toHaveAccessibleName('company');
  });
});

test('a missing compact note does not mark a base note with its id as missing', async () => {
  const project = annotatedProject();
  const chart = chartOf(project.spec);
  if (!chart) throw new Error('Expected a chart');
  chart.overrides = {
    compact: {
      annotations: [
        { id: 'peak', type: 'text', x: 'not-a-date', y: 200, text: 'Short' },
        { id: 'drawn', type: 'refline', y: 300, label: 'Target' },
      ],
    },
  };
  const studio = await renderStudio({ hash, project });
  await studio
    .getByRole('radiogroup', { name: 'Preview width' })
    .getByText('Phone', { exact: true })
    .click();
  await expect.element(preview(studio).getByText('Target', { exact: true })).toBeVisible();
  await expect.element(annotationRow(studio, 'Peak')).toHaveAccessibleName('Peak, Text');
});

test('selecting a compact callout closes the base note settings', async () => {
  const project = annotatedProject();
  const chart = chartOf(project.spec);
  if (!chart) throw new Error('Expected a chart');
  chart.overrides = {
    compact: {
      annotations: [{ id: 'peak', type: 'text', x: '2022-01-01', y: 300, text: 'Short' }],
    },
  };
  const studio = await renderStudio({ hash, project });
  await studio
    .getByRole('radiogroup', { name: 'Preview width' })
    .getByText('Phone', { exact: true })
    .click();
  const callout = preview(studio).getByText('Short', { exact: true });
  await expect.element(callout).toBeVisible();
  await annotationRow(studio, 'Later').click();
  const settings = studio.getByRole('group', { name: 'Selected note' });
  await expect.element(settings).toBeVisible();
  await callout.click();
  await expect.element(settings).not.toBeInTheDocument();
  await expect.element(annotationRow(studio, 'Later')).toHaveAttribute('aria-selected', 'false');
});
