/** Checks that structure schemas never accept inputs their real operation parsers refuse. */
import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { describeToolAgreement } from '../../../test/tool-agreement';
import { operations } from '../../operations/registry';
import {
  type AnyOperationDef,
  OperationInputError,
  type OperationName,
} from '../../operations/types';
import { isPlainObject } from '../../project-format/fields';
import { STRUCTURE_GROUP } from './index';

const EXPECTED_STRUCTURE_OPERATIONS = [
  'annotation.add',
  'annotation.remove',
  'annotation.update',
  'chartType.applyFirstSuggestion',
  'chartType.choose',
  'columns.set',
  'columns.setSmallMultiples',
  'data.clearFilter',
  'data.clearSummary',
  'data.renameColumn',
  'data.setColumnHidden',
  'data.setColumnType',
  'data.setFilter',
  'data.setSummary',
  'document.rename',
  'layout.setHeight',
  'layout.setLogo',
  'layout.setMotion',
  'layout.setWatermark',
  'recipe.clearFilter',
  'recipe.derive',
  'recipe.moveStep',
  'recipe.removeStep',
  'recipe.setFilter',
  'recipe.setSort',
  'recipe.stack',
  'sequence.edit',
  'sequence.remove',
  'sequence.set',
  'table.setPhoneLayout',
  'table.setRowsPerPage',
  'table.setSearch',
  'table.setSort',
  'table.setStickyFirstColumn',
  'table.setTotalRow',
  'table.showColumn',
  'tableColumn.hide',
  'tableColumn.move',
  'tableColumn.moveEarlier',
  'tableColumn.setAlign',
  'tableColumn.setCellVisualization',
  'tableColumn.setFormat',
  'tableColumn.setHeading',
  'tableColumn.setPriority',
  'tableColumn.setSortable',
  'tableColumn.setWidth',
  'text.set',
  'text.setAltText',
  'text.setSourceLink',
  'theme.setDarkMode',
  'theme.setLocale',
  'tooltip.set',
] as const;

function omissions(input: unknown): unknown[] {
  if (Array.isArray(input)) {
    return input.flatMap((value, index) =>
      omissions(value).map((omitted) => input.with(index, omitted)),
    );
  }
  if (!isPlainObject(input)) return [];
  return Object.entries(input).flatMap(([key, value]) => {
    const { [key]: _omitted, ...kept } = input;
    return [kept, ...omissions(value).map((omitted) => ({ ...input, [key]: omitted }))];
  });
}

function parserAccepts(definition: AnyOperationDef, input: unknown): boolean {
  try {
    definition.parse(input);
    return true;
  } catch (cause) {
    if (cause instanceof OperationInputError) return false;
    throw cause;
  }
}

function outcomes(name: OperationName, inputs: readonly unknown[]) {
  const spec = STRUCTURE_GROUP[name];
  if (spec === undefined) throw new Error(`Missing tool spec for ${name}.`);
  const validate = new Ajv2020({ strict: true, allErrors: true }).compile(spec.input);
  return inputs.map((input) => ({
    schema: Boolean(validate(input)),
    parse: parserAccepts(operations[name], input),
  }));
}

type Boundary = [input: unknown, schema: boolean, parse: boolean];

const column = { ref: 'column:Rate' };

const stepId = 'b28a11c1-eae5-41bc-a17a-a3be245b6011';

const numberFormat = {
  type: 'number',
  number: { decimal: ',', group: '.', prefix: '', suffix: '%', parensNegative: true },
};

const comparison = { column: 'Rate', op: 'gte', value: '10' };

const note = { kind: 'text', axis: 'x', x: '2024', y: '10', text: 'Peak' };

