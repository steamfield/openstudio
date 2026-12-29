/** A cell draft belongs to the observation the author started editing. */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { pendingTableProject } from '@openstudio/core/new-chart';
import { newProject, type StudioProject } from '@openstudio/core/project';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { pastedProject } from '@openstudio/core/test/generate/projects';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { csvParse } from 'd3-dsv';
import { expect, onTestFinished, test } from 'vitest';
import { parseAppRoute } from '../app/routes';
import { openStore } from '../store/open-store';
import { holdAutosave, runPendingAutosave } from '../test/autosave';
import { holdChartLock } from '../test/chart-lock';
import { goToStep } from '../test/data-step';
import { renameDocument, retitled } from '../test/document-menu';
import { cell, editCell, expectCell } from '../test/grid';
import { network } from '../test/network/browser';
import { localRoute, STUDIO_V1 } from '../test/network/studio-server';
import { openedChartId } from '../test/opened-chart-id';
import { renderStudio } from '../test/studio';
import { outsideWrite, type Studio } from './live-changes.test-support';

function transit(rows: string) {
  return pastedProject(dataTable(csvParse(`Month,Bus\n${rows}`)));
}

test('replacing the table while typing keeps the draft off the new first row', async () => {
  const studio = await renderStudio({
    store: 'local',
    hash: '#/data',
    project: transit('Jan,1200\nMay,1590'),
  });
  await cell(studio, 'Bus', 1).dblClick();
  await studio.getByRole('textbox', { name: 'Bus, row 1' }).fill('1799');
  await outsideWrite(studio, transit('May,1590\nJan,1200'));
  await expectCell(studio, 'Month', 1, 'May');
  await studio.userEvent.keyboard('{Enter}');
  await expectCell(studio, 'Bus', 1, '1590');
  await expectCell(studio, 'Bus', 2, '1200');
  await expect.element(studio.getByText(/1799/)).toBeVisible();
});

const CHANGED =
  'The data changed during the edit. Find the cell in the current data and enter the value again.';

const JAN_FIRST = 'Jan,1200\nMay,1590';
const MAY_FIRST = 'May,1590\nJan,1200';

function busEditor(studio: Studio) {
  return studio.getByRole('textbox', { name: 'Bus, row 1', exact: true });
}

function canLeave() {
  return window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
}

/** The recovery warning stays visible alongside any other editor notices. */
function recoveryNotice(studio: Studio) {
  return windowNotice(studio).getByRole('status').filter({ hasText: "wasn't saved." });
}

function windowNotice(studio: Studio) {
  return studio.getByRole('region', { name: 'Notification', exact: true });
}

/** Opens `project` on Data with 1799 typed over the first row's Bus value and not committed. */
async function typing(project: StudioProject = transit(JAN_FIRST), text = '1799') {
  const studio = await renderStudio({ store: 'local', hash: '#/data', project });
  await cell(studio, 'Bus', 1).dblClick();
  await busEditor(studio).fill(text);
  return studio;
}

/** Checks the editor holds the closed draft's text and says nothing about a row. */
async function expectKept(studio: Studio, text = '1799') {
  await expect.element(busEditor(studio)).not.toBeInTheDocument();
  await expect
    .poll(() => recoveryNotice(studio).query()?.textContent)
    .toBe(`“${text}” in Bus wasn't saved.${CHANGED}`);
}

test('keys typed after the table is replaced edit no other cell', async () => {
  const studio = await renderStudio({
    store: 'local',
    hash: '#/data',
    project: transit(JAN_FIRST),
  });
  await cell(studio, 'Bus', 1).click();
  await studio.userEvent.keyboard('17');
  await expect.element(busEditor(studio)).toHaveValue('17');
  await outsideWrite(studio, transit(MAY_FIRST));
  await expectKept(studio, '17');
  await studio.userEvent.keyboard('99{Enter}');
  await expect.element(studio.getByRole('textbox', { name: /^Bus, row/ })).not.toBeInTheDocument();
  await expectKept(studio, '17');
  await expectCell(studio, 'Bus', 1, '1590');
  await expectCell(studio, 'Bus', 2, '1200');
});

