/** Bar spacing gestures and stack choices write named, bounded edits. */

import {
  applied,
  moveNote,
  PORTRAIT,
} from '@openstudio/core/operations/social-layout.test-support';
import { authored } from '@openstudio/core/test/fixtures/refine-assertions';
import { refineProject } from '@openstudio/core/test/fixtures/refine-projects';
import { expect, test } from 'vitest';
import { addTypedNote, annotationRow } from '../../../test/annotate-step';
import { downloadProject, goToTab, preview } from '../../../test/data-step';
import {
  expectUndo,
  pressChoice,
  readChartDocument,
  typeNumber,
} from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import { chooseSample, sectionHead } from '../../../test/visualize-step';

test('Bar spacing commits one undo step when the number is typed', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  await expect.element(sectionHead(studio, 'Bars Spacing 20')).toBeVisible();
  await typeNumber(studio, 'Bar spacing value', '35');
  expect((await readChartDocument(studio)).encoding.y?.scale).toEqual({ paddingInner: 0.35 });
  await expectUndo(studio, 'Set bar spacing to 35%');
  await expect.element(sectionHead(studio, 'Bars Spacing 35')).toBeVisible();
  await expect
    .element(studio.getByRole('slider', { name: 'Bar spacing', exact: true }))
    .toHaveValue('35');
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  expect((await readChartDocument(studio)).encoding.y?.scale).toBeUndefined();
});
test('Moving the spacing slider to its maximum is one undo step', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  const before = await readChartDocument(studio);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toBeDisabled();
  const thumb = studio.getByRole('slider', { name: 'Bar spacing', exact: true });
  (await thumb.findElement()).focus();
  await studio.userEvent.keyboard('{End}');
  await expect
    .element(studio.getByRole('textbox', { name: 'Bar spacing value', exact: true }))
    .toHaveValue('90');
  expect((await readChartDocument(studio)).encoding.y?.scale).toEqual({ paddingInner: 0.9 });
  await expectUndo(studio, 'Set bar spacing to 90%');
  await expect.element(undo).toBeEnabled();
  await undo.click();
  expect(await readChartDocument(studio)).toEqual(before);
  await expect.element(undo).toBeDisabled();
});
test('A key step on the slider writes one edit', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  (await studio.getByRole('slider', { name: 'Bar spacing', exact: true }).findElement()).focus();
  await studio.userEvent.keyboard('{ArrowRight}');
  expect((await readChartDocument(studio)).encoding.y?.scale).toEqual({ paddingInner: 0.21 });
  await expectUndo(studio, 'Set bar spacing to 21%');
});
test('Stacked bars show currency after a look at Percent', async () => {
  const project = authored('stacked-bar', (chart) => {
    if (chart.encoding.x) chart.encoding.x.axis = { title: 'Revenue', format: '$,.0f' };
  });
  const studio = await renderStudio({ project });
  const before = await readChartDocument(studio);
  await pressChoice(studio, 'Stack mode', 'Percent');
  await expectUndo(studio, 'Show bars as share of total');
  expect((await readChartDocument(studio)).encoding.x?.axis).toEqual({
    title: 'Revenue',
  });
  await pressChoice(studio, 'Stack mode', 'Stacked');
  await expectUndo(studio, 'Stack the bars');
  expect(await readChartDocument(studio)).toEqual(before);
});
test('Stack mode on a stacked bar', async () => {
  const studio = await renderStudio();
  await goToTab(studio, 'Chart type');
  await studio
    .getByRole('grid', { name: 'Bars', exact: true })
    .getByRole('row', { name: 'Stacked bar', exact: true })
    .click();
  await studio
    .getByRole('dialog', { name: 'Switch to Stacked bar?' })
    .getByRole('button', { name: 'Use Stacked bar' })
    .click();
  await goToTab(studio, 'Refine');
  const group = studio.getByRole('radiogroup', { name: 'Stack mode', exact: true });
  await expect.element(group.getByRole('radio', { name: 'Stacked', exact: true })).toBeChecked();
  await pressChoice(studio, 'Stack mode', 'Grouped');
  expect((await readChartDocument(studio)).encoding.x?.stack).toBeNull();
  await expectUndo(studio, 'Group the bars');
  await pressChoice(studio, 'Stack mode', 'Percent');
  const channel = (await readChartDocument(studio)).encoding.x;
  expect(channel?.stack).toBe('normalize');
  expect(typeof channel?.axis === 'object' && channel.axis?.format).toBeUndefined();
  await expectUndo(studio, 'Show bars as share of total');
  await expect
    .element(studio.getByRole('slider', { name: 'Bar spacing', exact: true }))
    .toBeVisible();
});
test('Columns name their spacing Column spacing', async () => {
  const studio = await renderStudio({ project: refineProject('column') });
  await expect
    .element(studio.getByRole('slider', { name: 'Column spacing', exact: true }))
    .toBeVisible();
  await expect
    .element(
      studio
        .getByRole('tabpanel', { name: 'Refine', exact: true })
        .getByRole('slider', { name: 'Bar spacing', exact: true }),
    )
    .not.toBeInTheDocument();
  await typeNumber(studio, 'Column spacing value', '30');
  expect((await readChartDocument(studio)).encoding.x?.scale).toEqual({ paddingInner: 0.3 });
  await expectUndo(studio, 'Set column spacing to 30%');
});
test('A bar chart has no Stack mode', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  const bars = studio.getByRole('group', { name: 'Bars Spacing 20', exact: true });
  await expect
    .element(bars.getByRole('slider', { name: 'Bar spacing', exact: true }))
    .toBeVisible();
  await expect
    .element(bars.getByRole('radiogroup', { name: 'Stack mode', exact: true }))
    .not.toBeInTheDocument();
});

