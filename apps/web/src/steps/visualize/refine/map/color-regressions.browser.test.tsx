/**
 * Regressions for Refine's Color section beyond the board's screens: a new map's first draw, a
 * Value change that drops the scale, a measure with no values, the limits of steps and palettes,
 * what the Midpoint field offers, and refusals shown where the control is.
 */
import { expect, test } from 'vitest';
import { select } from '../../../../test/data-step';
import { legendColors, regionFills } from '../../../../test/map-fills';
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
const breakMarks = (studio: Studio) => histogram(studio).getByRole('img', { name: /^Break at / });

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
      'Map showing 51 regions with quantitative data. Color ramp from 2.90 to 4.60.',
    );
  await expect.element(legend(studio)).toHaveAccessibleName('Color scale from 2.90 to 4.60');
});

async function chooseValue(studio: Studio, field: string) {
  await select(studio, 'Value').click();
  await studio.getByRole('listbox').getByRole('option', { name: field, exact: true }).click();
  await expectUndo(studio, `Set the map measure to ${field}`);
}

const splitBy = (studio: Studio, label: string) =>
  studio
    .getByRole('radiogroup', { name: 'Split by', exact: true })
    .getByRole('radio', { name: label, exact: true });

test('A Value change keeps the scale: continuous stays continuous, equal ranges are cut again', async () => {
  const studio = await renderStudio({ project: await choroplethFrom(FIVE_STATES) });
  await chooseValue(studio, 'Households');
  await expectSummary(studio, 'Continuous');
  await expect.element(legend(studio)).toHaveAccessibleName('Color scale from 0.60 to 11');

  await pressChoice(studio, 'Scale', 'Steps');
  await pressChoice(studio, 'Split by', 'Equal ranges');
  await typeNumber(studio, 'Number of steps', '4');
  await expectUndo(studio, 'Color the map in 4 steps with equal ranges');
  await chooseValue(studio, 'Rate');
  await expectSummary(studio, '4 steps, equal ranges');
  await expect.element(splitBy(studio, 'Equal ranges')).toBeChecked();
  await expectFieldValue(steps(studio), '4');
  // Rate runs 2.9 to 4.6, so its four equal ranges break at 3.325, 3.75 and 4.175.
  await expect
    .element(mapImage(studio))
    .toHaveAccessibleName(
      'Map showing 51 regions with quantitative data. Color ranges: Less than 3.33; 3.33 inclusive to 3.75 exclusive; 3.75 inclusive to 4.17 exclusive; 4.17 or greater.',
    );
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
  await expectUndo(studio, 'Stop centering the map colors');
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
  await expectUndo(studio, 'Color the map in 5 steps with equal counts centered on 4');
  await expect.element(refusal).not.toBeInTheDocument();
});

test('The theme palette clears the scheme with the automatic palette label', async () => {
  const studio = await renderStudio({ project: await colorMapProject(RED_BLUE) });
  await choosePalette(studio, 'Theme');
  await expectUndo(studio, 'Use the automatic map palette');
  await expect.element(midpointField(studio)).not.toBeInTheDocument();
});

/** Ten states whose Rate has six ties at 1, so equal counts leave steps with no places. */
const TIED_STATES = [
  'State,Rate',
  ...['Texas', 'Ohio', 'Utah', 'Iowa', 'Maine', 'Idaho'].map((state) => `${state},1`),
  'Oregon,2',
  'Nevada,2',
  'Kansas,3',
  'Alaska,4',
].join('\n');

test('Equal counts with ties count the empty steps and say how many colors the map shows', async () => {
  const project = await choroplethFrom(TIED_STATES, {
    name: 'map.setColorScale',
    input: { mode: 'stepped', method: 'quantile', classes: 5 },
  });
  const studio = await renderStudio({ project });
  await expectSummary(studio, '5 steps, equal counts');
  await expectFieldValue(steps(studio), '5');
  await expect
    .element(
      histogram(studio).getByText(
        'Places per step: 0, 0, 6, 2, 2. 2 of the 5 steps hold no places, so the map shows 3 colors.',
        { exact: true },
      ),
    )
    .toBeVisible();
  // The two breaks at 1 are one mark on the axis, with one label, named as the legend writes them.
  const marks = histogram(studio).getByRole('img', { name: /^Break at / });
  expect(marks.elements().map((mark) => mark.getAttribute('aria-label'))).toEqual([
    'Break at 1',
    'Break at 1.40',
    'Break at 2.20',
  ]);
});

/** Five states from 2.9 to 5.4, which OpenChart's round breaks (3, 4 and 5) cut into 4 steps. */
const ROUNDS_TO_FOUR = [
  'State,Rate',
  'Texas,4.1',
  'Ohio,4.6',
  'Utah,2.9',
  'Iowa,3.3',
  'Maine,5.4',
].join('\n');

/**
 * `project` (the fifty states by default) as a file saved before equal ranges were cut exactly,
 * with `scale` as given.
 */
async function olderEqualRanges(
  scale: { type: 'quantize'; range?: string[] },
  project?: Awaited<ReturnType<typeof colorMapProject>>,
) {
  project ??= await colorMapProject();
  const map = project.spec;
  if (!('type' in map) || map.type !== 'map' || !map.encoding.color)
    throw new Error('Expected a map.');
  return {
    ...project,
    spec: { ...map, encoding: { ...map.encoding, color: { ...map.encoding.color, scale } } },
  };
}

const cutExactRanges = (studio: Studio) =>
  studio.getByRole('button', { name: 'Cut exact ranges', exact: true });

