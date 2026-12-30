/** Pins raw changes, ties, displayed answers and refusals on prepared tables. */
import { expect, it } from 'vitest';
import { brokenFilterChart } from '../../test/fixtures/broken-recipe';
import { tableSpec } from '../../test/generate/tables-custom';
import { newProject, type StudioProject } from '../project';
import { type CompareInput, compareValues } from './compare';
import { parseComparison } from './tool-specs/compare';

const wide = {
  shape: 'wide',
  label: 'Region',
  start: '2023',
  end: '2024',
  ranking: 'largestGain',
  measure: 'percent',
} as const;
const long = { ...wide, shape: 'long', time: 'Year', value: 'Sales' } as const;
const sales = [
  { Region: 'North', 2023: 80, 2024: 100 },
  { Region: 'South', 2023: 100, 2024: 90 },
  { Region: 'East', 2023: 40, 2024: 60 },
  { Region: 'West', 2023: 0, 2024: 12 },
];
const project = newProject(tableSpec(sales));
const periods = sales.flatMap((row) =>
  [2023, 2024].map((Year) => ({ Region: row.Region, Year, Sales: row[Year as 2023 | 2024] })),
);

function compare(chart: StudioProject, input: CompareInput = wide) {
  const outcome = compareValues(chart, input);
  if (!outcome.ok) throw Error(outcome.message);
  return outcome.comparison;
}

it('computes both changes and excludes zero from percentage leaders', () => {
  expect(compare(project)).toEqual({
    input: wide,
    rows: [
      {
        label: 'North',
        start: 80,
        end: 100,
        absolute: 20,
        percent: 25,
        absoluteText: '+20',
        percentText: '+25%',
      },
      {
        label: 'South',
        start: 100,
        end: 90,
        absolute: -10,
        percent: -10,
        absoluteText: '−10',
        percentText: '−10%',
      },
      {
        label: 'East',
        start: 40,
        end: 60,
        absolute: 20,
        percent: 50,
        absoluteText: '+20',
        percentText: '+50%',
      },
      {
        label: 'West',
        start: 0,
        end: 12,
        absolute: 12,
        percent: null,
        absoluteText: '+12',
        percentText: 'Undefined because 2023 is zero.',
      },
    ],
    leaders: ['East'],
    conclusion: 'East had the largest percentage gain at +50%.',
    omitted: 0,
  });
});

it('returns both absolute leaders even when the table is reordered or stacked', () => {
  for (const [chart, input] of [
    [project, wide],
    [newProject(tableSpec(sales.toReversed())), wide],
    [newProject(tableSpec(periods.toReversed())), long],
  ] as const) {
    const { leaders, conclusion, rows } = compare(chart, { ...input, measure: 'absolute' });
    expect({
      leaders,
      conclusion,
      rows: rows.map((row) => [row.label, row.absolute, row.percent]).sort(),
    }).toEqual({
      leaders: ['East', 'North'],
      conclusion: 'East and North tied for the largest absolute gain at +20.',
      rows: [
        ['East', 20, 50],
        ['North', 20, 25],
        ['South', -10, -10],
        ['West', 12, null],
      ],
    });
  }
});

it('ranks before rounding and tolerates only relative floating point noise', () => {
  const chart = newProject(
    tableSpec([
      { Region: 'Near', 2023: 100, 2024: 110.00001 },
      { Region: 'Lower', 2023: 100, 2024: 110 },
      { Region: 'Noise', 2023: 100, 2024: 110.00001000000002 },
    ]),
  );
  const { leaders, conclusion } = compare(chart);
  expect({ leaders, conclusion }).toEqual({
    leaders: ['Near', 'Noise'],
    conclusion: 'Near and Noise tied for the largest percentage gain at +10%.',
  });
});

it('distinguishes all declines from an unchanged leader and ranks losses', () => {
  const chart = newProject(tableSpec([sales[1], { Region: 'East', 2023: 40, 2024: 30 }]));
  const flat = newProject(tableSpec([sales[1], { Region: 'East', 2023: 40, 2024: 40 }]));
  const summary = ({ leaders, conclusion }: ReturnType<typeof compare>) => ({
    leaders,
    conclusion,
  });
  expect([
    summary(compare(chart)),
    summary(compare(flat)),
    summary(compare(chart, { ...wide, ranking: 'largestDecline' })),
    summary(compare(project, { ...wide, ranking: 'all' })),
  ]).toEqual([
    { leaders: [], conclusion: 'There was no gain. All comparable values declined.' },
    { leaders: ['East'], conclusion: 'There was no gain. East was unchanged.' },
    { leaders: ['East'], conclusion: 'East had the largest percentage decline at −25%.' },
    {
      leaders: [],
      conclusion:
        'East had the largest percentage gain at +50%. South had the largest percentage decline at −10%.',
    },
  ]);
});