const boundaries: Partial<Record<OperationName, Boundary[]>> = {
  'chartType.choose': [
    [{ type: 'custom' }, false, true],
    [{ type: 'map' }, false, true],
    [{ type: 'unknown' }, false, false],
    [{ type: 'bar', assignment: { labels: [], values: ['Rate'] } }, true, true],
    [{ type: 'bar', assignment: { values: [1] } }, false, false],
  ],
  'columns.set': [
    [{ role: 'values', columns: [] }, true, true],
    [{ role: 'values', columns: ['Rate', 1] }, false, false],
    [{ role: 'unknown', columns: [] }, false, false],
  ],
  'data.setColumnType': [
    [{ column: 'Rate', type: 'number', format: numberFormat }, true, true],
    [{ column: 'Name', type: 'text', format: { type: 'text' } }, true, true],
    [{ column: 'Rate', type: 'text', format: numberFormat }, false, false],
    [
      {
        column: 'Rate',
        type: 'number',
        format: { ...numberFormat, number: { ...numberFormat.number, decimal: ';' } },
      },
      false,
      false,
    ],
    [{ column: 'Date', type: 'date', format: { type: 'date', date: 'unknown' } }, false, false],
    [{ column: 'Rate', type: 'number', unreadable: 'unknown' }, false, false],
  ],
  'data.setSummary': [
    [{ groupby: ['Region'], field: '', op: 'count' }, true, true],
    [{ groupby: [], field: '', op: 'count' }, false, true],
    [{ groupby: [1], field: 'Rate', op: 'sum' }, false, false],
    [{ groupby: [], field: 'Rate', op: 'median' }, false, false],
  ],
  'recipe.setFilter': [
    [{ match: 'all', conditions: [comparison] }, true, true],
    [{ match: 'all', conditions: Array.from({ length: 10 }, () => comparison) }, true, true],
    [{ match: 'all', conditions: Array.from({ length: 11 }, () => comparison) }, false, false],
    [{ match: 'all', conditions: [] }, false, false],
    [{ match: 'any', conditions: [{ column: 'Region', op: 'oneOf', values: [] }] }, false, true],
    [
      { match: 'any', conditions: [{ column: 'Region', op: 'oneOf', values: ['North'] }] },
      true,
      true,
    ],
    [{ match: 'any', conditions: [{ column: 'Region', op: 'oneOf', values: [1] }] }, false, false],
    [{ match: 'any', conditions: [{ column: 'Region', op: 'isNotEmpty' }] }, true, true],
    [{ match: 'all', conditions: [{ ...comparison, op: 'unknown' }] }, false, false],
    [{ match: 'all', conditions: [{ ...comparison, value: 10 }] }, false, false],
  ],
  'recipe.setSort': [
    [{ by: [] }, true, true],
    [{ by: [{ column: 'Rate', direction: 'ascending' }] }, true, true],
    [{ by: [{ column: 'Rate', direction: 'asc' }] }, false, false],
    [{ by: [null] }, false, false],
  ],
  'recipe.moveStep': [
    [{ id: stepId, to: -1.5 }, false, true],
    [{ id: stepId, to: 0.5 }, false, true],
    [{ id: stepId, to: 0 }, true, true],
    [{ id: stepId, to: null }, false, false],
  ],
  'recipe.stack': [
    [{ columns: [], key: '', value: '', owner: 'columns' }, false, true],
    [{ columns: ['A', 'B'], key: 'Series', value: 'Value', owner: 'columns' }, false, true],
    [{ columns: ['A'], key: 'Series', value: 'Value' }, false, true],
    [{ columns: ['A', 'A'], key: ' Series ', value: 'Value' }, true, true],
    [{ columns: ['A', 1], key: 'Series', value: 'Value' }, false, false],
    [{ columns: [], key: '', value: '', owner: 'unknown' }, false, false],
  ],
  'table.setRowsPerPage': [
    [{ rowsPerPage: 0 }, true, true],
    [{ rowsPerPage: 1 }, true, true],
    [{ rowsPerPage: Number.MAX_SAFE_INTEGER }, true, true],
    [{ rowsPerPage: -1 }, false, false],
    [{ rowsPerPage: 0.5 }, false, false],
    [{ rowsPerPage: Number.MAX_SAFE_INTEGER + 1 }, false, false],
  ],
  'table.setSort': [
    [{ column: null }, true, true],
    [{ column: 'Rate', direction: 'asc' }, true, true],
    [{ column: 'Rate', direction: 'ascending' }, false, false],
    [{ column: 'Rate' }, false, false],
  ],
  'tableColumn.setWidth': [
    [{ ...column, width: null }, true, true],
    [{ ...column, width: 60 }, true, true],
    [{ ...column, width: 800 }, true, true],
    [{ ...column, width: 59 }, false, false],
    [{ ...column, width: 801 }, false, false],
    [{ ...column, width: 60.5 }, false, false],
  ],
  'tableColumn.setPriority': [
    [{ ...column, priority: 1 }, true, true],
    [{ ...column, priority: 1.5 }, false, false],
  ],
  'tableColumn.move': [
    [{ ...column, to: 0 }, true, true],
    [{ ...column, to: Number.MAX_SAFE_INTEGER }, true, true],
    [{ ...column, to: -1 }, false, false],
    [{ ...column, to: 0.5 }, false, false],
    [{ ...column, to: Number.MAX_SAFE_INTEGER + 1 }, false, false],
    [{ ref: 'column:Rate:annual\nnet', to: 0, columnIndex: 0 }, true, true],
    [{ ...column, to: 0, columnIndex: -1 }, false, false],
    [{ ...column, to: 0, columnIndex: 0.5 }, false, false],
    [{ ...column, to: 0, columnIndex: Number.MAX_SAFE_INTEGER + 1 }, false, false],
    [{ ref: 'column:', to: 0 }, false, false],
    [{ ref: 'annotation:note-1', to: 0 }, false, false],
    [{ ref: { kind: 'column', field: '' }, to: 0 }, false, false],
    [{ ref: { kind: 'column', field: 1 }, to: 0 }, false, false],
  ],
  'annotation.add': [
    [{ draft: note }, true, true],
    [{ draft: { ...note, kind: 'refline', text: '' } }, true, true],
    [{ draft: { ...note, kind: 'range', start: '2020', end: '2024' } }, true, true],
    [{ draft: { ...note, kind: 'range' } }, false, false],
    [{ draft: { ...note, kind: 'unknown' } }, false, false],
    [{ draft: { ...note, x: 2024 } }, false, false],
  ],
  'annotation.update': [
    [{ ref: 'annotation:note:1\npeak', changes: { text: '' } }, true, true],
    [
      {
        ref: { kind: 'annotation', id: 'note-1' },
        changes: {
          label: '',
          phone: 'notes',
          connector: true,
          x1: '0',
          x2: '1',
          y1: '2',
          y2: '3',
          x: '0',
          y: '1',
        },
      },
      true,
      true,
    ],
    [{ ref: 'annotation:', changes: { text: 'Peak' } }, false, false],
    [{ ref: 'column:Rate', changes: { text: 'Peak' } }, false, false],
    [{ ref: { kind: 'annotation', id: '' }, changes: { text: 'Peak' } }, false, false],
    [{ ref: 'annotation:note-1', changes: {} }, false, false],
    [{ ref: 'annotation:note-1', changes: { text: 1 } }, false, false],
    [{ ref: 'annotation:note-1', changes: { phone: 'unknown' } }, false, false],
    [{ ref: 'annotation:note-1', changes: { connector: 1 } }, false, false],
  ],
  'tooltip.set': [
    [{ fields: [] }, true, true],
    [{ fields: [{ field: 'Rate', title: '', format: '' }] }, true, true],
    [{ fields: [{ field: 'Rate', title: 1 }] }, false, false],
    [{ fields: [{ field: 'Rate', format: null }] }, false, false],
    [{ fields: [null] }, false, false],
  ],
};

