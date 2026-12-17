/** Checks reading, writing and editing the stored personal size list, without browser storage. */
import type { SocialTarget } from '@openstudio/core/social-sizes';
import { describe, expect, it } from 'vitest';
import {
  parseSocialPresets,
  presetConflict,
  SocialPresetConflictError,
  serializeSocialPresets,
  withPresetAdded,
  withPresetRemoved,
  withPresetRenamed,
} from './social-preset-records';

const NEWSLETTER: SocialTarget = {
  id: 'custom:0b5e2a8c-6f1d-4c3e-9a7b-1d2e3f4a5b6c',
  name: 'Weekend newsletter',
  width: 1600,
  height: 900,
  recipe: 'custom-v1',
};
const BANNER: SocialTarget = {
  id: 'custom:7c1f9e40-2b3a-4d5e-8f60-718293a4b5c6',
  name: 'Site banner',
  width: 1920,
  height: 640,
  recipe: 'custom-v1',
};
const newsletterEntry = { id: NEWSLETTER.id, name: NEWSLETTER.name, width: 1600, height: 900 };
const bannerEntry = { id: BANNER.id, name: BANNER.name, width: 1920, height: 640 };

function list(...sizes: unknown[]): string {
  return JSON.stringify({ version: 1, sizes });
}

describe('reading the stored list', () => {
  it('reads no stored value as no personal sizes and no problem', () => {
    expect(parseSocialPresets(null)).toEqual({ presets: [], skipped: 0 });
  });

  it.each([
    ['text that is not JSON', '{'],
    ['a value that is not an object', '[]'],
    ['a missing version', JSON.stringify({ sizes: [] })],
    ['a version below the first', JSON.stringify({ version: 0, sizes: [] })],
    ['sizes that are not a list', JSON.stringify({ version: 1, sizes: {} })],
  ])('reads %s as unreadable with no sizes', (_case, raw) => {
    expect(parseSocialPresets(raw)).toEqual({ presets: [], skipped: 0, unreadable: 'shape' });
  });

  it('reads a later format as newer, whatever it holds', () => {
    expect(parseSocialPresets(JSON.stringify({ version: 2, sizes: [newsletterEntry] }))).toEqual({
      presets: [],
      skipped: 0,
      unreadable: 'newer',
    });
  });

  it('keeps valid sizes in stored order, normalizing their names', () => {
    const spaced = { ...newsletterEntry, name: ' Weekend   newsletter ' };
    const banner = { id: BANNER.id, name: BANNER.name, width: 1920, height: 640 };
    expect(parseSocialPresets(list(spaced, banner))).toEqual({
      presets: [NEWSLETTER, BANNER],
      skipped: 0,
    });
  });

  it.each([
    ['an extra field', { ...bannerEntry, scale: 2 }],
    ['a missing field', { id: BANNER.id, name: BANNER.name, width: 1920 }],
    ['a width written as text', { ...bannerEntry, width: '1920' }],
    ['a side under 320', { ...bannerEntry, height: 319 }],
    ['a side over 2400', { ...bannerEntry, width: 2401 }],
    ['a fractional side', { ...bannerEntry, width: 1920.5 }],
    ['a built-in ID', { ...bannerEntry, id: 'builtin:instagram-square' }],
    ['an ID without the custom prefix', { ...bannerEntry, id: BANNER.id.slice(7) }],
    ['a name with a control character', { ...bannerEntry, name: 'Site\u0007banner' }],
    ['a name with a bidi override', { ...bannerEntry, name: 'Site\u202ebanner' }],
    ['a name over 48 characters', { ...bannerEntry, name: 'n'.repeat(49) }],
    ['a blank name', { ...bannerEntry, name: '   ' }],
    ['null', null],
    ['a repeated ID', { ...bannerEntry, id: NEWSLETTER.id }],
    ['a repeated name in another case', { ...bannerEntry, name: 'WEEKEND newsletter' }],
    ['a standard size name', { ...bannerEntry, name: 'Instagram square' }],
  ])('skips an entry with %s and keeps the valid one before it', (_case, entry) => {
    expect(parseSocialPresets(list(newsletterEntry, entry))).toEqual({
      presets: [NEWSLETTER],
      skipped: 1,
    });
  });
});

