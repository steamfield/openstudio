/** Pinned data shapes for suggestion and assignment acceptance cases. */

import { dataTable, tableSpec } from '../../test/generate/tables-custom';
import type { SupportedSpec } from '../spec-kind';
import type { ColumnAssignment, GalleryTypeId } from './types';

/** Expected suggestions and assignments when tables supply rows without authored columns. */
export const ASSIGNMENT_FIXTURES: readonly {
  name: string;
  spec: SupportedSpec;
  first: GalleryTypeId | null;
  assignment: ColumnAssignment;
}[] = [
  {
    name: 'daily sales',
    spec: tableSpec(
      [
        { day: '2024-01-01', sales: 4 },
        { day: '2024-01-02', sales: 6 },
      ],
      { columns: [] },
    ),
    first: 'line',
    assignment: { labels: ['day'], values: ['sales'] },
  },
  {
    name: 'monthly rainfall',
    spec: tableSpec(
      [
        { month: '2023-01-01', rain: 3 },
        { month: '2023-02-01', rain: 5 },
      ],
      { columns: [] },
    ),
    first: 'line',
    assignment: { labels: ['month'], values: ['rain'] },
  },
  {
    name: 'date after measure',
    spec: tableSpec(
      [
        { score: 1, date: '2022-01-01' },
        { score: 2, date: '2022-02-01' },
      ],
      { columns: [] },
    ),
    first: 'line',
    assignment: { labels: ['date'], values: ['score'] },
  },
  {
    name: 'long date series',
    spec: tableSpec(
      [
        { date: '2024-01-01', company: 'A', revenue: 1 },
        { date: '2024-01-01', company: 'B', revenue: 2 },
      ],
      { columns: [] },
    ),
    first: 'line',
    assignment: { labels: ['date'], values: ['revenue'], groupBy: ['company'] },
  },
  {
    name: 'regions',
    spec: tableSpec(
      [
        { region: 'West', sales: 5 },
        { region: 'East', sales: 8 },
      ],
      { columns: [] },
    ),
    first: 'bar',
    assignment: { labels: ['region'], values: ['sales'] },
  },
  {
    name: 'products',
    spec: tableSpec(
      [
        { product: 'A', units: 4 },
        { product: 'B', units: 7 },
      ],
      { columns: [] },
    ),
    first: 'bar',
    assignment: { labels: ['product'], values: ['units'] },
  },
  {
    name: 'measure before category',
    spec: tableSpec(
      [
        { total: 4, town: 'York' },
        { total: 9, town: 'Bath' },
      ],
      { columns: [] },
    ),
    first: 'bar',
    assignment: { labels: ['town'], values: ['total'] },
  },
  {
    name: 'repeated categories',
    spec: tableSpec(
      [
        { region: 'West', product: 'A', sales: 2 },
        { region: 'West', product: 'B', sales: 3 },
      ],
      { columns: [] },
    ),
    first: 'bar',
    assignment: { labels: ['region'], values: ['sales'] },
  },
  {
    name: 'height and weight',
    spec: tableSpec(
      [
        { height: 160, weight: 60 },
        { height: 170, weight: 70 },
      ],
      { columns: [] },
    ),
    first: 'point',
    assignment: { x: ['height'], y: ['weight'] },
  },
  {
    name: 'income and age',
    spec: tableSpec(
      [
        { income: 50, age: 30 },
        { income: 70, age: 40 },
      ],
      { columns: [] },
    ),
    first: 'point',
    assignment: { x: ['income'], y: ['age'] },
  },
  {
    name: 'negative measures',
    spec: tableSpec(
      [
        { change: -2, total: 5 },
        { change: 3, total: 7 },
      ],
      { columns: [] },
    ),
    first: 'point',
    assignment: { x: ['change'], y: ['total'] },
  },
  {
    name: 'one measure',
    spec: tableSpec([{ score: 4 }, { score: 7 }], { columns: [] }),
    first: 'histogram',
    assignment: { values: ['score'] },
  },
  {
    name: 'one signed measure',
    spec: tableSpec([{ change: -1 }, { change: 0 }], { columns: [] }),
    first: 'histogram',
    assignment: { values: ['change'] },
  },
  {
    name: 'category and date',
    spec: tableSpec(
      [
        { place: 'A', day: '2024-01-01', total: 2 },
        { place: 'B', day: '2024-01-02', total: 3 },
      ],
      { columns: [] },
    ),
    first: 'line',
    assignment: { labels: ['day'], values: ['total'] },
  },
  {
    name: 'date and category',
    spec: tableSpec(
      [
        { day: '2024-01-01', place: 'A', total: 2 },
        { day: '2024-01-02', place: 'B', total: 3 },
      ],
      { columns: [] },
    ),
    first: 'line',
    assignment: { labels: ['day'], values: ['total'] },
  },
  {
    name: 'text only',
    spec: tableSpec([{ place: 'A', label: 'North' }], { columns: [] }),
    first: null,
    assignment: {},
  },
  {
    name: 'CSV numeric strings',
    spec: tableSpec(
      [
        { place: 'A', total: '12' },
        { place: 'B', total: '13.5' },
      ],
      { columns: [] },
    ),
    first: 'bar',
    assignment: { labels: ['place'], values: ['total'] },
  },
  {
    name: 'identity column',
    spec: tableSpec(
      [
        { id: 'a', place: 'A', total: 12 },
        { id: 'b', place: 'B', total: 13 },
      ],
      { columns: [], fields: { id: { role: 'identity', type: 'text' } } },
    ),
    first: 'bar',
    assignment: { labels: ['place'], values: ['total'] },
  },
  {
    name: 'ten measures',
    spec: tableSpec([{ a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8, i: 9, j: 10 }], {
      columns: [],
    }),
    first: 'point',
    assignment: { x: ['a'], y: ['b'] },
  },
  {
    name: 'authored summarize',
    // The gallery would replace the authored transform or encoding under test.
    spec: {
      mark: 'bar',
      encoding: {
        x: { field: 'average', type: 'quantitative' },
        y: { field: 'region', type: 'nominal' },
      },
      data: dataTable([
        { region: 'West', amount: 2 },
        { region: 'West', amount: 4 },
        { region: 'East', amount: 8 },
      ]).rows,
      transform: [
        { aggregate: [{ op: 'mean', field: 'amount', as: 'average' }], groupby: ['region'] },
      ],
    },
    first: 'bar',
    assignment: { labels: ['region'], values: ['average'] },
  },
];
