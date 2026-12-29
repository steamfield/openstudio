/** The one chart part or table column a request is about, and what a request may change on it. */
import { formatRef, refLabel } from '@openstudio/core/chart-ref';
import type { OperationCall } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { useEditor } from '../editor/EditorProvider';
import type { SendContext } from './assistant-session';

/** The target the composer shows and the next request carries. */
export interface RequestTarget {
  /** The formatted reference sent with the request. */
  selected?: string;
  /** The author's name for it. */
  label?: string;
  /** Drops the target from the draft without closing its inspector. */
  remove?(): void;
}

/** Reads the current target from the editor's selection. @throws Error outside EditorProvider. */
export function useRequestTarget(): RequestTarget {
  const { state } = useEditor();
  const part = state.selectedPart;
  if (!part) return {};
  return { selected: formatRef(part), label: refLabel(part, state.history.present) };
}

/** Why a request about `context` can't be sent for this project, or undefined when it can. */
export function targetProblem(
  _context: SendContext | undefined,
  _project: StudioProject,
): string | undefined {
  return undefined;
}

/** Why a tool call goes beyond the request's target, or undefined when it may run. */
export function targetRefusal(
  _call: OperationCall,
  _context: SendContext | undefined,
): string | undefined {
  return undefined;
}
