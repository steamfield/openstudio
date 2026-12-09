/**
 * Regressions for Refine's Color section beyond the board's screens: a new map's first draw, a
 * Value change that drops the scale, a measure with no values, the limits of steps and palettes,
 * what the Midpoint field offers, and refusals shown where the control is.
 */
import { expect, test } from 'vitest';
import { select } from '../../../../test/data-step';
import { expectUndo, pressChoice, typeNumber } from '../../../../test/refine-controls';
import { renderStudio } from '../../../../test/studio';
import { preview, type Studio, sectionHead } from '../../../../test/visualize-step';
import { choroplethFrom, colorMapProject, type Step } from './fixtures/color-map-project';

const FIVE_STATES = [
  'State,Rate,Households',
  'Texas,4.1,11',
  'Ohio,4.6,5',
  'Utah,2.9,1',
  'Iowa,3.3,1.3',
  'Maine,3.8,0.6',
].join('\n');

const RED_BLUE = { name: 'map.setPalette', input: { scheme: 'redBlue' } } satisfies Step;

const colorHead = (studio: Studio) => sectionHead(studio, /^Color/);
const mapImage = (studio: Studio) => preview(studio).getByRole('img', { name: /^Map showing / });
const legend = (studio: Studio) => preview(studio).getByRole('img', { name: /^Color scale from / });
const scale = (studio: Studio) => studio.getByRole('radiogroup', { name: 'Scale', exact: true });
const steps = (studio: Studio) =>
  studio.getByRole('textbox', { name: 'Number of steps', exact: true });
const midpointField = (studio: Studio) =>
  studio.getByRole('textbox', { name: 'Midpoint', exact: true });
const histogram = (studio: Studio) => studio.getByRole('group', { name: 'Values', exact: true });

async function expectSummary(studio: Studio, summary: string) {
  await expect.poll(() => colorHead(studio).element().textContent).toBe(`Color${summary}`);
}

async function expectFieldValue(field: ReturnType<typeof steps>, value: string) {
  await expect.element(field).toBeVisible();
  await expect.poll(() => (field.element() as HTMLInputElement).value).toBe(value);
}

/** The map's accessible name when it is drawn in `count` classes, whatever their break values. */
const rangesOf = (count: number) =>
  new RegExp(
    `^Map showing \\d+ regions with quantitative data\\. Color ranges: ([^;]+; ){${count - 1}}[^;]+\\.$`,
  );

async function choosePalette(studio: Studio, name: string) {
  await select(studio, 'Palette').click();
  const listbox = studio.getByRole('listbox');
  await listbox.getByRole('option', { name, exact: true }).click();
  await expect.element(listbox).not.toBeInTheDocument();
}

test('A new choropleth draws a ramp and the section reads Continuous before any scale press', async () => {
  const studio = await renderStudio({ project: await choroplethFrom(FIVE_STATES) });
  await expectSummary(studio, 'Continuous');
  await expect
    .element(scale(studio).getByRole('radio', { name: 'Continuous', exact: true }))
    .toBeChecked();
  await expect
    .element(mapImage(studio))
    .toHaveAccessibleName(
      'Map showing 56 regions with quantitative data. Color ramp from 2.90 to 4.60.',
    );
  await expect.element(legend(studio)).toHaveAccessibleName('Color scale from 2.90 to 4.60');
});

test('A Value change that leaves no scale reads as the five equal steps the map draws', async () => {
  const studio = await renderStudio({ project: await choroplethFrom(FIVE_STATES) });
  await select(studio, 'Value').click();
  await studio
    .getByRole('listbox')
    .getByRole('option', { name: 'Households', exact: true })
    .click();
  await expectUndo(studio, 'Set the map measure to Households');
  await expectSummary(studio, '5 steps, equal ranges');
  await expect
    .element(scale(studio).getByRole('radio', { name: 'Steps', exact: true }))
    .toBeChecked();
  await expect
    .element(
      studio
        .getByRole('radiogroup', { name: 'Split by', exact: true })
        .getByRole('radio', { name: 'Equal ranges', exact: true }),
    )
    .toBeChecked();
  await expectFieldValue(steps(studio), '5');
  await expect.element(mapImage(studio)).toHaveAccessibleName(/Color ranges: /);
});

