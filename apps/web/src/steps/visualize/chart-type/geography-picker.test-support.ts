import { expect } from 'vitest';
import { goToTab, importTable } from '../../../test/data-step';
import { geographyPicker as picker, type Studio } from '../../../test/visualize-step';

/** A column header of the chart preview's table, matched by its leading name. */
export function tableHeader(studio: Studio, column: string) {
  return studio
    .getByRole('region', { name: 'Chart preview', exact: true })
    .getByRole('columnheader', { name: new RegExp(`^${column}`) });
}

export function mapTile(studio: Studio) {
  return studio
    .getByRole('tabpanel')
    .getByRole('grid', { name: 'Tables and maps', exact: true })
    .getByRole('row', { name: 'Choropleth map', exact: true });
}

export function setRow(studio: Studio, name: string) {
  return picker(studio)
    .getByRole('listbox', { name: 'Geographies', exact: true })
    .getByRole('option', { name: new RegExp(`^${name}`) });
}

export function region(studio: Studio, name: string) {
  return studio
    .getByRole('region', { name: 'Chart preview', exact: true })
    .getByRole('listitem', { name, exact: true });
}

export function useButton(studio: Studio, name: string) {
  return picker(studio).getByRole('button', { name: `Use ${name}`, exact: true });
}

export async function openPickerFor(studio: Studio, csv: string) {
  await importTable(studio, csv);
  await goToTab(studio, 'Chart type');
  await mapTile(studio).click();
  await expect.element(picker(studio)).toBeVisible();
}
