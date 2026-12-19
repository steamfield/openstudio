import { expect, it } from 'vitest';
import { ProjectFormatError } from './errors';
import { socialFiles } from './social-files';
import { customSocialTarget, SOCIAL_TARGETS } from './social-sizes';

function newsletter(index: number, name: string) {
  return customSocialTarget(`custom:00000000-0000-4000-8000-00000000000${index}`, name, 1000, 500);
}

it('makes distinct safe names in catalog order even when the slugs and pixels match', () => {
  const first = newsletter(1, '../Weekend?');
  const second = newsletter(2, 'Weekend!');
  expect(socialFiles('City rents', [first, second], [second.id, first.id])).toEqual({
    name: 'city-rents--social.zip',
    files: [
      { target: first, filename: 'city-rents--weekend--1000x500.png' },
      { target: second, filename: 'city-rents--weekend--1000x500-2.png' },
    ],
  });
});

it('limits multibyte stems without splitting characters in a direct download', () => {
  const target = newsletter(1, '*');
  const name = `${'市'.repeat(26)}--size--1000x500.png`;
  expect(socialFiles('市'.repeat(200), [target], [target.id])).toEqual({
    name,
    files: [{ target, filename: name }],
  });
});

const all = [...SOCIAL_TARGETS, newsletter(1, 'A'), newsletter(2, 'B'), newsletter(3, 'C')];
it.each([[], ['missing'], [all[0].id, all[0].id], all.map((t) => t.id)].map((ids) => ({ ids })))(
  'refuses invalid file selections $ids',
  ({ ids }) => {
    expect(() => socialFiles('Rates', all, ids)).toThrow(ProjectFormatError);
  },
);
