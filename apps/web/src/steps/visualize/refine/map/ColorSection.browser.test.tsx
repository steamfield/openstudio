/**
 * Refine's Color section for a choropleth, one test per screen of the `MapColor` board and per
 * rule behind it. Every case starts from a states table pasted as text and chosen as a choropleth
 * (see `fixtures/color-map-project.ts`): 50 rates from 1.8 to 5.4 whose median is 3.6, with 30
 * below 4 and 20 at or above it, 17 under 3 and 6 at 5 or more.
 *
 * Contract the tests pin where the board leaves the markup open: the histogram is a group named
 * "Values" holding its summary text, one image named "Break at <value>" for each break and one
 * named "Midpoint at <value>"; the custom breaks are the text fields of the group "Breaks at".
 * The canvas legend is read through OpenChart's own accessible names for the map and its scale.
 */
import { expect, test } from 'vitest';
import { select } from '../../../../test/data-step';
import { expectUndo, pressChoice, typeNumber } from '../../../../test/refine-controls';
import { renderStudio } from '../../../../test/studio';
import { preview, type Studio, sectionHead } from '../../../../test/visualize-step';
import { choroplethFrom, colorMapProject, type Step } from './fixtures/color-map-project';
import { rangesOf } from './map-selects.test-support';

const equalSteps = (classes: number) =>
  ({
    name: 'map.setColorScale',
    input: { mode: 'stepped', method: 'equal', classes },
  }) satisfies Step;
const CUSTOM_3_4_5 = {
  name: 'map.setColorScale',
  input: { mode: 'stepped', method: 'custom', breaks: [3, 4, 5] },
} satisfies Step;
const RED_BLUE = { name: 'map.setPalette', input: { scheme: 'redBlue' } } satisfies Step;
const centeredAt = (midpoint: number) =>
  ({ name: 'map.setColorScale', input: { mode: 'continuous', midpoint } }) satisfies Step;
const measure = (field: string) => ({ name: 'map.setMeasure', input: { field } }) satisfies Step;

const ORDER_SENTENCE = 'The break 3.5 comes after 4. Put the breaks in ascending order.';

/** The editor opened on Refine over the states choropleth after `steps`, with Color in view. */
async function openColor(...steps: Step[]) {
  const studio = await renderStudio({ project: await colorMapProject(...steps) });
  await expect.element(colorHead(studio)).toBeVisible();
  return studio;
}

const colorHead = (studio: Studio) => sectionHead(studio, /^Color/);
const histogram = (studio: Studio) => studio.getByRole('group', { name: 'Values', exact: true });
const breakMarkers = (studio: Studio) => histogram(studio).getByRole('img', { name: /^Break at / });
const breakFields = (studio: Studio) =>
  studio.getByRole('group', { name: 'Breaks at', exact: true }).getByRole('textbox');
const undoButton = (studio: Studio) => studio.getByRole('button', { name: 'Undo', exact: true });
const mapImage = (studio: Studio) => preview(studio).getByRole('img', { name: /^Map showing / });
const legend = (studio: Studio) => preview(studio).getByRole('img', { name: /^Color scale from / });

/** The map's accessible name when it is drawn in `count` classes, whatever their break values. */

/** Waits until the text of `locator` matches `pattern`; `toHaveTextContent` takes only a string. */
async function expectText(locator: ReturnType<typeof histogram>, pattern: RegExp) {
  await expect.poll(() => locator.element().textContent ?? '').toMatch(pattern);
}

async function expectSummary(studio: Studio, summary: RegExp) {
  await expectText(colorHead(studio), summary);
}

/** The value in `field` as text, once it has settled on `expected`. */
async function expectFieldValue(field: ReturnType<typeof breakFields>, expected: RegExp) {
  await expect.poll(() => (field.element() as HTMLInputElement).value).toMatch(expected);
}

/** Picks a palette by the name its option shows, which is the label or the scheme's own name. */
async function choosePalette(studio: Studio, ...names: string[]) {
  await select(studio, 'Palette').click();
  const listbox = studio.getByRole('listbox');
  await listbox.getByRole('option', { name: new RegExp(`^(${names.join('|')})$`) }).click();
  await expect.element(listbox).not.toBeInTheDocument();
}

