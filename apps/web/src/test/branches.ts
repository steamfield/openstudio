/** Browser locators for the library-visits chart in `fixtures/branches-projects`. */
import { preview, type Studio } from './visualize-step';

/** The bar or column OpenChart labels with `label`, such as "Central: 8.7k". */
export function bar(studio: Studio, label: string) {
  return preview(studio).getByLabelText(label, { exact: true });
}

/** The Refine group offering the clicked mark's actions. */
export function selectedMark(studio: Studio, noun: 'bar' | 'column' = 'bar') {
  return studio.getByRole('group', { name: `Selected ${noun}`, exact: true });
}
