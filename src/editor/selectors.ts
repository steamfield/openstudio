import type { DesignDiagnostic } from '@opendata-ai/openchart-core';
import { chartOf, tableOf } from '../core/spec-kind';
import type { SupportedSpec } from '../Preview';
import type { BadgeTone, ButtonVariant } from '../ui';
import type { EditorRoute } from './routes';
import type { EditorNotice, EditorState, ExportFormat, SaveStatus } from './state';

/** Values the editor derives from its state. Pure, and safe to memoize. */

/** The button that is the screen's one primary, or `none` when no button leads. */
export type PrimaryAction = 'proceed' | 'export' | 'goToData' | 'downloadProject' | 'none';

/** The save state as the top bar's badge shows it. */
export interface SaveBadge {
  /** The status word. */
  label: 'Draft' | 'Saving' | 'Saved' | 'Not saved';
  /** The badge's marker and color. */
  tone: BadgeTone;
}

const UNTITLED = 'Untitled visualization';
const FOUR_DIGIT_YEAR = /^\d{4}$/;

const SAVE_BADGES: Record<SaveStatus, SaveBadge> = {
  idle: { label: 'Draft', tone: 'neutral' },
  pending: { label: 'Saving', tone: 'neutral' },
  saved: { label: 'Saved', tone: 'done' },
  failed: { label: 'Not saved', tone: 'danger' },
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

/** The visualization's title text, or "Untitled visualization" when it has none. */
export function selectTitle(spec: SupportedSpec): string {
  const title = spec.chrome?.title;
  return typeof title === 'string' ? title : (title?.text ?? UNTITLED);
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
  const text = `${subtitleText} · Preview through ${selectedYear}`;
  return {
    ...spec,
    data: spec.data.filter((row) => yearOf(row[field]) <= selectedYear),
    chrome: {
      ...spec.chrome,
      subtitle: typeof subtitle === 'object' ? { ...subtitle, text } : text,
    },
  };
}

/** How many checks failed; checks that could not run do not count. */
export function selectFailedChecks(diagnostics: DesignDiagnostic[]): number {
  return diagnostics.filter((diagnostic) => diagnostic.status === 'failed').length;
}

/** The save badge: "Not saved" whenever autosave is blocked or the last save failed. */
export function selectSaveBadge(state: EditorState): SaveBadge {
  return state.autosaveBlocked ? SAVE_BADGES.failed : SAVE_BADGES[state.saveStatus];
}

/** The format an export produces: always CSV for a table. */
export function selectExportFormat(state: EditorState): ExportFormat {
  return selectIsTable(selectSpec(state)) ? 'csv' : state.exportFormat;
}

/** Whether the visualization has any rows to draw. */
export function selectHasData(spec: SupportedSpec): boolean {
  return spec.data.length > 0;
}

/**
 * Whether the save is failing: the last save failed, or a save is pending while
 * the failed-save notice still shows. Edits while storage stays full swing the
 * status between 'pending' and 'failed', so the pending half counts as failing
 * and the buttons that yield to "Download project" do not swap on each keystroke.
 */
export function selectSaveIsFailing(state: EditorState): boolean {
  if (state.saveStatus === 'failed') return true;
  return state.saveStatus === 'pending' && state.notice?.source === 'save';
}

/**
 * The screen's one primary button, which every candidate compares itself to:
 *
 * - `downloadProject`, the notice row's "Download project", on every step
 *   while the save is failing ({@link selectSaveIsFailing}) and the failed-save
 *   notice shows, as the StorageFull mock shows.
 * - `proceed` on Data, whose canvas (and any render error on it) is hidden.
 * - `goToData`, the no-data screen's button, on Visualize and Publish without rows.
 * - `none` while the paper shows a render error, whose own action leads, as the
 *   RenderError mock shows.
 * - `export` on Publish and `proceed` on Visualize otherwise.
 */
export function selectPrimaryAction(state: EditorState, route: EditorRoute): PrimaryAction {
  if (selectSaveIsFailing(state) && state.notice?.source === 'save') return 'downloadProject';
  if (route.name === 'data') return 'proceed';
  if (!selectHasData(selectSpec(state))) return 'goToData';
  if (state.renderError !== null) return 'none';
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