test('leaving the cell after the table is replaced writes the draft nowhere', async () => {
  const studio = await typing();
  await outsideWrite(studio, transit(MAY_FIRST));
  await cell(studio, 'Month', 2).click();
  await expectKept(studio);
  await expectCell(studio, 'Bus', 1, '1590');
  await expectCell(studio, 'Bus', 2, '1200');
});

test('renaming the edited column outside keeps the typed text in a notice', async () => {
  const studio = await typing();
  await outsideWrite(studio, pastedProject(dataTable(csvParse(`Month,Coach\n${JAN_FIRST}`))));
  await expectCell(studio, 'Coach', 1, '1200');
  await expectKept(studio);
});

test('removing the edited row outside keeps the typed text in a notice', async () => {
  const studio = await typing(transit(MAY_FIRST));
  await outsideWrite(studio, transit('Jan,1200'));
  await expectCell(studio, 'Bus', 1, '1200');
  await expect.element(cell(studio, 'Bus', 2)).not.toBeInTheDocument();
  await expectKept(studio);
});

test('a map left with no rows outside keeps the typed text above the empty grid', async () => {
  const mapSpec = referencePatterns.find(({ id }) => id === 'map')?.spec;
  if (!mapSpec || !('type' in mapSpec) || mapSpec.type !== 'map') throw new Error('Missing map.');
  const studio = await typing();
  // Only a points-only map can be saved with no source rows.
  const pointsOnly: GeoMapSpec = {
    ...mapSpec,
    data: [],
    points: {
      data: [{ lat: 40, lon: -74 }],
      latitude: { field: 'lat', type: 'quantitative' },
      longitude: { field: 'lon', type: 'quantitative' },
    },
  };
  await outsideWrite(studio, newProject(pointsOnly));
  await expect
    .element(studio.getByText('No observations. Import data to start a visualization.'))
    .toBeVisible();
  await expectKept(studio);
});

test('a chart put back to waiting for data, which closes the grid, moves the text to the notice row', async () => {
  const studio = await typing();
  await outsideWrite(studio, pendingTableProject('Ridership'));
  await expect.element(studio.getByRole('grid', { name: 'Data editor' })).not.toBeInTheDocument();
  await expect
    .poll(() => windowNotice(studio).getByRole('status').query()?.textContent)
    .toBe(`“1799” in Bus wasn't saved.${CHANGED}`);
});

test('an outside title change leaves the draft open, and Enter still commits it', async () => {
  const project = transit(JAN_FIRST);
  const studio = await typing(project);
  await outsideWrite(studio, retitled(project, 'Ridership'));
  await expect
    .element(studio.getByRole('button', { name: 'Ridership, document menu', exact: true }))
    .toBeVisible();
  await expect.element(busEditor(studio)).toHaveValue('1799');
  await expect.element(busEditor(studio)).toHaveFocus();
  await studio.userEvent.keyboard('{Enter}');
  await expectCell(studio, 'Bus', 1, '1799');
  await expectCell(studio, 'Bus', 2, '1590');
  await expect.element(recoveryNotice(studio)).not.toBeInTheDocument();
});

test('a rejected draft closes when its row changes outside and is not tried again', async () => {
  const studio = await typing(transit(JAN_FIRST), '17x');
  await studio.userEvent.keyboard('{Enter}');
  const error = studio.getByRole('group', { name: 'Bus, row 1 error', exact: true });
  await expect.element(error.getByRole('button', { name: 'Read Bus as text' })).toBeVisible();
  await outsideWrite(studio, transit('Jan,1250\nMay,1590'));
  await expectCell(studio, 'Bus', 1, '1250');
  await expect.element(error).not.toBeInTheDocument();
  await expectKept(studio, '17x');
  await studio.userEvent.keyboard('{Enter}');
  await expectCell(studio, 'Bus', 1, '1250');
});