it('reports missing cells, negative baselines and omitted labels without inventing a gain', () => {
  const chart = newProject(
    tableSpec([
      { Region: 'A', 2023: null, 2024: 2 },
      { Region: 'B', 2023: -1, 2024: 1 },
      { Region: 'C', 2023: 1, 2024: null },
      { Region: null, 2023: 1, 2024: 8 },
    ]),
  );
  expect(compare(chart)).toEqual({
    input: wide,
    leaders: [],
    conclusion: 'There were no comparable baselines.',
    omitted: 1,
    rows: [
      {
        label: 'A',
        start: null,
        end: 2,
        absolute: null,
        percent: null,
        absoluteText: 'Missing 2023.',
        percentText: 'Undefined because 2023 is missing.',
      },
      {
        label: 'B',
        start: -1,
        end: 1,
        absolute: 2,
        percent: null,
        absoluteText: '+2',
        percentText: 'Undefined because 2023 is negative.',
      },
      {
        label: 'C',
        start: 1,
        end: null,
        absolute: null,
        percent: null,
        absoluteText: 'Missing 2024.',
        percentText: 'Undefined because 2024 is missing.',
      },
    ],
  });
});

it('uses the end column format only after calculating the absolute change', () => {
  const chart = {
    ...project,
    columns: {
      2024: {
        format: {
          type: 'number',
          number: { decimal: '.', group: ',', prefix: '$', suffix: '', parensNegative: true },
        },
      },
    },
  } as const;
  expect(
    compare(chart, { ...wide, measure: 'absolute' }).rows.map((row) => row.absoluteText),
  ).toEqual(['+$20', '($10)', '+$20', '+$12']);
});

it('refuses unknown, hidden, explicitly withheld and nonnumeric fields and a broken recipe', () => {
  const hidden = { ...project, columns: { Region: { hidden: true } } };
  expect([
    compareValues(project, { ...wide, start: 'Missing' }),
    compareValues(hidden, wide),
    compareValues(project, wide, { withheld: ['2024'] }),
    compareValues(project, { ...wide, start: 'Region' }),
    compareValues(brokenFilterChart(), wide),
  ]).toEqual([
    { ok: false, message: 'Choose an available column instead of “Missing”.' },
    { ok: false, message: '“Region” is withheld. Choose another column.' },
    { ok: false, message: '“2024” is withheld. Choose another column.' },
    { ok: false, message: '“Region” is not a number column. Choose a number column.' },
    {
      ok: false,
      message:
        'Showing previous data. Filter needs Region. Repair the recipe before using these rows.',
    },
  ]);
});

it('requires distinct periods present in the table and one observation per label and period', () => {
  const duplicate = {
    ok: false,
    message: 'More than one row has the same label and period. Choose a unique label.',
  };
  const two = { ok: false, message: 'Choose two different periods present in the table.' };
  expect([
    compareValues(project, { ...wide, start: '2024' }),
    compareValues(newProject(tableSpec(periods.filter((row) => row.Year === 2024))), long),
    compareValues(newProject(tableSpec([...periods, periods[0]])), long),
    compareValues(newProject(tableSpec([...sales, sales[0]])), wide),
  ]).toEqual([two, two, duplicate, duplicate]);
});

it('displays differences at operand precision including exponent notation', () => {
  const chart = newProject(
    tableSpec([
      { Region: 'A', 2023: 4.1, 2024: 4.4 },
      { Region: 'B', 2023: 104294.12, 2024: 104828.53 },
      { Region: 'C', 2023: 4.1e-7, 2024: 4.4e-7 },
    ]),
  );
  const { rows, conclusion } = compare(chart, { ...wide, measure: 'absolute' });
  expect(rows.map((row) => [row.absolute, row.absoluteText])).toEqual([
    [4.4 - 4.1, '+0.3'],
    [104828.53 - 104294.12, '+534.41'],
    [4.4e-7 - 4.1e-7, '+3e-8'],
  ]);
  expect(conclusion).toBe('B had the largest absolute gain at +534.41.');
});

