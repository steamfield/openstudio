/** The one chart part or table column a request is about, and what a request may change on it. */
import { withheldColumns } from '@openstudio/core/assistant/withheld';
import { formatRef, refLabel } from '@openstudio/core/chart-ref';
import { readColumnTarget, shownColumnIndexes } from '@openstudio/core/operations/table-target';
import { type OperationCall, OperationInputError } from '@openstudio/core/operations/types';
import type { StudioProject } from '@openstudio/core/project';
import { tableOf } from '@openstudio/core/spec-kind';
import { useEffect, useState } from 'react';
import { useEditor } from '../editor/EditorProvider';
import { partAfterHistory, targetAfterEdit } from '../editor/state/selection';
import { optionalChartRef } from '../shared/optional-chart-ref';
import type { SendContext } from './assistant-session';

/** The target the composer shows and the next request carries. */
export interface RequestTarget {
  /** The formatted reference sent with the request. */
  selected?: string;
  /** The author's name for it. */
  label?: string;
  missingNote?: boolean;
  /** Drops the target from the draft without closing its inspector. */
  remove?(): void;
}

const MISSING_PART = 'That selection is no longer available. Select it again.';
const MISSING_COLUMN = 'That column is no longer in the table. Select it again.';

/**
 * Resolves the draft against the latest project, including outside edits and history changes.
 * @throws {Error} Outside EditorProvider.
 */
export function useRequestTarget() {
  const { state, dispatch } = useEditor();
  const [restored, setRestored] = useState<string>();
  const current = state.requestTarget;
  useEffect(() => {
    if (current) setRestored(undefined);
  }, [current]);
  const project = state.history.present;
  const target = current ?? targetAfterEdit(optionalChartRef(restored), project.spec);
  const remove = () => {
    setRestored(undefined);
    dispatch({ type: 'requestTargetRemoved' });
  };
  return {
    ...describeTarget(target, project, state.history.past, restored),
    remove,
    restore(selected?: string) {
      dispatch({ type: 'requestTargetRemoved' });
      setRestored(selected);
    },
    release: () => setRestored(undefined),
  };
}

function describeTarget(
  target: ReturnType<typeof targetAfterEdit>,
  project: StudioProject,
  past: readonly { project: StudioProject }[],
  restored?: string,
): RequestTarget {
  if (!target)
    return restored === undefined ? {} : { selected: restored, label: 'Unavailable selection' };
  const part = target.kind === 'missing' ? target.ref : target;
  if (target.kind === 'missing' && part.kind === 'annotation') {
    const previous = past.findLast((entry) => partAfterHistory(part, entry.project.spec));
    const note = previous ? refLabel(part, previous.project) : 'the note';
    return {
      selected: formatRef(part),
      label: previous
        ? `You removed ${note}. Undo or remove it from the request.`
        : 'This note is no longer on the chart. Remove it from the request.',
      missingNote: true,
    };
  }
  const label =
    part.kind === 'column'
      ? tableOf(project.spec)?.columns.find((column) => column.key === part.field)?.label ||
        part.field
      : refLabel(part, project);
  return {
    selected: formatRef(part),
    label: target.kind === 'missing' ? `${label} (unavailable)` : label,
  };
}

/** Why a request about `context` can't be sent for this project, or undefined when it can. */
export function targetProblem(
  context: SendContext | undefined,
  project: StudioProject,
): string | undefined {
  if (context?.selected === undefined) return;
  const part = optionalChartRef(context.selected);
  if (part?.kind !== 'column')
    return partAfterHistory(part, project.spec) ? undefined : MISSING_PART;
  const table = tableOf(project.spec);
  if (!table) return MISSING_COLUMN;
  const matches = shownColumnIndexes(table, part.field);
  if (!matches.length || !table.data.some((row) => Object.hasOwn(row, part.field)))
    return MISSING_COLUMN;
  if (matches.length > 1)
    return 'That field appears in more than one column. Select another column or remove the selection.';
  if (withheldColumns(project).rows.has(part.field))
    return 'This column is private. Select another column or remove the selection.';
}

/** Why a tool call goes beyond the request's target, or undefined when it may run. */
export function targetRefusal(
  call: OperationCall,
  context: SendContext | undefined,
): string | undefined {
  const part = optionalChartRef(context?.selected);
  if (part?.kind !== 'column') return;
  if (call.name === 'data.renameColumn')
    return 'Change only the selected column heading. Remove the selection to edit the data.';
  if (call.name !== 'tableColumn.setHeading') return;
  try {
    if (readColumnTarget(call.input).ref.field === part.field) return;
  } catch (cause) {
    if (!(cause instanceof OperationInputError)) throw cause;
    return cause.message;
  }
  return 'Choose the selected column for this heading change.';
}
