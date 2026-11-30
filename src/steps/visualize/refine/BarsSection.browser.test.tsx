/** Bar spacing gestures and stack choices write named, bounded edits. */
import { expect, test } from 'vitest';
import { goToTab } from '../../../test/data-step';
import { refineProject } from '../../../test/fixtures/refine-projects';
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
test('Dragging the spacing slider is one undo step', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'A clear comparison');
  const before = await readChartDocument(studio);
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await expect.element(undo).toBeDisabled();
  const thumb = studio.getByRole('slider', { name: 'Bar spacing', exact: true });
  const track = studio.getByRole('group', { name: 'Bar spacing', exact: true });
  const bounds = (await track.findElement()).getBoundingClientRect();
  const visibleThumb = (await thumb.findElement()).parentElement?.parentElement;
  if (!visibleThumb) throw new Error('Expected the visible slider thumb.');
  await studio.userEvent.dragAndDrop(visibleThumb, track, {
    targetPosition: { x: bounds.width - 1, y: bounds.height / 2 },
  });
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
test('Stack mode on a stacked bar', async () => {
  const studio = await renderStudio();
  await goToTab(studio, 'Chart type');
  await studio
    .getByRole('grid', { name: 'Bars', exact: true })
    .getByRole('row', { name: 'Stacked bar', exact: true })
    .click();
  await goToTab(studio, 'Refine');
  const group = studio.getByRole('radiogroup', { name: 'Stack mode', exact: true });
  await expect.element(group.getByRole('radio', { name: 'Stacked', exact: true })).toBeChecked();
  await pressChoice(studio, 'Stack mode', 'Grouped');
  expect((await readChartDocument(studio)).encoding.x?.stack).toBeNull();
  await expectUndo(studio, 'Group the bars');
  await pressChoice(studio, 'Stack mode', 'Percent');
  expect((await readChartDocument(studio)).encoding.x).toMatchObject({
    stack: 'normalize',
    axis: { format: '.0%' },
  });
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
