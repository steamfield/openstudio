/** Sorting inputs, exact spec writes and history labels. */
import { expect, test } from 'vitest';
import { run } from '../../test/fixtures/operation-assertions';
import { expectRefineEdit } from '../../test/fixtures/refine-assertions';
import { refineProject } from '../../test/fixtures/refine-projects';

test.each([
  ['value', true, '-x', 'Sort the bars by value, largest first'],
  ['value', false, 'x', 'Sort the bars by value, smallest first'],
  ['name', false, 'ascending', 'Sort the bars by name, A to Z'],
  ['name', true, 'descending', 'Sort the bars by name, Z to A'],
  ['data', false, null, 'Use data order for the bars'],
  ['manual', false, ['Core', 'Acme', 'Beta'], 'Put the bars in a hand-set order'],
] as const)('sorts bars by %s descending %s', (by, descending, sort, label) => {
  expectRefineEdit(
    refineProject('bar'),
    {
      name: 'sorting.setOrder',
      input: { axis: 'y', by, descending, ...(by === 'manual' ? { order: sort } : {}) },
    },
    (chart) => {
      if (chart.encoding.y)
        chart.encoding.y.sort = typeof sort === 'object' && sort !== null ? [...sort] : sort;
    },
    label,
  );
});
test.each([true, false])('column value sort descending %s uses y', (descending) => {
  expectRefineEdit(
    refineProject('column'),
    { name: 'sorting.setOrder', input: { axis: 'x', by: 'value', descending } },
    (chart) => {
      if (chart.encoding.x) chart.encoding.x.sort = descending ? '-y' : 'y';
    },
    `Sort the columns by value, ${descending ? 'largest' : 'smallest'} first`,
  );
});
test.each(['dot', 'lollipop', 'range'] as const)(
  '%s sorting calls its items categories',
  (type) => {
    expectRefineEdit(
      refineProject(type),
      { name: 'sorting.setOrder', input: { axis: 'y', by: 'data', descending: false } },
      (chart) => {
        if (chart.encoding.y) chart.encoding.y.sort = null;
      },
      'Use data order for the categories',
    );
  },
);
test.each(['data', 'manual'] as const)('%s order cannot descend', (by) => {
  expect(
    run(refineProject('bar'), 'sorting.setOrder', {
      axis: 'y',
      by,
      descending: true,
      order: ['Acme', 'Beta', 'Core'],
    }),
  ).toEqual({ ok: false, reason: 'input', message: `“descending” must be false for ${by} order.` });
});
test.each([undefined, ['Acme', 'Beta'], ['Acme', 'Acme', 'Core']].map((order) => ({ order })))(
  'manual order $order must name every category once',
  ({ order }) => {
    expect(
      run(refineProject('bar'), 'sorting.setOrder', {
        axis: 'y',
        by: 'manual',
        descending: false,
        order,
      }),
    ).toEqual({
      ok: false,
      reason: 'input',
      message: '“order” must name every category exactly once.',
    });
  },
);
test('a quantitative axis refuses category sorting', () => {
  expect(
    run(refineProject('column'), 'sorting.setOrder', { axis: 'y', by: 'value', descending: true }),
  ).toEqual({
    ok: false,
    reason: 'refused',
    message: 'Category sorting requires a category field on the vertical axis.',
  });
});
test('line charts refuse sorting through the type guard', () => {
  expect(
    run(refineProject('line'), 'sorting.setOrder', { axis: 'x', by: 'data', descending: false }),
  ).toEqual({ ok: false, reason: 'refused', message: 'Sorting does not apply to a line chart.' });
});
