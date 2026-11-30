/** Hand-written data shapes for suggestion and assignment acceptance cases. */
import type { SupportedSpec } from '../spec-kind';
import type { ColumnAssignment, GalleryTypeId } from './types';

/** Expected first suggestion and complete assignment for each input dataset. */
export const ASSIGNMENT_FIXTURES: readonly {
  name: string;
  spec: SupportedSpec;
  first: GalleryTypeId | null;
  assignment: ColumnAssignment;
}[] = [
  {
    name: 'daily sales',
    spec: {
      type: 'table',
      columns: [],
      data: [
        { day: '2024-01-01', sales: 4 },
        { day: '2024-01-02', sales: 6 },
      ],
    },
    first: 'line',
    assignment: { labels: ['day'], values: ['sales'] },
  },
  {
    name: 'monthly rainfall',
    spec: {
      type: 'table',
      columns: [],
      data: [
        { month: '2023-01-01', rain: 3 },
        { month: '2023-02-01', rain: 5 },
      ],
    },
    first: 'line',
    assignment: { labels: ['month'], values: ['rain'] },
  },
  {
    name: 'date after measure',
    spec: {
      type: 'table',
      columns: [],
      data: [
        { score: 1, date: '2022-01-01' },
        { score: 2, date: '2022-02-01' },
      ],
    },
    first: 'line',
    assignment: { labels: ['date'], values: ['score'] },
  },
  {
    name: 'long date series',
    spec: {
      type: 'table',
      columns: [],
      data: [
        { date: '2024-01-01', company: 'A', revenue: 1 },
        { date: '2024-01-01', company: 'B', revenue: 2 },
      ],
    },
    first: 'line',
    assignment: { labels: ['date'], values: ['revenue'], groupBy: ['company'] },
  },
  {
    name: 'regions',
    spec: {
      type: 'table',
      columns: [],
      data: [
        { region: 'West', sales: 5 },
        { region: 'East', sales: 8 },
      ],
    },
    first: 'bar',
    assignment: { labels: ['region'], values: ['sales'] },
  },
  {
    name: 'products',
    spec: {
      type: 'table',
      columns: [],
      data: [
        { product: 'A', units: 4 },
        { product: 'B', units: 7 },
      ],
    },
    first: 'bar',
    assignment: { labels: ['product'], values: ['units'] },
  },
  {
    name: 'measure before category',
    spec: {
      type: 'table',
      columns: [],
      data: [
        { total: 4, town: 'York' },
        { total: 9, town: 'Bath' },
      ],
    },
    first: 'bar',
    assignment: { labels: ['town'], values: ['total'] },
  },
  {
    name: 'repeated categories',
    spec: {
      type: 'table',
      columns: [],
      data: [
        { region: 'West', product: 'A', sales: 2 },
        { region: 'West', product: 'B', sales: 3 },
      ],
    },
    first: 'bar',
    assignment: { labels: ['region'], values: ['sales'] },
  },
  {
    name: 'height and weight',
    spec: {
      type: 'table',
      columns: [],
      data: [
        { height: 160, weight: 60 },
        { height: 170, weight: 70 },
      ],
    },
    first: 'point',
    assignment: { x: ['height'], y: ['weight'] },
  },
  {
    name: 'income and age',
    spec: {
      type: 'table',
      columns: [],
      data: [
        { income: 50, age: 30 },
        { income: 70, age: 40 },
      ],
    },
    first: 'point',
    assignment: { x: ['income'], y: ['age'] },
  },
  {
    name: 'negative measures',
    spec: {
      type: 'table',
      columns: [],
      data: [
        { change: -2, total: 5 },
        { change: 3, total: 7 },
      ],
    },
    first: 'point',
    assignment: { x: ['change'], y: ['total'] },
  },
  {
    name: 'one measure',
    spec: { type: 'table', columns: [], data: [{ score: 4 }, { score: 7 }] },
    first: 'histogram',
    assignment: { values: ['score'] },
  },
  {
    name: 'one signed measure',
    spec: { type: 'table', columns: [], data: [{ change: -1 }, { change: 0 }] },
    first: 'histogram',
    assignment: { values: ['change'] },
  },
  {
    name: 'category and date',
    spec: {
      type: 'table',
      columns: [],
      data: [
        { place: 'A', day: '2024-01-01', total: 2 },
        { place: 'B', day: '2024-01-02', total: 3 },
      ],
    },
    first: 'line',
    assignment: { labels: ['day'], values: ['total'] },
  },
  {
    name: 'date and category',
    spec: {
      type: 'table',
      columns: [],
      data: [
        { day: '2024-01-01', place: 'A', total: 2 },
        { day: '2024-01-02', place: 'B', total: 3 },
      ],
    },
    first: 'line',
    assignment: { labels: ['day'], values: ['total'] },
  },
  {
    name: 'text only',
    spec: { type: 'table', columns: [], data: [{ place: 'A', label: 'North' }] },
    first: null,
    assignment: {},
  },
  {
    name: 'CSV numeric strings',
    spec: {
      type: 'table',
      columns: [],
      data: [
        { place: 'A', total: '12' },
        { place: 'B', total: '13.5' },
      ],
    },
    first: 'bar',
    assignment: { labels: ['place'], values: ['total'] },
  },
  {
    name: 'identity column',
    spec: {
      type: 'table',
      columns: [],
      fields: { id: { role: 'identity', type: 'text' } },
      data: [
        { id: 'a', place: 'A', total: 12 },
        { id: 'b', place: 'B', total: 13 },
      ],
    },
    first: 'bar',
    assignment: { labels: ['place'], values: ['total'] },
  },
  {
    name: 'ten measures',
    spec: {
      type: 'table',
      columns: [],
      data: [{ a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8, i: 9, j: 10 }],
    },
    first: 'point',
    assignment: { x: ['a'], y: ['b'] },
  },
  {
    name: 'authored summarize',
    spec: {
      mark: 'bar',
      encoding: {
        x: { field: 'average', type: 'quantitative' },
        y: { field: 'region', type: 'nominal' },
      },
      data: [
        { region: 'West', amount: 2 },
        { region: 'West', amount: 4 },
        { region: 'East', amount: 8 },
      ],
      transform: [
        { aggregate: [{ op: 'mean', field: 'amount', as: 'average' }], groupby: ['region'] },
      ],
    },
    first: 'bar',
    assignment: { labels: ['region'], values: ['average'] },
  },
];
