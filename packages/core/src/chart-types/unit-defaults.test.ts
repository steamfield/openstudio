/** The formats and phone layout a table is given once its columns are known. */
import { expect, it } from 'vitest';
import { tableSpec } from '../../test/generate/tables-custom';
import { importDelimited } from '../document';
import { tableOf } from '../spec-kind';
import { withUnitDefaults } from './unit-defaults';

const imported = importDelimited('State,Rate,Pay,Homes\nOhio,4.5,$12.25,900\nUtah,3.125,$14,1100');
const built = tableSpec(imported.rows, {
  rowKey: imported.key,
  columns: Object.keys(imported.fields).map((key) => ({ key })),
});

/** Each column's format after the defaults are applied. */
function formats(
  spec: typeof built,
  project: Parameters<typeof withUnitDefaults>[1],
): (string | undefined)[] | undefined {
  return tableOf(withUnitDefaults(spec, project))?.columns.map((column) => column.format);
}

it('formats fractions, keeps recognized units and leaves text and whole numbers automatic', () => {
  expect(formats(built, { columns: imported.columns })).toEqual([
    undefined,
    ',.2f',
    'currency',
    undefined,
  ]);
});

it('keeps the format a column has, or had before the rebuild', () => {
  const [state, rate, ...rest] = built.columns;
  const own = { ...built, columns: [state, { ...rate, format: '.3f' }, ...rest] };
  const project = { columns: imported.columns, sourceColumns: [{ key: 'Rate', format: '.0f' }] };
  expect([formats(own, project)?.[1], formats(built, project)?.[1]]).toEqual(['.3f', '.0f']);
});

it('leaves a hidden column alone', () => {
  const columns = { ...imported.columns, Rate: { ...imported.columns?.Rate, hidden: true } };
  expect(formats(built, { columns })?.[1]).toBeUndefined();
});

it('chooses the phone layout again once the formats are known', () => {
  const data = [{ A: 0.123456789, B: 0.123456789, C: 0.123456789, D: 0.123456789 }];
  const columns = Object.keys(data[0]).map((key) => ({ key }));
  const layoutWith = (format: string) =>
    tableOf(
      withUnitDefaults(tableSpec(data, { columns }), {
        sourceColumns: columns.map((column) => ({ ...column, format })),
      }),
    )?.mobileLayout;
  expect([layoutWith('.1f'), layoutWith('.9f')]).toEqual(['scroll', 'priority']);
});
