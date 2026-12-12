/** Helpers and fixtures shared by the project tests beside it. */
import type { TableSpec } from '@opendata-ai/openchart-core';
import { dataTable } from '../test/generate/tables-custom';
import { importDelimited } from './document';

export const rows = importDelimited(
  dataTable([
    { place: 'A', year: '2024', value: '10', upper: '15' },
    { place: 'A', year: '2025', value: '', upper: '18' },
    { place: 'B', year: '2024', value: '30', upper: '32' },
    { place: 'B', year: '2025', value: '50', upper: '53' },
  ]).csv,
  (() => {
    let id = 0;
    return () => String(++id);
  })(),
);

// Keep these authored columns and their settings when reading the table.
export const table: TableSpec = {
  type: 'table',
  data: rows.rows,
  fields: {
    ...Object.fromEntries(Object.entries(rows.fields).map(([key, type]) => [key, { type }])),
    [rows.key]: { type: 'text', role: 'identity' },
  },
  rowKey: rows.key,
  columns: ['place', 'year', 'value', 'upper'].map((key) => ({ key })),
  chrome: { title: 'Our evidence', source: 'Survey' },
  watermark: false,
};

export const viewport = { width: 640, height: 400, onWarn: () => {} };
