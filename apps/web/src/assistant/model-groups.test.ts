import { expect, it } from 'vitest';
import { SUGGESTED_SECTION, sectionModels } from './model-groups';

it('lists suggested models in the given order, with ones the order leaves out last', () => {
  const suggested = (id: string) => ({ id, label: id, tested: false, suggested: true });
  const sections = sectionModels(
    [suggested('~x/unlisted'), suggested('~b/second'), suggested('~a/first')],
    ['~a/first', '~b/second'],
  );
  expect(sections).toEqual([
    {
      title: SUGGESTED_SECTION,
      rows: [
        { model: suggested('~a/first'), vendor: '~a', name: '~a/first' },
        { model: suggested('~b/second'), vendor: '~b', name: '~b/second' },
        { model: suggested('~x/unlisted'), vendor: '~x', name: '~x/unlisted' },
      ],
    },
  ]);
});
