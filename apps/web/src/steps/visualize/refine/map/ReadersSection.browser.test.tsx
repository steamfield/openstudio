/**
 * Refine's Readers section on a symbol map (the 30-city table of `fixtures/symbol-map-project.ts`)
 * and a choropleth (the states table of `fixtures/color-map-project.ts`): the tooltip's columns,
 * the keys each map type draws, and Let readers zoom, each with its undo label and its effect on
 * the saved spec.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import type { StudioProject } from '@openstudio/core/project';
import { mapOf } from '@openstudio/core/spec-kind';
import { expect, test } from 'vitest';
import { expectUndo } from '../../../../test/refine-controls';
import { renderStudio } from '../../../../test/studio';
import { readDocument, type Studio, sectionHead } from '../../../../test/visualize-step';
import { colorMapProject } from './fixtures/color-map-project';
import { symbolMapProject } from './fixtures/symbol-map-project';

const TOOLTIP_HELP = 'Shown columns are included in the data readers can download.';

/** The editor on Refine over `project`, with Readers opened. */
async function openReaders(project: Promise<StudioProject>) {
  const studio = await renderStudio({ project: await project });
  await readersHead(studio).click();
  await expect.element(readersHead(studio)).toHaveAttribute('aria-expanded', 'true');
  return studio;
}

const readersHead = (studio: Studio) => sectionHead(studio, /^Readers/);
const readers = (studio: Studio) => studio.getByRole('tabpanel').getByLabelText(/^Readers/);
const toggle = (studio: Studio, name: string) =>
  readers(studio).getByRole('switch', { name, exact: true });
const undo = (studio: Studio) => studio.getByRole('button', { name: 'Undo', exact: true });
const redo = (studio: Studio) => studio.getByRole('button', { name: 'Redo', exact: true });
const tooltipTrigger = (studio: Studio) =>
  readers(studio).getByRole('button', { name: /Tooltip$/ });

/** Presses a switch by its visible label. */
async function press(studio: Studio, name: string) {
  await readers(studio).getByText(name, { exact: true }).click();
}

/** Opens the Tooltip list and returns its options' names, in order. */
async function tooltipOptions(studio: Studio): Promise<string[]> {
  await tooltipTrigger(studio).click();
  const list = studio.getByRole('listbox');
  await expect.element(list).toBeVisible();
  return list
    .getByRole('option')
    .elements()
    .map((option) => option.textContent ?? '');
}

/** Toggles `names` in the open Tooltip list, then closes it. */
async function toggleTooltip(studio: Studio, ...names: string[]) {
  const list = studio.getByRole('listbox');
  for (const name of names) await list.getByRole('option', { name, exact: true }).click();
  await studio.userEvent.keyboard('{Escape}');
  await expect.element(list).not.toBeInTheDocument();
}

async function savedMap(studio: Studio): Promise<GeoMapSpec> {
  return mapOf(await readDocument(studio)) as GeoMapSpec;
}

test('A symbol map’s tooltip offers its columns, not Region id, and names what the default shows', async () => {
  const studio = await openReaders(symbolMapProject());
  await expect.element(readersHead(studio)).toHaveTextContent('ReadersTooltips and keys');
  await expect
    .element(
      readers(studio).getByText(`Default shows City and Visits. ${TOOLTIP_HELP}`, { exact: true }),
    )
    .toBeVisible();
  expect(await tooltipOptions(studio)).toEqual(['City', 'State', 'Region', 'Lat', 'Lon', 'Visits']);
});

test('Tooltip columns chosen out of order show in list order, one undo step each', async () => {
  const studio = await openReaders(symbolMapProject());
  await tooltipOptions(studio);
  await studio.getByRole('listbox').getByRole('option', { name: 'Visits', exact: true }).click();
  await expectUndo(studio, 'Show Visits in map tooltips');
  await studio.getByRole('listbox').getByRole('option', { name: 'City', exact: true }).click();
  await expectUndo(studio, 'Show City and Visits in map tooltips');
  await studio.userEvent.keyboard('{Escape}');

  await expect.element(tooltipTrigger(studio)).toHaveTextContent('City, Visits');
  expect((await savedMap(studio)).points?.tooltip).toEqual([
    { field: 'City', type: 'nominal' },
    { field: 'Visits', type: 'quantitative' },
  ]);
  await undo(studio).click();
  await expect.element(tooltipTrigger(studio)).toHaveTextContent('Visits');
  await redo(studio).click();
  await expect.element(tooltipTrigger(studio)).toHaveTextContent('City, Visits');
});

test('A one-color symbol map has a size key switch and says why it has no color key', async () => {
  const studio = await openReaders(symbolMapProject());
  await expect.element(toggle(studio, 'Size key')).toBeChecked();
  await expect.element(toggle(studio, 'Color key')).toBeDisabled();
  await expect
    .element(toggle(studio, 'Color key'))
    .toHaveAccessibleDescription('Color symbols by a column to show a color key.');

  await press(studio, 'Size key');
  await expectUndo(studio, 'Hide the size key');
  await expect.element(toggle(studio, 'Size key')).not.toBeChecked();
  expect((await savedMap(studio)).legend).toEqual({ show: false });
  await undo(studio).click();
  await expect.element(toggle(studio, 'Size key')).toBeChecked();
});

