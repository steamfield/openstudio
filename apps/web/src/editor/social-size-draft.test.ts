/** Checks the size dialog's field rules and ratio readout over the inputs people type. */
import type { SocialTarget } from '@openstudio/core/social-sizes';
import { describe, expect, it } from 'vitest';
import { draftPixels, sizeDraftErrors, socialRatio } from './social-size-draft';

const NEWSLETTER: SocialTarget = {
  id: 'custom:0b5e2a8c-6f1d-4c3e-9a7b-1d2e3f4a5b6c',
  name: 'Weekend newsletter',
  width: 1600,
  height: 900,
  recipe: 'custom-v1',
};

describe('reading a typed side', () => {
  it.each([
    ['320', 320],
    ['2400', 2400],
    [' 1080 ', 1080],
    ['0640', 640],
  ])('reads %j as %d pixels', (text, pixels) => {
    expect(draftPixels(text)).toBe(pixels);
  });

  it.each([
    '',
    '319',
    '2401',
    '12.5',
    '1e3',
    '+500',
    '-400',
    '1 080',
    '٤٠٠',
    '10000',
  ])('refuses %j', (text) => {
    expect(draftPixels(text)).toBeUndefined();
  });
});

describe('checking a draft', () => {
  const pixels = { width: '1600', height: '900' };

  it('accepts a new name with valid sides', () => {
    expect(sizeDraftErrors({ name: 'Sunday', ...pixels }, [NEWSLETTER])).toEqual({});
  });

  it.each([
    ['', 'Enter a name for this size.'],
    ['   ', 'Enter a name for this size.'],
    ['n'.repeat(49), 'Use at most 48 characters for the name.'],
    ['Weekend\u0000', 'Remove control characters from the name.'],
    ['Weekend\u2066', 'Remove control characters from the name.'],
    ['weekend NEWSLETTER', '“weekend NEWSLETTER” is already a size. Choose another name.'],
    ['TikTok   vertical', '“TikTok vertical” is already a size. Choose another name.'],
  ])('refuses the name %j', (name, message) => {
    expect(sizeDraftErrors({ name, ...pixels }, [NEWSLETTER])).toEqual({ name: message });
  });

  it('accepts 48 characters, counting a character outside the basic plane as one', () => {
    const name = `${'n'.repeat(47)}\u{1F4CA}`;
    expect(sizeDraftErrors({ name, ...pixels }, [])).toEqual({});
  });

  it('lets the size being renamed keep its own name', () => {
    expect(
      sizeDraftErrors({ name: 'Weekend newsletter', ...pixels }, [NEWSLETTER], NEWSLETTER.id),
    ).toEqual({});
  });

  it('names each side that is out of range', () => {
    expect(sizeDraftErrors({ name: 'Sunday', width: '300', height: 'tall' }, [])).toEqual({
      width: 'Use whole pixels from 320 to 2400.',
      height: 'Use whole pixels from 320 to 2400.',
    });
  });
});

it.each([
  [1080, 1350, '4:5'],
  [1080, 1080, '1:1'],
  [720, 1280, '9:16'],
  [1440, 1080, '4:3'],
  [1200, 628, '1.91:1'],
  [1001, 2399, '1:2.40'],
])('shows %d × %d as %s', (width, height, ratio) => {
  expect(socialRatio(width, height)).toBe(ratio);
});