test('A map with no scale set reads Continuous, draws a ramp and offers only the controls that apply to it', async () => {
  const studio = await openColor();
  await expectSummary(studio, /^Color\s*Continuous$/);
  await expect
    .element(
      studio
        .getByRole('radiogroup', { name: 'Scale', exact: true })
        .getByRole('radio', { name: 'Continuous', exact: true }),
    )
    .toBeChecked();
  await expect.element(select(studio, 'Value')).toHaveTextContent('Rate');
  await expect.element(select(studio, 'Palette')).toBeVisible();
  await expectText(histogram(studio), /50 places, 1\.8\d* to 5\.4\d*/);
  await expect
    .element(mapImage(studio))
    .toHaveAccessibleName(
      'Map showing 51 regions. 50 have quantitative data. Color ramp from 1.80 to 5.40.',
    );
  await expect.element(legend(studio)).toHaveAccessibleName('Color scale from 1.80 to 5.40');
  for (const absent of [
    studio.getByRole('radiogroup', { name: 'Split by', exact: true }),
    studio.getByRole('textbox', { name: 'Number of steps', exact: true }),
    studio.getByRole('textbox', { name: 'Midpoint', exact: true }),
    breakFields(studio),
    breakMarkers(studio),
  ])
    await expect.element(absent).not.toBeInTheDocument();
});

test('Value lists the measures, not the place column, and a text Value hides the scale until Undo', async () => {
  const studio = await openColor();
  await expect.element(histogram(studio)).toBeVisible();
  await select(studio, 'Value').click();
  const listbox = studio.getByRole('listbox');
  for (const name of ['Rate', 'Zone', 'Share'])
    await expect.element(listbox.getByRole('option', { name, exact: true })).toBeVisible();
  await expect
    .element(listbox.getByRole('option', { name: 'State', exact: true }))
    .not.toBeInTheDocument();
  await listbox.getByRole('option', { name: 'Zone', exact: true }).click();

  await expectUndo(studio, 'Set the map measure to Zone');
  await expectSummary(studio, /^Color\s*Categories$/);
  await expect
    .element(
      studio.getByText(
        'Zone is text, so each of its 4 values gets its own color. Choose a number column for a scale.',
      ),
    )
    .toBeVisible();
  for (const gone of [
    studio.getByRole('radiogroup', { name: 'Scale', exact: true }),
    histogram(studio),
  ])
    await expect.element(gone).not.toBeInTheDocument();
  await expect.element(select(studio, 'Palette')).toBeVisible();
  await expect
    .element(mapImage(studio))
    .toHaveAccessibleName('Map showing 51 regions. 50 have categorical data.');

  await undoButton(studio).click();
  await expect.element(select(studio, 'Value')).toHaveTextContent('Rate');
  await expect
    .element(studio.getByRole('radiogroup', { name: 'Scale', exact: true }))
    .toBeVisible();
  await expect.element(histogram(studio)).toBeVisible();
});

test('A Value read as text names the cell that keeps it text and sends the author to Data', async () => {
  const studio = await openColor(measure('Share'));
  await expect
    .element(
      studio.getByText(
        'Share is read as text, with cells like “--”. Read it as a number to color by it.',
      ),
    )
    .toBeVisible();
  await expect
    .element(studio.getByRole('radiogroup', { name: 'Scale', exact: true }))
    .not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Open Share in Data', exact: true }).click();
  await expect
    .element(
      studio
        .getByRole('navigation', { name: 'Steps', exact: true })
        .getByRole('link', { name: 'Data', exact: true }),
    )
    .toHaveAttribute('aria-current', 'step');
});

test('Steps starts at five steps and Undo returns the control to Continuous', async () => {
  const studio = await openColor();
  await pressChoice(studio, 'Scale', 'Steps');
  await expectUndo(studio, 'Color the map in 5 steps with equal counts');
  await expectSummary(studio, /^Color\s*5 steps, equal counts$/);
  await expectFieldValue(
    studio.getByRole('textbox', { name: 'Number of steps', exact: true }),
    /^5$/,
  );
  await expect
    .element(studio.getByRole('radiogroup', { name: 'Split by', exact: true }))
    .toBeVisible();
  await expect.element(mapImage(studio)).toHaveAccessibleName(rangesOf(5));

  await undoButton(studio).click();
  await expect
    .element(
      studio
        .getByRole('radiogroup', { name: 'Scale', exact: true })
        .getByRole('radio', { name: 'Continuous', exact: true }),
    )
    .toBeChecked();
  await expect
    .element(studio.getByRole('radiogroup', { name: 'Split by', exact: true }))
    .not.toBeInTheDocument();
  await expectSummary(studio, /^Color\s*Continuous$/);
});

