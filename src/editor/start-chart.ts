/** Opens separate charts from imported projects, samples and copies. */

import { chartTitle } from '../charts/chart-record';
import { createChart, duplicateChart } from '../charts/library-actions';
import { applyOperation } from '../core/operations/apply';
import { newProject, type StudioProject } from '../core/project';
import { referencePatterns } from '../patterns';
import type { ChartMeta, ChartStore } from '../store/types';
import type { CommandDeps } from './commands';
import { messageOf } from './errors';
import { chartHash, type EditorRoute } from './routes';

/** Storage and navigation for starting a document. */
export interface StartDocumentDeps {
  store: ChartStore;
  now(): number;
  showError(message: string): void;
  navigate(hash: string): void;
}

/** Creates and opens a new chart, or reports a creation failure and resolves false. */
export async function startDocument(
  deps: StartDocumentDeps,
  project: StudioProject,
  route: EditorRoute,
): Promise<boolean> {
  let chart: ChartMeta;
  try {
    chart = await createChart(deps.store, project, deps.now());
  } catch (error) {
    console.error('Could not create the chart.', error);
    deps.showError(`This browser could not create the chart. ${messageOf(error)}`);
    return false;
  }
  deps.navigate(chartHash(chart.id, route));
  return true;
}

function chartDestination(
  deps: CommandDeps,
  store: ChartStore,
  from: string,
  showChartType = false,
): StartDocumentDeps {
  return {
    store,
    now: Date.now,
    showError: (message) => deps.dispatch({ type: 'noticeShown', message, tone: 'danger' }),
    navigate(hash) {
      if (location.hash !== from) return;
      location.hash = hash;
      if (showChartType) history.replaceState({ visualizeTab: 'chart-type' }, '');
    },
  };
}

/**
 * Saves any pending edit and opens a separate chart for the new document.
 * @throws {Error} When there is no library store for the editor.
 */
export async function startEditorChart(
  deps: CommandDeps,
  project: StudioProject,
  route: EditorRoute,
  showChartType = false,
): Promise<boolean> {
  const { chart } = deps;
  if (!chart) throw new Error('Starting a chart requires a library store.');
  const destination = chartDestination(deps, chart.store, location.hash, showChartType);
  if (!(await chart.flush())) return false;
  return startDocument(destination, project, route);
}

/**
 * Opens a sample as a separate chart on the current Visualize tab.
 * @throws {Error} When the sample or the library store is missing.
 */
export function chooseSample(deps: CommandDeps, id: string): Promise<boolean> {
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

/** Opens a copy, including local edits when a save of the original is refused. */
export async function duplicateOpenChart(deps: CommandDeps): Promise<void> {
  const { chart } = deps;
  if (!chart?.isOpen) return;
  const destination = chartDestination(deps, chart.store, location.hash);
  if (!(await chart.flush())) {
    const copy = nameCopy(deps.getState().history.present);
    if (!copy.ok) {
      if ('cause' in copy) console.error('Could not name the chart copy.', copy.cause);
      destination.showError(copy.message);
      return;
    }
    await startDocument(destination, copy.project, chart.route);
    return;
  }
  try {
    const copy = await duplicateChart(chart.store, chart.id, Date.now());
    destination.navigate(chartHash(copy.id, chart.route));
  } catch (error) {
    console.error('Could not duplicate the chart.', error);
    destination.showError(`Could not duplicate this chart. ${messageOf(error)}`);
  }
}
