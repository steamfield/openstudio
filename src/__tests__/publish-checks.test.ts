import type { DesignDiagnostic } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { checkContext } from '../steps/publish/checks';
import { exportFormatOptions } from '../steps/publish/export-formats';

function check(overrides: Partial<DesignDiagnostic>): DesignDiagnostic {
  return {
    code: 'contrast',
    severity: 'warning',
    status: 'failed',
    path: '/encoding/color',
    viewport: { width: 768, height: 480 },
    message: 'Two series are hard to tell apart.',
    origin: 'author',
    ...overrides,
  };
}

describe('publish checks', () => {
  it('says an uncheckable check needs context', () => {
    const item = check({
      status: 'uncheckable',
      origin: 'default',
      viewport: { width: 640, height: 400 },
    });
    expect(checkContext(item)).toBe('Needs context · default · At 640 px');
  });

  it('leads a failed check with its severity', () => {
    expect(checkContext(check({}))).toBe('warning · author · At 768 px');
    expect(checkContext(check({ severity: 'error' }))).toMatch(/^error · /);
  });

  it('exports a table as CSV only and a chart as SVG, PNG or CSV', () => {
    expect(exportFormatOptions(true).map((option) => option.value)).toEqual(['csv']);
    expect(exportFormatOptions(false).map((option) => option.value)).toEqual(['svg', 'png', 'csv']);
    expect(exportFormatOptions(false).map((option) => option.label)).toEqual(['SVG', 'PNG', 'CSV']);
  });
});
