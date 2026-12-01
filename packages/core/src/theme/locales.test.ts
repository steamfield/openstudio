import { SUPPORTED_LOCALES } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { LOCALE_NAMES } from './locales';

it('names exactly the output locales supported by OpenChart', () => {
  expect(Object.keys(LOCALE_NAMES).sort()).toEqual([...SUPPORTED_LOCALES].sort());
});
