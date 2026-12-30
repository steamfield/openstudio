/** Values derived from editor state for the canvas and controls. */

import type { DesignDiagnostic } from '@opendata-ai/openchart-core';
import type { ImageOptions } from '@openstudio/core/export-options';
import { isPendingData } from '@openstudio/core/pending-data';
import type { StudioProject } from '@openstudio/core/project';
import { chartOf, type SupportedSpec, tableOf } from '@openstudio/core/spec-kind';
import { chartTitle } from '@openstudio/library/chart-record';
import type { EditorRoute } from '../../app/routes';
import type { BadgeTone, ButtonVariant } from '../../ui';
import type { EditorNotice, EditorState, SaveStatus } from './state';

/** The editor candidate that leads, or `none` when another surface owns the primary action. */
export type PrimaryAction =
  'proceed' | 'social' | 'export' | 'publish' | 'goToData' | 'downloadProject' | 'none';

/** The save state as the top bar's badge shows it. */
export interface SaveBadge {
  /** The status word. */
  label: 'Draft' | 'Saving' | 'Saved' | 'Not saved';
  /** The badge's marker and color. */
  tone: BadgeTone;
}

const FOUR_DIGIT_YEAR = /^\d{4}$/;

const SAVE_BADGES: Record<SaveStatus, SaveBadge> = {
  idle: { label: 'Draft', tone: 'neutral' },
  pending: { label: 'Saving', tone: 'neutral' },
  saved: { label: 'Saved', tone: 'done' },
  failed: { label: 'Not saved', tone: 'danger' },
  conflict: { label: 'Not saved', tone: 'danger' },
};

/** The first four characters of a row's time value, which are its year when it has one. */
function yearOf(value: unknown): string {
  return String(value).slice(0, 4);
}

/** The field a chart plots on a temporal x axis, or null for anything else. */
function temporalField(spec: SupportedSpec): string | null {
  const chart = chartOf(spec);
  return chart?.encoding.x?.type === 'temporal' ? chart.encoding.x.field : null;
}

/** The current document's visualization. */
export function selectSpec(state: EditorState): SupportedSpec {
  return state.history.present.spec;
}

/** The chart title as it appears in the library. */
export function selectTitle(spec: SupportedSpec): string {
  return chartTitle(spec);
}

/** Whether the visualization is a chart, not a map or a table. */
export function selectIsChart(spec: SupportedSpec): boolean {
  return chartOf(spec) !== null;
}

/** Whether the visualization is a table. */
export function selectIsTable(spec: SupportedSpec): boolean {
  return tableOf(spec) !== null;
}

/** The sorted, unique four-digit years on a chart's temporal x field; empty for anything else. */
export function selectYears(spec: SupportedSpec): string[] {
  const field = temporalField(spec);
  if (!field) return [];
  const years = spec.data
    .map((row) => yearOf(row[field]))
    .filter((year) => FOUR_DIGIT_YEAR.test(year));
  return [...new Set(years)].sort();
}

/** The year the preview runs through: `previewYear` when it is one of `years`, else the last year. */
export function selectSelectedYear(
  years: string[],
  previewYear: string | null,
): string | undefined {
  return previewYear && years.includes(previewYear) ? previewYear : years.at(-1);
}

/**
 * The spec the canvas shows: rows up to `previewYear` with the subtitle noting
 * it, or `spec` itself (the same object) when nothing is filtered.
 */
export function selectPreviewSpec(spec: SupportedSpec, previewYear: string | null): SupportedSpec {
  const field = temporalField(spec);
  if (!field || !previewYear) return spec;
  const years = selectYears(spec);
  const selectedYear = selectSelectedYear(years, previewYear);
  if (!selectedYear || selectedYear === years.at(-1)) return spec;
  const subtitle = spec.chrome?.subtitle;
  const subtitleText = typeof subtitle === 'string' ? subtitle : (subtitle?.text ?? '');
  const text = [subtitleText, `Preview through ${selectedYear}`].filter(Boolean).join(' · ');
  return {
    ...spec,
    data: spec.data.filter((row) => yearOf(row[field]) <= selectedYear),
    chrome: {
      ...spec.chrome,
      subtitle: typeof subtitle === 'object' ? { ...subtitle, text } : text,
    },
  };
}

/** A timed chart exports the base. Ordinary images follow the canvas year. */
export function selectImageSource(
  { history, previewYear }: Pick<EditorState, 'history' | 'previewYear'>,
  preview?: SupportedSpec,
): SupportedSpec {
  const { spec, sequence } = history.present;
  if (sequence) return spec;
  const shown = preview ?? selectPreviewSpec(spec, previewYear);
  return shown === spec ? spec : { ...spec, data: shown.data };
}

/** How many checks failed; checks that could not run do not count. */
export function selectFailedChecks(diagnostics: DesignDiagnostic[]): number {
  return diagnostics.filter((diagnostic) => diagnostic.status === 'failed').length;
}

/** The save badge, which shows "Not saved" while writes are only kept in memory. */
export function selectSaveBadge(state: EditorState): SaveBadge {
  return SAVE_BADGES[state.unavailableReason ? 'failed' : state.saveStatus];
}

