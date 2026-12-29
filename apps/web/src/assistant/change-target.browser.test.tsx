/** Checks repeated change targeting alongside manual inspector selections. */

import type { OperationCall } from '@openstudio/core/operations/types';
import { newProject, type StudioProject } from '@openstudio/core/project';
import { rates } from '@openstudio/core/test/fixtures/phase-3-projects';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { afterEach, expect, test } from 'vitest';
import { connectEndpoint, recordedReply } from '../test/assistant';
import { annotatedProject } from '../test/fixtures/annotate-projects';
import { stubCustomModel } from '../test/network/models';
import { renderStudio } from '../test/studio';
import { readDocument, sectionHead } from '../test/visualize-step';
import { forgetKey } from './keys/vault';

afterEach(async () => {
  await forgetKey('custom');
});

function provider(call: OperationCall) {
  stubCustomModel(recordedReply(call));
}

async function connected(project: StudioProject, call: OperationCall) {
  provider(call);
  const studio = await renderStudio({ project, viewport: { width: 1440, height: 900 } });
  await connectEndpoint(studio);
  await expect.element(studio.getByRole('textbox', { name: 'Request', exact: true })).toBeEnabled();
  return studio;
}

type Studio = Awaited<ReturnType<typeof renderStudio>>;

async function sendChange(studio: Studio) {
  await studio.getByRole('textbox', { name: 'Request', exact: true }).fill('Make the change');
  await studio.getByRole('button', { name: 'Send', exact: true }).click();
  await expect
    .element(studio.getByRole('log', { name: 'Conversation', exact: true }))
    .toHaveAttribute('aria-busy', 'false');
  const change = studio
    .getByRole('list', { name: 'What changed', exact: true })
    .getByRole('button');
  await expect.element(change).toBeVisible();
  return change;
}

test('a change pressed from Data opens the normally collapsed Tooltips section with its mark', async () => {
  const project = chartProject('line', { measure: 'unemployment', series: 1, rows: 4, refine: 0 });
  const studio = await connected(project, {
    name: 'tooltip.set',
    input: { fields: [{ field: 'Unemployment rate', title: 'Jobless', format: '.1f' }] },
  });
  const change = await sendChange(studio);
  await studio.getByRole('link', { name: 'Data', exact: true }).click();
  await expect.element(studio.getByRole('grid', { name: 'Data editor' })).toBeVisible();
  const annotate = studio.getByRole('tab', { name: 'Annotate', exact: true });
  await expect.element(annotate).not.toBeInTheDocument();

  await change.click();
  await expect.element(annotate).toHaveAttribute('aria-selected', 'true');
  await expect.element(change).toHaveAttribute('aria-current', 'true');
  const heading = studio.getByRole('heading', { name: 'Tooltips Clear the mark', exact: true });
  await expect.element(heading.getByRole('button', { name: 'Clear the mark' })).toBeVisible();
  await expect
    .element(heading.getByRole('button', { name: 'Tooltips' }))
    .toHaveAttribute('aria-expanded', 'true');
  const panel = studio.getByRole('group', { name: 'Tooltips', exact: true });
  const label = panel.getByRole('textbox', { name: 'Unemployment rate label in the tooltip' });
  await expect.element(label).toBeVisible();
  await expect.element(label).toHaveValue('Jobless');
  await expect
    .element(panel.getByRole('textbox', { name: 'Unemployment rate format in the tooltip' }))
    .toHaveValue('.1f');
});