describe('structure tool specs', () => {
  it('exposes the exact allowlist of 52 structure operations', () => {
    expect(Object.keys(STRUCTURE_GROUP).sort()).toEqual([...EXPECTED_STRUCTURE_OPERATIONS]);
  });

  describeToolAgreement('structure group agreement', STRUCTURE_GROUP);
});

describe('structure schema input boundaries', () => {
  for (const definition of Object.values(operations)) {
    const spec = STRUCTURE_GROUP[definition.name];
    if (spec === undefined) continue;
    const missingFields = spec.examples.accepted.flatMap(omissions);
    if (missingFields.length === 0) continue;
    it(`${definition.name}: omitted fields never make the schema looser than parse`, () => {
      expect(
        outcomes(definition.name, missingFields).map(({ schema, parse }) => !schema || parse),
      ).toEqual(missingFields.map(() => true));
    });
  }
  for (const { name } of Object.values(operations)) {
    const cases = boundaries[name];
    if (cases === undefined) continue;
    it.each(cases)(`${name}: %j has schema=%s parse=%s`, (input, schema, parse) => {
      const observed = outcomes(name, [input]);
      expect(observed).toEqual([{ schema, parse }]);
      expect(observed.map((entry) => !entry.schema || entry.parse)).toEqual([true]);
    });
  }
});

describe('chartType.choose geography', () => {
  const spec = STRUCTURE_GROUP['chartType.choose'];

  it('offers every bundled geography, optional, described for choropleth maps only', () => {
    expect(spec?.input.properties?.geography).toEqual({
      type: 'string',
      enum: ['world-countries', 'us-states', 'us-counties', 'europe-countries'],
      description:
        'The boundary set a choropleth map matches its places to. Required for a choropleth map unless the chart already names one; ignored for every other type.',
    });
    expect(spec?.input.required).toEqual(['type']);
  });

  it('accepts a bundled id and refuses any other value in the schema', () => {
    const validate = new Ajv2020({ strict: true, allErrors: true }).compile(spec?.input ?? {});
    expect(
      [
        { type: 'bar', geography: 'us-states' },
        { type: 'bar' },
        { type: 'bar', geography: 'atlantis' },
        { type: 'bar', geography: 1 },
      ].map((input) => validate(input)),
    ).toEqual([true, true, false, false]);
  });
});
