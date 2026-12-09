/**
 * The upload dialog, through the real editor: an author pastes a table, presses the Choropleth
 * map tile, then "Upload boundaries" in the geography picker, and chooses or drops a file. The
 * layout and wording are the `MapUpload` board's; refusal sentences come from
 * `@openstudio/geography/uploaded`, whose own tests pin them against every fixture.
 */
import {
  detailedWards,
  nestedWards,
  wardGridOfSize,
} from '@openstudio/geography/test/generated-uploads';
import { UPLOAD_TEXTS, type UploadFileName } from '@openstudio/geography/test/upload-files';
import { readUploadedBoundaries, UploadRefusedError } from '@openstudio/geography/uploaded';
import { describe, expect, test } from 'vitest';
import { goToTab, importTable } from '../../../test/data-step';
import { renderStudio } from '../../../test/studio';
import {
  choiceList,
  choiceRows,
  chooseFile,
  dropFile,
  geographyPicker,
  openUploadFor,
  uploadDialog,
} from '../../../test/upload-boundaries';
import { preview } from '../../../test/visualize-step';

const WARD_TABLE = [
  'Ward,Rate',
  'Riverside,4.1',
  'Northgate,5.2',
  'Old Town,3.3',
  'Eastfield,6.4',
  'Harbour,2.5',
].join('\n');
const DIVISION_TABLE = [
  'Division,Rate',
  'New England,4.1',
  'Middle Atlantic,5.2',
  'Pacific,3.3',
  'Mountain,6.4',
].join('\n');

/** The dialog's primary action. */
function useButton(studio: Awaited<ReturnType<typeof renderStudio>>) {
  return uploadDialog(studio).getByRole('button', { name: 'Use these boundaries', exact: true });
}

/** The refusal `name` gets from the reader, as the dialog must show it. */
function refusalOf(name: UploadFileName) {
  const result = readUploadedBoundaries(UPLOAD_TEXTS[name], name);
  if (result.ok || !(result.cause instanceof UploadRefusedError))
    throw new Error(`${name} is not a refused fixture`);
  return result.cause.text;
}