test('a marked note replaces a manual selection and reopens the collapsed annotations', async () => {
  const studio = await connected(annotatedProject(), {
    name: 'annotation.update',
    input: { ref: 'annotation:later', changes: { text: 'Updated note' } },
  });
  await studio.getByRole('tab', { name: 'Annotate', exact: true }).click();
  const notes = studio.getByRole('grid', { name: 'Annotations', exact: true });
  await notes.getByRole('row', { name: 'Peak, Text', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Text', exact: true }))
    .toHaveValue('Peak');
  const section = studio.getByRole('button', { name: /^Annotations/ });
  await section.click();
  await expect.element(section).toHaveAttribute('aria-expanded', 'false');
  const change = await sendChange(studio);
  await change.click();
  const rows = notes.getByRole('row');
  await expect.element(rows).toHaveLength(2);
  await expect.element(rows.nth(0)).toHaveAccessibleName('Peak, Text');
  await expect.element(rows.nth(0)).toHaveAttribute('aria-selected', 'false');
  await expect.element(rows.nth(1)).toHaveAccessibleName('Updated note, Text');
  await expect.element(rows.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect
    .element(studio.getByRole('textbox', { name: 'Text', exact: true }))
    .toHaveValue('Updated note');
  await studio.getByRole('button', { name: 'Clear the mark', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Text', exact: true }))
    .not.toBeInTheDocument();
  await notes.getByRole('row', { name: 'Peak, Text', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Text', exact: true }))
    .toHaveValue('Peak');
  await section.click();
  await change.click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Text', exact: true }))
    .toHaveValue('Updated note');
});

test('a marked column replaces the open column and manual selection and close still work', async () => {
  const studio = await connected(newProject(tableSpec([{ Year: '2024', Rate: 10 }])), {
    name: 'tableColumn.setWidth',
    input: { ref: 'column:Rate', width: 160 },
  });
  const columns = studio.getByRole('grid', { name: 'Columns', exact: true });
  await columns.getByRole('button', { name: 'Year', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Column heading', exact: true }))
    .toHaveValue('Year');
  const change = await sendChange(studio);
  await change.click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Column heading', exact: true }))
    .toHaveValue('Rate');
  await expect
    .element(studio.getByRole('textbox', { name: 'Width', exact: true }))
    .toHaveValue('160');
  const rows = columns.getByRole('row');
  await expect.element(rows).toHaveLength(2);
  await expect.element(rows.nth(0)).toHaveAccessibleName('Year');
  await expect.element(rows.nth(0)).toHaveAttribute('aria-selected', 'false');
  await expect.element(rows.nth(1)).toHaveAccessibleName('Rate');
  await expect.element(rows.nth(1)).toHaveAttribute('aria-selected', 'true');
  const composer = studio.getByRole('region', { name: 'Assistant request' });
  const target = composer.getByText('Selected: Rate', { exact: true });
  await expect.element(target).toBeVisible();
  await composer.getByRole('button', { name: 'Remove Rate from request' }).click();
  await expect.element(target).not.toBeInTheDocument();
  await sectionHead(studio, 'Rate').click();
  await change.click();
  await expect.element(target).toBeVisible();
  await expect.element(studio.getByRole('textbox', { name: 'Width', exact: true })).toBeVisible();
  await columns.getByRole('button', { name: 'Year', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Column heading', exact: true }))
    .toHaveValue('Year');
  await expect
    .element(studio.getByRole('button', { name: 'Clear the mark', exact: true }))
    .not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Close column settings', exact: true }).click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Column heading', exact: true }))
    .not.toBeInTheDocument();
  await change.click();
  await expect
    .element(studio.getByRole('textbox', { name: 'Width', exact: true }))
    .toHaveValue('160');
});

test('a tooltip change reopens its section on every press without opening Text', async () => {
  const studio = await connected(newProject(rates), {
    name: 'tooltip.set',
    input: { fields: [{ field: 'Rate', title: 'Rate (%)', format: '.1f' }] },
  });
  await studio.getByRole('tab', { name: 'Annotate', exact: true }).click();
  const text = studio.getByRole('button', { name: /^Text / });
  await text.click();
  const section = studio.getByRole('button', { name: /^Tooltips/ });
  await expect.element(section).toHaveAttribute('aria-expanded', 'false');
  const change = await sendChange(studio);
  for (const press of [0, 1]) {
    await change.click();
    await expect.element(section).toHaveAttribute('aria-expanded', 'true');
    await expect.element(text).toHaveAttribute('aria-expanded', 'false');
    await expect
      .element(studio.getByRole('textbox', { name: 'Rate label in the tooltip', exact: true }))
      .toHaveValue('Rate (%)');
    await expect
      .element(studio.getByRole('textbox', { name: 'Rate format in the tooltip', exact: true }))
      .toHaveValue('.1f');
    if (press === 0) await section.click();
  }
});

test('the small multiples picker edits the panel field while keeping the series color field', async () => {
  const studio = await connected(newProject(rates), {
    name: 'mark.setSmallMultiples',
    input: { field: 'Region' },
  });
  const change = await sendChange(studio);
  await studio.getByRole('tab', { name: 'Chart type', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Region Panels by', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Company Group by', exact: true }))
    .toBeVisible();
  await change.click();
  await studio.getByRole('button', { name: 'Clear the mark', exact: true }).click();
  const picker = studio.getByRole('button', { name: 'Region Panels by', exact: true });
  await expect.element(picker).toBeVisible();
  const before = await readDocument(studio);
  if (!('encoding' in before)) throw new Error('Expected a chart encoding.');
  await picker.click();
  const options = studio.getByRole('listbox').getByRole('option');
  await expect.element(options).toHaveLength(3);
  for (const [index, name] of ['None', 'Region', 'Company'].entries())
    await expect.element(options.nth(index)).toHaveAccessibleName(name);
  await studio.getByRole('option', { name: 'Company', exact: true }).click();
  await expect
    .element(studio.getByRole('button', { name: 'Company Panels by', exact: true }))
    .toBeVisible();
  expect(await readDocument(studio)).toEqual({
    ...before,
    encoding: { ...before.encoding, facet: { field: 'Company', type: 'nominal' } },
  });
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toHaveAccessibleDescription('Split into small multiples by Company');
  await undo.click();
  await expect
    .element(studio.getByRole('button', { name: 'Region Panels by', exact: true }))
    .toBeVisible();
  await expect
    .element(studio.getByRole('button', { name: 'Company Group by', exact: true }))
    .toBeVisible();
  expect(await readDocument(studio)).toEqual(before);
  await change.click();
  await expect
    .element(studio.getByRole('button', { name: 'Region Panels by', exact: true }))
    .toBeVisible();
});
