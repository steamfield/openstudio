// Historical revenue rows pin the sorted years, filtered rows and preview subtitle below.
import type { ChartSpec, DesignDiagnostic } from '@opendata-ai/openchart-core';
import { importDelimited } from '@openstudio/core/document';
import { pendingTableProject, tableProject } from '@openstudio/core/new-chart';
import { newProject, prepareProject, type StudioProject } from '@openstudio/core/project';
import type { RecipeStep } from '@openstudio/core/recipe/types';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { brokenFilterChart } from '@openstudio/core/test/fixtures/broken-recipe';
import { chartProject } from '@openstudio/core/test/generate/charts';
import { dataTable } from '@openstudio/core/test/generate/tables-custom';
import { describe, expect, it } from 'vitest';
import { type EditorRoute, stepFooter } from '../../app/routes';
import { editorState } from '../../test/fixtures/editor-state-fixtures';
import type { SupportedSpec } from '../canvas/Preview';
import {
  canvasInteraction,
  deskHint,
  type PrimaryAction,
  selectActionVariant,
  selectCheckCount,
  selectChecksPause,
  selectFailedChecks,
  selectHasData,
  selectIsChart,
  selectIsTable,
  selectNoDataWords,
  selectNoticeOffersDownload,
  selectPreviewSpec,
  selectPrimaryAction,
  selectPublishLabel,
  selectRecipeNotice,
  selectSaveBadge,
  selectSaveIsFailing,
  selectSelectedYear,
  selectTitle,
  selectYears,
} from './selectors';
import { type EditorState, editorReducer, type SaveStatus } from './state';

/*
 * Charts with authored source fields and no prepared rows. `prepareProject` (which a data replace
 * runs) can leave a chart so, but `validateSpec` refuses empty rows when a project is parsed or an
 * operation applies, so the editor cannot open one to drive in a browser test.
 */
/** The Data filter that keeps the North rows, which the table below has none of. */
const northOnly = {
  id: 'north',
  owner: 'data',
  kind: 'filter',
  match: 'all',
  conditions: [{ column: 'Region', op: 'equals', value: 'North' }],
} satisfies RecipeStep;

/** "Regional sales", a table of Region, year and value whose working filter keeps no row. */
function filteredToNone(): StudioProject {
  const table = tableProject(
    importDelimited(
      dataTable([
        { Region: 'West', year: '2024', value: '4' },
        { Region: 'East', year: '2025', value: '6' },
      ]).csv,
    ),
  );
  const prepared = prepareProject(table, [northOnly]);
  return {
    ...prepared,
    spec: { ...prepared.spec, chrome: { ...prepared.spec.chrome, title: 'Regional sales' } },
  };
}

/** "Western sales" with its filter broken by a replace, saved when its last good rows were none. */
function brokenWithNoRows(): StudioProject {
  const broken = brokenFilterChart();
  return { ...broken, spec: { ...broken.spec, data: [] } };
}

function stateOf(spec: SupportedSpec, overrides: Partial<EditorState> = {}): EditorState {
  return editorState(newProject(spec), overrides);
}

function check(status: DesignDiagnostic['status']): DesignDiagnostic {
  return {
    code: 'contrast',
    severity: 'warning',
    status,
    path: '/encoding/color',
    viewport: { width: 768, height: 480 },
    message: 'Two series are hard to tell apart.',
    origin: 'author',
  };
}

const years = ['2019', '2020', '2021', '2022', '2023', '2024'];

