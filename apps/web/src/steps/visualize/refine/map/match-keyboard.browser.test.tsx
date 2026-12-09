/**
 * Refine's Match section from the keyboard: Tab walks the rows without opening a region list, and
 * a press that takes its row away (Use, Leave off, Put back, Sum, Average) leaves focus on the
 * next row, the previous one, the group's heading or the summary, never on the page itself. Each
 * press is made from the keyboard, as a keyboard author makes it.
 */
import { expect, test } from 'vitest';
import { expectUndo } from '../../../../test/refine-controls';
import { renderStudio } from '../../../../test/studio';
import type { Studio } from '../../../../test/visualize-step';
import { leaveOff, statesMap, TABLES } from './fixtures/match-projects';

function inspector(studio: Studio) {
  return studio.getByRole('tabpanel');
}

/** Focuses `name`'s control in Refine and presses Enter on it. */
async function pressFromKeyboard(studio: Studio, name: string) {
  const control = inspector(studio).getByRole('button', { name, exact: true });
  (await control.findElement()).focus();
  await studio.userEvent.keyboard('{Enter}');
}

/** The accessible name of what has focus, or its tag when it has none. */
function focused(): string {
  const active = document.activeElement;
  if (!active) return 'nothing';
  return active.getAttribute('aria-label') ?? active.textContent ?? active.tagName;
}

test('Tab walks three unmatched places without opening a region list', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.unmatched) });
  const refine = inspector(studio);
  // Near matches arrive after the other sets' names load, and "Use Pennsylvania" is part of the
  // tab order, so the walk starts once it is there.
  await expect
    .element(refine.getByRole('button', { name: 'Use Pennsylvania', exact: true }))
    .toBeInTheDocument();
  const first = refine.getByRole('combobox', { name: 'Region for United States', exact: true });
  (await first.findElement()).focus();
  const stops = [focused()];

  for (let step = 0; step < 7; step += 1) {
    await studio.userEvent.keyboard('{Tab}');
    stops.push(focused());
  }

  expect(stops).toEqual([
    'Region for United States',
    'Leave United States off the map',
    'Use Pennsylvania',
    'Region for Pennsylvnia',
    'Leave Pennsylvnia off the map',
    'Region for Narnia',
    'Leave Narnia off the map',
    'Leave all 3 off the map',
  ]);
  await expect.element(studio.getByRole('listbox')).not.toBeInTheDocument();
  for (const combobox of refine.getByRole('combobox').all())
    await expect.element(combobox).toHaveAttribute('aria-expanded', 'false');
});

test('A near match that arrives while a row’s region list has focus leaves focus where it was', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.unmatched) });
  const refine = inspector(studio);
  const region = refine.getByRole('combobox', { name: 'Region for Pennsylvnia', exact: true });
  (await region.findElement()).focus();

  await expect
    .element(refine.getByRole('button', { name: 'Use Pennsylvania', exact: true }))
    .toBeInTheDocument();

  await expect.element(region).toHaveFocus();
  await studio.userEvent.keyboard('{Tab}');
  expect(focused()).toBe('Leave Pennsylvnia off the map');
});

test('Use moves focus to the next place’s first control', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.unmatched) });

  await pressFromKeyboard(studio, 'Use Pennsylvania');

  await expectUndo(studio, 'Match “Pennsylvnia” to Pennsylvania');
  await expect
    .element(inspector(studio).getByRole('combobox', { name: 'Region for Narnia', exact: true }))
    .toHaveFocus();
});

test('Leave off on the last place moves focus to the place before it', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.unmatched) });

  await pressFromKeyboard(studio, 'Leave Narnia off the map');

  await expectUndo(studio, 'Leave “Narnia” off the map');
  await expect
    .element(inspector(studio).getByRole('button', { name: 'Use Pennsylvania', exact: true }))
    .toHaveFocus();
});

test('Leave off on the one place a search shows moves focus to the group’s heading', async () => {
  const studio = await renderStudio({
    project: await statesMap(`${TABLES.unmatched}\nAtlantis,1`),
  });
  const refine = inspector(studio);
  await refine
    .getByRole('searchbox', { name: 'Find a place that is not matched', exact: true })
    .fill('Narnia');

  await pressFromKeyboard(studio, 'Leave Narnia off the map');

  await expectUndo(studio, 'Leave “Narnia” off the map');
  await expect.element(refine.getByRole('heading', { name: /^Not matched/ })).toHaveFocus();
});

test('Put back moves focus to the next place left off the map', async () => {
  const studio = await renderStudio({
    project: await statesMap(TABLES.unmatched, [leaveOff('Narnia', 'United States')]),
  });
  const refine = inspector(studio);
  await refine.getByRole('button', { name: /^Left off the map/ }).click();

  await pressFromKeyboard(studio, 'Put Narnia back on the map');

  await expectUndo(studio, 'Put “Narnia” back on the map');
  await expect
    .element(refine.getByRole('button', { name: 'Put United States back on the map', exact: true }))
    .toHaveFocus();
});

test('Sum takes the Several rows group away and moves focus to the match summary', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.partly) });
  const refine = inspector(studio);

  await pressFromKeyboard(studio, 'Sum');

  await expect
    .element(refine.getByRole('heading', { name: /^Several rows/ }))
    .not.toBeInTheDocument();
  await expect.element(refine.getByRole('status')).toHaveFocus();
});

test('Average takes the Several rows group away and moves focus to the match summary', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.partly) });
  const refine = inspector(studio);

  await pressFromKeyboard(studio, 'Average');

  await expect
    .element(refine.getByRole('heading', { name: /^Several rows/ }))
    .not.toBeInTheDocument();
  await expect.element(refine.getByRole('status')).toHaveFocus();
});

test('The match summary is a polite live region whose sentence changes with each match', async () => {
  const studio = await renderStudio({ project: await statesMap(TABLES.unmatched) });
  const summary = inspector(studio).getByRole('status');
  await expect.element(summary).toMatchTextContent(/^3 of 6 places matched\./);

  await pressFromKeyboard(studio, 'Use Pennsylvania');

  await expect.element(summary).toMatchTextContent(/^4 of 6 places matched\./);
});
