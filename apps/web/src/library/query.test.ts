/** Covers how the library query ranks, places, filters, dates and sorts chart metadata. */
import type { ChartPerson } from '@openstudio/library/chart-person';
import { EXAMPLES_ID, type LibraryProject } from '@openstudio/library/projects';
import { chartFixture } from '@openstudio/library/test/chart-fixtures';
import type { ChartMeta } from '@openstudio/library/types';
import { describe, expect, it } from 'vitest';
import { InvalidDateRangeError } from './library-dates';
import { type LibraryMatch, type LibraryQuery, queryLibrary } from './query';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** Local time, so the edit boundaries hold in whatever zone the suite runs in. */
const NOW = new Date(2026, 2, 15, 14, 30).getTime();
const all: LibraryQuery = { place: 'all', now: NOW };

const ana: ChartPerson = { id: 'ana', name: 'Ana' };
const ben: ChartPerson = { id: 'ben', name: 'Ben' };
const noText = { description: '', notes: '', source: '', byline: '', columns: [] };

function project(id: string, name: string, archived = false): LibraryProject {
  return { id, name, createdAt: 0, archived, note: '', visibility: 'workspace' };
}
const story = project('story', 'Story');
const done = project('done', 'Done', true);

function chart(id: string, fields: Partial<ChartMeta> = {}): ChartMeta {
  return chartFixture(id, { updatedAt: NOW - HOUR, ...fields }).meta;
}
/** One row per result: the chart id, then the matched field and its full text when searching. */
function summary(rows: LibraryMatch[]) {
  return rows.map(({ chart: { id }, match }) => (match ? [id, match.field, match.text] : [id]));
}
function ids(rows: LibraryMatch[]) {
  return rows.map(({ chart: { id } }) => id);
}

describe('search fields', () => {
  const columnChart = chart('column', {
    search: { ...noText, columns: ['county', 'enrollment_rate', 'year'] },
  });
  it.each([
    ['Title', chart('hit', { title: 'Quarterly revenue' }), 'REVENUE', 'Quarterly revenue'],
    [
      'Description',
      chart('hit', { search: { ...noText, description: 'Autumn counts by district' } }),
      'autumn',
      'Autumn counts by district',
    ],
    [
      'Notes',
      chart('hit', { search: { ...noText, notes: 'Revised after the audit' } }),
      'audit',
      'Revised after the audit',
    ],
    [
      'Source',
      chart('hit', { search: { ...noText, source: 'Texas Education Agency' } }),
      'education',
      'Texas Education Agency',
    ],
    [
      'Byline',
      chart('hit', { search: { ...noText, byline: 'Dana Whitfield' } }),
      'whitfield',
      'Dana Whitfield',
    ],
    ['Column', columnChart, 'rollment', 'enrollment_rate'],
    ['Project', chart('hit', { projectId: 'story' }), 'stor', 'Story'],
  ])(
    'finds a chart by its %s and returns the whole text for the caption',
    (field, hit, term, text) => {
      const decoy = chart('decoy', { title: 'Other', search: noText });
      const rows = queryLibrary([decoy, hit], [story], { ...all, search: term });
      expect(summary(rows)).toEqual([[hit.id, field, text]]);
    },
  );

  it('does not search the cell values or the project note', () => {
    const noted = { ...story, note: 'Runs Sunday' };
    const rows = queryLibrary([chart('a', { projectId: 'story', search: noText })], [noted], {
      ...all,
      search: 'sunday',
    });
    expect(rows).toEqual([]);
  });

  it('matches on title and project name for rows saved before search fields existed', () => {
    const { search: _newFields, ...old } = chart('old', { title: 'Plain', projectId: 'story' });
    expect('search' in old).toBe(false);
    const rows = (search: string) => summary(queryLibrary([old], [story], { ...all, search }));
    expect([rows('plai'), rows('stor'), rows('fiscal-year')]).toEqual([
      [['old', 'Title', 'Plain']],
      [['old', 'Project', 'Story']],
      [],
    ]);
  });
});

