import { expect, it } from 'vitest';
import { after, brokenFilterChart, counter } from '../test/fixtures/broken-recipe';
import { choroplethProject } from '../test/fixtures/map-geographies';
import { chartProject } from '../test/generate/charts';
import { monthlyRates, springSequence } from '../test/generate/sequence';
import { dataTable } from '../test/generate/tables-custom';
import { importDelimited } from './document';
import { headingChange, reviewReplacement } from './replacement-review';

it('distinguishes changed periods and units from aliases, including tokens inside headings', () => {
  expect(
    [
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
