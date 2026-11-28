import { describe, expect, it } from 'vitest';
import { gridColumns, pageLabel, pageStart, TYPE_OPTIONS } from '../steps/data/grid';

describe('data grid', () => {
  it('offers the three field types with their icons', () => {
    expect(TYPE_OPTIONS).toEqual([
      { value: 'text', label: 'Text', icon: 'text-t' },
      { value: 'number', label: 'Number', icon: 'hash' },
      { value: 'date', label: 'Date', icon: 'calendar-blank' },
    ]);
  });

  it('keeps first-seen column order across sparse rows and drops identity fields', () => {
    const rows = [
      { id: 'a', year: '2023' },
      { id: 'b', value: 3, year: '2024' },
      { region: 'North', id: 'c' },
    ];
    expect(gridColumns(rows, { id: { role: 'identity' } })).toEqual(['year', 'value', 'region']);
    expect(gridColumns(rows)).toEqual(['id', 'year', 'value', 'region']);
  });

  it('starts each page on a multiple of the page size, clamped to the last page', () => {
    expect(pageStart(0, 30)).toBe(0);
    expect(pageStart(1, 30)).toBe(20);
    expect(pageStart(5, 30)).toBe(20);
    expect(pageStart(3, 40)).toBe(20);
    expect(pageStart(2, 0)).toBe(0);
    expect(pageStart(2, 30, 10)).toBe(20);
  });

  it('labels the page range', () => {
    expect(pageLabel(20, 30, 10)).toBe('21–30 of 30');
    expect(pageLabel(20, 30)).toBe('21–30 of 30');
    expect(pageLabel(0, 30)).toBe('1–20 of 30');
    expect(pageLabel(0, 0)).toBe('0–0 of 0');
  });
});
