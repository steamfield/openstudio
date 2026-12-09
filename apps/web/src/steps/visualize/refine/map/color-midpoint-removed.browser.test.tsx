/**
 * Split by onto a method with no midpoint removes the midpoint the author set, and says so once
 * beside the control until the next edit. The undo label names the scale, as every scale label
 * does, and Undo brings the midpoint back.
 */
import { expect, test } from 'vitest';
import { expectUndo, pressChoice, typeNumber } from '../../../../test/refine-controls';
import { renderStudio } from '../../../../test/studio';
import type { Studio } from '../../../../test/visualize-step';
import { colorMapProject, type Step } from './fixtures/color-map-project';

const RED_BLUE: Step = { name: 'map.setPalette', input: { scheme: 'redBlue' } };
const CENTERED_COUNTS: Step = {
  name: 'map.setColorScale',
  input: { mode: 'stepped', method: 'quantile', classes: 5, midpoint: 4 },
};

const splitBy = (studio: Studio) =>
  studio.getByRole('radiogroup', { name: 'Split by', exact: true });
const midpointField = (studio: Studio) =>
  studio.getByRole('textbox', { name: 'Midpoint', exact: true });
const removedLine = (studio: Studio) => studio.getByText(/has no midpoint, so the midpoint/);

test.each([
  ['Equal ranges', 'Color the map in 5 steps with equal ranges'],
  ['Custom', 'Color the map in 5 custom steps'],
])('Split by %s says the midpoint of 4 was removed until the next edit', async (method, label) => {
  const studio = await renderStudio({ project: await colorMapProject(RED_BLUE, CENTERED_COUNTS) });
  await expect.element(midpointField(studio)).toHaveValue('4');

  await pressChoice(studio, 'Split by', method);
  await expectUndo(studio, label);
  await expect
    .element(removedLine(studio))
    .toHaveTextContent(
      `${method} has no midpoint, so the midpoint of 4 was removed. Undo brings it back.`,
    );
  await expect.element(midpointField(studio)).not.toBeInTheDocument();

  await typeNumber(studio, 'Number of steps', '4');
  await expect.element(removedLine(studio)).not.toBeInTheDocument();
  await expect.element(splitBy(studio)).toBeVisible();
});

test('Undo after the midpoint was removed brings the midpoint back and the line goes', async () => {
  const studio = await renderStudio({ project: await colorMapProject(RED_BLUE, CENTERED_COUNTS) });
  await pressChoice(studio, 'Split by', 'Equal ranges');
  await expect.element(removedLine(studio)).toBeVisible();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.element(midpointField(studio)).toHaveValue('4');
  await expect.element(removedLine(studio)).not.toBeInTheDocument();
});

test('Split by with no midpoint set says nothing about one', async () => {
  const studio = await renderStudio({
    project: await colorMapProject(RED_BLUE, {
      name: 'map.setColorScale',
      input: { mode: 'stepped', method: 'quantile', classes: 5 },
    }),
  });
  await pressChoice(studio, 'Split by', 'Equal ranges');
  await expectUndo(studio, 'Color the map in 5 steps with equal ranges');
  await expect.element(removedLine(studio)).not.toBeInTheDocument();
});
