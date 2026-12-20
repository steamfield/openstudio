import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import { pendingTableProject } from '@openstudio/core/new-chart';
import { newProject } from '@openstudio/core/project';
import { referencePatterns, revenueSpec } from '@openstudio/core/samples/patterns';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { tableSpec } from '@openstudio/core/test/generate/tables-custom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { thumbnailFor } from './thumbnail';

const MAX_THUMBNAIL_BYTES = 16 * 1024;

describe('thumbnailFor', () => {
  it('draws a chart with a saved size in the thumbnail box', () => {
    const plain = thumbnailFor(chartProject('line', { refine: 0 }).spec);
    expect(
      thumbnailFor({ ...chartProject('line', { refine: 0 }).spec, width: 900, height: 1100 }),
    ).toBe(plain);
    expect(plain).toContain('viewBox="0 0 560 350"');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders SVG text under 16 KB for the revenue sample without its title text', () => {
    // Historical sample's decorations and SVG size are the subject of this case.
    const project = newProject(structuredClone(revenueSpec));
    const svg = thumbnailFor(project.spec);
    expect(svg).not.toBeNull();
    const trimmed = svg!.trim();
    expect(trimmed.startsWith('<svg')).toBe(true);
    expect(trimmed.endsWith('</svg>')).toBe(true);
    expect(new TextEncoder().encode(trimmed).length).toBeLessThanOrEqual(MAX_THUMBNAIL_BYTES);
    expect(trimmed).not.toContain('Amazon pulls away from its peers');
    expect(trimmed).not.toContain('Annual revenue');
    expect(labels(trimmed)).toEqual([
      '2020',
      '2022',
      '2024',
      '100',
      '200',
      '300',
      '400',
      '500',
      '600',
      'Revenue · $ billions',
      'Amazon',
      '$638',
      'Apple',
      '$396',
      'Alphabet',
      '$350',
      'Microsoft',
      '$262',
      'Meta',
      '$164',
    ]);
    expect(trimmed).toContain('<path');
    // The plot must span most of the view, even with the labels present.
    const points = [...trimmed.matchAll(/(?:M|C| )[-.\d]+,([.\d]+)/g)];
    const ys = points.map(([, y]) => Number(y));
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(220);
  });

  it('keeps the suggestion picker at its requested size', () => {
    const spec = chartProject('line', { refine: 0 }).spec;
    expect(thumbnailFor(spec)).toContain('viewBox="0 0 560 350"');
    expect(thumbnailFor(spec, { width: 280, height: 160 })).toContain('viewBox="0 0 280 160"');
  });

  it('hides the theme logo in a library thumbnail', () => {
    const spec = {
      ...chartProject('line', { refine: 0 }).spec,
      // OpenChart uses this authored size when drawing the reference logo.
      width: 640,
      height: 420,
      theme: {
        logo: {
          src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
          height: 16,
        },
      },
    };
    expect(renderStaticSVG(structuredClone(spec), { width: 128, height: 80 })).toContain('<image');
    const svg = thumbnailFor(spec);
    expect(svg).not.toBeNull();
    expect(svg).not.toContain('<image');
    const large = thumbnailFor(spec, { width: 640, height: 420 });
    expect(large).toContain('viewBox="0 0 640 420"');
    expect(large).not.toContain('<image');
  });

  it('leaves room for every bar and its value at library scale', () => {
    const svg = thumbnailFor(chartProject('bar', { refine: 0 }).spec);
    expect(labels(svg)).toEqual([
      '$0',
      '$50k',
      'Maryland',
      'Montana',
      'West Virginia',
      'Pennsylvania',
      'Kentucky',
      'Rhode Island',
      'Tennessee',
      'Louisiana',
      '$81.5k',
      '$74.2k',
      '$72.5k',
      '$69.7k',
      '$69k',
      '$61.4k',
      '$52.8k',
      '$52.8k',
    ]);
    const bars = [...(svg ?? '').matchAll(/<rect [^>]*height="([.\d]+)"[^>]*data-mark="bar"/g)];
    expect(bars.map(([, height]) => Number(height))).toEqual(Array(8).fill(26));
  });

  it('keeps the data marks when a fully labelled chart exceeds the storage budget', () => {
    const sample = referencePatterns.find(({ id }) => id === 'composition');
    if (!sample || 'type' in sample.spec || !('mark' in sample.spec))
      throw new Error('Missing stacked area sample.');
    const svg = thumbnailFor(sample.spec);
    expect(new TextEncoder().encode(svg ?? '').length).toBeLessThanOrEqual(MAX_THUMBNAIL_BYTES);
    const areas = [
      ...(svg ?? '').matchAll(/fill="(#[a-f0-9]+)"[^>]+data-mark="area" data-source="([^"]+)"/g),
    ];
    expect(areas.map(([, color, name]) => [name, color])).toEqual([
      ['Oil', '#005f9a'],
      ['Natural Gas', '#be0600'],
      ['Coal', '#00a282'],
      ['Renewables', '#d447d2'],
      ['Nuclear', '#c08400'],
    ]);
  });

  it('shows a sorted first page of a table without totals or chrome and preserves the full spec', () => {
    const { spec } = chartProject('table', { refine: 0 });
    if (!('type' in spec) || spec.type !== 'table') throw new Error('Expected a table.');
    const table = {
      ...spec,
      columns: spec.columns.slice(0, 2),
      sort: { column: 'Country', direction: 'asc' as const },
      totalRow: true,
    };
    const untouched = structuredClone(table);
    const svg = thumbnailFor(table);
    expect(labels(svg)).toEqual([
      'COUNTRY',
      'REGION',
      'Belgium',
      'Europe',
      'Chile',
      'Americas',
      'China',
      'Asia',
      'Czechia',
      'Europe',
      'Germany',
      'Europe',
    ]);
    expect(new TextEncoder().encode(svg ?? '').length).toBeLessThanOrEqual(MAX_THUMBNAIL_BYTES);
    expect(table).toEqual(untouched);
  });

  it('keeps the default sort and its bar in a six-column excerpt of a wider table', () => {
    const spec = tableSpec([
      { Town: 'Oak', A: 1, B: 2, C: 3, D: 4, E: 5, Visits: 1 },
      { Town: 'Pine', A: 6, B: 7, C: 8, D: 9, E: 10, Visits: 8 },
    ]);
    spec.columns[6].bar = {};
    expect(labels(thumbnailFor(spec))).toEqual([
      'TOWN',
      'A',
      'B',
      'C',
      'D',
      'VISITS',
      'Pine',
      '6',
      '7',
      '8',
      '9',
      '8',
      'Oak',
      '1',
      '2',
      '3',
      '4',
      '1',
    ]);
  });

  it('uses the table sketch while waiting for the first data', () => {
    expect(thumbnailFor(pendingTableProject('Enrollment').spec)).toBeNull();
  });

  it('returns null and logs with the spec kind when rendering throws', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    // Deliberately invalid empty data must fail rendering and log the chart kind.
    const broken = { ...chartProject('line', { refine: 0 }).spec, data: [] };

    expect(thumbnailFor(broken)).toBeNull();

    const calls = [...warn.mock.calls, ...error.mock.calls];
    expect(calls.length).toBeGreaterThan(0);
    const logged = calls.flat().map(String).join(' ');
    expect(logged).toMatch(/\b(?:chart|line)\b/i);
  });

  it('leaves the spec it is given unchanged', () => {
    const spec = chartProject('line', { rows: 20, series: 5, refine: 0 }).spec;
    const untouched = structuredClone(spec);
    expect(thumbnailFor(spec)).not.toBeNull();
    expect(spec).toEqual(untouched);
  });

  it('returns null for a map project so the row falls back to the map drawing', () => {
    expect(thumbnailFor(chartProject('choropleth').spec)).toBeNull();
  });

  it('renders a chart at the 2,000-row cap and skips one row over it', () => {
    const atCap = repeatedRows(2000);
    const svg = thumbnailFor(atCap);
    expect(svg?.trim().startsWith('<svg')).toBe(true);
    expect(new TextEncoder().encode(svg!).length).toBeLessThanOrEqual(MAX_THUMBNAIL_BYTES);

    expect(thumbnailFor(repeatedRows(2001))).toBeNull();
  });
});

/** Repeated x values keep SVG small, so the exact 2,000-row guard is tested independently of bytes. */
function repeatedRows(count: number) {
  const project = chartProject('line', { rows: 20, series: 5, refine: 0 });
  const spec = project.spec;
  const key = project.sourceKey;
  if (!key) throw new Error('Expected generated row identities.');
  const rows = spec.data;
  const data = Array.from({ length: count }, (_, index) => ({
    ...rows[index % rows.length],
    [key]: `row-${index}`,
  }));
  return { ...spec, data };
}

function labels(svg: string | null): string[] {
  return [...(svg ?? '').matchAll(/<text\b[^>]*>([^<]+)<\/text>/g)].map(([, label]) => label);
}