describe('editor selectors', () => {
  it('reads a string title, an object title, or names an untitled visualization', () => {
    expect(selectTitle(revenueSpec)).toBe('Amazon pulls away from its peers');
    expect(selectTitle({ ...revenueSpec, chrome: { title: { text: 'An object title' } } })).toBe(
      'An object title',
    );
    expect(selectTitle({ ...revenueSpec, chrome: {} })).toBe('Untitled chart');
  });

  it('tells a table from a chart', () => {
    expect(selectIsTable(chartProject('table').spec)).toBe(true);
    expect(selectIsTable(revenueSpec)).toBe(false);
  });

  it('lists the sorted unique years of a temporal x field and none otherwise', () => {
    expect(selectYears({ ...revenueSpec, data: [...revenueSpec.data].reverse() })).toEqual(years);
    const ordinal = {
      ...revenueSpec,
      encoding: { ...revenueSpec.encoding, x: { field: 'year', type: 'ordinal' } },
    } as ChartSpec;
    expect(selectYears(ordinal)).toEqual([]);
    expect(selectYears(chartProject('table').spec)).toEqual([]);
    expect(selectYears(chartProject('choropleth').spec)).toEqual([]);
  });

  it('falls back to the last year when the preview year is not one of the years', () => {
    expect(selectSelectedYear(years, '1999')).toBe('2024');
    expect(selectSelectedYear(years, null)).toBe('2024');
    expect(selectSelectedYear(years, '2021')).toBe('2021');
    expect(selectSelectedYear([], null)).toBeUndefined();
  });

  it('returns the same spec when nothing is filtered', () => {
    expect(selectPreviewSpec(revenueSpec, null)).toBe(revenueSpec);
    expect(selectPreviewSpec(revenueSpec, '2024')).toBe(revenueSpec);
  });

  it('filters rows through the preview year and notes it in the subtitle', () => {
    const filtered = selectPreviewSpec(revenueSpec, '2021');
    const kept = revenueSpec.data.filter((row) => String(row.year).slice(0, 4) <= '2021');
    expect(filtered.data).toEqual(kept);
    expect(filtered.chrome?.subtitle).toBe(
      `${revenueSpec.chrome?.subtitle} · Preview through 2021`,
    );
    const styled = {
      ...revenueSpec,
      chrome: { ...revenueSpec.chrome, subtitle: { text: 'Annual revenue', offset: { dx: 4 } } },
    };
    expect(selectPreviewSpec(styled, '2021').chrome?.subtitle).toEqual({
      text: 'Annual revenue · Preview through 2021',
      offset: { dx: 4 },
    });
  });

  it('counts failed checks but not uncheckable ones', () => {
    expect(selectFailedChecks([check('failed'), check('uncheckable'), check('failed')])).toBe(2);
    expect(selectFailedChecks([])).toBe(0);
  });

  it.each<[SaveStatus, string, string]>([
    ['idle', 'Draft', 'neutral'],
    ['pending', 'Saving', 'neutral'],
    ['saved', 'Saved', 'done'],
    ['failed', 'Not saved', 'danger'],
    ['conflict', 'Not saved', 'danger'],
  ])('shows a %s save as %s', (saveStatus, label, tone) => {
    expect(selectSaveBadge(stateOf(revenueSpec, { saveStatus }))).toEqual({ label, tone });
  });

  it('names the Publish link with its failed-check count', () => {
    expect(selectPublishLabel(0)).toBe('Publish');
    expect(selectPublishLabel(1)).toBe('Publish, 1 check');
    expect(selectPublishLabel(2)).toBe('Publish, 2 checks');
  });

  it('tells a chart from a map or a table', () => {
    expect(selectIsChart(revenueSpec)).toBe(true);
    expect(selectIsChart(chartProject('choropleth').spec)).toBe(false);
    expect(selectIsChart(chartProject('table').spec)).toBe(false);
  });

  it('counts failed checks in words', () => {
    expect(selectCheckCount(1)).toBe('1 check');
    expect(selectCheckCount(2)).toBe('2 checks');
  });

  it('makes returning to Data the primary action for a draft with only a row key', () => {
    const state = editorReducer(stateOf(revenueSpec), {
      type: 'chartOpened',
      project: pendingTableProject('Fair market rents'),
      revision: 1,
    });
    expect(selectPrimaryAction(state, { name: 'publish' })).toBe('goToData');
  });

  it('has data unless the spec has no rows', () => {
    expect(selectHasData(newProject(revenueSpec))).toBe(true);
    expect(selectHasData(chartProject('table'))).toBe(true);
    expect(selectHasData(newProject({ ...revenueSpec, data: [] }))).toBe(false);
  });

  it('has no data when a non-pending table prepares to no rows', () => {
    expect(selectHasData(filteredToNone())).toBe(false);
  });

  it.each<[string, Partial<EditorState>, boolean]>([
    ['a failed save', { saveStatus: 'failed', saveFailureKind: 'failed' }, true],
    [
      'the next pending save while the failed-save notice shows',
      {
        saveStatus: 'pending',
        saveFailureKind: 'failed',
        notice: { tone: 'danger', message: 'Not saved.', source: 'save' },
      },
      true,
    ],
    ['a pending save with no notice', { saveStatus: 'pending' }, false],
    [
      'a pending save under an unrelated notice',
      { saveStatus: 'pending', notice: { tone: 'info', message: 'Exported.', source: 'export' } },
      false,
    ],
    [
      'a save that worked after the failure',
      { saveStatus: 'saved', notice: { tone: 'danger', message: 'Not saved.', source: 'save' } },
      false,
    ],
    ['an idle draft', { saveStatus: 'idle' }, false],
  ])('treats %s as failing: %s', (_case, overrides, failing) => {
    const state = stateOf(revenueSpec, overrides);
    expect(selectSaveIsFailing(state)).toBe(failing);
  });

  it('offers Download project only on a failed-save notice', () => {
    expect(
      selectNoticeOffersDownload({ tone: 'danger', message: 'Not saved.', source: 'save' }),
    ).toBe(true);
    expect(
      selectNoticeOffersDownload({ tone: 'danger', message: 'Failed.', source: 'command' }),
    ).toBe(false);
    expect(selectNoticeOffersDownload({ tone: 'info', message: 'Opened.', source: 'draft' })).toBe(
      false,
    );
  });
});

