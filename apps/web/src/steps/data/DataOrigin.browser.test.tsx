/**
 * The saved OpenData source an author inspects in Data: its datasets, retrieval time, link and
 * query. The acceptance that writes the origin is the assistant's (`find-data-*`); this file covers
 * what Data shows afterwards, that ordinary charts show nothing, and that a replacement clears it.
 */

import '@opendata-ai/openchart-core/styles.css';
import '../../styles/app.css';
import { emptyTranscript } from '@openstudio/core/assistant/transcript';
import { newChartFromText, tableProject } from '@openstudio/core/new-chart';
import { acceptedSource } from '@openstudio/core/opendata/accepted-source';
import { importedFromResult } from '@openstudio/core/opendata/columnar';
import { openDataImportCall } from '@openstudio/core/opendata/import-call';
import { applied } from '@openstudio/core/operations/social-layout.test-support';
import type { StudioProject } from '@openstudio/core/project';
import type { DataOrigin as DataOriginSpec } from '@openstudio/core/project-format/types';
import { afterEach, expect, test } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { openStore } from '../../store/open-store';
import { paste } from '../../test/clipboard';
import { downloadProject, filterRows, goToStep, goToTab } from '../../test/data-step';
import { DATASET, proposedData, RESULT, SQL } from '../../test/find-data';
import { editCell } from '../../test/grid';
import { expectUndo } from '../../test/refine-controls';
import { renderStudio } from '../../test/studio';
import { DataOrigin } from './DataOrigin';

const RETRIEVED_AT = '2026-12-02T09:30:00Z';

/** The origin exactly as accepting `proposedData()` writes it, for the chosen retrieval time. */
function savedOrigin(overrides: Partial<DataOriginSpec> = {}): DataOriginSpec {
  const { input } = openDataImportCall(proposedData(), {
    pageUrl: DATASET.pageUrl,
    retrievedAt: RETRIEVED_AT,
  });
  return { ...input.origin, ...overrides };
}

/** A populated OpenData chart: the result's rows with the accepted origin and credit, as import writes them. */
function openDataChart(origin = savedOrigin()): StudioProject {
  const base = tableProject(importedFromResult(structuredClone(RESULT)));
  const { input } = openDataImportCall(proposedData(), {
    pageUrl: DATASET.pageUrl,
    retrievedAt: RETRIEVED_AT,
  });
  return {
    ...base,
    dataOrigin: origin,
    spec: { ...base.spec, chrome: { ...base.spec.chrome, source: input.credit } },
  };
}

function dataSource(studio: Awaited<ReturnType<typeof renderStudio>>) {
  return studio
    .getByRole('region', { name: 'Data', exact: true })
    .getByRole('complementary', { name: 'Recipe and samples' });
}

test('inspecting a reopened OpenData chart shows its datasets, retrieval, link and query', async () => {
  const studio = await renderStudio({ hash: '#/data', project: openDataChart() });
  const aside = dataSource(studio);
  await aside.getByRole('button', { name: 'Data source', exact: true }).click();
  expect(
    aside
      .getByRole('listitem')
      .elements()
      .map((item) => item.textContent),
  ).toEqual(['hud/fair-market-rents']);
  await expect.element(aside.getByText(/^Dec 2, 2026.+09:30 UTC$/)).toBeVisible();
  await expect
    .element(aside.getByRole('link', { name: 'View on OpenData', exact: true }))
    .toHaveAttribute('href', DATASET.pageUrl);
  await aside.getByRole('button', { name: 'Show query', exact: true }).click();
  await expect.element(aside.getByRole('region', { name: 'Query' })).toHaveTextContent(SQL);
  await expect.element(aside.getByRole('region', { name: 'Parameters' })).not.toBeInTheDocument();
});

test('a chart without an OpenData origin shows no Data source section', async () => {
  const studio = await renderStudio({ hash: '#/data' });
  const aside = dataSource(studio);
  await expect.element(aside.getByRole('button', { name: /Recipe/ })).toBeVisible();
  await expect
    .element(aside.getByRole('button', { name: 'Data source', exact: true }))
    .not.toBeInTheDocument();
});

