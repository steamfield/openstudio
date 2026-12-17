import { expect, it } from 'vitest';
import { collidingTitleIds, distinctTitle } from './title-collisions';

it('leaves charts with titles of their own without a short id', () => {
  expect(
    collidingTitleIds([
      { id: 'aaaaaaaa-1', title: 'Revenue' },
      { id: 'bbbbbbbb-2', title: 'Rainfall' },
    ]),
  ).toEqual(new Map());
});

it('gives every chart sharing a title six characters of its id when those already differ', () => {
  expect(
    collidingTitleIds([
      { id: '3f2a1b9c-0000', title: 'Revenue' },
      { id: '7c004e11-0000', title: 'Revenue' },
      { id: 'd00d0000-0000', title: 'Rainfall' },
    ]),
  ).toEqual(
    new Map([
      ['3f2a1b9c-0000', '3f2a1b'],
      ['7c004e11-0000', '7c004e'],
    ]),
  );
});

it('extends each id past the prefix it shares with another chart of the same title', () => {
  expect(
    collidingTitleIds([
      { id: 'abcdef12-aaaa', title: 'Revenue' },
      { id: 'abcdef12-bbbb', title: 'Revenue' },
      { id: 'abcdef34-cccc', title: 'Revenue' },
      { id: '99999999-dddd', title: 'Revenue' },
      // Shares the long prefix but not the title, so it does not lengthen the others.
      { id: 'abcdef12-aaab', title: 'Rainfall' },
    ]),
  ).toEqual(
    new Map([
      ['abcdef12-aaaa', 'abcdef12-a'],
      ['abcdef12-bbbb', 'abcdef12-b'],
      ['abcdef34-cccc', 'abcdef3'],
      ['99999999-dddd', '999999'],
    ]),
  );
});

it('counts titles that differ only in spacing as the same title, and case as different', () => {
  expect(
    collidingTitleIds([
      { id: '11111111', title: 'Untitled chart' },
      { id: '22222222', title: '  Untitled   chart ' },
      { id: '33333333', title: 'untitled chart' },
    ]),
  ).toEqual(
    new Map([
      ['11111111', '111111'],
      ['22222222', '222222'],
    ]),
  );
});

it('names a chart by its title alone, or with its short id when it has one', () => {
  expect(distinctTitle('Revenue', undefined)).toBe('Revenue');
  expect(distinctTitle('Revenue', '3f2a1b')).toBe('Revenue · ID 3f2a1b');
});
