/** Five fixed source columns for the Values picker and its MultiSelect keyboard contract. */
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import type { Studio } from './visualize-step';

export const companies = ['Apple', 'Microsoft', 'Alphabet', 'Amazon', 'Meta'];
export const wide = dataTable([
  { year: '2023-01-01', Apple: 383, Microsoft: 212, Alphabet: 307, Amazon: 575, Meta: 135 },
  { year: '2024-01-01', Apple: 391, Microsoft: 245, Alphabet: 350, Amazon: 638, Meta: 164 },
]).csv;

export function values(studio: Studio) {
  return studio
    .getByRole('tabpanel')
    .getByRole('button', { name: /(^|\s)Values(?:, \d+ columns?)?$/ });
}
