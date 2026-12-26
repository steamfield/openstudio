/** Changed parts read as a phrase an author would write. */
import { describe, expect, it } from 'vitest';
import { describeParts, noteTexts, partGroups } from '../changed-parts';
import { after, NOTED } from './operations.test-support';

const PEAK = new Map([['a1', '2020 peak']]);

describe('grouping', () => {
  it('puts what a type change drags along under the type', () => {
    expect(
      partGroups(['title', 'type', 'columns', 'colors', 'highlight', 'axis:x', 'legend', 'labels']),
    ).toEqual([
      { part: 'title', includes: [] },
      { part: 'type', includes: ['columns', 'highlight', 'axis:x', 'legend', 'labels'] },
      { part: 'colors', includes: [] },
    ]);
  });

  it('puts the colors under the theme', () => {
    expect(partGroups(['type', 'colors', 'theme'])).toEqual([
      { part: 'type', includes: [] },
      { part: 'theme', includes: ['colors'] },
    ]);
  });

  it('leaves parts whose head did not change on their own', () => {
    expect(partGroups(['columns', 'colors', 'legend'])).toEqual([
      { part: 'columns', includes: [] },
      { part: 'colors', includes: [] },
      { part: 'legend', includes: [] },
    ]);
  });

  it('puts a note that disappeared under the type, and leaves one that is still there', () => {
    expect(partGroups(['type', 'note:a1', 'note:a2'], PEAK)).toEqual([
      { part: 'type', includes: ['note:a2'] },
      { part: 'note:a1', includes: [] },
    ]);
  });

  it('cannot tell which notes disappeared without the notes, so each stands alone', () => {
    expect(partGroups(['type', 'note:a1'])).toEqual([
      { part: 'type', includes: [] },
      { part: 'note:a1', includes: [] },
    ]);
  });
});

describe('describing', () => {
  it.each([
    [
      ['title', 'type', 'columns', 'legend', 'note:a1'],
      PEAK,
      'title, chart type (with its columns and legend), note “2020 peak”',
    ],
    [['note:a1'], undefined, 'note “a1”'],
    [['note:a1'], new Map([['a1', '']]), 'note “a1”'],
    [
      ['type', 'columns', 'axis:x', 'axis:y'],
      undefined,
      'chart type (with its columns, horizontal axis and vertical axis)',
    ],
    [['subtitle', 'recipe', 'other'], undefined, 'description, data steps, other settings'],
    [[], undefined, ''],
  ] as const)('%j reads as a phrase', (parts, notes, phrase) => {
    expect(describeParts(parts, notes)).toBe(phrase);
  });

  it("quotes the chart's own text for a note that one width rewords", () => {
    const { spec } = NOTED;
    const reworded = {
      ...spec,
      overrides: {
        compact: { annotations: [{ id: 'new-1', type: 'text', x: 1, y: 1, text: 'Peak' }] },
      },
    } as typeof spec;
    expect(describeParts(['note:new-1'], noteTexts(reworded))).toBe('note “2024 peak”');
  });

  it("reads a reference line's label as its text", () => {
    const { spec } = after(NOTED, {
      name: 'annotation.add',
      input: { draft: { kind: 'refline', axis: 'y', y: '12', text: 'Goal' } },
    });
    expect(noteTexts(spec)).toEqual(
      new Map([
        ['new-1', '2024 peak'],
        ['new-2', 'Goal'],
      ]),
    );
  });
});