test('Equal counts cuts the values into five steps of ten places with a marker at each break', async () => {
  const studio = await openColor(equalSteps(5));
  // Every stepped scale marks its breaks: five equal ranges over 1.8 to 5.4 break at 2.52 to 4.68.
  await expect.element(breakMarkers(studio)).toHaveLength(4);
  await expect.element(histogram(studio).getByRole('img', { name: 'Break at 2.52' })).toBeVisible();
  await pressChoice(studio, 'Split by', 'Equal counts');
  await expectUndo(studio, 'Color the map in 5 steps with equal counts');
  await expectSummary(studio, /^Color\s*5 steps, equal counts$/);
  await expect.element(breakMarkers(studio)).toHaveLength(4);
  await expectText(histogram(studio), /Places per step: 10, 10, 10, 10, 10/);
  await expect.element(mapImage(studio)).toHaveAccessibleName(rangesOf(5));
});

test('Number of steps sets four equal ranges, and values outside 2 to 9 stop at the ends', async () => {
  const studio = await openColor(equalSteps(5));
  const steps = studio.getByRole('textbox', { name: 'Number of steps', exact: true });
  await typeNumber(studio, 'Number of steps', '4');
  await expectUndo(studio, 'Color the map in 4 steps with equal ranges');
  await expectSummary(studio, /^Color\s*4 steps, equal ranges$/);
  await expect.element(mapImage(studio)).toHaveAccessibleName(rangesOf(4));

  await typeNumber(studio, 'Number of steps', '12');
  await expectUndo(studio, 'Color the map in 9 steps with equal ranges');
  await expectFieldValue(steps, /^9$/);
  await expect.element(mapImage(studio)).toHaveAccessibleName(rangesOf(9));

  await typeNumber(studio, 'Number of steps', '1');
  await expectUndo(studio, 'Color the map in 2 steps with equal ranges');
  await expectFieldValue(steps, /^2$/);
  await expect.element(mapImage(studio)).toHaveAccessibleName(rangesOf(2));
});

test('Custom keeps the step count and gives each break its own ascending field', async () => {
  const studio = await openColor(equalSteps(4));
  await pressChoice(studio, 'Split by', 'Custom');
  await expectUndo(studio, 'Color the map in 4 custom steps');
  await expectSummary(studio, /^Color\s*4 custom steps$/);
  await expect.element(breakFields(studio)).toHaveLength(3);
  await expect.element(breakMarkers(studio)).toHaveLength(3);
  const typed = breakFields(studio)
    .elements()
    .map((field) => Number.parseFloat((field as HTMLInputElement).value));
  expect(
    typed.every((value, index) => index === 0 || value > (typed[index - 1] ?? Number.NaN)),
  ).toBe(true);
  await expect.element(mapImage(studio)).toHaveAccessibleName(rangesOf(4));
});

test('Custom breaks at 3, 4 and 5 are marked on the histogram with the places on each side', async () => {
  const studio = await openColor(CUSTOM_3_4_5);
  await expectSummary(studio, /^Color\s*4 custom steps$/);
  for (const value of ['3', '4', '5'])
    await expect
      .element(
        histogram(studio).getByRole('img', { name: new RegExp(`^Break at ${value}(\\.0+)?$`) }),
      )
      .toBeVisible();
  await expect.element(breakMarkers(studio)).toHaveLength(3);
  await expectText(histogram(studio), /Under 3(\.0)?: 17 places\. 5(\.0)? and up: 6 places\./);
  for (const [index, expected] of [/^3(\.0)?$/, /^4(\.0)?$/, /^5(\.0)?$/].entries())
    await expectFieldValue(breakFields(studio).nth(index), expected);
  await expect
    .element(mapImage(studio))
    .toHaveAccessibleName(
      'Map showing 51 regions. 50 have quantitative data. Color ranges: Less than 3; 3 inclusive to 4 exclusive; 4 inclusive to 5 exclusive; 5 or greater.',
    );
});

