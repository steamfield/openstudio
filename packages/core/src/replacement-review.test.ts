import { expect, it } from 'vitest';
import { after, brokenFilterChart, counter } from '../test/fixtures/broken-recipe';
import { choroplethProject } from '../test/fixtures/map-geographies';
import { filteredPublication } from '../test/fixtures/phase-3-projects';
import { chartProject } from '../test/generate/charts';
import { monthlyRates, springSequence } from '../test/generate/sequence';
import { dataTable } from '../test/generate/tables-custom';
import { importDelimited } from './document';
import { headingChange, reviewReplacement } from './replacement-review';

it('distinguishes changed periods and units from aliases, including tokens inside headings', () => {
  expect(
    [
      ["Who I'm voting for", 'Who I voted for'],
      ['Over 1000', 'Over 1200'],
      ['Mass (g)', 'Mass (kg)'],
      ['Temperature (°F)', 'Temperature (°C)'],
      ['2024', '2025'],
      ['FY2025 income', 'FY2025 earnings'],
      ['Change 2020–2023', 'Change 2020–2024'],
      ['Cost (USD)', 'Cost (€)'],
      ['Distance (km)', 'Distance (mi)'],
      ['Ratio', 'Ratio (%)'],
      ['State', 'District'],
      ['Household', 'Households'],
      ['Q1 2024', 'Q2 2024'],
      ['Revenue ($)', 'Sales (USD)'],
    ].map(([from, to]) => headingChange(from, to)),
  ).toEqual([
    undefined,
    undefined,
    'unit',
    'unit',
    'period',
    undefined,
    'period',
    'unit',
    'unit',
    'unit',
    undefined,
    undefined,
    'period',
    undefined,
  ]);
});

it('names a missing filter input and step while withholding every figure from the previous drawing', () => {
  const before = brokenFilterChart();
  const input = {
    imported: importDelimited('year,value,Area\n2025,100,East', counter()),
    mapping: {},
  };
  const project = after(before, 'data.replaceData', input);
  const notices = [
    'Ignored incoming columns: Area. Use keepExtra to retain them in Data.',
    'Filter (west) needs Region.',
  ];
  expect(reviewReplacement(before, project, input, 'agent')).toEqual({
    codes: ['recipe:west:missing:Region'],
    lines: [
      'Matched columns: year, value.',
      'Showing previous data. Filter needs Region. Repair the recipe before using these rows.',
      ...notices,
      'Drawing and playback paused until preparation succeeds.',
    ],
    notices,
  });
});

it('reports the destination of a period alias and flags old prose without changing it', () => {
  const before = chartProject('bar', {
    refine: 0,
    table: dataTable(
      [
        { State: 'Maryland', '2024': 101652 },
        { State: 'Utah', '2024': 93421 },
      ],
      { roles: { labels: ['State'], values: ['2024'] }, text: { title: 'Income in 2024' } },
    ),
  });
  const input = {
    imported: importDelimited('State,2025\nMaryland,109500\nUtah,96000', counter()),
    mapping: { '2024': '2025' },
  };
  const project = after(before, 'data.replaceData', input);
  const notices = [
    'Values from 2025 will appear under 2024.',
    'Review 2024 in the chart text. It will stay unchanged.',
  ];
  expect(reviewReplacement(before, project, input, 'agent')).toEqual({
    codes: ['period:2024<-2025'],
    notices,
    lines: [
      'Matched columns: State.',
      'Sample from 2025: Maryland · 109,500.',
      ...notices,
      'Preparation current. Base chart draws.',
      'Publish CSV: 2024, State.',
      'Embed: 2024, State.',
      'Get the data: off.',
    ],
  });
});

it('shows returned Texas aliases against real boundaries before a map is replaced', () => {
  const before = choroplethProject({
    rows: [
      { State: 'Texas', Rate: 53 },
      { State: 'Ohio', Rate: 100 },
    ],
  });
  const input = {
    imported: importDelimited('State,Rate\nTexas,21\nTX,32\nOhio,100', counter()),
    mapping: {},
  };
  const project = after(before, 'data.replaceData', input);
  expect(reviewReplacement(before, project, input, 'editor')).toEqual({
    codes: [],
    notices: [],
    lines: [
      'Preparation current. Base chart draws.',
      '3 source rows. 3 of 3 names matched. 1 region with values.',
      'Texas and TX match Texas. A region needs one row to show a value.',
      'Publish CSV: State, Rate.',
      'Embed: State, Rate.',
      'Get the data: off.',
    ],
  });
});

