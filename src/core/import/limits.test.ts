import { describe, expect, it } from 'vitest';
import { limitMessage } from './limits';

describe('limitMessage', () => {
  it.each([
    [
      'names a file’s size and about how many rows it has',
      7_200_000,
      48_112,
      'This file is 7.2 MB and has about 48,000 rows. Studio accepts up to 5 MB and 20,000 rows.',
    ],
    [
      'rounds a size just over 5 MB up, so it never reads as 5 MB',
      5_000_001,
      950,
      'This file is 5.1 MB and has about 950 rows. Studio accepts up to 5 MB and 20,000 rows.',
    ],
    [
      'writes a whole number of megabytes without a decimal',
      12_000_000,
      123_456,
      'This file is 12 MB and has about 120,000 rows. Studio accepts up to 5 MB and 20,000 rows.',
    ],
    [
      'leaves the size out when it is unknown',
      null,
      21_000,
      'This file has about 21,000 rows. Studio accepts up to 5 MB and 20,000 rows.',
    ],
  ])('%s', (_, bytes, rows, sentence) => {
    expect(limitMessage('file', bytes, rows)).toBe(sentence);
  });

  it('names a sheet’s exact row count and leaves out its size', () => {
    expect(limitMessage('sheet', 3_000_000, 48_112)).toBe(
      'This sheet has 48,112 rows. Studio accepts up to 20,000 rows.',
    );
  });
});