type Screen = 'data' | 'visualize' | 'publish';

const ROUTES: Record<Screen, EditorRoute> = {
  data: { name: 'data' },
  visualize: { name: 'visualize', tab: 'refine' },
  publish: { name: 'publish' },
};

const FAILED_SAVE: Partial<EditorState> = {
  saveStatus: 'failed',
  saveFailureKind: 'failed',
  notice: { tone: 'danger', message: 'Not saved.', source: 'save' },
};

/**
 * The primary candidates `state` shows on `route`: Proceed when the footer
 * offers it, "Go to Data" on the no-data paper, Export on Publish, and
 * "Download project" on a failed-save notice.
 */
function visibleCandidates(state: EditorState, route: EditorRoute): PrimaryAction[] {
  const hasData = selectHasData(state.history.present);
  const candidates: PrimaryAction[] = [];
  if (stepFooter(route, hasData).proceed) candidates.push('proceed');
  if (route.name !== 'data' && !hasData) candidates.push('goToData');
  if (route.name === 'publish') candidates.push('export');
  if (state.notice && selectNoticeOffersDownload(state.notice)) candidates.push('downloadProject');
  return candidates;
}

describe('editor selectors: the one primary per screen', () => {
  it('keeps Download project primary after storage fills until a save succeeds', () => {
    const route = ROUTES.publish;
    const failed = editorReducer(stateOf(revenueSpec), {
      type: 'saveFailed',
      kind: 'full',
      message: 'This browser is out of space',
    });
    expect(selectPrimaryAction(failed, route)).toBe('downloadProject');

    const interrupted = editorReducer(failed, {
      type: 'noticeShown',
      message: 'Chart exported.',
      tone: 'info',
    });
    expect(interrupted.notice).toEqual({
      tone: 'info',
      message: 'Chart exported.',
      source: 'command',
    });
    expect(selectPrimaryAction(interrupted, route)).toBe('downloadProject');
    expect(interrupted).toMatchObject({ saveStatus: 'failed', saveFailureKind: 'full' });

    const pending = editorReducer(interrupted, { type: 'saveScheduled' });
    expect(pending).toMatchObject({ saveStatus: 'pending', saveFailureKind: 'full' });
    expect(selectPrimaryAction(pending, route)).toBe('downloadProject');

    const saved = editorReducer(pending, { type: 'saveSucceeded' });
    expect(saved).toMatchObject({ saveStatus: 'saved', saveFailureKind: null });
    expect(selectPrimaryAction(saved, route)).toBe('export');
  });

  it.each<[Screen, boolean, boolean, boolean, PrimaryAction]>([
    ['data', true, false, false, 'proceed'],
    ['data', true, true, false, 'proceed'],
    ['data', false, false, false, 'proceed'],
    ['data', false, true, false, 'proceed'],
    ['data', true, false, true, 'downloadProject'],
    ['data', true, true, true, 'downloadProject'],
    ['data', false, false, true, 'downloadProject'],
    ['data', false, true, true, 'downloadProject'],
    ['visualize', true, false, false, 'proceed'],
    ['visualize', true, true, false, 'none'],
    ['visualize', false, false, false, 'goToData'],
    ['visualize', false, true, false, 'goToData'],
    ['visualize', true, false, true, 'downloadProject'],
    ['visualize', true, true, true, 'downloadProject'],
    ['visualize', false, false, true, 'downloadProject'],
    ['visualize', false, true, true, 'downloadProject'],
    ['publish', true, false, false, 'export'],
    ['publish', true, true, false, 'none'],
    ['publish', false, false, false, 'goToData'],
    ['publish', false, true, false, 'goToData'],
    ['publish', true, false, true, 'downloadProject'],
    ['publish', true, true, true, 'downloadProject'],
    ['publish', false, false, true, 'downloadProject'],
    ['publish', false, true, true, 'downloadProject'],
  ])(
    'on %s with data %s, render error %s and a failing save %s, %s leads',
    (screen, hasData, renderError, saveFailing, expected) => {
      const spec = hasData ? revenueSpec : { ...revenueSpec, data: [] };
      const state = stateOf(spec, {
        renderError: renderError ? 'Cannot draw.' : null,
        ...(saveFailing ? FAILED_SAVE : {}),
      });
      const route = ROUTES[screen];
      const primary = selectPrimaryAction(state, route);
      expect(primary).toBe(expected);
      const primaries = visibleCandidates(state, route).filter(
        (candidate) => selectActionVariant(primary, candidate) === 'primary',
      );
      expect(primaries).toEqual(expected === 'none' ? [] : [expected]);
    },
  );

  it.each<[string, Partial<EditorState>, PrimaryAction]>([
    [
      'the next pending save while the failed-save notice shows',
      { ...FAILED_SAVE, saveStatus: 'pending' },
      'downloadProject',
    ],
    [
      'a save that worked after the failure',
      { ...FAILED_SAVE, saveStatus: 'saved', saveFailureKind: null },
      'proceed',
    ],
    ['a failed save whose notice was dismissed', { ...FAILED_SAVE, notice: null }, 'proceed'],
    [
      'a failed save under an unrelated danger notice',
      { ...FAILED_SAVE, notice: { tone: 'danger', message: 'Failed.', source: 'command' } },
      'proceed',
    ],
  ])('gives the primary to the right button after %s', (_case, overrides, expected) => {
    expect(selectPrimaryAction(stateOf(revenueSpec, overrides), ROUTES.visualize)).toBe(expected);
  });
});

