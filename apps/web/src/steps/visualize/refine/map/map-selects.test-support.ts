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