it('writes only the version and each size’s id, name and pixels', () => {
  const raw = serializeSocialPresets([NEWSLETTER, BANNER]);
  expect(JSON.parse(raw)).toEqual({
    version: 1,
    sizes: [newsletterEntry, { id: BANNER.id, name: 'Site banner', width: 1920, height: 640 }],
  });
  expect(parseSocialPresets(raw)).toEqual({ presets: [NEWSLETTER, BANNER], skipped: 0 });
});

describe('editing the list', () => {
  it('appends a new size', () => {
    expect(withPresetAdded([NEWSLETTER], BANNER)).toEqual([NEWSLETTER, BANNER]);
  });

  it.each([
    [
      'an ID already saved',
      { ...BANNER, id: NEWSLETTER.id },
      'This size is already saved in this browser.',
      undefined,
    ],
    [
      'a saved name in another case',
      { ...BANNER, name: 'weekend NEWSLETTER' },
      '“weekend NEWSLETTER” is already a size. Choose another name.',
      'name',
    ],
    [
      'a standard size name',
      { ...BANNER, name: 'Reddit landscape' },
      '“Reddit landscape” is already a size. Choose another name.',
      'name',
    ],
  ])('refuses to add a size with %s', (_case, target, message, field) => {
    const refusal = new SocialPresetConflictError(message, field as 'name' | undefined);
    expect(() => withPresetAdded([NEWSLETTER], target)).toThrow(refusal);
    try {
      withPresetAdded([NEWSLETTER], target);
    } catch (cause) {
      expect(cause).toMatchObject({ name: 'SocialPresetConflictError', field });
    }
  });

  it('renames in place, keeping the ID, pixels and order', () => {
    expect(withPresetRenamed([NEWSLETTER, BANNER], NEWSLETTER, ' Sunday  edition ')).toEqual([
      { ...NEWSLETTER, name: 'Sunday edition' },
      BANNER,
    ]);
  });

  it('lets a rename change only the case of its own name', () => {
    expect(withPresetRenamed([NEWSLETTER], NEWSLETTER, 'WEEKEND NEWSLETTER')).toEqual([
      { ...NEWSLETTER, name: 'WEEKEND NEWSLETTER' },
    ]);
  });

  it('refuses a rename to another saved name', () => {
    expect(() => withPresetRenamed([NEWSLETTER, BANNER], NEWSLETTER, 'site banner')).toThrow(
      '“site banner” is already a size. Choose another name.',
    );
  });

  it.each([
    [
      'renamed',
      [{ ...NEWSLETTER, name: 'Elsewhere' }],
      '“Weekend newsletter” changed in another tab. Close this dialog and open the size again.',
    ],
    [
      'resized',
      [{ ...NEWSLETTER, height: 1000 }],
      '“Weekend newsletter” changed in another tab. Close this dialog and open the size again.',
    ],
    ['deleted', [BANNER], '“Weekend newsletter” was deleted in another tab.'],
  ])('refuses to rename or delete a size another tab %s', (_case, presets, message) => {
    expect(presetConflict(presets, NEWSLETTER)).toBe(message);
    expect(() => withPresetRenamed(presets, NEWSLETTER, 'Sunday')).toThrow(message);
    expect(() => withPresetRemoved(presets, NEWSLETTER)).toThrow(message);
  });

  it('removes a size and keeps the rest in order', () => {
    expect(presetConflict([NEWSLETTER, BANNER], NEWSLETTER)).toBeUndefined();
    expect(withPresetRemoved([NEWSLETTER, BANNER], NEWSLETTER)).toEqual([BANNER]);
  });
});
