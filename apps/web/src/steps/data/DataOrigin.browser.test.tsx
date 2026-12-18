/**
 * The saved OpenData source an author inspects in Data: its datasets, retrieval time, link and
 * query. The acceptance that writes the origin is the assistant's (`find-data-*`); this file covers
 * what Data shows afterwards, that ordinary charts show nothing, and that a replacement clears it.
 */

import '@opendata-ai/openchart-core/styles.css';
import '../../styles/app.css';
import { tableProject } from '@openstudio/core/new-chart';
import { importedFromResult } from '@openstudio/core/opendata/columnar';
import { openDataImportCall } from '@openstudio/core/opendata/import-call';
import type { StudioProject } from '@openstudio/core/project';
import type { DataOrigin as DataOriginSpec } from '@openstudio/core/project-format/types';
import { afterEach, expect, test } from 'vitest';
import { cleanup, render } from 'vitest-browser-react/pure';
import { paste } from '../../test/clipboard';
import { DATASET, proposedData, RESULT, SQL } from '../../test/find-data';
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
function openDataChart(): StudioProject {
  const base = tableProject(importedFromResult(structuredClone(RESULT)));
  const { input } = openDataImportCall(proposedData(), {
    pageUrl: DATASET.pageUrl,
    retrievedAt: RETRIEVED_AT,
  });
  return {
    ...base,
    dataOrigin: input.origin,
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
});

afterEach(cleanup);

test('the query panel lists the saved parameters as JSON beside the query', async () => {
  const view = await render(
    <div className="w-80">
      <DataOrigin
        origin={savedOrigin({
          sql: 'SELECT ? FROM "hud/fair-market-rents"',
          params: [2015, 'Iowa'],
        })}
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
      <DataOrigin origin={savedOrigin({ url: 'ftp://files.example.com/data' })} />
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
