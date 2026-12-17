/** Builds chart candidates on scratch copies of the request-time project during a candidates-mode reply. */

import type { ApplyOutcome } from '@openstudio/assistant/loop';
import { callRef } from '@openstudio/core/assistant/call-ref';
import { formatRef } from '@openstudio/core/chart-ref';
import { CHART_TYPE_LABELS, deriveChartType } from '@openstudio/core/chart-type';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { OperationCall } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import {
  applyWithBoundaries,
  loadBoundariesFor,
  OPERATION_CONTEXT,
} from '../editor/commands/run-operation';

/** One candidate: its title and caption, the calls that built it, and the project they produced. */
export interface ChartCandidate {
  title: string;
  caption: string;
  calls: OperationCall[];
  project: StudioProject;
}

/** The scratch state of one suggestion run; nothing here reaches the editor's history. */
export interface CandidateBuilder {
  /** The finished candidates, as a new array whenever one finishes. */
  finished(): ChartCandidate[];
  /** The open candidate's project, or the request-time project before any candidate opens. */
  project(): StudioProject;
  /** Finishes the open candidate and opens a new one on a fresh copy of the request-time project. */
  open(title: string, caption: string): void;
  /**
   * Applies `call` to the open candidate's project and records it, once the map boundaries it
   * cannot run without have loaded, as the editor's own apply path does.
   * @throws {Error} When no candidate is open, which the loop never allows.
   */
  apply(call: OperationCall): Promise<ApplyOutcome>;
  /** Finishes the open candidate when the reply ends done; any other ending leaves it unfinished. */
  finish(): void;
  /** Try the gallery on the original table, without any partial model edits. */
  localSuggestion(): ChartCandidate | undefined;
}

/**
 * Creates the scratch builder for one suggestion run from the project as it was when the request was sent.
 * A candidate is finished when the next one opens or the reply ends done, and only if a call changed it.
 * `onFinished` runs whenever the finished list grows.
 * @throws Never.
 */
export function createCandidateBuilder(
  requestProject: StudioProject,
  onFinished: () => void,
  signal?: AbortSignal,
): CandidateBuilder {
  let finished: ChartCandidate[] = [];
  let open: ChartCandidate | null = null;

  function closeOpen(): void {
    const closing = open;
    open = null;
    if (signal?.aborted || !closing?.calls.length) return;
    finished = [...finished, closing];
    onFinished();
  }

  return {
    finished: () => finished,
    project: () => open?.project ?? requestProject,
    open(title, caption) {
      if (signal?.aborted) return;
      closeOpen();
      open = { title, caption, calls: [], project: requestProject };
    },
    async apply(call) {
      if (signal?.aborted) return { ok: false, message: 'Stopped.' };
      if (!open) throw new Error(`${call.name} ran before any candidate opened.`);
      // The loop awaits each call before the next event, so the open candidate stays this one.
      const target = open;
      const unloaded = await loadBoundariesFor(target.project, call);
      if (signal?.aborted) return { ok: false, message: 'Stopped.' };
      if (unloaded) return unloaded;
      const applied = applyWithBoundaries(target.project, () =>
        applyOperation(target.project, call, OPERATION_CONTEXT),
      );
      if (!applied.ok) {
        if (applied.reason === 'unexpected')
          console.error(
            `Operation ${call.name} failed`,
            'cause' in applied ? applied.cause : undefined,
          );
        return { ok: false, message: applied.message };
      }
      open = { ...target, calls: [...target.calls, call], project: applied.project };
      const ref = callRef(call, applied.project);
      return {
        ok: true,
        label: applied.label,
        ...(ref ? { ref: formatRef(ref) } : {}),
        ...(applied.notice === undefined ? {} : { notice: applied.notice }),
      };
    },
    finish: closeOpen,
    localSuggestion() {
      const call: OperationCall = { name: 'chartType.applyFirstSuggestion', input: {} };
      const applied = applyOperation(requestProject, call, OPERATION_CONTEXT);
      if (!applied.ok) {
        if (applied.reason === 'unexpected')
          console.error('Could not suggest a chart from the columns.', applied.cause);
        return;
      }
      return {
        title: CHART_TYPE_LABELS[deriveChartType(applied.project.spec)],
        caption: 'Suggested by OpenStudio',
        calls: [call],
        project: applied.project,
      };
    },
  };
}