it('reports all playback dependencies separately from a valid drawing and the unpublished story', () => {
  const before = { ...monthlyRates(), sequence: springSequence() };
  const input = {
    imported: importDelimited(
      dataTable(
        before.source
          .filter((row) => row.Region !== 'North')
          .map(({ Date: month, Region, Rate }) => ({ Date: month, Region, Rate })),
      ).csv,
      counter(),
    ),
    mapping: {},
  };
  const project = after(before, 'data.replaceData', input);
  const notices = ['The data changed. Review the wording of point notes in Steps.'];
  expect(reviewReplacement(before, project, input, 'agent')).toEqual({
    codes: ['playback:focus', 'playback:zoom'],
    notices,
    lines: [
      'Matched columns: Date, Region, Rate.',
      ...notices,
      'Preparation current. Base chart draws.',
      'Playback blocked. Static images show the base chart only.',
      'Unverified steps with missing series: zoom.',
      'focus · steps[1].spec.transform[0].filter · The filter matches no visible series. · Choose a visible series from the base chart or remove the filter.',
      'Publish CSV: Date, Region, Rate.',
      'Embed unavailable. Review Publish before exporting.',
      'Get the data: off.',
    ],
  });
});

it('withholds private step predicates from the entire review including the embed check', () => {
  const sequence = springSequence();
  sequence.steps[1].spec = { transform: [{ filter: { field: '_rowId', equal: 'Secret' } }] };
  const before = { ...monthlyRates(), sequence };
  const input = {
    imported: importDelimited(
      'Date,Region,Rate\n2024-01-01,South,12\n2024-02-01,South,32',
      counter(),
    ),
    mapping: {},
  };
  const project = after(before, 'data.replaceData', input);
  const notices = [
    'The data changed. Review the wording of point notes in Steps.',
    'Playback withheld. Check hidden or identity columns in Steps.',
  ];
  expect(reviewReplacement(before, project, input, 'agent')).toEqual({
    codes: ['playback:@withheld'],
    notices,
    lines: [
      'Matched columns: Date, Region, Rate.',
      ...notices,
      'Preparation current. Base chart draws.',
      'Publish CSV: Date, Region, Rate.',
      'Embed: review the sequence in Publish.',
      'Get the data: off.',
    ],
  });
});

it('requires confirmation for a dropped reader selection even when the plot does not use it', () => {
  const before = { ...filteredPublication(), published: { columns: ['Year', 'Rate', 'Note'] } };
  const input = {
    imported: importDelimited('Year,Rate,Region\n2025,25,North', counter()),
    mapping: {},
  };
  const result = reviewReplacement(
    before,
    after(before, 'data.replaceData', input),
    input,
    'agent',
  );
  expect([result.codes, result.notices]).toEqual([
    ['published:Note'],
    ['Removed columns: Note.', 'Note will no longer be in the published data.'],
  ]);
});

it('identifies the lost place column when a map joins by generated region keys', () => {
  const before = choroplethProject({
    rows: [
      { State: 'Texas', Rate: 53 },
      { State: 'Ohio', Rate: 100 },
    ],
  });
  const input = { imported: importDelimited('Rate\n21\n32', counter()), mapping: {} };
  const result = reviewReplacement(
    before,
    after(before, 'data.replaceData', input),
    input,
    'agent',
  );
  expect([result.codes, result.notices]).toEqual([
    ['match:State'],
    ['Removed columns: State.', 'The map will lose its State match column.'],
  ]);
});

