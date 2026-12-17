import { expect } from 'vitest';
import type { Studio } from '../../../../test/visualize-step';

/** The inspector's select button for the field labelled `label`. */
export const selectNamed = (studio: Studio, label: string) =>
  studio.getByRole('tabpanel').getByRole('button', { name: new RegExp(`^(.*\\s)?${label}$`) });

/** The option names of the select labelled `label`; opens the list, reads it and closes it. */
export async function optionsOf(studio: Studio, label: string): Promise<string[]> {
  await selectNamed(studio, label).click();
  const list = studio.getByRole('listbox');
  await expect.element(list).toBeVisible();
  const names = list
    .getByRole('option')
    .elements()
    .map((option) => option.textContent ?? '');
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(list).not.toBeInTheDocument();
  return names;
}

export async function choose(studio: Studio, label: string, option: string) {
  await selectNamed(studio, label).click();
  const list = studio.getByRole('listbox');
  await list.getByRole('option', { name: option, exact: true }).click();
  await expect.element(list).not.toBeInTheDocument();
}

/** The accessible name of a stepped map, with its complete class list. */
export const rangesOf = (count: number) =>
  new RegExp(
    `^Map showing \\d+ regions\\. \\d+ have quantitative data\\. Color ranges: ([^;]+; ){${count - 1}}[^;]+\\.$`,
  );
