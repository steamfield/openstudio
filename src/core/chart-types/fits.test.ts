import { describe, expect, it } from 'vitest';
import { chartTypeDef } from './registry';
import type { ColumnProfile, GalleryTypeId } from './types';

const profiles: ColumnProfile[] = [
  { numbers: 0, texts: 0, dates: 0, columns: [] },
  { numbers: 1, texts: 0, dates: 0, columns: [{ field: 'n0', type: 'number' }] },
  {
    numbers: 1,
    texts: 1,
    dates: 0,
    columns: [
      { field: 'n0', type: 'number' },
      { field: 't0', type: 'text' },
    ],
  },
  {
    numbers: 1,
    texts: 0,
    dates: 1,
    columns: [
      { field: 'n0', type: 'number' },
      { field: 'd0', type: 'date' },
    ],
  },
  {
    numbers: 2,
    texts: 0,
    dates: 0,
    columns: [
      { field: 'n0', type: 'number' },
      { field: 'n1', type: 'number' },
    ],
  },
  {
    numbers: 2,
    texts: 1,
    dates: 0,
    columns: [
      { field: 'n0', type: 'number' },
      { field: 'n1', type: 'number' },
      { field: 't0', type: 'text' },
    ],
  },
  {
    numbers: 1,
    texts: 2,
    dates: 0,
    columns: [
      { field: 'n0', type: 'number' },
      { field: 't0', type: 'text' },
      { field: 't1', type: 'text' },
    ],
  },
  {
    numbers: 1,
    texts: 1,
    dates: 1,
    columns: [
      { field: 'n0', type: 'number' },
      { field: 't0', type: 'text' },
      { field: 'd0', type: 'date' },
    ],
  },
  {
    numbers: 1,
    texts: 0,
    dates: 2,
    columns: [
      { field: 'n0', type: 'number' },
      { field: 'd0', type: 'date' },
      { field: 'd1', type: 'date' },
    ],
  },
];

const severalValuesWithDate: ColumnProfile = {
  numbers: 2,
  texts: 0,
  dates: 1,
  columns: [
    { field: 'n0', type: 'number' },
    { field: 'n1', type: 'number' },
    { field: 'd0', type: 'date' },
  ],
};

