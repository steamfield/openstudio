import { describe, expect, it } from 'vitest';
import { dateReadings } from './alternatives';

describe('dateReadings', () => {
  it('lists day first then month first, each with the first three values written out', () => {
    expect(dateReadings('Day', ['03/04/2020', '05/06/2021', '07/08/2022'])).toEqual([
      { pattern: 'DD/MM/YYYY', samples: ['3 April 2020', '5 June 2021', '7 August 2022'] },
      { pattern: 'MM/DD/YYYY', samples: ['March 4, 2020', 'May 6, 2021', 'July 8, 2022'] },
    ]);
  });

  it('takes the samples from the first three non-empty values, skipping placeholders', () => {
    expect(
      dateReadings('Day', ['', '03/04/2020', 'n/a', '05/06/2021', '07/08/2022', '09/10/2023']),
    ).toEqual([
      { pattern: 'DD/MM/YYYY', samples: ['3 April 2020', '5 June 2021', '7 August 2022'] },
      { pattern: 'MM/DD/YYYY', samples: ['March 4, 2020', 'May 6, 2021', 'July 8, 2022'] },
    ]);
  });

  it('offers nothing for a column that only one reading fits', () => {
    expect(dateReadings('Day', ['14/03/2020', '05/06/2021'])).toEqual([]);
  });
});