test('A symbol map sized and colored by columns shows and hides both keys with one switch', async () => {
  const studio = await openReaders(
    symbolMapProject({ name: 'map.setSymbols', input: { color: { field: 'Region' } } }),
  );
  await expect.element(toggle(studio, 'Size key')).not.toBeInTheDocument();
  await press(studio, 'Size and color keys');
  await expectUndo(studio, 'Hide the size and color keys');
  await expect.element(toggle(studio, 'Size and color keys')).not.toBeChecked();
  await press(studio, 'Size and color keys');
  await expectUndo(studio, 'Show the size and color keys');
});

test('A one-size symbol map says why it has no size key', async () => {
  const studio = await openReaders(
    symbolMapProject({ name: 'map.setSymbols', input: { sizeField: null } }),
  );
  await expect
    .element(toggle(studio, 'Size key'))
    .toHaveAccessibleDescription('Size symbols by a column to show a size key.');
  await expect.element(toggle(studio, 'Size key')).toBeDisabled();
});

test('A choropleth’s Readers has its legend switch and a tooltip without Region id', async () => {
  const studio = await openReaders(colorMapProject());
  await expect.element(readersHead(studio)).toHaveTextContent('ReadersTooltips and legend');
  await expect.element(toggle(studio, 'Size key')).not.toBeInTheDocument();
  expect(await tooltipOptions(studio)).toEqual(['State', 'Rate', 'Zone', 'Share']);
  await toggleTooltip(studio, 'Rate');
  await expectUndo(studio, 'Show Rate in map tooltips');

  await press(studio, 'Legend');
  await expectUndo(studio, 'Hide the legend');
  const map = await savedMap(studio);
  expect([map.legend, map.encoding.tooltip]).toEqual([
    { show: false },
    [{ field: 'Rate', type: 'quantitative' }],
  ]);
});

test.each([
  ['a symbol map', symbolMapProject],
  ['a choropleth', colorMapProject],
])('Let readers zoom turns zoom on for %s, and reads off again after Undo', async (_, project) => {
  const studio = await openReaders(project());
  await expect.element(toggle(studio, 'Let readers zoom')).not.toBeChecked();
  await press(studio, 'Let readers zoom');
  await expectUndo(studio, 'Let readers zoom the map');
  await expect.element(toggle(studio, 'Let readers zoom')).toBeChecked();
  expect((await savedMap(studio)).geo.zoom).toBe(true);
  await press(studio, 'Let readers zoom');
  await expectUndo(studio, 'Stop readers zooming the map');
  await undo(studio).click();
  await undo(studio).click();
  await expect.element(toggle(studio, 'Let readers zoom')).not.toBeChecked();
});

test('Renaming a tooltip column in Data keeps it in the tooltip under its new name', async () => {
  const studio = await openReaders(
    symbolMapProject(
      { name: 'map.setTooltip', input: { fields: ['State', 'Visits'] } },
      { name: 'data.renameColumn', input: { column: 'State', name: 'Province' } },
    ),
  );
  await expect.element(tooltipTrigger(studio)).toHaveTextContent('Province, Visits');
});

test('With no tooltip columns chosen, Tooltip reads Default and names what the default shows', async () => {
  const studio = await openReaders(symbolMapProject());
  await expect.element(tooltipTrigger(studio)).toHaveTextContent('Default');
  await expect
    .element(tooltipTrigger(studio))
    .toHaveAccessibleDescription(`Default shows City and Visits. ${TOOLTIP_HELP}`);
  await tooltipOptions(studio);
  await toggleTooltip(studio, 'State');
  await expect.element(tooltipTrigger(studio)).toHaveTextContent('State');
  await expect.element(tooltipTrigger(studio)).toHaveAccessibleDescription(TOOLTIP_HELP);
});

test('Sizing and coloring symbols by one column names it once in the default tooltip', async () => {
  const studio = await openReaders(
    symbolMapProject({ name: 'map.setSymbols', input: { color: { field: 'Visits' } } }),
  );
  await expect
    .element(tooltipTrigger(studio))
    .toHaveAccessibleDescription(`Default shows City and Visits. ${TOOLTIP_HELP}`);
});

test('A choropleth’s default tooltip is named as each region’s name and its color column', async () => {
  const studio = await openReaders(colorMapProject());
  await expect.element(tooltipTrigger(studio)).toHaveTextContent('Default');
  await expect
    .element(tooltipTrigger(studio))
    .toHaveAccessibleDescription(`Default shows each region’s name and Rate. ${TOOLTIP_HELP}`);
});