describe('search ranking', () => {
  it('ranks title prefix, title elsewhere, field prefix, then field elsewhere, whatever the recency', () => {
    const rows = [
      chart('title-prefix', { title: 'Enrollment trends', updatedAt: 10 }),
      chart('title-inner', { title: 'Fall enrollment', updatedAt: 20 }),
      chart('field-prefix', {
        title: 'Other',
        updatedAt: 30,
        search: { ...noText, description: 'Enrollment by year' },
      }),
      chart('field-inner', {
        title: 'Zed',
        updatedAt: 40,
        search: { ...noText, notes: 'From enrollment file' },
      }),
    ];
    const found = queryLibrary([...rows].reverse(), [], { ...all, search: 'enroll' });
    expect(summary(found)).toEqual([
      ['title-prefix', 'Title', 'Enrollment trends'],
      ['title-inner', 'Title', 'Fall enrollment'],
      ['field-prefix', 'Description', 'Enrollment by year'],
      ['field-inner', 'Notes', 'From enrollment file'],
    ]);
  });

  it('breaks equal ranks by latest edit, then by id', () => {
    const rows = [
      chart('b', { title: 'Enrollment B', updatedAt: 9 }),
      chart('c', { title: 'Enrollment C', updatedAt: 20 }),
      chart('a', { title: 'Enrollment A', updatedAt: 9 }),
    ];
    expect(ids(queryLibrary(rows, [], { ...all, search: 'enroll' }))).toEqual(['c', 'a', 'b']);
  });

  it.each([
    [
      'the title even when a note starts with the term',
      chart('hit', {
        title: 'Quarterly enrollment',
        search: { ...noText, notes: 'Enrollment audit' },
      }),
      ['hit', 'Title', 'Quarterly enrollment'],
    ],
    [
      'the field that starts with the term over one that only contains it',
      chart('hit', {
        search: { ...noText, description: 'Fall enrollment', columns: ['enrollment_rate'] },
      }),
      ['hit', 'Column', 'enrollment_rate'],
    ],
    [
      'the earlier field in the list when two start with the term',
      chart('hit', {
        search: { ...noText, description: 'Enrollment one', source: 'Enrollment two' },
      }),
      ['hit', 'Description', 'Enrollment one'],
    ],
  ])('captions %s', (_name, hit, caption) => {
    expect(summary(queryLibrary([hit], [], { ...all, search: 'enroll' }))).toEqual([caption]);
  });

  it('treats a blank search as no search and returns rows without a match', () => {
    const rows = [chart('old', { updatedAt: 1 }), chart('new', { updatedAt: 2 })];
    expect(queryLibrary(rows, [], { ...all, search: ' \t ' })).toStrictEqual([
      { chart: rows[1] },
      { chart: rows[0] },
    ]);
  });
});

describe('places', () => {
  const free = chart('free', { createdBy: ana, updatedAt: 60 });
  const inStory = chart('in-story', { projectId: 'story', createdBy: ana, updatedAt: 50 });
  const byBen = chart('by-ben', { projectId: 'story', createdBy: ben, updatedAt: 40 });
  const archived = chart('archived', { projectId: 'done', createdBy: ana, updatedAt: 30 });
  const unattributed = chart('unattributed', { updatedAt: 20 });
  const example = chart('example', { projectId: EXAMPLES_ID, updatedAt: 10 });
  const trashed = chart('trashed', { projectId: 'done', createdBy: ana, deletedAt: 5 });
  const trashedExample = chart('trashed-example', { projectId: EXAMPLES_ID, deletedAt: 8 });
  const library = [unattributed, example, trashed, archived, byBen, trashedExample, inStory, free];
  const view = (query: Partial<LibraryQuery>) =>
    ids(queryLibrary(library, [story, done], { ...all, ...query }));

  it('lists active charts outside archived projects, Examples and Trash under All', () => {
    expect(view({})).toEqual(['free', 'in-story', 'by-ben', 'unattributed']);
  });

  it('brings charts in archived projects back when asked', () => {
    expect(view({ includeArchived: true })).toEqual([
      'free',
      'in-story',
      'by-ben',
      'archived',
      'unattributed',
    ]);
  });

  it("lists only the signed-in member's charts under Mine, archived ones on request", () => {
    expect([
      view({ place: 'mine', memberId: 'ana' }),
      view({ place: 'mine', memberId: 'ana', includeArchived: true }),
    ]).toEqual([
      ['free', 'in-story'],
      ['free', 'in-story', 'archived'],
    ]);
  });

  it('lists nothing under Mine without a member, even for charts nobody created', () => {
    expect(view({ place: 'mine' })).toEqual([]);
  });

  it("shows a project's charts, including those of an archived project, but never deleted ones", () => {
    expect([
      view({ place: { projectId: 'story' } }),
      view({ place: { projectId: 'done' } }),
    ]).toEqual([['in-story', 'by-ben'], ['archived']]);
  });

  it('keeps Examples and Trash apart from every other place', () => {
    expect([view({ place: 'examples' }), view({ place: 'trash' })]).toEqual([
      ['example'],
      ['trashed-example', 'trashed'],
    ]);
  });

  it('searches inside the place only', () => {
    const search = 'story';
    expect(summary(queryLibrary(library, [story, done], { ...all, search }))).toEqual([
      ['in-story', 'Project', 'Story'],
      ['by-ben', 'Project', 'Story'],
    ]);
  });
});