test('replacing the data clears the saved origin and its Data source section', async () => {
  const studio = await renderStudio({ hash: '#/data', project: openDataChart() });
  const before = await downloadProject(studio);
  const aside = dataSource(studio);
  await expect
    .element(aside.getByRole('button', { name: 'Data source', exact: true }))
    .toBeVisible();
  await paste(document.body, 'State,Rent\nIowa,950\nOhio,1000');
  await studio
    .getByRole('dialog', { name: 'Start with your data' })
    .getByRole('button', { name: 'Replace data', exact: true })
    .click();
  await expect
    .element(
      studio.getByRole('region', { name: 'Data', exact: true }).getByText('Iowa', { exact: true }),
    )
    .toBeVisible();
  await expect
    .element(dataSource(studio).getByRole('button', { name: 'Data source', exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(studio.getByRole('region', { name: 'Notification' }))
    .toHaveTextContent(
      'The previous query was removed. The source still says “U.S. Department of Housing and Urban Development”. Edit Source name in Visualize under Annotate.Undo this change',
    );
  await expectUndo(studio, 'Replace data');
  await goToStep(studio, 'Visualize');
  await goToTab(studio, 'Annotate');
  const source = studio.getByRole('textbox', { name: 'Source name', exact: true });
  await expect.element(source).toHaveValue('U.S. Department of Housing and Urban Development');
  await source.fill('Local survey');
  await studio.userEvent.tab();
  expect((await downloadProject(studio)).spec.chrome.source.text).toBe('Local survey');
  const undo = studio.getByRole('button', { name: 'Undo', exact: true });
  await undo.click();
  await undo.click();
  await goToStep(studio, 'Data');
  await aside.getByRole('button', { name: 'Data source', exact: true }).click();
  await aside.getByRole('button', { name: 'Show query', exact: true }).click();
  await expect.element(aside.getByRole('region', { name: 'Query' })).toHaveTextContent(SQL);
  expect(await downloadProject(studio)).toEqual(before);
});

afterEach(cleanup);

test('the query panel lists the saved parameters as JSON beside the query', async () => {
  const view = await render(
    <div className="w-80">
      <DataOrigin
        project={openDataChart(
          savedOrigin({
            sql: 'SELECT ? FROM "hud/fair-market-rents"',
            params: [2015, 'Iowa'],
          }),
        )}
      />
    </div>,
  );
  await view.getByRole('button', { name: 'Show query', exact: true }).click();
  await expect
    .element(view.getByRole('region', { name: 'Query' }))
    .toHaveTextContent('SELECT ? FROM "hud/fair-market-rents"');
  await expect
    .element(view.getByRole('region', { name: 'Parameters' }))
    .toHaveTextContent('[2015,"Iowa"]');
});

test('an origin whose link is not http shows the address as text with no outbound link', async () => {
  const view = await render(
    <div className="w-80">
      <DataOrigin project={openDataChart(savedOrigin({ url: 'ftp://files.example.com/data' }))} />
    </div>,
  );
  await expect
    .element(view.getByText('ftp://files.example.com/data', { exact: true }))
    .toBeVisible();
  await expect
    .element(view.getByRole('link', { name: 'View on OpenData', exact: true }))
    .not.toBeInTheDocument();
  await view.getByRole('button', { name: 'Show query', exact: true }).click();
  await expect
    .element(view.getByRole('link', { name: 'Open in OpenData', exact: true }))
    .not.toBeInTheDocument();
});

function rentByYear(years: number[], where: string) {
  const imported = importedFromResult({
    columns: ['State', 'Year', 'Rent'],
    types: ['VARCHAR', 'INTEGER', 'DOUBLE'],
    rows: years.map((year, i) => [RESULT.rows[i][0], year, RESULT.rows[i][1]]),
  });
  return {
    ...tableProject(imported),
    dataOrigin: savedOrigin({
      sql: `SELECT State, Year, Rent FROM "hud/fair-market-rents" WHERE ${where}`,
    }),
  };
}

test('an unlinked copy distinguishes its saved filter from its visible year', async () => {
  const studio = await renderStudio({ hash: '#/data', project: rentByYear([2024], 'Year = 2023') });
  const aside = dataSource(studio);
  await aside.getByRole('button', { name: 'Data source', exact: true }).click();
  await expect
    .element(aside.getByText('Year: 2023 (unverified filter)', { exact: true }))
    .toBeVisible();
  await expect.element(aside.getByText('Periods shown: 2024', { exact: true })).toBeVisible();
});

function renderAccepted(project: StudioProject) {
  return renderStudio({
    hash: '#/data',
    project,
    beforeMount: async () => {
      const { store } = await openStore();
      const [chart] = await store.list();
      await store.putAssistant(chart.id, {
        sendRows: false,
        transcript: emptyTranscript(),
        acceptedPublicSource: acceptedSource(project),
      });
    },
  });
}

test('a mapped income chart with a year column shows one period and the dollar unit', async () => {
  const chart = applied(
    newChartFromText(`state_name,median_household_income,year
Massachusetts,104828,2024
New Jersey,104294,2024
Maryland,102905,2024
Hawaii,100745,2024
California,100149,2024`),
    [
      {
        name: 'chartType.choose',
        input: {
          type: 'bar',
          assignment: { labels: ['state_name'], values: ['median_household_income'] },
        },
      },
      { name: 'labels.setDataLabels', input: { choice: 'all' } },
      { name: 'labels.setFormat', input: { prefix: '$' } },
    ],
  );
  const dataset = 'census/median-household-income';
  const dataOrigin = savedOrigin({
    datasets: [dataset],
    title: 'State income',
    url: `https://tryopendata.ai/datasets/${dataset}`,
    sql: `SELECT state_name, median_household_income, year FROM "${dataset}" WHERE year = 2024 AND state_name NOT IN ('District of Columbia', 'Puerto Rico') ORDER BY median_household_income DESC LIMIT 5`,
  });
  const studio = await renderAccepted({ ...chart, dataOrigin });
  const aside = dataSource(studio);
  await aside.getByRole('button', { name: 'Data source', exact: true }).click();
  await expect
    .element(aside.getByText('Median household income ($)', { exact: true }))
    .toBeVisible();
  await expect.element(aside.getByText('Year: 2024', { exact: true })).toBeVisible();
  await expect
    .element(aside.getByText('Periods shown: 2024', { exact: true }))
    .not.toBeInTheDocument();
});

test('a chart filter narrows visible years and undoing a cell edit restores the accepted source', async () => {
  const project = rentByYear([2019, 2021], 'Year BETWEEN 2019 AND 2021');
  const studio = await renderAccepted(project);
  const aside = dataSource(studio);
  const source = aside.getByRole('button', { name: 'Data source', exact: true });
  const period = aside.getByText('Filtered to 2019–2021', { exact: true });
  await source.click();
  await expect.element(period).toBeVisible();
  await expect.element(aside.getByText('Periods shown: 2019, 2021', { exact: true })).toBeVisible();
  await filterRows(studio, [{ column: 'State', op: 'equals', value: 'Iowa' }]);
  await expectUndo(studio, 'Filter rows: State = Iowa');
  await expect.element(period).toBeVisible();
  const narrowed = aside.getByText('Periods shown: 2021', { exact: true });
  await expect.element(narrowed).toBeVisible();
  // Undo must recover the filtered chart with the member's original acceptance.
  await editCell(studio, 'Rent', 2, '950');
  await expectUndo(studio, 'Edit Rent, row 2');
  await expect.element(source).not.toBeInTheDocument();
  await studio.getByRole('button', { name: 'Undo', exact: true }).click();
  await source.click();
  await expect.element(period).toBeVisible();
  await expect.element(narrowed).toBeVisible();
  await studio.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect.element(source).not.toBeInTheDocument();
});
