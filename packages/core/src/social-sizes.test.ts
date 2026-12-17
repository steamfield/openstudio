import { expect, it } from 'vitest';
import { ProjectFormatError } from './errors';
import {
  customSocialTarget,
  readSocialTarget,
  SOCIAL_TARGETS,
  socialGeometry,
} from './social-sizes';

const id = 'custom:00000000-0000-4000-8000-000000000001';

it('keeps a personal frame distinct from a built-in of the same dimensions', () => {
  const target = customSocialTarget(id, ' Desk  square ', 1080, 1080);
  expect(readSocialTarget(target)).toEqual({
    id,
    name: 'Desk square',
    width: 1080,
    height: 1080,
    recipe: 'custom-v1',
  });
  expect(socialGeometry(target)).toEqual({
    width: 432,
    height: 432,
    left: 0,
    top: 0,
    density: 2.5,
  });
});

it('preserves the pinned placement of a story', () => {
  expect(socialGeometry(SOCIAL_TARGETS[2])).toEqual({
    width: 432,
    height: 540,
    density: 2.5,
    top: 285,
    left: 0,
  });
});

it.each([
  null,
  { ...SOCIAL_TARGETS[0], width: 800 },
  { ...SOCIAL_TARGETS[0], extra: 1 },
  { id, name: 'Test', width: 520, height: 320, recipe: 'custom-v2' },
])('rejects an unrecognized saved frame %j', (value) => {
  expect(() => readSocialTarget(value)).toThrow(ProjectFormatError);
});

it.each([
  ['', 600],
  ['Bad\u202ename', 600],
  ['A'.repeat(49), 600],
  ['Size', 2401],
  ['Size', 319],
  ['Size', 500.2],
  ['Size', Number.NaN],
] as const)('rejects invalid names and dimensions %s %s', (name, width) => {
  expect(() => customSocialTarget(id, name, width, 600)).toThrow(ProjectFormatError);
});