it('omits the hidden sample, year and name from both the codes and review', () => {
  const base = filteredPublication();
  const before = after(
    after(base, 'data.renameColumn', { column: 'Note', name: '2024' }),
    'data.setColumnHidden',
    { column: '2024', hidden: true },
  );
  const input = {
    imported: importDelimited('Year,Rate,Region,2025\n2026,25,North,Secret', counter()),
    mapping: { '2024': '2025' },
  };
  const notices = [
    'A withheld column changes period or unit. Ask the author to check the mapping.',
  ];
  expect(
    reviewReplacement(before, after(before, 'data.replaceData', input), input, 'agent'),
  ).toEqual({
    codes: ['period:@withheld-0'],
    notices,
    lines: [
      'Matched columns: Year, Rate, Region.',
      ...notices,
      'Preparation current. Base chart draws.',
      'Publish CSV: Year, Rate.',
      'Embed: Year, Rate.',
      'Get the data: off.',
    ],
  });
});

it('redacts each hidden dependency when dropping columns breaks a recipe and a reader selection', () => {
  const before = {
    ...filteredPublication(),
    columns: { Region: { hidden: true }, Note: { hidden: true } },
    published: { columns: ['Year', 'Rate', 'Note'] },
  };
  const input = { imported: importDelimited('Year,Rate\n2026,25', counter()), mapping: {} };
  const notices = [
    'Region was not in the new data and was removed.',
    'Note was not in the new data and was removed.',
    'A withheld column will leave the published selection.',
    'Filter (north) needs a withheld column.',
  ];
  expect(
    reviewReplacement(before, after(before, 'data.replaceData', input), input, 'agent'),
  ).toEqual({
    codes: ['published:@withheld-3', 'recipe:north:missing:@withheld-0'],
    notices,
    lines: [
      'Matched columns: Year, Rate.',
      'Showing previous data. Filter needs a hidden column. Repair the recipe before using these rows.',
      ...notices,
      'Drawing and playback paused until preparation succeeds.',
    ],
  });
});

it('distinguishes a taken derived output in an already broken draft from a missing input', () => {
  const before = brokenFilterChart();
  before.recipe = [
    {
      id: 'computed:rate',
      kind: 'derive',
      owner: 'data',
      transform: { calculate: { op: '+', field: 'value', field2: 'value' }, as: 'year' },
    },
  ];
  const input = { imported: importDelimited('year,value\n2026,25', counter()), mapping: {} };
  const result = reviewReplacement(
    before,
    after(before, 'data.replaceData', input),
    input,
    'agent',
  );
  expect([result.codes, result.notices]).toEqual([
    ['recipe:computed%3arate:taken:year'],
    ['Derived (computed:rate) cannot overwrite year.'],
  ]);
});

it('requires a base playback acknowledgement when no destination can be checked', () => {
  const before = { ...filteredPublication(), sequence: springSequence() };
  const input = {
    imported: importDelimited('Year,Rate,Region,Note\n2026,25,North,Estimate', counter()),
    mapping: {},
  };
  const result = reviewReplacement(
    before,
    after(before, 'data.replaceData', input),
    input,
    'agent',
  );
  expect(result.codes).toEqual(['playback:@base']);
});

it('avoids a year warning based on a source URL instead of the text people see', () => {
  const before = filteredPublication();
  before.spec.chrome = { source: { href: 'https://example.org/data/2024', text: 'Survey' } };
  const input = {
    imported: importDelimited('Year,Rate,Region,Note 2025\n2026,25,North,Yes', counter()),
    mapping: { 'Note 2024': 'Note 2025' },
  };
  const withYear = after(before, 'data.renameColumn', { column: 'Note', name: 'Note 2024' });
  expect(
    reviewReplacement(withYear, after(withYear, 'data.replaceData', input), input, 'agent').notices,
  ).toEqual(['Values from Note 2025 will appear under Note 2024.']);
});

it('directs authors to Chart type for a missing Columns step input', () => {
  const before = brokenFilterChart();
  before.recipe[0].owner = 'columns';
  const input = { imported: importDelimited('year,value\n2025,100', counter()), mapping: {} };
  const current = after(before, 'data.replaceData', input);
  expect(reviewReplacement(before, current, input, 'agent').notices).toEqual([
    'Filter (west) needs Region.',
    'Choose the missing values again in Chart type.',
  ]);
});
