/**
 * Tables of parts and spreads: poll results by party, budget lines by department, and a
 * distribution of individual values.
 */
import { DEFAULT_SEED, fakerFor } from './seed';
import { finishTable, type GeneratedTable, rounded, type TableOptions } from './table-core';

/** The parties and options a poll lists, in the order a ballot would. */
const POLL_OPTIONS = [
  'Democratic',
  'Republican',
  'Independent',
  'Libertarian',
  'Green',
  'Undecided',
] as const;

/** What shapes a table of poll results. */
export interface PollOptions extends TableOptions {
  /** How many options are listed, 4 unless pinned: the first ones, then Undecided last. */
  optionCount?: number;
  /** Shares as whole-number `'seats'` instead of percentages of `'support'`; support unless pinned. */
  measure?: 'support' | 'seats';
}

/**
 * Poll results by party: support in percent that adds up to 100, or seats in a legislature. The
 * two big parties lead, a small one trails and "Undecided" comes last.
 * @throws {RangeError} When the option count is outside 2 to 6.
 */
export function pollTable(options: PollOptions = {}): GeneratedTable {
  const { seed = DEFAULT_SEED, optionCount = 4, measure = 'support' } = options;
  if (optionCount < 2 || optionCount > POLL_OPTIONS.length)
    throw new RangeError(`A poll lists 2 to ${POLL_OPTIONS.length} options, not ${optionCount}.`);
  const faker = fakerFor(seed, 'poll');
  const names = [...POLL_OPTIONS.slice(0, optionCount - 1), 'Undecided'];
  const weights = names.map((name, index) =>
    name === 'Undecided'
      ? faker.number.float({ min: 3, max: 9 })
      : faker.number.float({ min: 40 / (index + 1), max: 52 / (index + 1) }),
  );
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const heading = measure === 'seats' ? 'Seats' : 'Support (%)';
  const scale = measure === 'seats' ? 435 : 100;
  const parts = weights.map((weight) =>
    measure === 'seats'
      ? Math.round((weight / total) * scale)
      : rounded((weight / total) * scale, 1),
  );
  const leftover = scale - parts.reduce((sum, part) => sum + part, 0);
  parts[0] = rounded(parts[0] + leftover, 1);
  const rows = names.map((party, index) => ({ Party: party, [heading]: parts[index] }));
  return finishTable(
    faker,
    {
      kind: 'poll',
      columns: ['Party', heading],
      rows,
      text: {
        title:
          measure === 'seats'
            ? 'How the House divides'
            : 'A close race with a few voters undecided',
        subtitle:
          measure === 'seats' ? 'Seats by party' : 'Share of likely voters who back each party',
        source: measure === 'seats' ? 'Associated Press' : 'Marquette Law School Poll',
        note:
          measure === 'seats'
            ? 'Seats won at the most recent election.'
            : 'Margin of error is 3.5 points.',
        byline: faker.person.fullName(),
      },
      roles: { labels: ['Party'], values: [heading] },
      values: [
        {
          heading,
          style: measure === 'seats' ? 'count' : 'percent',
          decimals: measure === 'seats' ? 0 : 1,
        },
      ],
    },
    options.missing,
  );
}

/** The departments a city budget lists, largest first in a typical budget. */
const DEPARTMENTS = [
  'Police',
  'Fire and rescue',
  'Public works',
  'Public health',
  'Transit',
  'Parks and recreation',
  'Libraries',
  'Housing',
  'Schools',
  'Courts',
] as const;

/** What shapes a table of budget lines. */
export interface BudgetOptions extends TableOptions {
  /** How many departments, 6 unless pinned. */
  departmentCount?: number;
  /** How many fiscal years each department has a line for, 2 unless pinned. */
  yearCount?: number;
  /** The last fiscal year, 2025 unless pinned. */
  lastYear?: number;
}

/**
 * A city budget: a line per department and fiscal year, in millions of dollars, with budgets that
 * grow a few percent a year. Fiscal years are text ("FY2025") so they group the departments.
 * @throws {RangeError} When more departments are asked for than the list holds.
 */
export function budgetTable(options: BudgetOptions = {}): GeneratedTable {
  const { seed = DEFAULT_SEED, departmentCount = 6, yearCount = 2, lastYear = 2025 } = options;
  if (departmentCount > DEPARTMENTS.length)
    throw new RangeError(
      `Only ${DEPARTMENTS.length} departments are available, not ${departmentCount}.`,
    );
  const faker = fakerFor(seed, 'budget');
  const heading = 'Budget ($ millions)';
  const rows = faker.helpers.arrayElements(DEPARTMENTS, departmentCount).flatMap((department) => {
    const start = faker.number.float({ min: 18, max: 410 });
    const growth = faker.number.float({ min: 0.01, max: 0.07 });
    return Array.from({ length: yearCount }, (_, step) => ({
      Department: department,
      'Fiscal year': `FY${lastYear - yearCount + 1 + step}`,
      [heading]: rounded(start * (1 + growth) ** step, 1),
    }));
  });
  return finishTable(
    faker,
    {
      kind: 'budget',
      columns: ['Department', 'Fiscal year', heading],
      rows,
      text: {
        title: 'Where the city’s money goes',
        subtitle: `General fund budget by department, FY${lastYear - yearCount + 1} to FY${lastYear}`,
        source: 'Office of Management and Budget',
        note: 'Adopted budgets, in millions of dollars.',
        byline: faker.person.fullName(),
      },
      roles: { labels: ['Department'], values: [heading], groupBy: ['Fiscal year'] },
      values: [{ heading, style: 'currency', decimals: 1 }],
    },
    options.missing,
  );
}

/** What shapes a table of individual values. */
export interface DistributionOptions extends TableOptions {
  /** How many values, 150 unless pinned. */
  count?: number;
}

/**
 * Individual commute times in minutes, bunched near the typical 25 and with a long tail of long
 * commutes, as survey data is: the shape a histogram bins.
 * @throws {RangeError} When asked to blank a cell, which a one-column CSV cannot hold.
 */
export function distributionTable(options: DistributionOptions = {}): GeneratedTable {
  const { seed = DEFAULT_SEED, count = 150 } = options;
  if (options.missing)
    throw new RangeError(
      'A one-column CSV cannot hold a blank cell: the line is empty and the import skips it. Use a table with a second column.',
    );
  const faker = fakerFor(seed, 'distribution');
  const heading = 'Commute time (minutes)';
  const rows = Array.from({ length: count }, () => {
    const tail = faker.number.float({ min: 0, max: 1 }) ** 3;
    return {
      [heading]: Math.round(5 + 18 * faker.number.float({ min: 0.4, max: 1.3 }) + tail * 50),
    };
  });
  return finishTable(
    faker,
    {
      kind: 'distribution',
      columns: [heading],
      rows,
      text: {
        title: 'Most commutes take about half an hour',
        subtitle: `Reported one-way commute times, ${count} workers`,
        source: 'Census Bureau, American Community Survey',
        note: 'Times are rounded to whole minutes.',
        byline: faker.person.fullName(),
      },
      roles: { values: [heading] },
      values: [{ heading, style: 'number', decimals: 0 }],
    },
    options.missing,
  );
}