describe('the upload dialog', () => {
  test('opens from the picker’s last row, empty, and Back returns to the picker', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openUploadFor(studio, WARD_TABLE);
    const dialog = uploadDialog(studio);
    await expect
      .element(dialog.getByText('Each shape in the file becomes a region your rows can match.'))
      .toBeVisible();
    await expect.element(dialog.getByText('Drop a boundary file', { exact: true })).toBeVisible();
    await expect
      .element(
        dialog.getByText('GeoJSON or TopoJSON, up to 10 MB, in longitude and latitude.', {
          exact: true,
        }),
      )
      .toBeVisible();
    await expect.element(dialog.getByText('Choose a file first.', { exact: true })).toBeVisible();
    await expect.element(useButton(studio)).toBeDisabled();
    await dialog.getByRole('button', { name: 'Back', exact: true }).click();
    await expect.element(uploadDialog(studio)).not.toBeInTheDocument();
    await expect.element(geographyPicker(studio)).toBeVisible();
    await expect.element(studio.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();
  });

  test('Back from Upload returns to the picker with its search text and selection as left', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await importTable(studio, WARD_TABLE);
    await goToTab(studio, 'Chart type');
    await studio
      .getByRole('tabpanel')
      .getByRole('grid', { name: 'Tables and maps', exact: true })
      .getByRole('row', { name: 'Choropleth map', exact: true })
      .click();
    const picker = geographyPicker(studio);
    const search = picker.getByRole('searchbox', { name: 'Search geographies' });
    await search.fill('count');
    await picker.getByRole('option', { name: /^US counties/ }).click();
    await expect
      .element(picker.getByRole('option', { name: /^US counties/ }))
      .toHaveAttribute('aria-selected', 'true');

    await picker.getByRole('button', { name: 'Upload boundaries' }).click();
    await uploadDialog(studio).getByRole('button', { name: 'Back', exact: true }).click();
    await expect.element(search).toHaveValue('count');
    await expect
      .element(picker.getByRole('option', { name: /^US counties/ }))
      .toHaveAttribute('aria-selected', 'true');
    await expect
      .element(picker.getByRole('option', { name: /^US states/ }))
      .not.toBeInTheDocument();
  });

  test('a chosen file shows its name, size and shapes, and each field with samples and matches, the best checked', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openUploadFor(studio, WARD_TABLE);
    await chooseFile(studio, 'wards-extra.geojson');
    const dialog = uploadDialog(studio);
    await expect.element(dialog.getByText('wards-extra.geojson', { exact: true })).toBeVisible();
    await expect.element(dialog.getByText('5 shapes, 3 KB', { exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Show 1 more field', exact: true }).click();
    expect(await choiceRows(studio, 'Region names are in')).toEqual([
      'name | Riverside, Northgate, Old Town. 4 of 5 places match (checked)',
      'ward_id | W01, W02, W03. None match',
      'councillor | Ada Okafor, Bram Lindqvist, Chiara Ruiz. None match',
      'population | 12040, 9875, 15210. None match',
      'city | Springfield in every shape. Same in every shape (disabled)',
    ]);
    await expect
      .element(
        dialog.getByText(
          'Rows in Ward match on the field you choose. The 1 place left is listed in Refine.',
          { exact: true },
        ),
      )
      .toBeVisible();
    await expect
      .element(
        dialog.getByText('Only fields that can name a region are kept from the file.', {
          exact: true,
        }),
      )
      .toBeVisible();
    await expect.element(useButton(studio)).toBeEnabled();
    await expect.element(dialog.getByText('Choose a file first.')).not.toBeInTheDocument();
  });

  test('the drop zone says to drop the file while one is over it', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openUploadFor(studio, WARD_TABLE);
    const dialog = uploadDialog(studio);
    const transfer = new DataTransfer();
    transfer.items.add(new File(['{}'], 'wards.geojson'));
    const target = await dialog.getByText('Drop a boundary file', { exact: true }).findElement();
    for (const type of ['dragenter', 'dragover'])
      target.dispatchEvent(
        new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer }),
      );
    await expect
      .element(dialog.getByText('Drop the file to upload it', { exact: true }))
      .toBeVisible();
    await expect
      .element(dialog.getByRole('button', { name: 'Drop a boundary file', exact: true }))
      .toBeInTheDocument();
  });

  test('a dropped file is read as a chosen one is', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openUploadFor(studio, WARD_TABLE);
    await dropFile(studio, 'wards.geojson');
    await expect
      .element(uploadDialog(studio).getByText('wards.geojson', { exact: true }))
      .toBeVisible();
    await expect
      .element(choiceList(studio, 'Region names are in').getByRole('radio', { name: 'name' }))
      .toBeChecked();
  });

  test('a TopoJSON with several sets offers them, the best-matching checked, and the fields follow the set', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openUploadFor(studio, DIVISION_TABLE);
    await chooseFile(studio, 'regions.topojson');
    await expect
      .element(uploadDialog(studio).getByText('2 sets of boundaries, 2 KB', { exact: true }))
      .toBeVisible();
    expect(await choiceRows(studio, 'Boundaries to use')).toEqual([
      'divisions | 4 shapes: New England, Middle Atlantic, Pacific and 1 more. 4 of 4 places match (checked)',
      'regions | 2 shapes: Northeast, West. None match',
    ]);
    expect(await choiceRows(studio, 'Region names are in')).toEqual([
      'NAME | New England, Middle Atlantic, Pacific. 4 of 4 places match (checked)',
      'GEOID | 1, 2, 3. None match',
    ]);
    await uploadDialog(studio).getByText('regions', { exact: true }).click();
    await expect
      .element(choiceList(studio, 'Boundaries to use').getByRole('radio', { name: 'regions' }))
      .toBeChecked();
    expect(await choiceRows(studio, 'Region names are in')).toEqual([
      'NAME | Northeast, West. None match (checked)',
    ]);
  });

  test('a field shared by several shapes warns and still lets the boundaries be used', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openUploadFor(studio, DIVISION_TABLE);
    await chooseFile(studio, 'divisions-parts.geojson');
    const dialog = uploadDialog(studio);
    await expect
      .element(choiceList(studio, 'Region names are in').getByRole('radio', { name: 'NAME' }))
      .toBeChecked();
    const warning = dialog.getByRole('status').filter({ hasText: 'share the name' });
    await expect
      .element(warning)
      .toHaveTextContent(
        '3 shapes share the name Pacific.A row for Pacific colors all 3. If they are different places, choose a field that is different in each.',
      );
    await expect.element(useButton(studio)).toBeEnabled();
    await dialog.getByText('PART', { exact: true }).click();
    await expect.element(warning).not.toBeInTheDocument();
  });

  test.each<UploadFileName>([
    'ward-list.json',
    'wards-truncated.geojson',
    'empty.geojson',
    'stations.geojson',
    'routes.geojson',
    'wards-web-mercator.geojson',
    'unnamed.geojson',
    'shapes-only.geojson',
  ])('%s is refused with its sentence, announced, and the dialog stays open for another file', async (name) => {
    const studio = await renderStudio({ hash: '#/data' });
    await openUploadFor(studio, WARD_TABLE);
    await chooseFile(studio, name);
    const { title, detail } = refusalOf(name);
    const dialog = uploadDialog(studio);
    await expect.element(dialog.getByRole('alert')).toHaveTextContent(`${title}${detail}`);
    // The refusal says what to do; the foot adds nothing beside the disabled button.
    await expect
      .element(dialog.getByText('Choose another file first.', { exact: true }))
      .not.toBeInTheDocument();
    await expect
      .element(dialog.getByText('Choose a file first.', { exact: true }))
      .not.toBeInTheDocument();
    await expect.element(useButton(studio)).toBeDisabled();
    await chooseFile(studio, 'wards.geojson', 'Choose another file');
    await expect.element(dialog.getByRole('alert')).not.toBeInTheDocument();
    await expect.element(useButton(studio)).toBeEnabled();
  });

  test('a file over 10 MB is refused by its size', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openUploadFor(studio, WARD_TABLE);
    // 10.5 MB of shapes, then text a JSON reader would refuse: only the size is read.
    const big = new File(
      [wardGridOfSize(10_400_000), ' '.repeat(100_000), '{'],
      'wards-big.geojson',
    );
    await chooseFile(studio, big);
    await expect
      .element(uploadDialog(studio).getByRole('alert'))
      .toHaveTextContent(
        `wards-big.geojson is ${(big.size / 1_000_000).toFixed(1)} MB. The limit is 10 MB.Simplify the shapes or keep fewer regions, then upload it again.`,
      );
  });
});

