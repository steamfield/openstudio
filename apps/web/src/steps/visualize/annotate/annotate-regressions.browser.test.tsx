/** Less common note selections and authored tooltip shapes. */

import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { chartOf } from '@openstudio/core/spec-kind';
import { expect, test } from 'vitest';
import { annotationRow } from '../../../test/annotate-step';
import { annotatedProject } from '../../../test/fixtures/annotate-projects';
import { renderStudio } from '../../../test/studio';
import { readDocument, sectionHead } from '../../../test/visualize-step';

const hash = '#/visualize/annotate';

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
