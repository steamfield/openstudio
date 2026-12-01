/** Regression coverage for malformed computations and unsupported drafting figures. */
import { expect, it } from 'vitest';
import { withRows } from '../../test/assistant-fixtures';
import { OperationInputError } from '../operations/types';
import { prepareProject } from '../project';
import { computeRows, parseComputeInput } from './compute';
import { checkDraftingCall, checkFigures } from './figures';

it.each([
  { transform: null, field: 'transform' },
  { transform: { filter: { and: 42 } }, field: 'filter.and' },
  { transform: { calculate: { op: 'eval', field: 'Visits' }, as: 'value' }, field: 'op' },
  { transform: { aggregate: 'sum', groupby: [] }, field: 'aggregate' },
  { transform: { joinaggregate: [{ op: 'sum', field: 42, as: 'value' }] }, field: 'field' },
  {
    transform: { window: [{ op: 'lag', field: 'Visits', as: 'previous', offset: 1.5 }], sort: [] },
    field: 'offset',
  },
  { transform: { timeUnit: 'century', field: 'Month', as: 'year' }, field: 'timeUnit' },
  { transform: { bin: { step: 0 }, field: 'Visits', as: 'bucket' }, field: 'bin.step' },
  { transform: { fold: ['Visits'], as: ['key'] }, field: 'as' },
])('refuses malformed transform payloads naming $field', ({ transform, field }) => {
  const parse = () => parseComputeInput({ transforms: [transform] });
  expect(parse).toThrow(OperationInputError);
  expect(parse).toThrow(field);
});

it('computes from prepared rows and reports the total before a requested limit', () => {
  const project = prepareProject(
    withRows([
      { Month: 'A', Visits: 2 },
      { Month: 'B', Visits: 3 },
      { Month: 'C', Visits: 4 },
    ]),
    [
      {
        id: 'keep',
        owner: 'data',
        kind: 'filter',
        match: 'all',
        conditions: [{ column: 'Visits', op: 'gt', value: '2' }],
      },
    ],
  );
  const before = structuredClone(project);
  expect(computeRows(project, { transforms: [], limit: 1 })).toEqual({
    columns: ['Month', 'Visits'],
    rows: [{ Month: 'B', Visits: 3 }],
    totalRows: 2,
    truncated: true,
  });
  expect(project).toEqual(before);
});

it('checks nested predicate fields before executing transforms', () => {
  expect(() =>
    computeRows(withRows([{ Month: 'A', Visits: 2 }]), {
      transforms: [
        {
          filter: {
            or: [{ field: 'Visits', equal: 2 }, { not: { field: 'missing', valid: true } }],
          },
        },
      ],
    }),
  ).toThrow(new OperationInputError('Unknown column “missing”. Use an available column name.'));
});

it('refuses a reference to a column created only by a later transform', () => {
  expect(() =>
    computeRows(withRows([{ Month: 'A', Visits: 2 }]), {
      transforms: [
        { filter: { field: 'double', gt: 1 } },
        { calculate: { op: '*', field: 'Visits', value: 2 }, as: 'double' },
      ],
    }),
  ).toThrow(new OperationInputError('Unknown column “double”. Use an available column name.'));
});

it('uses a column format even when the drafted number has fewer decimals', () => {
  const project = withRows([{ Month: 'A', Visits: 16.25 }]);
  if (!('encoding' in project.spec) || !('y' in project.spec.encoding) || !project.spec.encoding.y)
    throw new Error('Expected y encoding');
  project.spec.encoding.y.format = '.1f';
  expect(checkFigures('Visits were 16', { project, computed: [] })).toEqual({
    ok: false,
    figure: '16',
    message: "The figure “16” is not supported by the chart data or this reply's computations.",
  });
});

it("keeps an unformatted value's own decimals", () => {
  const source = { project: withRows([{ Month: 'A', Visits: 16.25 }]), computed: [] };
  expect(checkFigures('Visits were 16.25', source)).toEqual({ ok: true });
  expect(checkFigures('Visits were 16.3', source)).toEqual({
    ok: false,
    figure: '16.3',
    message: "The figure “16.3” is not supported by the chart data or this reply's computations.",
  });
});

it('checks annotation labels and alt text without treating anchors as prose', () => {
  const source = { project: withRows([{ Month: 'A', Visits: 2 }]), computed: [] };
  for (const call of [
    {
      name: 'annotation.update' as const,
      input: { ref: 'annotation:line', changes: { label: 'Total 999', y: '500' } },
    },
    { name: 'text.setAltText' as const, input: { text: 'Total 999' } },
  ]) {
    expect(checkDraftingCall(call, source)).toEqual({
      ok: false,
      figure: '999',
      message: "The figure “999” is not supported by the chart data or this reply's computations.",
    });
  }
  expect(
    checkDraftingCall(
      { name: 'annotation.update', input: { ref: 'annotation:line', changes: { y: '500' } } },
      source,
    ),
  ).toEqual({ ok: true });
});
