/**
 * A map on uploaded boundaries, made and changed through the real editor: Use these boundaries is
 * one undo step that draws each region in its row's color, the map saves with its shapes and
 * reopens drawn, Refine's Geography section names the file and changes its region names field,
 * Match fixes a place by hand on the uploaded shapes, a new file keeps the hand matches it can,
 * and a bundled set replaces the upload as one undo step.
 */
import { parseProject } from '@openstudio/core/project';
import { UPLOAD_TEXTS } from '@openstudio/geography/test/upload-files';
import { expect, test } from 'vitest';
import { downloadProject, goToTab, importTable } from '../../../test/data-step';
import { regionFills } from '../../../test/map-fills';
import { expectUndo } from '../../../test/refine-controls';
import { renderStudio } from '../../../test/studio';
import {
  choiceList,
  chooseFile,
  openUpload,
  uploadDialog,
  useBoundaries,
} from '../../../test/upload-boundaries';
import { preview, readDocument, type Studio } from '../../../test/visualize-step';

const WARD_TABLE = [
  'Ward,Rate',
  'Riverside,4.1',
  'Northgate,5.2',
  'Old Town,3.3',
  'Eastfield,6.4',
  'Harbour,2.5',
].join('\n');
const CODE_TABLE = ['Ward,Rate', 'W01,4.1', 'W02,5.2', 'W03,3.3', 'W04,6.4', 'W05,2.5'].join('\n');
/** Wards with the state each is in, so a bundled states set matches the same rows. */
const STATE_WARD_TABLE = [
  'Ward,State,Rate',
  'Riverside,Texas,4.1',
  'Northgate,Ohio,5.2',
  'Old Town,Oregon,3.3',
  'Eastfield,Utah,6.4',
  'Harbour,Iowa,2.5',
].join('\n');
const PICKER_NAME = 'Choose a geography for the map';

/** Refine's inspector. */
function inspector(studio: Studio) {
  return studio.getByRole('tabpanel');
}

/** The region the map draws under `name`, as OpenChart labels it ("Riverside: 4.10"). */
function region(studio: Studio, name: string) {
  return preview(studio).getByRole('listitem', { name, exact: true });
}

function undoButton(studio: Studio) {
  return studio.getByRole('button', { name: 'Undo', exact: true });
}

/** wards.geojson without the wards named in `left`, as a new file named `name`. */
function wardsWithout(name: string, left: string[]): File {
  const file = JSON.parse(UPLOAD_TEXTS['wards.geojson']);
  file.features = file.features.filter(
    (feature: { properties: { name: string } }) => !left.includes(feature.properties.name),
  );
  return new File([JSON.stringify(file)], name, { type: 'application/geo+json' });
}

/** Uses `file` from the open upload dialog, checking `field` is the field it preselects. */
async function useFile(studio: Studio, file: Parameters<typeof chooseFile>[1], field: string) {
  await chooseFile(studio, file);
  await expect
    .element(choiceList(studio, 'Region names are in').getByRole('radio', { name: field }))
    .toBeChecked();
  await useBoundaries(studio);
}

/** Pastes `table`, uploads wards.geojson by its name field and opens Refine. */
async function wardsMap(studio: Studio, table = WARD_TABLE) {
  await importTable(studio, table);
  await openUpload(studio);
  await useFile(studio, 'wards.geojson', 'name');
  await goToTab(studio, 'Refine');
}

/** Opens Change in Refine's Geography section and presses the picker's Upload boundaries row. */
async function uploadFromChange(studio: Studio) {
  await inspector(studio).getByRole('button', { name: 'Change', exact: true }).click();
  const picker = studio.getByRole('dialog', { name: PICKER_NAME, exact: true });
  await picker.getByRole('button', { name: 'Upload boundaries' }).click();
  await expect.element(uploadDialog(studio)).toBeVisible();
}

test('Use these boundaries makes the table a map in one undo step, each region in its row’s color, and Undo returns the table exactly', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importTable(studio, WARD_TABLE);
  const before = await readDocument(studio);
  await openUpload(studio);
  await useFile(studio, 'wards.geojson', 'name');
  await expectUndo(studio, 'Change chart type to Choropleth map');
  const fills = await regionFills(studio);
  expect([...fills.keys()].sort()).toEqual([
    'Eastfield',
    'Harbor',
    'Northgate',
    'Old Town',
    'Riverside',
  ]);
  expect(fills.get('Harbor')).toBe('no data');
  const matched = ['Eastfield', 'Northgate', 'Old Town', 'Riverside'].map((name) =>
    fills.get(name),
  );
  expect(new Set(matched).size).toBe(4);
  await expect.element(region(studio, 'Riverside: 4.10')).toBeVisible();

  await undoButton(studio).click();
  await expect.element(undoButton(studio)).toBeDisabled();
  expect(await readDocument(studio)).toEqual(before);
});