test('refresh protects interrupted cell text until the warning is dismissed', async () => {
  const studio = await typing();
  await outsideWrite(studio, transit(MAY_FIRST));
  await expectKept(studio);
  expect(canLeave()).toBe(false);
  await recoveryNotice(studio)
    .getByRole('button', { name: 'Dismiss notification', exact: true })
    .click();
  await expect.element(recoveryNotice(studio)).not.toBeInTheDocument();
  expect(canLeave()).toBe(true);
});

test('kept text stays through another cell edit until the author dismisses it', async () => {
  const studio = await typing();
  await outsideWrite(studio, transit(MAY_FIRST));
  await expectKept(studio);
  await editCell(studio, 'Bus', 2, '1300');
  await expectCell(studio, 'Bus', 2, '1300');
  await expectKept(studio);
  await recoveryNotice(studio)
    .getByRole('button', { name: 'Dismiss notification', exact: true })
    .click();
  await expect.element(recoveryNotice(studio)).not.toBeInTheDocument();
});

test('kept text shows beside a save conflict and its two choices', async () => {
  const studio = await typing();
  await outsideWrite(studio, transit(MAY_FIRST));
  await expectKept(studio);
  holdAutosave();
  await renameDocument(studio, 'Mine');
  await outsideWrite(studio, retitled(transit(MAY_FIRST), 'Theirs'));
  await runPendingAutosave(studio);
  const keep = windowNotice(studio).getByRole('button', { name: "Keep this tab's version" });
  await expect.element(keep).toBeVisible();
  await expect
    .element(windowNotice(studio).getByRole('button', { name: 'Load the newer version' }))
    .toBeVisible();
  await expectKept(studio);
  await keep.click();
  await expect.element(keep).not.toBeInTheDocument();
  await expectKept(studio);
});

test('kept text follows the author to the next step without naming the old row', async () => {
  const studio = await typing();
  await outsideWrite(studio, transit(MAY_FIRST));
  await expectKept(studio);
  await goToStep(studio, 'Visualize');
  await expect
    .poll(() => windowNotice(studio).getByRole('status').query()?.textContent)
    .toBe(`“1799” in Bus wasn't saved.${CHANGED}`);
});

test('loading the newer revision keeps discarded cell text available on the same chart', async () => {
  const studio = await typing();
  await outsideWrite(studio, transit(MAY_FIRST));
  await expectKept(studio);
  holdAutosave();
  await renameDocument(studio, 'Mine');
  await outsideWrite(studio, retitled(transit(MAY_FIRST), 'Theirs'));
  await runPendingAutosave(studio);
  await windowNotice(studio).getByRole('button', { name: 'Load the newer version' }).click();
  await expect.element(studio.getByRole('button', { name: 'Theirs, document menu' })).toBeVisible();
  await expectCell(studio, 'Bus', 1, '1590');
  await expect
    .element(windowNotice(studio).getByRole('status'))
    .toHaveTextContent(`“1799” in Bus wasn't saved.${CHANGED}`);
});

test('a conflict after leaving Data keeps the cell text alongside both choices', async () => {
  const studio = await typing();
  await outsideWrite(studio, transit(MAY_FIRST));
  await expectKept(studio);
  await goToStep(studio, 'Visualize');
  holdAutosave();
  await renameDocument(studio, 'Mine');
  await outsideWrite(studio, retitled(transit(MAY_FIRST), 'Theirs'));
  await runPendingAutosave(studio);
  const notice = windowNotice(studio);
  await expect
    .element(notice.getByRole('button', { name: 'Load the newer version' }))
    .toBeVisible();
  await expect
    .element(notice.getByRole('button', { name: "Keep this tab's version" }))
    .toBeVisible();
  await expect
    .element(notice.getByRole('status'))
    .toHaveTextContent(`“1799” in Bus wasn't saved.${CHANGED}`);
});