describe('filters', () => {
  const target = chart('target', {
    projectId: 'story',
    typeLabel: 'Line chart',
    createdBy: ana,
    updatedBy: ana,
    updatedAt: NOW - DAY,
  });
  const decoy = (id: string, fields: Partial<ChartMeta>) => ({
    ...target,
    id: `not-${id}`,
    updatedAt: target.updatedAt - 1,
    ...fields,
  });
  const decoys = {
    projectId: decoy('project', { projectId: 'story-b' }),
    typeLabel: decoy('type', { typeLabel: 'Table' }),
    status: decoy('status', { pendingData: true }),
    edited: decoy('edited', { updatedAt: NOW - 20 * DAY }),
  };
  const filters = {
    projectId: 'story',
    typeLabel: 'Line chart',
    status: 'draft',
    edited: 'week',
  } as const;
  const library = [target, ...Object.values(decoys)];
  const projects = [story, project('story-b', 'Story B')];

  it('applies every active filter together', () => {
    expect(ids(queryLibrary(library, projects, { ...all, ...filters }))).toEqual(['target']);
  });

  it.each(Object.keys(decoys) as (keyof typeof decoys)[])(
    'narrows by %s: dropping that one filter lets its decoy back in',
    (key) => {
      const { [key]: _dropped, ...others } = filters;
      expect(ids(queryLibrary(library, projects, { ...all, ...others }))).toEqual([
        'target',
        decoys[key].id,
      ]);
    },
  );

  it('narrows by project, with null meaning charts in no project', () => {
    const free = chart('free', { updatedAt: 1 });
    const rows = [target, free];
    expect([
      ids(queryLibrary(rows, projects, { ...all, projectId: null })),
      ids(queryLibrary(rows, projects, { ...all, projectId: 'story' })),
      ids(queryLibrary(rows, projects, { ...all, projectId: 'story-b' })),
    ]).toEqual([['free'], ['target'], []]);
  });

  it('applies a project filter inside a project place', () => {
    const place = { projectId: 'story' };
    expect([
      ids(queryLibrary(library, projects, { ...all, place, projectId: 'story-b' })),
      ids(queryLibrary([target], projects, { ...all, place, projectId: 'story' })),
    ]).toEqual([[], ['target']]);
  });

  it('gives no status to charts that cannot be read', () => {
    const readable = chart('readable', { updatedAt: 9 });
    const waiting = chart('waiting', { pendingData: true, updatedAt: 8 });
    const damaged = chart('damaged', { status: 'damaged', updatedAt: 7 });
    const damagedWaiting = chart('damaged-waiting', {
      status: 'damaged',
      pendingData: true,
      updatedAt: 6,
    });
    const newer = chart('newer', { status: 'newer', updatedAt: 5 });
    const rows = [readable, waiting, damaged, damagedWaiting, newer];
    expect([
      ids(queryLibrary(rows, [], { ...all, status: 'draft' })),
      ids(queryLibrary(rows, [], { ...all, status: 'waiting' })),
      ids(queryLibrary(rows, [], all)),
    ]).toEqual([
      ['readable'],
      ['waiting'],
      ['readable', 'waiting', 'damaged', 'damaged-waiting', 'newer'],
    ]);
  });
});