test.each([
  ['Enter', '{Enter}'],
  ['leaving the field', '{Tab}'],
])('A custom break is committed on %s and never while it is typed', async (_when, commit) => {
  const studio = await openColor(CUSTOM_3_4_5);
  const third = breakFields(studio).nth(2);
  await third.fill('4');
  await studio.userEvent.keyboard('.5');
  await expectFieldValue(third, /^4\.5$/);
  await expect.element(undoButton(studio)).toBeDisabled();
  await expect.element(breakMarkers(studio)).toHaveLength(3);
  await expect
    .element(mapImage(studio))
    .toHaveAccessibleName(
      /Less than 3; 3 inclusive to 4 exclusive; 4 inclusive to 5 exclusive; 5 or greater\.$/,
    );

  await studio.userEvent.keyboard(commit);
  await expectUndo(studio, 'Set the map breaks to 3, 4 and 4.5');
  await expect
    .element(mapImage(studio))
    .toHaveAccessibleName(/4 inclusive to 4\.5\d* exclusive; 4\.5\d* or greater\.$/);
});

test('Breaks out of order show the core sentence under the fields and commit nothing', async () => {
  const studio = await openColor(CUSTOM_3_4_5);
  await expect.element(studio.getByText(ORDER_SENTENCE)).not.toBeInTheDocument();
  await breakFields(studio).nth(2).fill('3.5');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(studio.getByText(ORDER_SENTENCE)).toBeVisible();
  await expect
    .element(studio.getByText(/The map keeps 3(\.0)?, 4(\.0)? and 5(\.0)? until then\./))
    .toBeVisible();
  await expectSummary(studio, /^Color\s*Not applied$/);
  await expect.element(undoButton(studio)).toBeDisabled();
  await expect
    .element(mapImage(studio))
    .toHaveAccessibleName(
      'Map showing 51 regions. 50 have quantitative data. Color ranges: Less than 3; 3 inclusive to 4 exclusive; 4 inclusive to 5 exclusive; 5 or greater.',
    );

  await breakFields(studio).nth(2).fill('4.5');
  await studio.userEvent.keyboard('{Enter}');
  await expectUndo(studio, 'Set the map breaks to 3, 4 and 4.5');
  await expect.element(studio.getByText(ORDER_SENTENCE)).not.toBeInTheDocument();
  await expectSummary(studio, /^Color\s*4 custom steps$/);
});

test('A custom break typed as text commits nothing and the field returns to its number', async () => {
  const studio = await openColor(CUSTOM_3_4_5);
  const third = breakFields(studio).nth(2);
  await third.fill('abc');
  await studio.userEvent.keyboard('{Enter}');
  await expectFieldValue(third, /^5(\.0)?$/);
  await expect.element(undoButton(studio)).toBeDisabled();
  await expectSummary(studio, /^Color\s*4 custom steps$/);
});

test('Changing the palette keeps the step count the author chose', async () => {
  const studio = await openColor(equalSteps(7));
  await choosePalette(studio, 'Greens', 'green');
  await expectUndo(studio, 'Set the map palette to Greens');
  await expectFieldValue(
    studio.getByRole('textbox', { name: 'Number of steps', exact: true }),
    /^7$/,
  );
  await expectSummary(studio, /^Color\s*7 steps, equal ranges$/);
  await expect.element(mapImage(studio)).toHaveAccessibleName(rangesOf(7));
});

test('Steps keeps the step count after Continuous', async () => {
  const studio = await openColor(equalSteps(7));
  await pressChoice(studio, 'Scale', 'Continuous');
  await expectUndo(studio, 'Color the map on a continuous scale');
  await expectSummary(studio, /^Color\s*Continuous$/);
  await pressChoice(studio, 'Scale', 'Steps');
  await expectFieldValue(
    studio.getByRole('textbox', { name: 'Number of steps', exact: true }),
    /^7$/,
  );
  await expect.element(mapImage(studio)).toHaveAccessibleName(rangesOf(7));
});

test('Value names discarded custom breaks and Undo brings the breaks back', async () => {
  const studio = await openColor(CUSTOM_3_4_5);
  await select(studio, 'Value').click();
  await studio.getByRole('listbox').getByRole('option', { name: 'Share', exact: true }).click();
  await expectUndo(studio, 'Set the map measure to Share');
  await expect
    .element(
      studio
        .getByRole('region', { name: 'Notification', exact: true })
        .getByText('Removes the custom breaks 3, 4 and 5.'),
    )
    .toBeVisible();
  await undoButton(studio).click();
  await expect.element(select(studio, 'Value')).toHaveTextContent('Rate');
  await expect
    .poll(() =>
      breakMarkers(studio)
        .elements()
        .map((marker) => marker.getAttribute('aria-label')),
    )
    .toEqual(['Break at 3', 'Break at 4', 'Break at 5']);
});

