import { expect, it } from 'vitest';
import { fixture, withRows } from '../../test/assistant-fixtures';
import { brokenFilterChart } from '../../test/fixtures/broken-recipe';
import { monthlyRates, springSequence } from '../../test/generate/sequence';
import { dataTable } from '../../test/generate/tables-custom';
import { checkDraftingCall, checkFigures, DRAFTING_OPERATIONS, type FigureCheck } from './figures';

const revenue = fixture('revenue');
const source = { project: revenue, computed: [] };
function expectRefusal(result: FigureCheck, figure: string) {
  const escaped = figure.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  expect(result).toEqual({
    ok: false,
    figure,
    message: expect.stringMatching(new RegExp(`(?:“${escaped}”|"${escaped}"|'${escaped}')`)),
  });
}

it('accepts text with no numbers', () => {
  expect(checkFigures('Revenue increased', source)).toEqual({ ok: true });
});

it('accepts a number equal to a data value', () => {
  expect(checkFigures('Revenue was 280', source)).toEqual({ ok: true });
});

it('uses the column display precision and rejects the neighboring displayed value', () => {
  const project = withRows([{ Month: 'January', Visits: 16.25 }]);
  if (!('encoding' in project.spec) || !('y' in project.spec.encoding) || !project.spec.encoding.y)
    throw new Error('Expected y encoding');
  project.spec.encoding.y.format = '.1f';
  const formatted = { project, computed: [] };
  expect(checkFigures('Visits were 16.3', formatted)).toEqual({ ok: true });
  expectRefusal(checkFigures('Visits were 16.2', formatted), '16.2');
});

it('accepts a figure from a computation in the same reply', () => {
  expect(
    checkFigures('Total was 12345', {
      project: revenue,
      computed: [
        {
          columns: ['total'],
          rows: dataTable([{ total: 12345 }]).rows,
          totalRows: 1,
          truncated: false,
        },
      ],
    }),
  ).toEqual({ ok: true });
});

const special = {
  project: withRows([
    { Month: 'January', Visits: 1234 },
    { Month: 'February', Visits: -42 },
    { Month: 'March', Visits: 25 },
  ]),
  computed: [],
};
it.each([
  { text: 'Rate was 25%', name: 'percentage' },
  { text: 'Total was 1,234', name: 'thousands separator' },
  { text: 'Change was -42', name: 'negative number' },
  { text: 'Revenue was $1,234', name: 'currency prefix' },
])('accepts a supported $name', ({ text }) => {
  expect(checkFigures(text, special)).toEqual({ ok: true });
});

it('accepts a year from a date column', () => {
  expect(checkFigures('Revenue in 2019 increased', source)).toEqual({ ok: true });
});

it('refuses an invented number and quotes the figure', () => {
  expectRefusal(checkFigures('Revenue was 9999', source), '9999');
});

it('accepts a number that is part of a column name', () => {
  const project = withRows([{ Month: 'January', Visits: 420, '2025 target': 1 }]);
  expect(checkFigures('The 2025 target was met', { project, computed: [] })).toEqual({ ok: true });
});

it('reads digits joined to capitals as part of a name, never a quantity', () => {
  for (const text of ['QA2 | Regional sales', 'CO2 by state', 'G20 economies', 'QA2'])
    expect(checkFigures(text, source), text).toEqual({ ok: true });
  for (const [text, figure] of [
    ['QA2 | Sales rose 73', '73'],
    ['QA2 | Sales by region, 2031', '2031'],
    ['Revenue was USD73', '73'],
    ['Revenue rose in Q3', '3'],
    ['Revenue in FY31', '31'],
    ['Up A73%', '73%'],
    ['Up A7.5', '7.5'],
    ['Revenue reached A7300', '7300'],
  ])
    expectRefusal(checkFigures(text, source), figure);
});

it('lists the operations carrying reader-facing prose', () => {
  expect([...DRAFTING_OPERATIONS].sort()).toEqual([
    'annotation.add',
    'annotation.update',
    'axis.setTitle',
    `${'document'}.rename`,
    'sequence.edit',
    'sequence.set',
    'tableColumn.setHeading',
    'text.set',
    'text.setAltText',
    'tooltip.set',
  ]);
});

