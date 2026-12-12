/** Helpers and fixtures shared by the project tests beside it. */
import type { TableSpec } from '@opendata-ai/openchart-core';
import { importDelimited } from './document';

export const rows = importDelimited(
  'place,year,value,upper\nA,2024,10,15\nA,2025,,18\nB,2024,30,32\nB,2025,50,53',
  (() => {
    let id = 0;
    return () => String(++id);
  })(),
);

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
