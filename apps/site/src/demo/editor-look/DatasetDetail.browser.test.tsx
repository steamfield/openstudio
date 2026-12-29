import { useState } from 'react';
import { expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import '../../styles/global.css';
import { DatasetDetail } from './DatasetDetail';

function Detail() {
  const [used, setUsed] = useState(false);
  return (
    <>
      <DatasetDetail
        dataset={{
          ref: 'eia/test',
          provider: 'eia',
          name: 'Energy',
          lastUpdated: 'not-a-date',
          rows: 23_232,
          period: '1900–2025',
          periodYears: [1900, 2025],
          temporalGranularity: 'annual',
          geographicScope: 'national',
          description: 'Energy by country.',
          limitations: ['Some countries have gaps.'],
          columns: [
            { name: 'country', type: 'string', sampleValues: ['World', 'US', 'UK', 'France'] },
            { name: 'year', type: 'integer', sampleValues: [2015] },
            { name: 'other', type: 'unknown', sampleValues: [null] },
          ],
        }}
        onUse={() => setUsed(true)}
      />
      <output aria-label="Used">{used ? 'Energy' : 'None'}</output>
    </>
  );
}
it('shows coverage, limitations and columns before using the selected dataset', async () => {
  const view = await render(<Detail />);
  const detail = view.getByRole('region', { name: 'Dataset detail', exact: true });
  await expect
    .element(detail.getByRole('img', { name: 'Covers 1980 to 2025', exact: true }))
    .toBeVisible();
  expect(
    detail
      .getByRole('row')
      .elements()
      .map((element) => element.textContent),
  ).toEqual([
    'NameTypeSample values',
    'countryTextWorld, US, UK',
    'yearNumber2015',
    'otherunknownnull',
  ]);
  await expect
    .element(detail)
    .toHaveTextContent(
      'EnergyEIARows23,232Period1900–2025EveryannualGeographynationalEnergy by country.LimitationsSome countries have gaps.ColumnsNameTypeSample valuescountryTextWorld, US, UKyearNumber2015otherunknownnullThis creates an empty draft. To get rows, connect OpenData and a model provider in the assistant, press Send, then choose Use this data. Nothing goes to the model until you press Send. You can also paste a table into the draft without connecting.Use this dataset',
    );
  await detail.getByRole('button', { name: 'Use this dataset', exact: true }).click();
  await expect.element(view.getByRole('status', { name: 'Used' })).toHaveTextContent('Energy');
});