test('losing the lock keeps a typed value without writing it to the read-only chart', async () => {
  const studio = await renderStudio({ hash: '#/data', project: transit(JAN_FIRST) });
  const route = parseAppRoute(location.hash);
  if (route.name !== 'chart') throw new Error('Expected an open chart.');
  await cell(studio, 'Bus', 1).dblClick();
  await busEditor(studio).fill('1799');
  await holdChartLock(route.id, true);
  await expect
    .element(studio.getByText('This chart is open in another tab.', { exact: true }))
    .toBeVisible();
  await expect.element(busEditor(studio)).not.toBeInTheDocument();
  await expect
    .element(studio.getByText("“1799” in Bus wasn't saved.", { exact: true }))
    .toBeVisible();
  await expectCell(studio, 'Bus', 1, '1200');
  expect(canLeave()).toBe(false);
  // The refused edit has its own notice beside this one.
  await recoveryNotice(studio)
    .getByRole('button', { name: 'Dismiss notification', exact: true })
    .click();
  expect(canLeave()).toBe(true);
});

test('two interrupted edits keep both values without a long draft pushing the grid off screen', async () => {
  const first = '7'.repeat(3000);
  const studio = await typing(transit(JAN_FIRST), first);
  await outsideWrite(studio, transit(MAY_FIRST));
  await expectKept(studio, first);
  await cell(studio, 'Bus', 1).dblClick();
  await busEditor(studio).fill('1842');
  await outsideWrite(studio, transit(JAN_FIRST));
  await expect
    .element(recoveryNotice(studio))
    .toHaveTextContent(
      `“${first}” in Bus wasn't saved. “1842” in Bus wasn't saved.Find the cells in the current data and enter the values again.`,
    );
  const warning = recoveryNotice(studio).element();
  expect(warning.scrollWidth).toBe(warning.clientWidth);
  expect(windowNotice(studio).element().clientHeight).toBeLessThan(window.innerHeight / 2);
  await expectCell(studio, 'Bus', 1, '1200');
  await expectCell(studio, 'Bus', 2, '1590');
});

test.each(['rejected', 'interrupted'])(
  'leaving a chart keeps the %s cell text out of history and visible in the library',
  async (kind) => {
    const studio = await typing(transit(JAN_FIRST), '17x');
    if (kind === 'rejected') {
      await studio.userEvent.keyboard('{Enter}');
      await expect.element(busEditor(studio)).toHaveValue('17x');
    } else {
      await outsideWrite(studio, transit(MAY_FIRST));
      await expectKept(studio, '17x');
    }
    await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
    await expect
      .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
      .toBeVisible();
    await expect
      .element(studio.getByText("“17x” in Bus wasn't saved.", { exact: true }))
      .toBeVisible();
    expect(JSON.stringify(history.state)).not.toContain('17x');
  },
);

test('an agent opening another chart keeps both rejected drafts with their own chart names', async () => {
  const studio = await typing(retitled(transit(JAN_FIRST), 'City trips'), '17x');
  if (!studio.local) throw new Error('Expected a local server.');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(busEditor(studio)).toHaveValue('17x');
  await studio.local.mcp('create_chart', {
    title: 'County trips',
    csv: 'Month,Bus\nJan,19\nMay,11',
    image: false,
  });
  await expect
    .element(studio.getByRole('button', { name: 'County trips, document menu' }))
    .toBeVisible();
  await goToStep(studio, 'Data');
  await cell(studio, 'Bus', 1).dblClick();
  await busEditor(studio).fill('83x');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(busEditor(studio)).toHaveValue('83x');
  await studio.getByRole('link', { name: 'OpenStudio', exact: true }).click();
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  await expect
    .poll(() =>
      studio
        .getByRole('status')
        .filter({ hasText: 'Unsaved cell edits' })
        .elements()
        .map((e) => e.textContent),
    )
    .toEqual([
      "Unsaved cell edits in City trips“17x” in Bus wasn't saved.",
      "Unsaved cell edits in County trips“83x” in Bus wasn't saved.",
    ]);
  expect(canLeave()).toBe(false);
  const dismiss = studio.getByRole('button', { name: 'Dismiss notification', exact: true });
  await dismiss.first().click();
  await expect
    .element(studio.getByText("“83x” in Bus wasn't saved.", { exact: true }))
    .toBeVisible();
  expect(canLeave()).toBe(false);
  await dismiss.click();
  await expect.element(dismiss).not.toBeInTheDocument();
  expect(canLeave()).toBe(true);
});