describe('Bars', () => {
  it('bar fits at every numeric, text and date boundary', () => {
    const def = chartTypeDef('bar' satisfies GalleryTypeId);
    if (!def) throw new Error('Missing bar definition');
    expect(profiles.map((profile) => def.fits(profile))).toEqual([
      'Needs one numeric column',
      'Needs a category or date column',
      undefined,
      undefined,
      'Needs a category or date column',
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });
  it('stacked-bar fits at every numeric, text and date boundary', () => {
    const def = chartTypeDef('stacked-bar' satisfies GalleryTypeId);
    if (!def) throw new Error('Missing stacked-bar definition');
    expect([...profiles, severalValuesWithDate].map((profile) => def.fits(profile))).toEqual([
      'Needs one numeric column',
      'Needs several series',
      'Needs several series',
      'Needs several series',
      'Needs several series',
      undefined,
      undefined,
      undefined,
      'Needs several series',
      undefined,
    ]);
  });
  it('grouped-bar fits at every numeric, text and date boundary', () => {
    const def = chartTypeDef('grouped-bar' satisfies GalleryTypeId);
    if (!def) throw new Error('Missing grouped-bar definition');
    expect([...profiles, severalValuesWithDate].map((profile) => def.fits(profile))).toEqual([
      'Needs one numeric column',
      'Needs several series',
      'Needs several series',
      'Needs several series',
      'Needs several series',
      undefined,
      undefined,
      undefined,
      'Needs several series',
      undefined,
    ]);
  });
  it('split-bars fits at every numeric, text and date boundary', () => {
    const def = chartTypeDef('split-bars' satisfies GalleryTypeId);
    if (!def) throw new Error('Missing split-bars definition');
    expect([...profiles, severalValuesWithDate].map((profile) => def.fits(profile))).toEqual([
      'Needs one numeric column',
      'Needs several series',
      'Needs several series',
      'Needs several series',
      'Needs several series',
      undefined,
      undefined,
      undefined,
      'Needs several series',
      undefined,
    ]);
  });
  it('lollipop fits at every numeric, text and date boundary', () => {
    const def = chartTypeDef('lollipop' satisfies GalleryTypeId);
    if (!def) throw new Error('Missing lollipop definition');
    expect(profiles.map((profile) => def.fits(profile))).toEqual([
      'Needs one numeric column',
      'Needs a category column',
      undefined,
      'Needs a category column',
      'Needs a category column',
      undefined,
      undefined,
      undefined,
      'Needs a category column',
    ]);
  });
  it('dot fits at every numeric, text and date boundary', () => {
    const def = chartTypeDef('dot' satisfies GalleryTypeId);
    if (!def) throw new Error('Missing dot definition');
    expect(profiles.map((profile) => def.fits(profile))).toEqual([
      'Needs one numeric column',
      'Needs a category column',
      undefined,
      'Needs a category column',
      'Needs a category column',
      undefined,
      undefined,
      undefined,
      'Needs a category column',
    ]);
  });
  it('range fits at every numeric, text and date boundary', () => {
    const def = chartTypeDef('range' satisfies GalleryTypeId);
    if (!def) throw new Error('Missing range definition');
    expect(profiles.map((profile) => def.fits(profile))).toEqual([
      'Needs one numeric column',
      'Needs two numeric columns and a category column',
      'Needs two numeric columns and a category column',
      'Needs two numeric columns and a category column',
      'Needs two numeric columns and a category column',
      undefined,
      'Needs two numeric columns and a category column',
      'Needs two numeric columns and a category column',
      'Needs two numeric columns and a category column',
    ]);
  });
});

describe('Columns', () => {
  it('column fits at every numeric, text and date boundary', () => {
    const def = chartTypeDef('column' satisfies GalleryTypeId);
    if (!def) throw new Error('Missing column definition');
    expect(profiles.map((profile) => def.fits(profile))).toEqual([
      'Needs one numeric column',
      'Needs a category or date column',
      undefined,
      undefined,
      'Needs a category or date column',
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });
  it('stacked-column fits at every numeric, text and date boundary', () => {
    const def = chartTypeDef('stacked-column' satisfies GalleryTypeId);
    if (!def) throw new Error('Missing stacked-column definition');
    expect([...profiles, severalValuesWithDate].map((profile) => def.fits(profile))).toEqual([
      'Needs one numeric column',
      'Needs several series',
      'Needs several series',
      'Needs several series',
      'Needs several series',
      undefined,
      undefined,
      undefined,
      'Needs several series',
      undefined,
    ]);
  });
  it('grouped-column fits at every numeric, text and date boundary', () => {
    const def = chartTypeDef('grouped-column' satisfies GalleryTypeId);
    if (!def) throw new Error('Missing grouped-column definition');
    expect([...profiles, severalValuesWithDate].map((profile) => def.fits(profile))).toEqual([
      'Needs one numeric column',
      'Needs several series',
      'Needs several series',
      'Needs several series',
      'Needs several series',
      undefined,
      undefined,
      undefined,
      'Needs several series',
      undefined,
    ]);
  });
});

describe('Lines and areas', () => {
  it('line fits at every numeric, text and date boundary', () => {
    const def = chartTypeDef('line' satisfies GalleryTypeId);
    if (!def) throw new Error('Missing line definition');
    expect(profiles.map((profile) => def.fits(profile))).toEqual([
      'Needs one numeric column',
      'Needs a category or date column',
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });
  it('area fits at every numeric, text and date boundary', () => {
    const def = chartTypeDef('area' satisfies GalleryTypeId);
    if (!def) throw new Error('Missing area definition');
    expect(profiles.map((profile) => def.fits(profile))).toEqual([
      'Needs one numeric column',
      'Needs a category or date column',
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });
  it('stacked-area fits at every numeric, text and date boundary', () => {
    const def = chartTypeDef('stacked-area' satisfies GalleryTypeId);
    if (!def) throw new Error('Missing stacked-area definition');
    expect([...profiles, severalValuesWithDate].map((profile) => def.fits(profile))).toEqual([
      'Needs one numeric column',
      'Needs several series',
      'Needs several series',
      'Needs several series',
      'Needs several series',
      undefined,
      undefined,
      undefined,
      'Needs several series',
      undefined,
    ]);
  });
});

describe('Parts of a whole', () => {
  it('pie fits at every numeric, text and date boundary', () => {
    const def = chartTypeDef('pie' satisfies GalleryTypeId);
    if (!def) throw new Error('Missing pie definition');
    expect(profiles.map((profile) => def.fits(profile))).toEqual([
      'Needs one numeric column',
      'Needs a category column',
      undefined,
      'Needs a category column',
      'Needs a category column',
      undefined,
      undefined,
      undefined,
      'Needs a category column',
    ]);
  });
  it('donut fits at every numeric, text and date boundary', () => {
    const def = chartTypeDef('donut' satisfies GalleryTypeId);
    if (!def) throw new Error('Missing donut definition');
    expect(profiles.map((profile) => def.fits(profile))).toEqual([
      'Needs one numeric column',
      'Needs a category column',
      undefined,
      'Needs a category column',
      'Needs a category column',
      undefined,
      undefined,
      undefined,
      'Needs a category column',
    ]);
  });
});

describe('Distribution', () => {
  it('histogram fits at every numeric, text and date boundary', () => {
    const def = chartTypeDef('histogram' satisfies GalleryTypeId);
    if (!def) throw new Error('Missing histogram definition');
    expect(profiles.map((profile) => def.fits(profile))).toEqual([
      'Needs one numeric column',
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });
});

describe('Correlation', () => {
  it('point fits at every numeric, text and date boundary', () => {
    const def = chartTypeDef('point' satisfies GalleryTypeId);
    if (!def) throw new Error('Missing point definition');
    expect(profiles.map((profile) => def.fits(profile))).toEqual([
      'Needs one numeric column',
      'Needs two numeric columns',
      'Needs two numeric columns',
      'Needs two numeric columns',
      undefined,
      undefined,
      'Needs two numeric columns',
      'Needs two numeric columns',
      'Needs two numeric columns',
    ]);
  });
});

describe('Tables and maps', () => {
  it('table fits at every numeric, text and date boundary', () => {
    const def = chartTypeDef('table' satisfies GalleryTypeId);
    if (!def) throw new Error('Missing table definition');
    expect(profiles.map((profile) => def.fits(profile))).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });
});