it('passes a non-drafting operation untouched', () => {
  expect(checkDraftingCall({ name: 'chartType.choose', input: { type: 'line' } }, source)).toEqual({
    ok: true,
  });
});

it('refuses invented figures in text.set', () => {
  expectRefusal(
    checkDraftingCall(
      { name: 'text.set', input: { key: 'title', text: 'Revenue was 9999' } },
      source,
    ),
    '9999',
  );
});

it('checks the note text in an annotation.add text draft without an axis', () => {
  expectRefusal(
    checkDraftingCall(
      {
        name: 'annotation.add',
        input: { draft: { kind: 'text', x: '2019-01-01', y: '280', text: 'Revenue was 9999' } },
      },
      source,
    ),
    '9999',
  );
});

it('checks the note text in annotation.update', () => {
  expectRefusal(
    checkDraftingCall(
      {
        name: 'annotation.update',
        input: { ref: 'annotation:peak', changes: { text: 'Revenue was 9999' } },
      },
      source,
    ),
    '9999',
  );
});

it.each([
  [0, '42%'],
  [1, '73%'],
])('refuses invented percentage %s: %s', (value, figure) => {
  expectRefusal(
    checkFigures(`Revenue rose ${figure}`, {
      project: withRows([{ Month: 'January', Visits: value }]),
      computed: [],
    }),
    figure,
  );
});

it('rejects a neighboring computed percentage at integer percentage precision', () => {
  const source = {
    project: withRows([{ Month: 'January', Visits: 0.1 }]),
    computed: [
      {
        columns: ['ratio'],
        rows: [{ ratio: 0.1 / 3 }],
        totalRows: 1,
        truncated: false,
        sources: { ratio: 'Visits' },
      },
    ],
  };
  expect(checkFigures('Rate was 3%', source)).toEqual({ ok: true });
  expectRefusal(checkFigures('Rate was 4%', source), '4%');
});

it('checks reader-facing sequence prose without treating times or predicates as claims', () => {
  const project = monthlyRates();
  const sequence = springSequence();
  const check = () =>
    checkDraftingCall({ name: 'sequence.set', input: { sequence } }, { project, computed: [] });
  expect(check()).toEqual({ ok: true });
  if (!sequence.annotations) throw Error('No annotations');
  Object.assign(sequence.annotations[1], { text: 'April rate was 9999999' });
  expectRefusal(check(), '9999999');
  Object.assign(sequence.annotations[1], { text: 'April low' });
  Object.assign(sequence.annotations[0], { label: 'New high 99229' });
  expectRefusal(check(), '99229');
  expectRefusal(
    checkDraftingCall(
      { name: 'sequence.edit', input: { stepId: 'zoom', name: 'High of 98998' } },
      { project, computed: [] },
    ),
    '98998',
  );
});

it('checks a step ID as prose only when a new step displays it in place of a name', () => {
  const source = { project: monthlyRates(), computed: [] };
  const step = { id: 'High of 98998', atMs: 1000, durationMs: 300, spec: {} };
  const set = (name?: string) =>
    checkDraftingCall(
      {
        name: 'sequence.set',
        input: { sequence: { version: 1, steps: [name ? { ...step, name } : step] } },
      },
      source,
    );
  const insert = (name?: string) =>
    checkDraftingCall(
      {
        name: 'sequence.edit',
        input: {
          stepId: step.id,
          insert: true,
          atMs: step.atMs,
          durationMs: step.durationMs,
          spec: step.spec,
          ...(name ? { name } : {}),
        },
      },
      source,
    );
  expectRefusal(set(), '98998');
  expectRefusal(insert(), '98998');
  expect(set('Focus')).toEqual({ ok: true });
  expect(insert('Focus')).toEqual({ ok: true });
  expect(
    checkDraftingCall({ name: 'sequence.edit', input: { stepId: step.id, atMs: 1100 } }, source),
  ).toEqual({ ok: true });
});

it('refuses to substantiate a figure from the last good picture', () => {
  const broken = { project: brokenFilterChart(), computed: [] };
  expect(checkFigures('Sales were 4', broken)).toEqual({
    ok: false,
    figure: '4',
    message:
      'Showing previous data. Filter needs Region. Repair the recipe before using these rows.',
  });
  expect(checkFigures('Sales in the West', broken)).toEqual({ ok: true });
});