describe('edited dates', () => {
  const at = (...time: [number, number, number, number?, number?, number?, number?]) =>
    new Date(
      time[0],
      time[1],
      time[2],
      time[3] ?? 0,
      time[4] ?? 0,
      time[5] ?? 0,
      time[6] ?? 0,
    ).getTime();
  /** Charts edited at each time, so a boundary is hit exactly and one millisecond either side. */
  function editedIds(edited: LibraryQuery['edited'], times: number[], now = NOW) {
    const rows = times.map((time) => chart(String(time), { updatedAt: time }));
    return queryLibrary(rows, [], { ...all, now, edited }).map(({ chart: { id } }) => Number(id));
  }
  const newestFirst = (times: number[]) => [...times].sort((a, b) => b - a);

  it.each([
    ['today', 'today', NOW, at(2026, 2, 15), at(2026, 2, 14, 23, 59, 59, 999)],
    ['the past 7 days', 'week', NOW, at(2026, 2, 8, 14, 30), at(2026, 2, 8, 14, 29, 59, 999)],
    // The week before this now spans the March 8 clock change in North America, so it is 7
    // calendar days but not 7 times 24 hours there.
    [
      'the past 7 days across a clock change',
      'week',
      at(2026, 2, 10, 14, 30),
      at(2026, 2, 3, 14, 30),
      at(2026, 2, 3, 14, 29, 59, 999),
    ],
    ['the past 30 days', 'month', NOW, at(2026, 1, 13, 14, 30), at(2026, 1, 13, 14, 29, 59, 999)],
    ['the past year', 'year', NOW, at(2025, 2, 15, 14, 30), at(2025, 2, 15, 14, 29, 59, 999)],
    // Spans February 29, 2024, so the year is 366 days.
    [
      'the past year across a leap day',
      'year',
      at(2024, 2, 15, 14, 30),
      at(2023, 2, 15, 14, 30),
      at(2023, 2, 15, 14, 29, 59, 999),
    ],
  ] as const)(
    'keeps the start and the end of %s inclusive and stops at now',
    (_label, period, now, start, before) => {
      expect(editedIds(period, [before, start, now, now + 1], now)).toEqual([now, start]);
    },
  );

  it('puts the 30 day cutoff in Older than 30 days on the far side of Past 30 days', () => {
    const cutoff = at(2026, 1, 13, 14, 30);
    const times = [cutoff - 1, cutoff, NOW];
    expect([editedIds('older', times), editedIds('month', times)]).toEqual([
      [cutoff - 1],
      [NOW, cutoff],
    ]);
  });

  it('counts a range from the first millisecond of its first day to the last of its last', () => {
    const range = { from: '2026-03-01', to: '2026-03-03' };
    const times = [
      at(2026, 1, 28, 23, 59, 59, 999),
      at(2026, 2, 1),
      at(2026, 2, 2, 12),
      at(2026, 2, 3, 23, 59, 59, 999),
      at(2026, 2, 4),
    ];
    expect(editedIds(range, times)).toEqual(newestFirst(times.slice(1, 4)));
  });

  it('counts a one day range and finds nothing in a reversed one', () => {
    const times = [at(2026, 2, 2, 23, 59), at(2026, 2, 3), at(2026, 2, 3, 23, 59), at(2026, 2, 4)];
    expect([
      editedIds({ from: '2026-03-03', to: '2026-03-03' }, times),
      editedIds({ from: '2026-03-04', to: '2026-03-02' }, times),
    ]).toEqual([newestFirst(times.slice(1, 3)), []]);
  });

  it.each(['2026-02-30', '03/04/2026', '2026-3-4', '', 'soon'])(
    'refuses the range date "%s" with a message',
    (text) => {
      const edited = { from: '2026-03-01', to: text };
      expect(() => queryLibrary([chart('a')], [], { ...all, edited })).toThrow(
        InvalidDateRangeError,
      );
      expect(() => queryLibrary([chart('a')], [], { ...all, edited })).toThrow(
        `Write the dates as year-month-day, such as 2026-03-09. "${text}" is not a date.`,
      );
    },
  );

  it('judges the last edit, not when the chart was made', () => {
    const rows = [chart('old-edit', { createdAt: NOW, updatedAt: NOW - 40 * DAY })];
    expect([
      ids(queryLibrary(rows, [], { ...all, edited: 'today' })),
      ids(queryLibrary(rows, [], { ...all, edited: 'older' })),
    ]).toEqual([[], ['old-edit']]);
  });
});

