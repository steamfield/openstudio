/** How a Combobox orders its options for typed text: one case per rank, ties, folding and no query. */

import { describe, expect, it } from 'vitest';
import { foldText, type RankedOption, rankOptions } from './option-rank';

/** The labels of the ranked options, top to bottom. */
function labels(options: readonly RankedOption[], query: string, fold?: (text: string) => string) {
  return rankOptions(options, query, fold).map(({ label }) => label);
}

describe('rankOptions', () => {
  it('lists every option in the given order for an empty or blank query', () => {
    const options = [{ label: 'Texas' }, { label: 'Ohio' }, { label: 'Alaska' }];
    expect(labels(options, '')).toEqual(['Texas', 'Ohio', 'Alaska']);
    expect(labels(options, '   ')).toEqual(['Texas', 'Ohio', 'Alaska']);
  });

  it('ranks a label start, then a keyword start, then a word start, then anywhere, and drops the rest', () => {
    // Given worst first, so each rank has to move its option up.
    const options = [
      { label: 'Texas' },
      { label: 'Ecuador' },
      { label: 'New Orleans' },
      { label: 'Multnomah County', keywords: ['41051', 'OR'] },
      { label: 'Oregon' },
    ];
    expect(labels(options, 'or')).toEqual(['Oregon', 'Multnomah County', 'New Orleans', 'Ecuador']);
  });

  it('keeps the given order between options of the same rank', () => {
    const options = [{ label: 'Salvador' }, { label: 'Ecuador' }, { label: 'Labrador' }];
    expect(labels(options, 'ado')).toEqual(['Salvador', 'Ecuador', 'Labrador']);
  });

  it('matches several typed words only when each starts a word of the label or its keywords', () => {
    const options = [
      { label: 'Washington County', keywords: ['13303', 'Georgia', 'GA'] },
      { label: 'Washington County', keywords: ['41067', 'Oregon', 'OR'] },
      { label: 'Pend Oreille County', keywords: ['53051', 'Washington', 'WA'] },
    ];
    expect(rankOptions(options, 'Wash or')).toEqual([options[1], options[2]]);
    expect(rankOptions(options, 'Wash ore')).toEqual([options[1], options[2]]);
    expect(rankOptions(options, 'Wash Georgia')).toEqual([options[0]]);
  });

  it('compares without case or accents by default', () => {
    const options = [{ label: "Côte d'Ivoire" }, { label: 'Curaçao' }];
    expect(labels(options, 'COTE')).toEqual(["Côte d'Ivoire"]);
    expect(labels(options, 'curacao')).toEqual(['Curaçao']);
    expect(foldText('Ÿ Côte')).toBe('y cote');
  });

  it('compares through the fold the caller gives', () => {
    const options = [{ label: 'St. Louis' }, { label: 'Saint Paul' }];
    const spelledOut = (text: string) => foldText(text).replace(/\bst\./g, 'saint');
    expect(labels(options, 'saint', spelledOut)).toEqual(['St. Louis', 'Saint Paul']);
    expect(labels(options, 'saint')).toEqual(['Saint Paul']);
  });
});
