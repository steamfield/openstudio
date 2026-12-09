/**
 * Symbols reads the spec again when a symbol map's chart file is changed outside the editor in
 * local mode, and again after the Undo that returns it.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { type StudioProject, serializeProject } from '@openstudio/core/project';
import { expect, test } from 'vitest';
import { parseAppRoute } from '../../../../app/routes';
import { saveStatus } from '../../../../test/autosave';
import { renderStudio } from '../../../../test/studio';
import { type Studio, sectionHead } from '../../../../test/visualize-step';
import { symbolMapProject } from './fixtures/symbol-map-project';

function openedChartId(): string {
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  return route.id;
}

/** The map as another program might save it: drawn in triangles at half opacity. */
function editedOutside(project: StudioProject): StudioProject {
  const map = project.spec as GeoMapSpec;
  if (!map.points) throw new Error('Expected a symbol map.');
  return {
    ...project,
    spec: { ...map, points: { ...map.points, shape: 'triangle', opacity: 0.5 } },
  };
}

const symbolsBody = (studio: Studio) => studio.getByRole('tabpanel').getByLabelText(/^Symbols/);
const shapeSelect = (studio: Studio) =>
  symbolsBody(studio).getByRole('button', { name: /^(.*\s)?Shape$/ });
const undo = (studio: Studio) => studio.getByRole('button', { name: 'Undo', exact: true });

const opacity = (studio: Studio) =>
  symbolsBody(studio).getByRole('textbox', { name: 'Opacity', exact: true });

test('A file changed outside the editor shows its shape and opacity in Symbols until Undo', async () => {
  const project = await symbolMapProject();
  const studio = await renderStudio({ store: 'local', project });
  if (!studio.local) throw new Error('Expected a local server.');
  await expect.element(sectionHead(studio, /^Symbols/)).toBeVisible();
  await expect.element(shapeSelect(studio)).toHaveTextContent('Circle');
  await expect.element(saveStatus(studio)).toHaveTextContent('Saved');

  await studio.local.writeFile(
    `charts/${openedChartId()}.studio.json`,
    serializeProject(editedOutside(project)),
  );

  await expect.element(undo(studio)).toHaveAccessibleDescription('change made outside the editor');
  await expect.element(shapeSelect(studio)).toHaveTextContent('Triangle');
  await expect.element(opacity(studio)).toHaveValue('50');

  await undo(studio).click();
  await expect.element(shapeSelect(studio)).toHaveTextContent('Circle');
  await expect.element(opacity(studio)).toHaveValue('85');
});
