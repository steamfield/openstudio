/** Opens separate charts from imported projects, samples and copies. */

import { chartHash, type EditorRoute } from '../../app/routes';
import { chartTitle } from '../../charts/chart-record';
import { createChart } from '../../charts/library-actions';
import { messageOf } from '../../core/errors';
import { applyOperation } from '../../core/operations/apply';
import { newProject, type StudioProject } from '../../core/project';
import { referencePatterns } from '../../samples/patterns';
import type { ChartMeta, ChartStore } from '../../store/types';
import type { CommandDeps } from './commands';

/** Whether a new chart opened, or the reason it did not, for a dialog to show beside its input. */
export type StartResult = { ok: true } | { ok: false; message: string };

/** Why a new chart was not started: the open chart's edits had to be saved first. */
const UNSAVED_BEFORE_START =
  'The new chart was not opened because this chart has edits that are not saved. Save or download them first.';

/** Storage and navigation for starting a document. */
export interface StartDocumentDeps {
  store: ChartStore;
  now(): number;
  showError(message: string): void;
  navigate(hash: string): void;
}

/** Creates and opens a new chart, or shows the creation failure and resolves with its reason. */
export async function startDocument(
  deps: StartDocumentDeps,
  project: StudioProject,
  route: EditorRoute,
): Promise<StartResult> {
  let chart: ChartMeta;
  try {
    chart = await createChart(deps.store, project, deps.now());
  } catch (error) {
    console.error('Could not create the chart.', error);
    const message = `This browser could not create the chart. ${messageOf(error)}`;
    deps.showError(message);
    return { ok: false, message };
  }
  deps.navigate(chartHash(chart.id, route));
  return { ok: true };
}

function chartDestination(
  deps: CommandDeps,
  chart: NonNullable<CommandDeps['chart']>,
  showChartType = false,
): StartDocumentDeps {
  const from = chart.currentHash();
  return {
    store: chart.store,
    now: Date.now,
    showError: (message) => deps.dispatch({ type: 'noticeShown', message, tone: 'danger' }),
    navigate(hash) {
      if (chart.currentHash() === from) chart.openHash(hash, showChartType);
    },
  };
}

/**
 * Saves any pending edit and opens a separate chart for the new document.
 * Resolves with the reason when that save or the creation fails; the save's
 * own notice already shows, so only a failed creation adds one.
 * @throws {Error} When there is no library store for the editor.
 */
export async function startEditorChart(
  deps: CommandDeps,
  project: StudioProject,
  route: EditorRoute,
  showChartType = false,
): Promise<StartResult> {
  const { chart } = deps;
  if (!chart) throw new Error('Starting a chart requires a library store.');
  const destination = chartDestination(deps, chart, showChartType);
  if (!(await chart.flush())) return { ok: false, message: UNSAVED_BEFORE_START };
  return startDocument(destination, project, route);
}

/**
 * Opens a sample as a separate chart on the current Visualize tab.
 * @throws {Error} When the sample or the library store is missing.
 */
export function chooseSample(deps: CommandDeps, id: string): Promise<StartResult> {
  const sample = referencePatterns.find((pattern) => pattern.id === id);
  if (!sample) throw new Error(`There is no sample called "${id}".`);
  return startEditorChart(deps, newProject(structuredClone(sample.spec)), {
    name: 'visualize',
    tab: deps.getState().visualizeTab,
  });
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
  const destination = chartDestination(deps, chart);
  // The menu can commit a typed title just before calling Duplicate.
  await Promise.resolve();
  const copy = nameCopy(deps.getState().history.present);
  if (!copy.ok) {
    if ('cause' in copy) console.error('Could not name the chart copy.', copy.cause);
    destination.showError(copy.message);
    return;
  }
  await chart.flush();
  await startDocument(destination, copy.project, chart.route);
}
