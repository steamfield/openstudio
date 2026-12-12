/**
 * What the upload dialog's reader makes of a file it refuses by size. The dialog showing a
 * refusal's sentence is `UploadBoundaries.browser.test.tsx`; every other refusal's wording is
 * `packages/geography`'s `uploaded.test.ts`.
 */

import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { expect, it } from 'vitest';
import { readUpload } from './upload-read';

it('refuses a file over 10 MB by its size, naming the file, its size and the limit', async () => {
  // The size is checked before the text is read, so the file only has to be over the cap.
  const file = new File([new Uint8Array(10_500_000)], 'wards-big.geojson');
  const project = pastedProject(
    dataTable([
      { Ward: 'Riverside', Rate: 4.1 },
      { Ward: 'Northgate', Rate: 5.2 },
    ]),
  );

  expect(await readUpload({ file, project, type: 'choropleth' })).toEqual({
    kind: 'refused',
    text: {
      title: 'wards-big.geojson is 10.5 MB. The limit is 10 MB.',
      detail: 'Simplify the shapes or keep fewer regions, then upload it again.',
    },
  });
});
