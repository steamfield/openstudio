/**
 * A Use press the chart outran: while the World countries boundaries load, the chart file changes
 * outside the editor (an agent writing in local mode), so the press is dropped. The picker stays
 * open and says so under the list, rather than closing as if the map had been made, and the next
 * press applies.
 *
 * The World countries boundaries are held behind a gate, and a loaded set stays loaded for the
 * rest of the file, so this file has one test.
 */
import { parseProject, serializeProject } from '@openstudio/core/project';
import { describe, expect, onTestFinished, test, vi } from 'vitest';
import { parseAppRoute } from '../../../app/routes';
import { boundaryStatus } from '../../../charts/geography';
import { goToTab, importData } from '../../../test/data-step';
import { renderStudio } from '../../../test/studio';
import type { Studio } from '../../../test/visualize-step';

const PICKER_NAME = 'Choose a geography for the map';
const CHART_CHANGED = 'The chart changed while the boundaries loaded. Press Use again.';
const COUNTRY_TABLE = ['Country,GDP', 'Japan,4.2', 'Brazil,2.1', 'India,3.7'].join('\n');

function picker(studio: Studio) {
  return studio.getByRole('dialog', { name: PICKER_NAME, exact: true });
}

function undoButton(studio: Studio) {
  return studio.getByRole('button', { name: 'Undo', exact: true });
}

function chartFile(): string {
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  return `charts/${route.id}.studio.json`;
}

describe('a Use press the chart changed under', () => {
  test('keeps the picker open with a line saying so, and the next press applies', async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.doMock('world-atlas/countries-50m.json', async (importOriginal) => {
      await gate;
      return importOriginal();
    });
    onTestFinished(() => vi.doUnmock('world-atlas/countries-50m.json'));
    const studio = await renderStudio({ store: 'local', hash: '#/data' });
    if (!studio.local) throw new Error('Expected a local server.');
    const local = studio.local;
    await importData(studio, COUNTRY_TABLE);
    await goToTab(studio, 'Chart type');
    // Visualize opens the import as a bar chart, saved 350 ms later. The outside write below must
    // land after that save: one that meets an unsaved edit is a conflict, not a change to follow.
    await expect
      .poll(async () => {
        const { spec } = parseProject(await local.readFile(chartFile()));
        return 'mark' in spec ? spec.mark : spec.type;
      })
      .toBe('bar');
    await studio
      .getByRole('tabpanel')
      .getByRole('grid', { name: 'Tables and maps', exact: true })
      .getByRole('row', { name: 'Choropleth map', exact: true })
      .click();
    await picker(studio).getByRole('button', { name: 'Use World countries', exact: true }).click();
    await expect
      .element(picker(studio).getByRole('button', { name: 'Loading World countries' }))
      .toBeDisabled();

    const saved = parseProject(await local.readFile(chartFile()));
    const retitled = { ...saved, spec: { ...saved.spec, chrome: { title: 'GDP by country' } } };
    await local.writeFile(chartFile(), serializeProject(retitled));
    await expect
      .element(undoButton(studio))
      .toHaveAccessibleDescription('change made outside the editor');
    release();
    await expect.poll(() => boundaryStatus('world-countries')).toBe('ready');

    const dialog = picker(studio);
    await expect.element(dialog.getByRole('status')).toHaveTextContent(CHART_CHANGED);
    await expect
      .element(dialog.getByRole('button', { name: 'Use World countries', exact: true }))
      .toBeEnabled();
    await expect
      .element(undoButton(studio))
      .toHaveAccessibleDescription('change made outside the editor');

    await dialog.getByRole('button', { name: 'Use World countries', exact: true }).click();
    await expect.element(picker(studio)).not.toBeInTheDocument();
    await expect
      .element(
        studio
          .getByRole('region', { name: 'Chart preview', exact: true })
          .getByRole('listitem', { name: 'Japan: 4.20', exact: true }),
      )
      .toBeVisible();
    await expect
      .element(undoButton(studio))
      .toHaveAccessibleDescription('Change chart type to Choropleth map');
  });
});