/** A table's effective image options, without rewriting the session's chart settings. */
export function effectiveImageOptions(options: ImageOptions, isTable: boolean): ImageOptions {
  if (
    !isTable ||
    (options.format !== 'jpg' &&
      options.format !== 'webp' &&
      options.size.preset !== 'social' &&
      options.size.preset !== 'square')
  )
    return options;
  return {
    ...options,
    format: options.format === 'jpg' || options.format === 'webp' ? 'png' : options.format,
    size:
      options.size.preset === 'social' || options.size.preset === 'square'
        ? { preset: 'chart' }
        : options.size,
  };
}

/** Whether the visualization has any rows to draw. */
export function selectHasData(project: StudioProject): boolean {
  return project.spec.data.length > 0 && !isPendingData(project);
}

/** What the canvas says when there are no rows to draw. */
export interface NoDataWords {
  /** The heading. */
  title: string;
  /** The sentence under it. */
  body: string;
}

/**
 * The canvas words with no rows to draw: a draft waiting for its first data continues setup, and a
 * chart whose own rows prepare to none is not called a draft.
 */
export function selectNoDataWords(project: StudioProject): NoDataWords {
  if (isPendingData(project))
    return {
      title: 'Waiting for data',
      body: 'Go to Data to continue setup, paste a table or import a file.',
    };
  return {
    title: 'No rows to draw',
    body: 'Go to Data to change the steps, paste a table or import a file.',
  };
}

/**
 * The preparation problem the notice row shows: none for a draft waiting for its first data, whose
 * prompt is on Data and the canvas, and `problem` for every other chart, with rows or without.
 */
export function selectRecipeNotice(
  project: StudioProject,
  problem: string | undefined,
): string | undefined {
  return isPendingData(project) ? undefined : problem;
}

/**
 * Why Publish holds its checks, or undefined when they run: a waiting draft needs data, a broken
 * recipe needs repair, and a chart whose rows prepare to none has nothing to check.
 */
export function selectChecksPause(
  project: StudioProject,
  problem: string | undefined,
): string | undefined {
  if (isPendingData(project)) return 'Add data before checking or publishing this chart.';
  if (problem)
    return 'Repair the recipe to check the chart and see which rows readers will receive.';
  if (!selectHasData(project))
    return 'The chart has no rows to check or publish. Change the steps on Data or import a table.';
  return undefined;
}

/** Whether the browser is saving to memory or the latest write failure is still active. */
export function selectSaveIsFailing(state: EditorState): boolean {
  return Boolean(state.unavailableReason) || state.saveFailureKind !== null;
}

/**
 * The screen's one primary button, which every candidate compares itself to:
 *
 * - `none` while assistant setup owns the primary action.
 * - While the local store is stopped, Proceed stays primary on Data and Visualize.
 * - `downloadProject` when storage is full, or when another save failure is
 *   showing its notice.
 * - `proceed` on Data, whose canvas (and any render error on it) is hidden.
 * - `goToData`, the no-data screen's button, on Visualize and Publish without rows.
 * - `none` while the paper shows a render error, whose own action leads, as the
 *   RenderError mock shows.
 * - `export` for Export image on Publish and `proceed` on Visualize otherwise.
 *   Social mode gives its PNG or ZIP download the primary action on Publish.
 */
export function selectPrimaryAction(state: EditorState, route: EditorRoute): PrimaryAction {
  if (state.assistantSetupVisible) return 'none';
  if (
    !state.storeStopped &&
    (state.saveFailureKind === 'full' ||
      (selectSaveIsFailing(state) && state.notice?.source === 'save'))
  )
    return 'downloadProject';
  if (route.name === 'data') return 'proceed';
  if (!selectHasData(state.history.present)) return 'goToData';
  if (state.renderError !== null) return 'none';
  if (route.name === 'publish' && state.social.enabled) return 'social';
  return route.name === 'publish' ? 'export' : 'proceed';
}

/** The variant of a candidate for the primary: `primary` when it is `action`, else `secondary`. */
export function selectActionVariant(primary: PrimaryAction, action: PrimaryAction): ButtonVariant {
  return primary === action ? 'primary' : 'secondary';
}

/**
 * Whether the notice row offers "Download project": only for a notice a failed
 * save raised, whatever the save status says now, so the button outlives the
 * next edit's pending save and never joins an unrelated danger notice.
 */
export function selectNoticeOffersDownload(notice: EditorNotice): boolean {
  return notice.source === 'save';
}

/** The failed-check count in words: "1 check" or "N checks". */
export function selectCheckCount(failedChecks: number): string {
  return `${failedChecks} ${failedChecks === 1 ? 'check' : 'checks'}`;
}

/** The Publish link's name: "Publish", "Publish, 1 check" or "Publish, N checks". */
export function selectPublishLabel(failedChecks: number): string {
  if (failedChecks === 0) return 'Publish';
  return `Publish, ${selectCheckCount(failedChecks)}`;
}

/** How the canvas chart responds to the pointer on this route. @throws Never. */
export function canvasInteraction(
  route: EditorRoute,
  previewSpec: SupportedSpec,
  spec: SupportedSpec,
): 'read' | 'select' | 'edit' {
  if (previewSpec !== spec || !chartOf(spec) || route.name !== 'visualize') return 'read';
  return route.tab === 'annotate' ? 'edit' : 'select';
}

/** The route-specific canvas hint. @throws Never. */
export function deskHint(route: EditorRoute): string {
  if (route.name !== 'visualize')
    return 'Inspect values below. Open Annotate to edit text and notes on the chart.';
  return route.tab === 'annotate'
    ? 'Double-click text to edit. Drag notes to move them.'
    : 'Click any part of the chart to change it.';
}