describe('the upload dialog with files that are hard to read', () => {
  test('a TopoJSON object named __proto__ is offered and used like any other', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openUploadFor(studio, 'Region,Rate\nP1,4\nP2,5');
    await chooseFile(studio, 'proto-object.topojson');
    expect(await choiceRows(studio, 'Region names are in')).toEqual([
      'name | P1, P2. 2 of 2 places match (checked)',
    ]);
    await useButton(studio).click();
    await expect.element(uploadDialog(studio)).not.toBeInTheDocument();
    await expect
      .element(preview(studio).getByRole('listitem', { name: /^P1/ }))
      .toBeInTheDocument();
  });

  test('a shape whose outline has 200,000 points is read', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openUploadFor(studio, 'Ward,Rate\nRiverside,4\nLakeshore,5');
    await chooseFile(studio, new File([detailedWards(200_000)], 'coast.geojson'));
    expect(await choiceRows(studio, 'Region names are in')).toEqual([
      'name | Riverside, Lakeshore. 2 of 2 places match (checked)',
    ]);
  });

  test('a shape nested too deep is refused with what to export, not the fixed sentence', async () => {
    const studio = await renderStudio({ hash: '#/data' });
    await openUploadFor(studio, WARD_TABLE);
    await chooseFile(studio, new File([nestedWards(10_000)], 'nested.geojson'));
    await expect
      .element(uploadDialog(studio).getByRole('alert'))
      .toHaveTextContent(
        'nested.geojson nests a shape 10,000 collections deep.A map can draw shapes nested up to 16 deep. Export the boundaries again as plain polygons, for example with mapshaper, and upload them again.',
      );
  });
});

test('after a file is read, focus is on the checked field and a status says what was read', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await openUploadFor(studio, WARD_TABLE);
  await chooseFile(studio, 'wards.geojson');
  await expect
    .element(choiceList(studio, 'Region names are in').getByRole('radio', { name: 'name' }))
    .toHaveFocus();
  await expect
    .element(uploadDialog(studio).getByRole('status').filter({ hasText: 'wards.geojson:' }))
    .toHaveTextContent('wards.geojson: 5 shapes, 2 KB.');
});

test('a file whose fields match none of the places warns with the place column and some places, and can still be used', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await openUploadFor(studio, WARD_TABLE);
  await chooseFile(studio, 'regions.topojson');
  const dialog = uploadDialog(studio);
  await expect
    .element(dialog.getByRole('status').filter({ hasText: 'No field in' }))
    .toHaveTextContent(
      'No field in regions.topojson matches the places in Ward.Places like Riverside, Northgate and Old Town are in none of its fields. You can still use these boundaries and match the places by hand in Refine.',
    );
  await expect
    .element(dialog.getByText(/^Rows in Ward match on the field you choose/))
    .not.toBeInTheDocument();
  await expect.element(useButton(studio)).toBeEnabled();
});
