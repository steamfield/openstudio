/** Opens separate charts from imported projects, samples and copies. */

import type { Result } from '@openstudio/core/errors';
import { applyOperation } from '@openstudio/core/operations/apply';
import { newProject, type StudioProject } from '@openstudio/core/project';
import { referencePatterns } from '@openstudio/core/samples/patterns';
import { withTheme } from '@openstudio/core/theme/chart-theme';
import type { StudioTheme } from '@openstudio/core/theme/types';
import { chartTitle } from '@openstudio/library/chart-record';
import type { StoreLocation } from '@openstudio/library/location';
import type { ChartMeta, ChartStore } from '@openstudio/library/types';
import { chartHash, type EditorRoute } from '../../app/routes';
import { createChart } from '../../charts/library-actions';
import { libraryFailureDetail } from '../../charts/library-failure';
import { defaultTheme } from '../../themes/theme-library';
import type { CommandDeps } from './commands';

/** Whether a new chart opened, or the reason it did not, for a caller to show on its own surface. */
export type StartResult = Result;

/** Why a new chart was not started: the open chart's edits had to be saved first. */
const UNSAVED_BEFORE_START =
  'The new chart was not opened because this chart has edits that are not saved. Save or download them first.';

/** The cause of a refused start whose reason already shows in the save notice, so no caller adds a notice. */
export class UnsavedEditsError extends Error {
  override name = 'UnsavedEditsError';
}

/** Storage and navigation for starting a document. */
export interface StartDocumentDeps {
  store: ChartStore;
  location: StoreLocation;
  now(): number;
  navigate(hash: string): void;
}

/** The sentence for a chart the store could not create, with the next step for a full store. */
function creationFailureMessage(error: unknown, location: StoreLocation): string {
  return `The chart was not created. ${libraryFailureDetail(error, location)}`;
}

/**
 * Creates and opens a new chart. Resolves with the reason when the store cannot
 * create it, after logging the failure once; showing the reason is the caller's job.
 */
export async function startDocument(
  deps: StartDocumentDeps,
  project: StudioProject,
  route: EditorRoute,
): Promise<StartResult> {
  let chart: ChartMeta;
  try {
    chart = await createChart(deps.store, project, deps.now(), deps.location);
  } catch (error) {
    console.error('Could not create the chart.', error);
    return { ok: false, message: creationFailureMessage(error, deps.location), cause: error };
  }
  deps.navigate(chartHash(chart.id, route));
  return { ok: true, value: undefined };
}

/** Shows a failed start in the notice row, unless its reason already shows in the save notice. */
function showStartFailure(deps: CommandDeps, result: StartResult): StartResult {
  if (!result.ok && !(result.cause instanceof UnsavedEditsError)) {
    deps.dispatch({ type: 'noticeShown', message: result.message, tone: 'danger' });
  }
  return result;
}

function chartDestination(
  chart: NonNullable<CommandDeps['chart']>,
  showChartType = false,
): StartDocumentDeps {
  const from = chart.currentHash();
  return {
    store: chart.store,
    location: chart.location,
    now: Date.now,
    navigate(hash) {
      if (chart.currentHash() === from)
        chart.openHash(hash, { showChartType, firstSuggestion: showChartType });
    },
  };
}

/** Builds a new data or sample chart using the default resolved after saving the current chart. */
export type ProjectBuilder = (theme: StudioTheme | null) => StudioProject;

/**
 * Saves any pending edit and opens a separate chart for the new document.
 * Resolves with the reason when that save or the creation fails and shows
 * nothing: the caller picks the surface.
 * @throws {Error} When there is no library store for the editor.
 */
export async function startEditorChart(
  deps: CommandDeps,
  project: StudioProject | ProjectBuilder,
  route: EditorRoute,
  showChartType = false,
): Promise<StartResult> {
  const { chart } = deps;
  if (!chart) throw new Error('Starting a chart requires a library store.');
  const destination = chartDestination(chart, showChartType);
  if (!(await chart.flush()))
    return { ok: false, message: UNSAVED_BEFORE_START, cause: new UnsavedEditsError() };
  const built = typeof project === 'function' ? project(await defaultTheme(chart.themes)) : project;
  return startDocument(destination, built, route);
}

/**
 * Opens a sample as a separate chart on the current Visualize tab; a failed
 * creation shows a danger notice.
 * @throws {Error} When the sample or the library store is missing.
 */
export async function chooseSample(deps: CommandDeps, id: string): Promise<StartResult> {
  const sample = referencePatterns.find((pattern) => pattern.id === id);
  if (!sample) throw new Error(`There is no sample called "${id}".`);
  const tab = deps.getState().visualizeTab;
  return startEditorChart(
    deps,
    (theme) => {
      const project = newProject(structuredClone(sample.spec));
      return theme ? withTheme(project, theme) : project;
    },
    { name: 'visualize', tab },
  ).then((result) => showStartFailure(deps, result));
}

function nameCopy(project: StudioProject) {
  return applyOperation(
    project,
    {
      name: 'document.rename',
      input: { title: `Copy of ${chartTitle(project.spec)}` },
    },
    { now: Date.now, newId: () => crypto.randomUUID() },
  );
}

/** Opens a copy of the project the editor displays. */
export async function duplicateOpenChart(deps: CommandDeps): Promise<void> {
  const { chart } = deps;
  if (!chart?.isOpen) return;
  const destination = chartDestination(chart);
  // The menu can commit a typed title just before calling Duplicate.
  await Promise.resolve();
  const copy = nameCopy(deps.getState().history.present);
  if (!copy.ok) {
    if ('cause' in copy) console.error('Could not name the chart copy.', copy.cause);
    deps.dispatch({ type: 'noticeShown', message: copy.message, tone: 'danger' });
    return;
  }
  await chart.flush();
  showStartFailure(deps, await startDocument(destination, copy.project, chart.route));
}