test('Steps restores custom breaks after Continuous', async () => {
  const studio = await openColor(CUSTOM_3_4_5);
  await pressChoice(studio, 'Scale', 'Continuous');
  await expectUndo(studio, 'Color the map on a continuous scale');
  await pressChoice(studio, 'Scale', 'Steps');
  await expectUndo(studio, 'Color the map in 4 custom steps');
  await expectSummary(studio, /^Color\s*4 custom steps$/);
  await expect
    .poll(() =>
      breakMarkers(studio)
        .elements()
        .map((marker) => marker.getAttribute('aria-label')),
    )
    .toEqual(['Break at 3', 'Break at 4', 'Break at 5']);
});

test('The canvas legend is a ramp for Continuous and one range per step for Steps', async () => {
  const studio = await openColor(equalSteps(4));
  await expect.element(mapImage(studio)).toHaveAccessibleName(rangesOf(4));
  // Four equal ranges over 1.8 to 5.4 break at 2.7, 3.6 and 4.5; the legend runs first to last break.
  await expect.element(legend(studio)).toHaveAccessibleName('Color scale from 2.70 to 4.50');

  await pressChoice(studio, 'Scale', 'Continuous');
  await expect
    .element(mapImage(studio))
    .toHaveAccessibleName(
      'Map showing 51 regions. 50 have quantitative data. Color ramp from 1.80 to 5.40.',
    );
  await expect.element(legend(studio)).toHaveAccessibleName('Color scale from 1.80 to 5.40');

  await pressChoice(studio, 'Scale', 'Steps');
  await expect.element(mapImage(studio)).toHaveAccessibleName(rangesOf(4));
});

test('The Midpoint field appears with a diverging palette and centers the scale on its value', async () => {
  const studio = await openColor();
  const midpoint = studio.getByRole('textbox', { name: 'Midpoint', exact: true });
  await expect.element(midpoint).not.toBeInTheDocument();
  await choosePalette(studio, 'Red to blue', 'redBlue');
  await expectUndo(studio, 'Set the map palette to Red to blue');
  await expect.element(midpoint).toBeVisible();

  await typeNumber(studio, 'Midpoint', '4');
  await expectUndo(studio, 'Center the map colors on 4');
  await expectSummary(studio, /^Color\s*Diverging at 4(\.0)?$/);
  await expect
    .element(histogram(studio).getByRole('img', { name: /^Midpoint at 4(\.0+)?$/ }))
    .toBeVisible();
  await expectText(histogram(studio), /30 places below 4(\.0)?, 20 at or above/);
  await expect
    .element(mapImage(studio))
    .toHaveAccessibleName(
      'Map showing 51 regions. 50 have quantitative data. Color ramp from 1.80 to 5.40, centered on 4.',
    );
});

test('A midpoint above every value says so and Use the median moves it into the data', async () => {
  const studio = await openColor(RED_BLUE, centeredAt(8));
  const sentence =
    'The midpoint 8 is above every Rate value (1.8 to 5.4). Use the median, or a midpoint in that range.';
  await expect.element(studio.getByText(sentence)).toBeVisible();
  await studio.getByRole('button', { name: /^Use the median(, 3\.6)?$/ }).click();
  await expectUndo(studio, 'Center the map colors on 3.6');
  await expect.element(studio.getByText(sentence)).not.toBeInTheDocument();
  await expectFieldValue(studio.getByRole('textbox', { name: 'Midpoint', exact: true }), /^3\.6/);
  await expectSummary(studio, /^Color\s*Diverging at 3\.6/);
});

test('The histogram counts the rows the map draws, not the rows before a filter', async () => {
  const studio = await openColor({
    name: 'data.setFilter',
    input: { column: 'Zone', value: 'Zone A' },
  });
  await expectText(histogram(studio), /13 places, 1\.8\d* to 5\.33/);
  await expect.element(histogram(studio)).not.toHaveTextContent('50 places');
});

test('A measure with one distinct value still draws its histogram and keeps the section usable', async () => {
  const project = await choroplethFrom('State,Rate\nTexas,4\nOhio,4\nUtah,4');
  const studio = await renderStudio({ project });
  await expectText(histogram(studio), /3 places/);
  await expectSummary(studio, /^Color\s*Continuous$/);
  await expect
    .element(studio.getByRole('radiogroup', { name: 'Scale', exact: true }))
    .toBeVisible();
});
