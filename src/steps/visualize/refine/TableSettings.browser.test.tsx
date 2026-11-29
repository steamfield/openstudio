/** The phone-width hint under Phone layout in the table settings. */

import { expect, test } from 'vitest';
import { renderStudio } from '../../../test/studio';
import { chooseSample, sectionHead, select } from '../../../test/visualize-step';

const HINT = 'This table is wider than a phone. Priority columns + details keeps it readable.';

test('the phone layout hint shows for Horizontal scroll and goes with Priority columns', async () => {
  const studio = await renderStudio();
  await chooseSample(studio, 'The details matter');
  await expect.element(sectionHead(studio, /^Table columns & reading/)).toBeVisible();

  await select(studio, /Phone layout$/, 'Horizontal scroll');
  await expect.element(studio.getByText(HINT)).toBeVisible();

  await select(studio, /Phone layout$/, 'Priority columns + details');
  await expect.element(studio.getByText(HINT)).not.toBeInTheDocument();
});
