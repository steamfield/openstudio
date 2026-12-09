/**
 * The geography picker's counts group their digits, as Match's do: a long table reads
 * "1,200 of 1,200 match", not "1200 of 1200 match".
 */
import { expect, test } from 'vitest';
import { goToTab, importData } from '../../../test/data-step';
import { renderStudio } from '../../../test/studio';

const STATES = ['Texas', 'Ohio', 'Iowa', 'Utah', 'Nevada', 'Oregon'];
const TABLE = [
  'State,Rate',
  ...Array.from({ length: 1200 }, (_, row) => `${STATES[row % STATES.length]},${row % 10}`),
].join('\n');

test('the picker counts a long table’s matched rows with grouped digits', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importData(studio, TABLE);
  await goToTab(studio, 'Chart type');
  await studio
    .getByRole('tabpanel')
    .getByRole('grid', { name: 'Tables and maps', exact: true })
    .getByRole('row', { name: 'Choropleth map', exact: true })
    .click();
  const dialog = studio.getByRole('dialog', { name: 'Choose a geography for the map' });
  await expect
    .element(
      dialog
        .getByRole('listbox', { name: 'Geographies', exact: true })
        .getByRole('option', { name: /^US states/ }),
    )
    .toHaveAccessibleName(/^US states\s*1,200 of 1,200 match\s/);
});
