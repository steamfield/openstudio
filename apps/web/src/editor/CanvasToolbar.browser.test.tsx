/** Pointer targets in the canvas toolbar as chart controls change. */
import { expect, test } from 'vitest';
import { goToTab, importData } from '../test/data-step';
import { renderStudio } from '../test/studio';

test('Undo and Redo stay put through a single series, Table and a multi-series chart', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, 'Year,Bus,Bike\n2019,300,50\n2020,250,80\n2021,270,120');
  await goToTab(studio, 'Chart type');
  const button = (name: string) => studio.getByRole('button', { name, exact: true });
  const positions = () =>
    ['Undo', 'Redo'].map((name) => {
      const { x, y } = button(name).element().getBoundingClientRect();
      return [x, y];
    });
  const tile = (group: string, name: string) =>
    studio.getByRole('grid', { name: group, exact: true }).getByRole('row', { name, exact: true });
  await tile('Lines and areas', 'Line').click();
  await expect.element(button('Undo')).toHaveAccessibleDescription('Change chart type to Line');
  const start = positions();
  const values = studio
    .getByRole('tabpanel')
    .getByRole('button', { name: /Values(, 2 columns)?$/ });
  await values.click();
  const bike = studio
    .getByRole('listbox', { name: 'Values' })
    .getByRole('option', { name: 'Bike', exact: true });
  await expect.element(bike).toHaveAttribute('aria-selected', 'false');
  await bike.click();
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(values).toHaveTextContent('Bus, Bike');
  const multi = positions();
  await button('Undo').click();
  await expect.element(values).toHaveTextContent('Bus');
  await tile('Tables and maps', 'Table').click();
  await expect.element(button('Undo')).toHaveAccessibleDescription('Change chart type to Table');
  const table = positions();
  await button('Undo').click();
  await expect.element(button('Redo')).toHaveAccessibleDescription('Change chart type to Table');
  expect([multi, table, positions()]).toEqual([start, start, start]);
});
