import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { thumbnailFor } from './thumbnail';

const MAX_THUMBNAIL_BYTES = 16 * 1024;

describe('thumbnailFor', () => {
  it('draws a chart with a saved size in the thumbnail box', () => {
    const plain = thumbnailFor(chartProject('line', { refine: 0 }).spec);
    expect(
      thumbnailFor({ ...chartProject('line', { refine: 0 }).spec, width: 900, height: 1100 }),
    ).toBe(plain);
    expect(plain).toContain('viewBox="0 0 128 80"');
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
    expect(trimmed).not.toContain('<text');
    expect(trimmed).toContain('<path');
    // The sample's tallest series should reach the top half even in a compact preview.
    const points = [...trimmed.matchAll(/(?:M|C| )[-.\d]+,([.\d]+)/g)];
    expect(points.some(([, y]) => Number(y) < 40)).toBe(true);
  });

  it('renders at a requested size, so a larger thumbnail leaves room for the plot', () => {
    const spec = chartProject('line', { refine: 0 }).spec;
    expect(thumbnailFor(spec)).toContain('viewBox="0 0 128 80"');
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
    // At the default thumbnail width OpenChart hides even an enabled logo.
    const large = thumbnailFor(spec, { width: 640, height: 420 });
    expect(large).toContain('viewBox="0 0 640 420"');
    expect(large).not.toContain('<image');
  });

  it('returns null for a table project', () => {
    const project = chartProject('table');
    expect(thumbnailFor(project.spec)).toBeNull();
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
