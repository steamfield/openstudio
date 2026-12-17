import { ProjectFormatError } from '@openstudio/core/errors';
import { withoutBundledGeometry } from '@openstudio/core/geography/reference';
import { tableFromCells } from '@openstudio/core/import/table';
import { tableProject } from '@openstudio/core/new-chart';
import { replaceSource } from '@openstudio/core/project';
import { pastedTable, symbolMapOf } from '@openstudio/core/test/fixtures/symbol-map-tables';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { createMemoryStore } from '@openstudio/library/memory-store';
import { createMemoryThemeStore } from '@openstudio/library/memory-theme-store';
import { describe, expect, it } from 'vitest';
import { chartHash, type EditorRoute } from '../../app/routes';
import { commandDeps } from '../../test/command-deps';
import { editorState } from '../../test/fixtures/editor-state-fixtures';
import type { EditorAction, EditorState } from '../state/state';
import { createCommands } from './commands';

/** `importTable`: the import command for a table that is already read, such as a workbook sheet. */

/** Row identities 1, 2 and on, so whole projects can be compared. */
function counter(): () => string {
  let id = 0;
  return () => String(++id);
}

/** The commands over `project`, with a memory store, recording actions, navigation and opened hashes. */
function commandsOver(project: EditorState['history']['present']) {
  const state = editorState(project);
  const dispatched: EditorAction[] = [];
  const navigated: EditorRoute[] = [];
  const opened: [string, { showChartType: boolean; firstSuggestion: boolean }][] = [];
  const store = createMemoryStore();
  const route: EditorRoute = { name: 'data' };
  const commands = createCommands(
    commandDeps({
      getState: () => state,
      dispatch: (action) => dispatched.push(action),
      navigate: (next) => navigated.push(next),
      chart: {
        store,
        themes: createMemoryThemeStore(),
        location: { kind: 'browser' },
        id: 'open',
        route,
        isOpen: true,
        currentHash: () => chartHash('open', route),
        openHash: (hash, options) => opened.push([hash, options]),
        openLibrary: () => {},
        reload: async () => {},
        save: async () => true,
        flush: async () => true,
      },
    }),
  );
  return { commands, dispatched, navigated, opened, store };
}

const revenue = chartProject('line', {
  refine: 0,
  table: dataTable(
    [
      { company: 'Acme', year: '2023', revenue: 10 },
      { company: 'Acme', year: '2024', revenue: 20 },
    ],
    { roles: { labels: ['year'], values: ['revenue'], groupBy: ['company'] } },
  ),
});
const sheet = [
  ['company', 'year', 'revenue'],
  ['Acme', new Date(Date.UTC(2024, 0, 1)), 12],
  ['Initech', new Date(Date.UTC(2024, 0, 1)), 7],
];

describe('importTable', () => {
  it('replaces the rows, keeping the design, and opens Data', async () => {
    const imported = tableFromCells(sheet, counter());
    const { commands, dispatched, navigated } = commandsOver(revenue);
    const mapping = { company: 'company', year: 'year', revenue: 'revenue' };
    await expect(commands.importTable(imported, { mode: 'replace', mapping })).resolves.toEqual({
      ok: true,
      value: undefined,
    });
    expect(dispatched).toEqual([
      {
        type: 'operationApplied',
        project: replaceSource(revenue, imported, mapping),
        label: 'Replace data',
      },
      { type: 'imported' },
    ]);
    expect(navigated).toEqual([{ name: 'data' }]);
  });

  it('refreshes a coordinate map without sending the author to Match while boundaries load', async () => {
    const project = withoutBundledGeometry(
      symbolMapOf(
        pastedTable([
          { City: 'Austin', Lat: 30.27, Lon: -97.74, Visits: 120 },
          { City: 'Columbus', Lat: 39.96, Lon: -83, Visits: 80 },
        ]),
      ),
    );
    const imported = tableFromCells(
      [
        ['City', 'Lat', 'Lon', 'Visits'],
        ['Austin', 30.27, -97.74, 155],
      ],
      counter(),
    );
    const mapping = { City: 'City', Lat: 'Lat', Lon: 'Lon', Visits: 'Visits' };
    const { commands, dispatched } = commandsOver(project);
    await expect(commands.importTable(imported, { mode: 'replace', mapping })).resolves.toEqual({
      ok: true,
      value: undefined,
    });
    expect(dispatched).toEqual([
      {
        type: 'operationApplied',
        project: replaceSource(project, imported, mapping),
        label: 'Replace data',
      },
      { type: 'imported' },
    ]);
  });

  it('keeps the dialog open with the reason when the replace is refused, and changes nothing', async () => {
    const imported = tableFromCells([['company'], ['Acme']], counter());
    const { commands, dispatched, navigated } = commandsOver(revenue);
    await expect(commands.importTable(imported, { mode: 'replace', mapping: {} })).resolves.toEqual(
      {
        ok: false,
        message: 'Map the replacement fields: year, revenue.',
        cause: expect.any(ProjectFormatError),
      },
    );
    expect(dispatched).toEqual([]);
    expect(navigated).toEqual([]);
  });

  it('starts a new table chart from the rows and opens its Chart type', async () => {
    const imported = tableFromCells(sheet, counter());
    const { commands, dispatched, opened, store } = commandsOver(revenue);
    await expect(commands.importTable(imported, { mode: 'new', mapping: {} })).resolves.toEqual({
      ok: true,
      value: undefined,
    });
    const [chart] = await store.list();
    const body = (await store.get(chart.id))?.body ?? '';
    expect(JSON.parse(body)).toEqual(JSON.parse(JSON.stringify(tableProject(imported))));
    expect(opened).toEqual([
      [chartHash(chart.id, { name: 'data' }), { showChartType: true, firstSuggestion: true }],
    ]);
    expect(dispatched).toEqual([]);
  });
});