test('a TopoJSON set whose shapes have no ids draws each region in its own row’s color', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importTable(
    studio,
    'Division,Rate\nNew England,4.1\nMiddle Atlantic,5.2\nPacific,3.3\nMountain,6.4',
  );
  await openUpload(studio);
  await useFile(studio, 'regions.topojson', 'NAME');
  const fills = await regionFills(studio);
  expect([...fills.keys()]).toEqual(['New England', 'Middle Atlantic', 'Pacific', 'Mountain']);
  expect(new Set(fills.values()).size).toBe(4);
});

test('the map saves with its shapes and no region ids, and reopens drawn the same', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await wardsMap(studio);
  const fills = await regionFills(studio);
  const saved = await downloadProject(studio);
  expect(saved.geography.source).toEqual({ kind: 'embedded', name: 'wards' });
  expect(saved.spec.geo.idField).toBe('name');
  expect(
    saved.spec.geo.features.features.map((feature: { id: string; properties: object }) => [
      feature.id,
      feature.properties,
    ]),
  ).toEqual(
    ['Riverside', 'Northgate', 'Old Town', 'Eastfield', 'Harbor'].map((name) => [name, { name }]),
  );
  expect(saved.spec.data.flatMap(Object.keys)).not.toContain('Region id');

  await studio.unmount();
  const reopened = await renderStudio({ project: parseProject(JSON.stringify(saved)) });
  expect(await regionFills(reopened)).toEqual(fills);
});

test('Geography names the uploaded file, and Region names matches the rows again on another field as one undo step', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await importTable(studio, CODE_TABLE);
  await openUpload(studio);
  await useFile(studio, 'wards-extra.geojson', 'ward_id');
  await goToTab(studio, 'Refine');
  const refine = inspector(studio);
  await expect.element(refine.getByText('Uploaded', { exact: true })).toBeVisible();
  await expect.element(refine.getByText('wards-extra', { exact: true })).toBeVisible();
  await expect
    .element(refine.getByText('Your file. Its boundaries are saved in the chart.', { exact: true }))
    .toBeVisible();
  await expect.element(region(studio, 'Riverside: 4.10')).toBeVisible();

  await refine.getByRole('button', { name: /Region names$/ }).click();
  const options = studio.getByRole('listbox').getByRole('option');
  await expect.element(options).toHaveLength(2);
  await studio.getByRole('listbox').getByRole('option', { name: 'name', exact: true }).click();
  await expectUndo(studio, 'Match regions by their name field');
  await expect.element(region(studio, 'Riverside: no data')).toBeVisible();

  await undoButton(studio).click();
  await expect.element(region(studio, 'Riverside: 4.10')).toBeVisible();
});

test('Match fixes a place by hand on uploaded shapes, and a new file keeps the hand matches it still has', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await wardsMap(studio);
  const refine = inspector(studio);
  await expect.element(region(studio, 'Harbor: no data')).toBeVisible();
  await refine.getByRole('combobox', { name: 'Region for Harbour', exact: true }).fill('Harb');
  await studio
    .getByRole('listbox')
    .getByRole('option', { name: /^Harbor/ })
    .click();
  await expectUndo(studio, 'Match “Harbour” to Harbor');
  await expect.element(region(studio, 'Harbor: 2.50')).toBeVisible();

  await uploadFromChange(studio);
  await useFile(studio, wardsWithout('wards-2024.geojson', ['Harbor']), 'name');
  await expectUndo(studio, 'Change the map to wards-2024');
  const dropped =
    'Harbour was matched to Harbor, which is not in wards-2024, so it is unmatched again. Undo brings it back.';
  await expect
    .element(studio.getByRole('status').filter({ hasText: 'unmatched again' }))
    .toHaveTextContent(dropped);
  await expect.element(refine.getByText('wards-2024', { exact: true })).toBeVisible();
  await expect.element(region(studio, 'Harbor: 2.50')).not.toBeInTheDocument();
  await expect.element(region(studio, 'Riverside: 4.10')).toBeVisible();
});

test('a bundled set chosen from Change replaces the upload as one undo step, and Undo brings the upload back', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  await wardsMap(studio, STATE_WARD_TABLE);
  const refine = inspector(studio);
  await expect.element(region(studio, 'Riverside: 4.10')).toBeVisible();
  await refine.getByRole('button', { name: 'Change', exact: true }).click();
  const picker = studio.getByRole('dialog', { name: PICKER_NAME, exact: true });
  const inChart = picker.getByRole('region', { name: 'In this chart', exact: true });
  await expect
    .element(inChart)
    .toHaveTextContent(
      'These boundaries are your ownChoosing a bundled set removes the uploaded boundaries and the places matched by hand. Undo brings both back.wardsIn use (selected)Saved in this chart. Source: your file',
    );
  await picker.getByRole('option', { name: /^US states/ }).click();
  await picker.getByRole('button', { name: 'Use US states', exact: true }).click();
  await expect.element(picker).not.toBeInTheDocument();
  await expectUndo(studio, 'Change the map to US states');
  await expect.element(refine.getByText('US states', { exact: true }).first()).toBeVisible();

  await undoButton(studio).click();
  await expect.element(refine.getByText('wards', { exact: true })).toBeVisible();
  await expect.element(region(studio, 'Riverside: 4.10')).toBeVisible();
});
