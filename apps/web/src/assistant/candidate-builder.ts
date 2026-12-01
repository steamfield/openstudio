/** Builds chart candidates on scratch copies of the request-time project during a candidates-mode reply. */

import type { ApplyOutcome } from '@openstudio/assistant/loop';
import { callRef } from '@openstudio/core/assistant/call-ref';
import { formatRef } from '@openstudio/core/chart-ref';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { OperationCall } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';

/** One candidate: its title and caption, the calls that built it, and the project they produced. */
export interface ChartCandidate {
  title: string;
  caption: string;
  calls: OperationCall[];
  project: StudioProject;
}

/** The scratch state of one suggestion run; nothing here reaches the editor's history. */
export interface CandidateBuilder {
  /** The candidates so far, as a new array after every change. */
  items(): ChartCandidate[];
  /** The open candidate's project, or the request-time project before any candidate opens. */
  project(): StudioProject;
  /** Opens a candidate on a fresh copy of the request-time project. */
  open(title: string, caption: string): void;
  /** Applies `call` to the open candidate's project and records it; refused when none is open. */
  apply(call: OperationCall): ApplyOutcome;
}

const OPERATION_CONTEXT = { now: Date.now, newId: () => crypto.randomUUID() };
const NO_CANDIDATE = 'No candidate is open. Call start_candidate before any chart operation.';

/**
 * Creates the scratch builder for one suggestion run from the project as it was when the request was sent.
 * @throws Never.
 */
export function createCandidateBuilder(
  requestProject: StudioProject,
  onChange: () => void,
): CandidateBuilder {
  let items: ChartCandidate[] = [];

  function replaceOpen(candidate: ChartCandidate): void {
    items = [...items.slice(0, -1), candidate];
    onChange();
  }

  return {
    items: () => items,
    project: () => items.at(-1)?.project ?? requestProject,
    open(title, caption) {
      items = [...items, { title, caption, calls: [], project: requestProject }];
      onChange();
    },
    apply(call) {
      const open = items.at(-1);
      if (!open) return { ok: false, message: NO_CANDIDATE };
      const applied = applyOperation(open.project, call, OPERATION_CONTEXT);
      if (!applied.ok) {
        if (applied.reason === 'unexpected')
          console.error(
            `Operation ${call.name} failed`,
            'cause' in applied ? applied.cause : undefined,
          );
        return { ok: false, message: applied.message };
      }
      replaceOpen({ ...open, calls: [...open.calls, call], project: applied.project });
      const ref = callRef(call, applied.project);
      return {
        ok: true,
        label: applied.label,
        ...(ref ? { ref: formatRef(ref) } : {}),
        ...(applied.notice === undefined ? {} : { notice: applied.notice }),
      };
    },
  };
}