it('recognizes equal gains across scales without including a near miss', () => {
  const chart = newProject(
    tableSpec([
      { Region: 'A', 2023: 52104.2, 2024: 52105.4 },
      { Region: 'B', 2023: 2.1, 2024: 3.3 },
      { Region: 'C', 2023: 52104.2, 2024: 52105.39999999 },
    ]),
  );
  const { leaders, conclusion } = compare(chart, { ...wide, measure: 'absolute' });
  expect({ leaders, conclusion }).toEqual({
    leaders: ['A', 'B'],
    conclusion: 'A and B tied for the largest absolute gain at +1.2.',
  });
});

it('scales percentage ties by the baseline even for small changes', () => {
  const chart = newProject(
    tableSpec([
      { Region: 'A', 2023: 1000000, 2024: 1000000.1 },
      { Region: 'B', 2023: 1, 2024: 1.0000001 },
      { Region: 'C', 2023: 1000000, 2024: 1000000.09999999 },
    ]),
  );
  expect(compare(chart).leaders).toEqual(['A', 'B']);
});

it('keeps the sign of tiny percentages in both cells and conclusions', () => {
  const chart = newProject(
    tableSpec([
      { Region: 'A', 2023: 1000000, 2024: 1000040 },
      { Region: 'B', 2023: 1000000, 2024: 999960 },
      { Region: 'C', 2023: 1000000, 2024: 1000000 },
    ]),
  );
  const { rows, conclusion } = compare(chart);
  expect(rows.map((row) => row.percentText)).toEqual([
    'less than +0.01%',
    'between −0.01% and 0%',
    '0%',
  ]);
  expect(conclusion).toBe('A had the largest percentage gain at less than +0.01%.');
  expect(compare(chart, { ...wide, ranking: 'largestDecline' }).conclusion).toBe(
    'B had the largest percentage decline between −0.01% and 0%.',
  );
});

it('refuses to group by the time column', () => {
  expect(compareValues(newProject(tableSpec(periods)), { ...long, label: 'Year' })).toEqual({
    ok: false,
    message: 'Choose a label other than the time column, or choose Single series.',
  });
});

it('explains when a comparison label can be omitted', () => {
  for (const label of [null, '', '  ', 42]) {
    expect(() => parseComparison({ ...long, label })).toThrow(
      'Use a column name for “label”. Leave it out for a single series.',
    );
  }
  expect(() => parseComparison({ ...wide, label: undefined })).toThrow(
    'Use a column name for “label” when comparing two columns.',
  );
  expect(parseComparison({ ...long, label: undefined })).toEqual({
    fields: { ...long, label: undefined },
    forEdit: false,
  });
});

it('rounds high precision differences with the field unit after ranking', () => {
  const spec = tableSpec([
    { Region: 'A', Year: 2023, Sales: 78.12 },
    { Region: 'A', Year: 2024, Sales: 83.8429268292683 },
    { Region: 'B', Year: 2023, Sales: 78.12 },
    { Region: 'B', Year: 2024, Sales: 83.844 },
  ]);
  const chart = newProject({
    ...spec,
    fields: { ...spec.fields, Sales: { type: 'number', unit: 'years' } },
  });
  const { rows, leaders, conclusion } = compare(chart, { ...long, measure: 'absolute' });
  expect({ amounts: rows.map((row) => row.absoluteText), leaders, conclusion }).toEqual({
    amounts: ['+5.72 years', '+5.72 years'],
    leaders: ['B'],
    conclusion: 'B had the largest absolute gain at +5.72 years.',
  });
});

it('a single series uses its axis unit and rounds both values and the difference', () => {
  const chart = newProject({
    mark: 'line',
    data: [
      { Year: '2023', Sales: 75.1234567891011 },
      { Year: '2024', Sales: 76.8893104476377 },
    ],
    encoding: {
      x: { field: 'Year', type: 'ordinal' },
      y: { field: 'Sales', type: 'quantitative', axis: { labelSuffix: ' years' } },
    },
  });
  const { conclusion, rows } = compare(chart, {
    shape: 'long',
    time: 'Year',
    value: 'Sales',
    start: '2023',
    end: '2024',
    measure: 'absolute',
    ranking: 'largestGain',
  });
  expect({ conclusion, changes: rows.map((row) => row.absoluteText) }).toEqual({
    conclusion: 'Sales rose from 75.123 years to 76.889 years, +1.766 years.',
    changes: ['+1.766 years'],
  });
});