test('A Value with no numbers in any row says so, sends the author to Data and offers no scale', async () => {
  const project = await choroplethFrom('State,Rate,Note\nTexas,,a\nOhio,,b\nUtah,,c');
  const studio = await renderStudio({ project });
  await expectSummary(studio, 'No values');
  await expect
    .element(
      histogram(studio).getByText(
        'No place has a Rate value, so the map has nothing to color. Fill in Rate on the Data step, or choose another Value.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect.element(scale(studio)).not.toBeInTheDocument();
  await expect.element(histogram(studio).getByRole('img')).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Go to Data', exact: true }).click();
  await expect
    .element(
      studio
        .getByRole('navigation', { name: 'Steps', exact: true })
        .getByRole('link', { name: 'Data', exact: true }),
    )
    .toHaveAttribute('aria-current', 'step');
});

test('Nine equal-count steps on a seven-color palette draw nine ranges', async () => {
  const studio = await renderStudio({
    project: await colorMapProject(RED_BLUE, {
      name: 'map.setColorScale',
      input: { mode: 'stepped', method: 'quantile', classes: 5 },
    }),
  });
  await typeNumber(studio, 'Number of steps', '9');
  await expectUndo(studio, 'Color the map in 9 steps with equal counts');
  await expectSummary(studio, '9 steps, equal counts');
  await expect.element(mapImage(studio)).toHaveAccessibleName(rangesOf(9));
  await expect.element(histogram(studio).getByRole('img', { name: /^Break at / })).toHaveLength(8);
});

test('Custom from two steps starts at three, the fewest custom steps the scale takes', async () => {
  const studio = await renderStudio({
    project: await colorMapProject({
      name: 'map.setColorScale',
      input: { mode: 'stepped', method: 'equal', classes: 2 },
    }),
  });
  await pressChoice(studio, 'Split by', 'Custom');
  await expectUndo(studio, 'Color the map in 3 custom steps');
  await expect
    .element(studio.getByRole('group', { name: 'Breaks at', exact: true }).getByRole('textbox'))
    .toHaveLength(2);
  await typeNumber(studio, 'Number of steps', '2');
  await expectFieldValue(steps(studio), '3');
  await expectSummary(studio, '3 custom steps');
});

test('A diverging palette offers the midpoint for Continuous and equal steps, never for Custom', async () => {
  const studio = await renderStudio({ project: await colorMapProject(RED_BLUE) });
  await expect.element(midpointField(studio)).toBeVisible();
  await pressChoice(studio, 'Scale', 'Steps');
  await expect.element(midpointField(studio)).toBeVisible();
  await pressChoice(studio, 'Split by', 'Custom');
  await expectUndo(studio, 'Color the map in 5 custom steps');
  await expect.element(midpointField(studio)).not.toBeInTheDocument();
});

test('Clearing the midpoint takes it off the scale', async () => {
  const studio = await renderStudio({
    project: await colorMapProject(RED_BLUE, {
      name: 'map.setColorScale',
      input: { mode: 'continuous', midpoint: 4 },
    }),
  });
  await expectSummary(studio, 'Diverging at 4');
  await midpointField(studio).fill('');
  await studio.userEvent.keyboard('{Enter}');
  await expectUndo(studio, 'Color the map on a continuous scale');
  await expectSummary(studio, 'Continuous');
  await expect
    .element(histogram(studio).getByRole('img', { name: /^Midpoint at / }))
    .not.toBeInTheDocument();
});

test('A palette refused for its midpoint shows core’s sentence until the next edit', async () => {
  const studio = await renderStudio({
    project: await colorMapProject(RED_BLUE, {
      name: 'map.setColorScale',
      input: { mode: 'continuous', midpoint: 4 },
    }),
  });
  const refusal = studio
    .getByRole('alert')
    .getByText(
      "The green palette has no midpoint, and this map's is 4. Clear the midpoint first.",
      { exact: true },
    );
  await choosePalette(studio, 'Greens');
  await expect.element(refusal).toBeVisible();
  await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  await pressChoice(studio, 'Scale', 'Steps');
  await expectUndo(studio, 'Color the map in 5 steps with equal counts');
  await expect.element(refusal).not.toBeInTheDocument();
});

test('The theme palette clears the scheme with the automatic palette label', async () => {
  const studio = await renderStudio({ project: await colorMapProject(RED_BLUE) });
  await choosePalette(studio, 'Theme');
  await expectUndo(studio, 'Use the automatic map palette');
  await expect.element(midpointField(studio)).not.toBeInTheDocument();
});
