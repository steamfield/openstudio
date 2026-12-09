/**
 * Refine's Color section for custom breaks and the histogram's axis: break fields that stay
 * readable at many steps, breaks kept when the step count changes, a step count typed past what
 * the map draws, and axis labels written as the legend writes them, never touching. The map is the
 * 50-state rate map of `fixtures/color-map-project.ts` (1.8 to 5.4) unless a case needs large
 * values.
 */
import { expect, test } from 'vitest';
import { expectUndo, pressChoice, typeNumber } from '../../../../test/refine-controls';
import { renderStudio } from '../../../../test/studio';
import { type Studio, sectionHead } from '../../../../test/visualize-step';
import { choroplethFrom, colorMapProject, type Step } from './fixtures/color-map-project';

const histogram = (studio: Studio) => studio.getByRole('group', { name: 'Values', exact: true });
const breakFields = (studio: Studio) =>
  studio.getByRole('group', { name: 'Breaks at', exact: true }).getByRole('textbox');

/** The break fields' values, lowest first. */
const breakValues = (studio: Studio) => () =>
  breakFields(studio)
    .elements()
    .map((field) => (field as HTMLInputElement).value);

const customBreaks = (breaks: number[]): Step => ({
  name: 'map.setColorScale',
  input: { mode: 'stepped', method: 'custom', breaks },
});

const RED_BLUE: Step = { name: 'map.setPalette', input: { scheme: 'redBlue' } };

/** Ten states' populations, 580 thousand to 39 million, as the review's Population map had. */
const POPULATION = [
  'State,Population',
  'California,39029342',
  'Texas,30029572',
  'Florida,22244823',
  'New York,19677151',
  'Ohio,11756058',
  'Georgia,10912876',
  'Oregon,4240137',
  'Utah,3380800',
  'Vermont,647064',
  'Wyoming,581381',
].join('\n');

test('Custom breaks at 7 steps start from the drawn equal counts to three digits, and every field shows its whole value', async () => {
  const studio = await renderStudio({
    project: await colorMapProject({
      name: 'map.setColorScale',
      input: { mode: 'stepped', method: 'quantile', classes: 7 },
    }),
  });

  await pressChoice(studio, 'Split by', 'Custom');

  await expectUndo(studio, 'Color the map in 7 custom steps');
  await expect.poll(() => breakFields(studio).elements().length).toBe(6);
  const values = breakValues(studio)();
  for (const value of values) expect(value.replace(/[-.]/g, '').length).toBeLessThanOrEqual(3);
  const numbers = values.map(Number);
  expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
  expect(new Set(numbers).size).toBe(numbers.length);
  for (const field of breakFields(studio).elements())
    expect(field.scrollWidth).toBeLessThanOrEqual(field.clientWidth);
});

test('Fewer custom steps drop breaks from the top, and more add them above the last at its interval', async () => {
  const studio = await renderStudio({ project: await colorMapProject(customBreaks([2, 3, 4])) });
  await expect.poll(breakValues(studio)).toEqual(['2', '3', '4']);

  await typeNumber(studio, 'Number of steps', '3');
  await expectUndo(studio, 'Set the map breaks to 2 and 3');
  await expect.poll(breakValues(studio)).toEqual(['2', '3']);

  await typeNumber(studio, 'Number of steps', '5');
  await expectUndo(studio, 'Set the map breaks to 2, 3, 4 and 5');
  await expect.poll(breakValues(studio)).toEqual(['2', '3', '4', '5']);

  // 5 + 1 passes the highest rate, 5.4, so the new break goes halfway to it.
  await typeNumber(studio, 'Number of steps', '6');
  await expectUndo(studio, 'Set the map breaks to 2, 3, 4, 5 and 1 more');
  await expect.poll(breakValues(studio)).toEqual(['2', '3', '4', '5', '5.2']);
});

test('Typing the step count the map draws on a midpoint split keeps it as asked, and Custom carries it', async () => {
  const studio = await renderStudio({
    project: await colorMapProject(RED_BLUE, {
      name: 'map.setColorScale',
      input: { mode: 'stepped', method: 'quantile', classes: 5, midpoint: 4 },
    }),
  });
  const caption = histogram(studio).getByText(/^The map draws \d+ steps where the scale asks/);
  await expect
    .element(caption)
    .toHaveTextContent(
      'The map draws 6 steps where the scale asks for 5, because equal counts split at the midpoint.',
    );

  await typeNumber(studio, 'Number of steps', '6');

  await expectUndo(studio, 'Color the map in 6 steps with equal counts centered on 4');
  await expect
    .poll(() => sectionHead(studio, /^Color/).element().textContent)
    .toBe('Color6 steps, equal counts');
  await expect
    .poll(
      () =>
        (studio.getByRole('textbox', { name: 'Number of steps' }).element() as HTMLInputElement)
          .value,
    )
    .toBe('6');

  await pressChoice(studio, 'Split by', 'Custom');
  await expectUndo(studio, 'Color the map in 6 custom steps');
  await expect.poll(() => breakFields(studio).elements().length).toBe(5);
});

test('The axis writes large values as the legend does and leaves out labels that would touch', async () => {
  // Seven breaks within 1.5 million of each other, out of 38 million, sit within about 12px on the
  // plot, closer than half of any two labels' widths, so past the first two (one on each row) they
  // touch a drawn label on both rows at any glyph advance, macOS's 7.2px or Linux's 7px.
  const studio = await renderStudio({
    project: await choroplethFrom(
      POPULATION,
      customBreaks([5e6, 5.25e6, 5.5e6, 5.75e6, 6e6, 6.25e6, 6.5e6, 20e6]),
    ),
  });
  const markers = histogram(studio).getByRole('img', { name: /^Break at / });
  await expect.element(markers).toHaveLength(8);
  const names = markers.elements().map((marker) => marker.getAttribute('aria-label') ?? '');
  for (const name of names) expect(name).toMatch(/^Break at \d+(\.\d+)?M$/);

  const shown = names
    .map((name) => name.replace('Break at ', ''))
    .filter((label) => histogram(studio).getByText(label, { exact: true }).elements().length > 0);
  expect(shown[0]).toBe(names[0]?.replace('Break at ', ''));
  expect(shown.at(-1)).toBe(names.at(-1)?.replace('Break at ', ''));
  expect(shown.length).toBeLessThan(names.length);
  const boxes = shown.map((label) =>
    histogram(studio).getByText(label, { exact: true }).element().getBoundingClientRect(),
  );
  // A label may sit on a second row under its neighbor; no two drawn labels overlap.
  for (const [index, box] of boxes.entries())
    for (const other of boxes.slice(index + 1))
      expect(
        box.right <= other.left ||
          other.right <= box.left ||
          box.bottom <= other.top ||
          other.bottom <= box.top,
      ).toBe(true);
});

test('A midpoint on a break shows one label for both', async () => {
  // Equal counts split at the midpoint, so 4 is both a break and the midpoint.
  const studio = await renderStudio({
    project: await colorMapProject(RED_BLUE, {
      name: 'map.setColorScale',
      input: { mode: 'stepped', method: 'quantile', classes: 5, midpoint: 4 },
    }),
  });
  const midpoint = histogram(studio).getByRole('img', { name: /^Midpoint at / });
  await expect.element(midpoint).toBeVisible();
  const label = (midpoint.element().getAttribute('aria-label') ?? '').replace('Midpoint at ', '');
  await expect
    .element(histogram(studio).getByRole('img', { name: `Break at ${label}`, exact: true }))
    .toBeVisible();

  expect(histogram(studio).getByText(label, { exact: true }).elements()).toHaveLength(1);
});
