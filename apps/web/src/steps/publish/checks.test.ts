import type { DesignDiagnostic } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { checkContext, checkMessage } from './checks';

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
});

it.each([
  [
    '3 observations fall outside the y axis domain (auto to 500).',
    '/encoding/y/scale',
    '3 points fall outside the Y axis.',
  ],
  [
    '1 observation falls outside the y axis domain (auto to 500).',
    '/encoding/y/scale',
    '1 point falls outside the Y axis.',
  ],
  [
    '3 observations fall outside the x axis domain (auto to 500).',
    '/encoding/x/scale',
    '3 points fall outside the X axis.',
  ],
  ['Some observations are outside.', '/encoding/y/scale', 'Some observations are outside.'],
])('rewrites outside-domain copy %s', (message, path, expected) => {
  expect(checkMessage(check({ code: 'data.outside-domain', message, path }))).toBe(expected);
});
it('uses Data context only for outside-domain checks', () => {
  expect(checkContext(check({ code: 'data.outside-domain' }))).toBe('Data · At 768 px');
  expect(checkContext(check({}))).toBe('warning · author · At 768 px');
  expect(checkMessage(check({}))).toBe('Two series are hard to tell apart.');
});