describe('Annotate canvas selectors', () => {
  it.each([
    { name: 'data' },
    { name: 'publish' },
    { name: 'visualize', tab: 'chart-type' },
    { name: 'visualize', tab: 'layout' },
    { name: 'visualize', tab: 'refine' },
    { name: 'visualize', tab: 'annotate' },
  ] satisfies EditorRoute[])('edits only the canonical chart on $name $tab', (route) => {
    expect(canvasInteraction(route, revenueSpec, revenueSpec)).toBe(
      route.name !== 'visualize' ? 'read' : route.tab === 'annotate' ? 'edit' : 'select',
    );
    expect(canvasInteraction(route, { ...revenueSpec }, revenueSpec)).toBe('read');
  });
  it('keeps tables in read mode', () => {
    const table = chartProject('table').spec;
    expect(canvasInteraction({ name: 'visualize', tab: 'refine' }, table, table)).toBe('read');
  });
  it('names the action available on each route', () => {
    for (const tab of ['chart-type', 'refine', 'layout'] as const)
      expect(deskHint({ name: 'visualize', tab })).toBe(
        'Click any part of the chart to change it.',
      );
    expect(deskHint({ name: 'visualize', tab: 'annotate' })).toBe(
      'Double-click text to edit. Drag notes to move them.',
    );
    for (const route of [{ name: 'data' }, { name: 'publish' }] satisfies EditorRoute[])
      expect(deskHint(route)).toBe(
        'Inspect values below. Open Annotate to edit text and notes on the chart.',
      );
  });
});

describe('a chart with no rows', () => {
  const WAITING = 'Waiting for data. Go to the Data step to continue setup or import a table.';
  const BROKEN =
    'Showing previous data. Filter needs Region. Repair the recipe before using these rows.';
  const NO_ROWS = {
    title: 'No rows to draw',
    body: 'Go to Data to change the steps, paste a table or import a file.',
  };

  it('asks a waiting draft to continue setup', () => {
    expect(selectNoDataWords(pendingTableProject('Rents'))).toEqual({
      title: 'Waiting for data',
      body: 'Go to Data to continue setup, paste a table or import a file.',
    });
  });

  it.each([
    ['a table whose filter keeps no row', filteredToNone()],
    ['a chart saved with a broken step and no rows', brokenWithNoRows()],
    ['a chart whose spec has no rows', newProject({ ...revenueSpec, data: [] })],
  ])('does not call %s a setup draft', (_name, project) => {
    expect(selectNoDataWords(project)).toEqual(NO_ROWS);
  });

  it('leaves the waiting prompt off the notice row', () => {
    expect(selectRecipeNotice(pendingTableProject('Rents'), WAITING)).toBeUndefined();
  });

  it('keeps the repair notice for a broken step whatever rows are left', () => {
    expect(selectRecipeNotice(brokenWithNoRows(), BROKEN)).toBe(BROKEN);
  });

  it.each<[string, () => ReturnType<typeof newProject>, string | undefined, string | undefined]>([
    [
      'a waiting draft',
      () => pendingTableProject('Rents'),
      WAITING,
      'Add data before checking or publishing this chart.',
    ],
    [
      'a broken step with no rows',
      brokenWithNoRows,
      BROKEN,
      'Repair the recipe to check the chart and see which rows readers will receive.',
    ],
    [
      'a working recipe with no rows',
      filteredToNone,
      undefined,
      'The chart has no rows to check or publish. Change the steps on Data or import a table.',
    ],
    ['a chart with rows', () => newProject(revenueSpec), undefined, undefined],
  ])('pauses checks on %s by its own reason', (_name, project, problem, pause) => {
    expect(selectChecksPause(project(), problem)).toBe(pause);
  });
});