test('dismissing unsaved cell text keeps it out of the next library visit', async () => {
  const studio = await typing(transit(JAN_FIRST), '17x');
  await studio.userEvent.keyboard('{Enter}');
  const home = studio.getByRole('link', { name: 'OpenStudio', exact: true });
  await home.click();
  const draft = studio.getByText("“17x” in Bus wasn't saved.", { exact: true });
  await expect.element(draft).toBeVisible();
  await studio.getByRole('button', { name: 'Dismiss notification', exact: true }).click();
  await expect.element(draft).not.toBeInTheDocument();
  await studio.getByRole('link', { name: 'New chart', exact: true }).click();
  await expect
    .element(studio.getByRole('heading', { name: 'New chart', exact: true }))
    .toBeVisible();
  await home.click();
  await expect
    .element(studio.getByRole('heading', { name: 'All charts', exact: true }))
    .toBeVisible();
  await expect.element(draft).not.toBeInTheDocument();
});

test('kept text protects refresh while the chart reopens, and in the library when it cannot', async () => {
  const studio = await typing();
  await outsideWrite(studio, transit(MAY_FIRST));
  await expectKept(studio);
  holdAutosave();
  await renameDocument(studio, 'Mine');
  await outsideWrite(studio, retitled(transit(MAY_FIRST), 'Theirs'));
  await runPendingAutosave(studio);
  const load = windowNotice(studio).getByRole('button', { name: 'Load the newer version' });
  await expect.element(load).toBeVisible();
  const asked = Promise.withResolvers<void>();
  const answer = Promise.withResolvers<void>();
  onTestFinished(() => answer.resolve());
  const chartPath = `${STUDIO_V1}/charts/${openedChartId()}`;
  network.use(
    localRoute(
      'GET',
      (path) => path === chartPath,
      async () => {
        asked.resolve();
        await answer.promise;
        return new Response(null, { status: 500 });
      },
    ),
  );
  await load.click();
  await asked.promise;
  await expect.element(load).not.toBeInTheDocument();
  expect(canLeave()).toBe(false);
  answer.resolve();
  const kept = studio.getByText("“1799” in Bus wasn't saved.", { exact: true });
  await expect.element(kept).toBeVisible();
  expect(canLeave()).toBe(false);
});

test('refresh protects rejected cell text after switching to another chart', async () => {
  const studio = await renderStudio({
    hash: '#/data',
    project: transit(JAN_FIRST),
    charts: [chartProject('column', { title: 'Other chart' })],
  });
  const { store } = await openStore();
  const other = (await store.list()).find(({ title }) => title === 'Other chart');
  if (!other) throw new Error('Expected the other chart in the library.');
  await cell(studio, 'Bus', 1).dblClick();
  await busEditor(studio).fill('17x');
  await studio.userEvent.keyboard('{Enter}');
  await expect.element(busEditor(studio)).toHaveValue('17x');
  location.hash = `#/chart/${other.id}/data`;
  await expect
    .element(studio.getByRole('button', { name: 'Other chart, document menu' }))
    .toBeVisible();
  expect(canLeave()).toBe(false);
});