describe('sorting', () => {
  const banana = chart('banana', { title: 'banana', createdAt: 30, updatedAt: 10 });
  const apple = chart('apple', { title: 'Apple', createdAt: 10, updatedAt: 30 });
  const cherry = chart('cherry', { title: 'Cherry', createdAt: 20, updatedAt: 20 });
  const rows = [banana, cherry, apple];
  const order = (query: Partial<LibraryQuery>, charts = rows) =>
    ids(queryLibrary(charts, [], { ...all, ...query }));

  it('orders by last edit, creation or title, with titles ascending without regard to case', () => {
    expect([
      order({}),
      order({ sort: 'edited' }),
      order({ sort: 'created' }),
      order({ sort: 'title' }),
    ]).toEqual([
      ['apple', 'cherry', 'banana'],
      ['apple', 'cherry', 'banana'],
      ['banana', 'cherry', 'apple'],
      ['apple', 'banana', 'cherry'],
    ]);
  });

  it('orders projects by displayed name and statuses by label, keeping recent edits first within a group', () => {
    const rows = [
      chart('wait', { pendingData: true, projectId: 'a', updatedAt: 2 }),
      chart('old', { projectId: 'z', updatedAt: 1 }),
      chart('new', { projectId: 'z', updatedAt: 3 }),
      chart('bad', { status: 'damaged', updatedAt: 4 }),
    ];
    const projects = [project('a', 'Transit'), project('z', 'Budget')];
    expect(ids(queryLibrary(rows, projects, { ...all, sort: 'project' }))).toEqual([
      'new',
      'old',
      'bad',
      'wait',
    ]);
    expect(order({ sort: 'status', reverse: true }, rows)).toEqual(['wait', 'new', 'old', 'bad']);
  });

  it('breaks ties by latest edit, then id', () => {
    const twins = [
      chart('b', { title: 'Same', createdAt: 5, updatedAt: 4 }),
      chart('c', { title: 'Same', createdAt: 5, updatedAt: 9 }),
      chart('a', { title: 'Same', createdAt: 5, updatedAt: 4 }),
    ];
    expect([order({ sort: 'title' }, twins), order({ sort: 'created' }, twins)]).toEqual([
      ['c', 'a', 'b'],
      ['c', 'a', 'b'],
    ]);
  });

  it('makes best match the default while searching and lets another sort replace it', () => {
    const inner = chart('inner', { title: 'The tea', updatedAt: 90 });
    const prefix = chart('prefix', { title: 'Tea', updatedAt: 10 });
    const search = { search: 'tea' };
    expect([
      order(search, [inner, prefix]),
      order({ ...search, sort: 'edited' }, [inner, prefix]),
      order({ ...search, sort: 'best' }, [inner, prefix]),
    ]).toEqual([
      ['prefix', 'inner'],
      ['inner', 'prefix'],
      ['prefix', 'inner'],
    ]);
  });

  it('falls back to last edited for best match without a search', () => {
    expect(order({ sort: 'best' })).toEqual(['apple', 'cherry', 'banana']);
  });

  it('orders Trash by most recent deletion and ignores that order elsewhere', () => {
    const trash = [
      chart('early', { deletedAt: 10, updatedAt: 90 }),
      chart('late', { deletedAt: 20, updatedAt: 10 }),
    ];
    expect([
      order({ place: 'trash' }, trash),
      order({ place: 'trash', sort: 'edited' }, trash),
      order({ place: 'trash', sort: 'best' }, trash),
      order({ sort: 'deleted' }),
    ]).toEqual([
      ['late', 'early'],
      ['early', 'late'],
      ['late', 'early'],
      ['apple', 'cherry', 'banana'],
    ]);
  });
});

it('never changes the charts, projects or lists it is given', () => {
  const charts = [
    chart('b', { title: 'Beta', projectId: 'story', updatedAt: 1, search: noText }),
    chart('a', { title: 'Alpha', updatedAt: 2, search: { ...noText, columns: ['beta'] } }),
  ];
  const projects = [story, done];
  const before = structuredClone({ charts, projects });
  const freeze = <T extends object>(value: T) => Object.freeze(value);
  charts.forEach(freeze);
  projects.forEach(freeze);
  freeze(charts);
  freeze(projects);
  const found = queryLibrary(charts, projects, { ...all, search: 'beta', sort: 'title' });
  expect(summary(found)).toEqual([
    ['a', 'Column', 'beta'],
    ['b', 'Title', 'Beta'],
  ]);
  expect(found).not.toBe(charts);
  expect({ charts, projects }).toEqual(before);
});

it('sorts Status unknown by its displayed label when the publication list failed', () => {
  const rows = [chart('newer', { status: 'newer' }), chart('readable')];
  expect(
    ids(
      queryLibrary(
        rows,
        [],
        { ...all, sort: 'status' },
        { title: (row) => row.title, statusUnknown: true },
      ),
    ),
  ).toEqual(['newer', 'readable']);
});
