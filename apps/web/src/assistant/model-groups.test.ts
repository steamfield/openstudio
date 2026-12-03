import { expect, it } from 'vitest';
import { sectionModels } from './model-groups';

it('groups ranked suggested and tested models together before vendor sections', () => {
  const models = [
    { id: 'z/tested', label: 'Z: Tested', tested: true },
    { id: 'a/unlisted', label: 'A: Unlisted', tested: false, suggested: true },
    { id: 'b/both', label: 'B: Both', suggested: true, tested: true },
    { id: 'a/first', label: 'A: First', tested: false, suggested: true },
    { id: 'z/tested2', label: 'Z: Tested 2', tested: true },
    { id: 'vendor/one', label: 'Vendor: One', tested: false },
    { id: 'vendor/two', label: 'Vendor: Two', tested: false },
    { id: 'solo/one', label: 'Solo: One', tested: false },
  ];
  expect(
    sectionModels(models, ['a/first', 'b/both']).map(({ title, rows }) => ({
      title,
      ids: rows.map(({ model }) => model.id),
    })),
  ).toEqual([
    { title: 'Suggested', ids: ['a/first', 'b/both', 'z/tested', 'a/unlisted', 'z/tested2'] },
    { title: 'Vendor', ids: ['vendor/one', 'vendor/two'] },
    { title: 'Other', ids: ['solo/one'] },
  ]);
});

it('lists tested-only models under Suggested in their incoming order', () => {
  const models = [
    { id: 'claude/sonnet', label: 'Sonnet', tested: true },
    { id: 'claude/opus', label: 'Opus', tested: true },
  ];
  expect(
    sectionModels(models).map(({ title, rows }) => ({
      title,
      ids: rows.map(({ model }) => model.id),
    })),
  ).toEqual([{ title: 'Suggested', ids: ['claude/sonnet', 'claude/opus'] }]);
});
