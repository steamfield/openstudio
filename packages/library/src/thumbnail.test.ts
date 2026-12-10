import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import { newProject } from '@openstudio/core/project';
import { referencePatterns, revenueSpec } from '@openstudio/core/samples/patterns';
import { isSupported } from '@openstudio/core/spec-kind';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { thumbnailFor } from './thumbnail';

const MAX_THUMBNAIL_BYTES = 16 * 1024;

function tableSpec() {
  const pattern = referencePatterns.find((item) => item.id === 'table');
  if (!pattern || !isSupported(pattern.spec)) {
    throw new Error('Expected a supported table pattern.');
  }
  return structuredClone(pattern.spec);
}

describe('thumbnailFor', () => {
  it('draws a chart with a saved size in the thumbnail box', () => {
    const plain = thumbnailFor(newProject(revenueSpec).spec);
    expect(thumbnailFor(newProject({ ...revenueSpec, width: 900, height: 1100 }).spec)).toBe(plain);
    expect(plain).toContain('viewBox="0 0 128 80"');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders SVG text under 16 KB for the revenue sample without its title text', () => {
    const project = newProject(structuredClone(revenueSpec));
    const svg = thumbnailFor(project.spec);
    expect(svg).not.toBeNull();
    const trimmed = svg!.trim();
    expect(trimmed.startsWith('<svg')).toBe(true);
    expect(trimmed.endsWith('</svg>')).toBe(true);
    expect(new TextEncoder().encode(trimmed).length).toBeLessThanOrEqual(MAX_THUMBNAIL_BYTES);
    expect(trimmed).not.toContain('Amazon pulls away from its peers');
    expect(trimmed).not.toContain('Annual revenue');
  });

  it('renders at a requested size, so a larger thumbnail leaves room for the plot', () => {
    const spec = newProject(structuredClone(revenueSpec)).spec;
    expect(thumbnailFor(spec)).toContain('viewBox="0 0 128 80"');
    expect(thumbnailFor(spec, { width: 280, height: 160 })).toContain('viewBox="0 0 280 160"');
  });

  it('hides the theme logo in a library thumbnail', () => {
    const spec = {
      ...structuredClone(revenueSpec),
      // Authored width and height override the 128 by 80 render size. OpenChart draws
      // logos only at width >= BRAND_MIN_WIDTH, so this size lets the test catch a logo.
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
  });

  it('returns null for a table project', () => {
    const project = newProject(tableSpec());
    expect(thumbnailFor(project.spec)).toBeNull();
  });

  it('returns null and logs with the spec kind when rendering throws', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = { ...structuredClone(revenueSpec), data: [] };

    expect(thumbnailFor(broken)).toBeNull();

    const calls = [...warn.mock.calls, ...error.mock.calls];
    expect(calls.length).toBeGreaterThan(0);
    const logged = calls.flat().map(String).join(' ');
    expect(logged).toMatch(/\b(?:chart|line)\b/i);
  });

  it('leaves the spec it is given unchanged', () => {
    const spec = structuredClone(revenueSpec);
    const untouched = structuredClone(spec);
    expect(thumbnailFor(spec)).not.toBeNull();
    expect(spec).toEqual(untouched);
  });

  it('returns null for a map project so the row falls back to the map drawing', () => {
    expect(thumbnailFor(newProject(patternSpec('map')).spec)).toBeNull();
  });

  it('renders a chart at the 2,000-row cap and skips one row over it', () => {
    const atCap = revenueRows(2000);
    const svg = thumbnailFor(atCap);
    expect(svg?.trim().startsWith('<svg')).toBe(true);
    expect(new TextEncoder().encode(svg!).length).toBeLessThanOrEqual(MAX_THUMBNAIL_BYTES);

    expect(thumbnailFor(revenueRows(2001))).toBeNull();
  });
});

function patternSpec(id: string) {
  const pattern = referencePatterns.find((item) => item.id === id);
  if (!pattern || !isSupported(pattern.spec)) {
    throw new Error(`Expected a supported ${id} pattern.`);
  }
  return structuredClone(pattern.spec);
}

/** The revenue sample with its rows repeated to `count`, which still draws well under 16 KB. */
function revenueRows(count: number) {
  const rows = revenueSpec.data;
  const data = Array.from({ length: count }, (_, index) => ({
    ...rows[index % rows.length],
    id: `row-${index}`,
  }));
  return { ...structuredClone(revenueSpec), data };
}
