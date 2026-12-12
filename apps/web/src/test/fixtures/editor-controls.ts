/** Role-based controls shared by editor and step journeys. */
import type { renderStudio } from '../studio';
type Studio = Awaited<ReturnType<typeof renderStudio>>;

/** The named link in the editor's Steps navigation. */
export function stepLink(studio: Studio, name: string | RegExp) {
  return studio.getByRole('navigation', { name: 'Steps' }).getByRole('link', { name, exact: true });
}

/** A named column in the Refine Columns list. */
export function tableColumnRow(studio: Studio, heading: string) {
  return studio
    .getByRole('grid', { name: 'Columns', exact: true })
    .getByRole('row', { name: heading, exact: true });
}