test('An older equal-range scale with its own four colors draws the four steps asked for, with no caption or fix', async () => {
  const studio = await renderStudio({
    project: await olderEqualRanges({
      type: 'quantize',
      range: ['#deebf7', '#9ecae1', '#4292c6', '#08519c'],
    }),
  });
  await expectSummary(studio, '4 steps, equal ranges');
  await expectFieldValue(steps(studio), '4');
  await expect.element(mapImage(studio)).toHaveAccessibleName(rangesOf(4));
  await expect.poll(() => breakMarks(studio).elements()).toHaveLength(3);
  await expect.element(histogram(studio).getByText(/^The map draws /)).not.toBeInTheDocument();
  await expect.element(cutExactRanges(studio)).not.toBeInTheDocument();
});

test('An older equal-range scale with no colors of its own keeps the steps asked for, and the caption says what it draws with a fix', async () => {
  const studio = await renderStudio({
    project: await olderEqualRanges({ type: 'quantize' }, await choroplethFrom(ROUNDS_TO_FOUR)),
  });
  await expectSummary(studio, '5 steps, equal ranges');
  await expectFieldValue(steps(studio), '5');
  const rounded = histogram(studio).getByText(
    "The map draws 4 steps where the scale asks for 5, because this older map's equal ranges are rounded.",
    { exact: true },
  );
  await expect.element(rounded).toBeVisible();
  await expect.element(cutExactRanges(studio)).toBeVisible();
  await expect.element(mapImage(studio)).toHaveAccessibleName(rangesOf(4));

  await cutExactRanges(studio).click();
  await expectUndo(studio, 'Color the map in 5 steps with equal ranges');
  await expectSummary(studio, '5 steps, equal ranges');
  await expectFieldValue(steps(studio), '5');
  await expect.element(mapImage(studio)).toHaveAccessibleName(rangesOf(5));
  await expect.element(rounded).not.toBeInTheDocument();
  await expect.element(cutExactRanges(studio)).not.toBeInTheDocument();
});

test('Typing 5 steps on equal counts split at a midpoint reads 5, the caption says the map draws 6, and Equal ranges clears the midpoint', async () => {
  const studio = await renderStudio({
    project: await colorMapProject(RED_BLUE, {
      name: 'map.setColorScale',
      input: { mode: 'stepped', method: 'quantile', classes: 4, midpoint: 4 },
    }),
  });
  await expect.element(midpointField(studio)).toBeVisible();
  await expectSummary(studio, '4 steps, equal counts');
  await expectFieldValue(steps(studio), '4');

  await typeNumber(studio, 'Number of steps', '5');

  await expectUndo(studio, 'Color the map in 5 steps with equal counts centered on 4');
  // OpenChart splits five equal counts at the midpoint into six; only the caption says so.
  await expectSummary(studio, '5 steps, equal counts');
  await expectFieldValue(steps(studio), '5');
  await expect
    .element(
      histogram(studio).getByText(
        'The map draws 6 steps where the scale asks for 5, because equal counts split at the midpoint.',
        { exact: true },
      ),
    )
    .toBeVisible();
  await expect.element(mapImage(studio)).toHaveAccessibleName(rangesOf(6));
  await pressChoice(studio, 'Split by', 'Equal ranges');
  await expectUndo(studio, 'Color the map in 5 steps with equal ranges');
  await expectSummary(studio, '5 steps, equal ranges');
  await expect.element(midpointField(studio)).not.toBeInTheDocument();
  await expect
    .element(histogram(studio).getByRole('img', { name: /^Midpoint at / }))
    .not.toBeInTheDocument();
});

/**
 * The map's region fills: at least three different colors among regions with different values,
 * the lowest value (Alabama, 1.8) in the legend's lightest color and the highest (Wyoming, 5.4) in
 * its darkest.
 */
async function expectColoredByLegend(studio: Studio) {
  await expect
    .poll(async () => {
      const fills = await regionFills(studio);
      const colors = await legendColors(studio);
      return {
        distinct: new Set(fills.values()).size >= 3,
        lowest: fills.get('Alabama') === colors[0],
        highest: fills.get('Wyoming') === colors.at(-1),
      };
    })
    .toEqual({ distinct: true, lowest: true, highest: true });
}

test.each([
  ['a new choropleth (continuous)', []],
  [
    'equal ranges',
    [{ name: 'map.setColorScale', input: { mode: 'stepped', method: 'equal', classes: 4 } }],
  ],
  [
    'equal counts',
    [{ name: 'map.setColorScale', input: { mode: 'stepped', method: 'quantile', classes: 5 } }],
  ],
  [
    'custom breaks',
    [
      {
        name: 'map.setColorScale',
        input: { mode: 'stepped', method: 'custom', breaks: [3, 4, 5] },
      },
    ],
  ],
] satisfies [
  string,
  Step[],
][])('The canvas colors %s the way its legend says', async (_name, steps) => {
  const studio = await renderStudio({ project: await colorMapProject(...steps) });
  await expectColoredByLegend(studio);
});

test('A refused break entry leaves every region in the color it had', async () => {
  const studio = await renderStudio({
    project: await colorMapProject({
      name: 'map.setColorScale',
      input: { mode: 'stepped', method: 'custom', breaks: [3, 4, 5] },
    }),
  });
  await expectColoredByLegend(studio);
  const before = await regionFills(studio);
  const fields = studio.getByRole('group', { name: 'Breaks at', exact: true }).getByRole('textbox');
  await fields.nth(2).fill('3.5');
  await studio.userEvent.keyboard('{Enter}');
  await expectSummary(studio, 'Not applied');
  expect(await regionFills(studio)).toEqual(before);
  await expectColoredByLegend(studio);
});
