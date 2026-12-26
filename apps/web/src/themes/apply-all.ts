/** Updates stored chart snapshots through the same operation, session and locks as an editor. */
import { sameJson } from '@openstudio/core/document';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { StudioProject } from '@openstudio/core/project';
import { chartTheme, themeIsCurrent } from '@openstudio/core/theme/chart-theme';
import type { StudioTheme } from '@openstudio/core/theme/types';
import type { StoreLocation } from '@openstudio/library/location';
import type { ThemeStore } from '@openstudio/library/theme-types';
import type { ChartMeta, ChartStore } from '@openstudio/library/types';
import { type ChartClaim, claimChart } from '../charts/chart-lock';
import { createChartSession, openChart, type SaveResult } from '../charts/chart-session';
import { onLibraryChange } from '../charts/library-events';
import { storeWords } from '../charts/store-words';
import { openTheme } from './theme-library';

export const CHARTS_LOAD_FAILURE = 'Charts could not be loaded. Reload the page to try again.';
const UPDATE_FAILURE = 'The chart could not be updated. Reload the page and try again.';
export interface ThemeChart {
  id: string;
  title: string;
}
/** A ready chart's snapshot when the confirmation was opened. */
export interface ThemeChartTarget extends ThemeChart {
  project: StudioProject;
}
export interface ApplyAllResult {
  updated: ThemeChart[];
  skippedOpenElsewhere: ThemeChart[];
  alreadyCurrent: ThemeChart[];
  changed: ThemeChart[];
  failed: (ThemeChart & { message: string })[];
  notice?: string;
}
export interface ApplyAllProgress {
  completed: number;
  total: number;
}

/** Unreadable and non-live metadata and bodies never contribute to theme usage or targets. */
export async function readThemeChart(
  themeId: string,
  meta: ChartMeta | null,
  store: ChartStore,
): Promise<ThemeChartTarget | null> {
  if (!meta || meta.deletedAt !== undefined || meta.status !== 'ok' || meta.themeId !== themeId)
    return null;
  try {
    const opened = await openChart(store, meta.id);
    if (opened.status !== 'ready' || chartTheme(opened.project).ref?.id !== themeId) return null;
    return { id: meta.id, title: meta.title, project: opened.project };
  } catch (cause) {
    console.error(`Could not inspect chart “${meta.title}” for a theme update.`, cause);
    return null;
  }
}

/** Lists once when opening a theme; the run reuses these snapshots rather than scanning again. */
export async function themeCharts(themeId: string, store: ChartStore): Promise<ThemeChartTarget[]> {
  const targets: ThemeChartTarget[] = [];
  for (const meta of await store.list()) {
    const target = await readThemeChart(themeId, meta, store);
    if (target) targets.push(target);
  }
  return targets.sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
}

/** Watches only named charts entering, leaving, or already belonging to this theme. */
export function onThemeChartsChanged(
  themeId: string,
  store: ChartStore,
  chartIds: Iterable<string>,
  listener: (id: string, meta: ChartMeta | null) => void,
  onError: (cause: unknown) => void,
): () => void {
  const known = new Set(chartIds);
  let active = true;
  const unsubscribe = onLibraryChange((id) => {
    void store.getMeta(id).then(
      (meta) => {
        if (!active) return;
        const belonged = known.delete(id);
        const belongs = meta?.themeId === themeId;
        if (belongs) known.add(id);
        if (belonged || belongs) listener(id, meta);
      },
      (cause) => {
        if (active) onError(cause);
      },
    );
  });
  return () => {
    active = false;
    unsubscribe();
  };
}

/** What applying a theme would replace that an author can also set. */
function themedSpec({ spec }: StudioProject) {
  return { theme: spec.theme, brand: spec.chrome?.brand };
}

/** Revalidates the confirmed theme, then updates each target under its own revision-aware claim. */
export async function applyThemeToAll(
  theme: StudioTheme,
  deps: {
    store: ChartStore;
    themes: ThemeStore;
    revision: number | null;
    targets: readonly ThemeChartTarget[];
    location: StoreLocation;
    signal: AbortSignal;
    onProgress?(progress: ApplyAllProgress): void;
  },
): Promise<ApplyAllResult> {
  const result: ApplyAllResult = {
    updated: [],
    skippedOpenElsewhere: [],
    alreadyCurrent: [],
    changed: [],
    failed: [],
  };
  try {
    const current = await openTheme(deps.themes, theme.id);
    if (
      (current.kind !== 'stored' && current.kind !== 'built-in') ||
      (current.kind === 'stored' ? current.meta.revision : null) !== deps.revision ||
      !sameJson(current.theme, theme)
    ) {
      result.notice = `${theme.name} changed since you opened this. Review it and apply again.`;
      return result;
    }
  } catch (cause) {
    console.error('The confirmed theme could not be read.', cause);
    result.notice = 'Themes could not be loaded. Reload the page to try again.';
    return result;
  }
  let completed = 0;
  const total = deps.targets.length;
  deps.onProgress?.({ completed, total });
  for (const target of deps.targets) {
    if (deps.signal.aborted) break;
    const chart = { id: target.id, title: target.title };
    let claim: ChartClaim | undefined;
    try {
      claim = await claimChart(target.id);
      if (claim.role !== 'owner') {
        result.skippedOpenElsewhere.push(chart);
        continue;
      }
      let saving: Promise<SaveResult> | undefined;
      claim.onFlushRequest(async () => {
        await saving;
      });
      const opened = await openChart(deps.store, target.id);
      if (opened.status === 'missing') {
        result.changed.push(chart);
        continue;
      }
      if (opened.status !== 'ready') {
        result.failed.push({ ...chart, message: opened.reason });
        continue;
      }
      if (chartTheme(opened.project).ref?.id !== theme.id) {
        result.changed.push(chart);
        continue;
      }
      if (themeIsCurrent(opened.project, theme)) {
        result.alreadyCurrent.push(chart);
        continue;
      }
      // Preserve a newer snapshot, brand line or theme choice made after confirmation.
      if (!sameJson(themedSpec(opened.project), themedSpec(target.project))) {
        result.changed.push(chart);
        continue;
      }
      if (claim.role !== 'owner') {
        result.skippedOpenElsewhere.push(chart);
        continue;
      }
      if (deps.signal.aborted) break;
      const applied = applyOperation(
        opened.project,
        { name: 'theme.apply', input: { theme } },
        { now: Date.now, newId: () => crypto.randomUUID() },
      );
      if (!applied.ok) {
        if (applied.reason === 'unexpected')
          console.error(`Could not apply the theme to chart “${target.title}”.`, applied.cause);
        result.failed.push({
          ...chart,
          message: applied.reason === 'unexpected' ? UPDATE_FAILURE : applied.message,
        });
        continue;
      }
      const session = createChartSession(deps.store, opened, { now: Date.now }, deps.location);
      saving = session.save(applied.project);
      const saved = await saving;
      if (saved.status === 'saved') result.updated.push(chart);
      else
        result.failed.push({
          ...chart,
          message:
            saved.status === 'conflict'
              ? `${chart.title} changed elsewhere while updating. Review the chart and apply again.`
              : saved.message,
        });
    } catch (cause) {
      console.error(`Could not update chart “${target.title}”.`, cause);
      result.failed.push({ ...chart, message: storeWords(deps.location).saveFailed });
    } finally {
      claim?.release();
      completed++;
      deps.onProgress?.({ completed, total });
    }
  }
  return result;
}