test('Percent sets amounts aside without stretching the share axis or losing the date line', async () => {
  const project = authored('stacked-column', (chart) => {
    chart.annotations = [
      { id: 'first', type: 'text', text: 'Opening', x: '2023-01-01', y: 20 },
      { id: 'year', type: 'refline', label: 'Next year', x: '2024-01-01' },
      { id: 'goal', type: 'refline', label: 'Goal', y: 80 },
      { id: 'band', type: 'range', label: 'Budget', y1: 40, y2: 50 },
    ];
  });
  const studio = await renderStudio({ project });
  const before = await readChartDocument(studio);
  const chart = preview(studio);
  await expect.element(chart.getByText('Goal', { exact: true })).toBeVisible();
  await pressChoice(studio, 'Stack mode', 'Percent');
  await expectUndo(studio, 'Show columns as share of total');
  expect((await readChartDocument(studio)).annotations).toEqual([
    { id: 'year', type: 'refline', label: 'Next year', x: '2024-01-01' },
  ]);
  await expect.element(chart.getByText('100%', { exact: true })).toBeVisible();
  await expect.element(chart.getByText('Goal', { exact: true })).not.toBeInTheDocument();
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Notification' })
        .getByText(
          'Set aside until you leave Percent: note “Opening”, line “Goal”, range “Budget”.',
          { exact: true },
        ),
    )
    .toBeVisible();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await readChartDocument(studio)).toEqual(before);
  await studio.getByRole('button', { name: 'Redo', exact: true }).click();
  await pressChoice(studio, 'Stack mode', 'Stacked');
  await expectUndo(studio, 'Stack the columns');
  expect(await readChartDocument(studio)).toEqual(before);
});

