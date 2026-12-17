/**
 * The map's accessible description on the canvas counts the regions it draws. The US states set
 * holds 56 regions, and its albersUsa projection draws the 50 states and DC; OpenChart counts the
 * 51 it draws (since 9.15, tryopendata/openchart#204). An author's alt text is left as written.
 */
import { expect, test } from 'vitest';
import { pressChoice } from '../../../../test/refine-controls';
import { renderStudio } from '../../../../test/studio';
import { preview, type Studio } from '../../../../test/visualize-step';
import { colorMapProject } from './fixtures/color-map-project';

const mapImage = (studio: Studio, name: string | RegExp) =>
  preview(studio).getByRole('img', { name });

test('A US states map is described by the 51 regions it draws, before and after an edit', async () => {
  const studio = await renderStudio({
    project: await colorMapProject({
      name: 'map.setColorScale',
      input: { mode: 'stepped', method: 'equal', classes: 3 },
    }),
  });
  await expect
    .element(mapImage(studio, /^Map showing/))
    .toHaveAccessibleName(
      'Map showing 51 regions. 50 have quantitative data. Color ranges: Less than 3; 3 inclusive to 4.20 exclusive; 4.20 or greater.',
    );
  await pressChoice(studio, 'Scale', 'Continuous');
  await expect
    .element(mapImage(studio, /^Map showing/))
    .toHaveAccessibleName(
      'Map showing 51 regions. 50 have quantitative data. Color ramp from 1.80 to 5.40.',
    );
});

test('An author’s alt text on a map is the description as written', async () => {
  const text = 'Unemployment is highest in the West.';
  const studio = await renderStudio({
    project: await colorMapProject({ name: 'text.setAltText', input: { text } }),
  });
  await expect.element(mapImage(studio, text)).toHaveAccessibleName(text);
});
