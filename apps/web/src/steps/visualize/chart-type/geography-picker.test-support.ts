import type { Studio } from '../../../test/visualize-step';

/** A column header of the chart preview's table, matched by its leading name. */
export function tableHeader(studio: Studio, column: string) {
  return studio
    .getByRole('region', { name: 'Chart preview', exact: true })
    .getByRole('columnheader', { name: new RegExp(`^${column}`) });
}