test('Percent asks before removing a saved note position and Undo restores both', async () => {
  const project = applied(
    authored('stacked-bar', (chart) => {
      chart.annotations = [{ type: 'text', id: 'start', x: 20, y: '2023-01-01', text: 'Opening' }];
    }),
    [moveNote(PORTRAIT, 'start', 12, 6)],
  );
  const studio = await renderStudio({ project });
  const before = await downloadProject(studio);
  await studio
    .getByRole('radiogroup', { name: 'Stack mode' })
    .getByText('Percent', { exact: true })
    .click();
  const dialog = studio.getByRole('dialog', { name: 'Remove 1 size adjustment?' });
  await expect
    .element(dialog.getByRole('listitem'))
    .toHaveTextContent('Instagram portrait: 1 note position');
  await dialog.getByRole('button', { name: 'Remove and continue' }).click();
  await expectUndo(studio, 'Show bars as share of total');
  const after = await downloadProject(studio);
  expect(after.socialLayouts).toBeUndefined();
  expect(after.spec.annotations ?? []).toEqual([]);
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await downloadProject(studio)).toEqual(before);
});

test('Percent note positions use the units on the axis and save fractions', async () => {
  const studio = await renderStudio({ project: refineProject('stacked-column') });
  await pressChoice(studio, 'Stack mode', 'Percent');
  await goToTab(studio, 'Annotate');
  await addTypedNote(studio, { kind: 'Text', anchors: ['2023-01-01', '60'], text: 'Target' });
  await expectUndo(studio, 'Add the note “Target”');
  const note = { id: expect.any(String), type: 'text', x: '2023-01-01', text: 'Target', y: 0.6 };
  expect((await readChartDocument(studio)).annotations).toEqual([note]);
  await expect.element(preview(studio).getByText('Target', { exact: true })).toBeVisible();
  await annotationRow(studio, 'Target').click();
  const field = studio
    .getByRole('group', { name: 'Selected note' })
    .getByRole('textbox', { name: 'Anchor revenue', exact: true });
  await expect.element(field).toHaveValue('60%');
  await field.fill('50 %');
  await studio.userEvent.tab();
  await expectUndo(studio, 'Move the note “Target”');
  await expect.element(field).toHaveValue('50%');
  expect((await readChartDocument(studio)).annotations).toEqual([{ ...note, y: 0.5 }]);
  await field.fill('0.6');
  await studio.userEvent.tab();
  await expect.element(field).toHaveValue('0.6%');
  expect((await readChartDocument(studio)).annotations).toEqual([{ ...note, y: 0.006 }]);
});

test('Percent range shows percentages and stores each end as a fraction', async () => {
  const studio = await renderStudio({ project: refineProject('stacked-column') });
  await pressChoice(studio, 'Stack mode', 'Percent');
  await expect.element(preview(studio).getByText('100%', { exact: true })).toBeVisible();
  await typeNumber(studio, 'Range maximum', '80');
  expect((await readChartDocument(studio)).encoding.y?.scale).toEqual({ domainMax: 0.8 });
  await expectUndo(studio, 'End the vertical axis at 0.8');
  await expect
    .element(studio.getByRole('textbox', { name: 'Range minimum' }))
    .toHaveAttribute('placeholder', '0%');
  await typeNumber(studio, 'Range minimum', '10 %');
  await expect.element(sectionHead(studio, 'Vertical axis 10% to 80%')).toBeVisible();
  expect((await readChartDocument(studio)).encoding.y?.scale).toEqual({
    domainMin: 0.1,
    domainMax: 0.8,
  });
  await expectUndo(studio, 'Set the vertical axis range to 0.1 to 0.8');
});

test('Percent tick interval takes the percentage the axis shows', async () => {
  const studio = await renderStudio({ project: refineProject('stacked-column') });
  await pressChoice(studio, 'Stack mode', 'Percent');
  await expect.element(preview(studio).getByText('100%', { exact: true })).toBeVisible();
  await typeNumber(studio, 'Tick interval', '25');
  await expect.element(studio.getByRole('textbox', { name: 'Tick interval' })).toHaveValue('25%');
  for (const label of ['0%', '25%', '50%', '75%', '100%'])
    await expect.element(preview(studio).getByText(label, { exact: true })).toBeVisible();
  expect((await readChartDocument(studio)).encoding.y?.axis).toMatchObject({ tickStep: 0.25 });
});
