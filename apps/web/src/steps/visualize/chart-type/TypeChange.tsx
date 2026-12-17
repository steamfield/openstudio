/** A tile press that would discard authored edits waits for confirmation on the same draft. */
import { chartTypeDef } from '@openstudio/core/chart-types/registry';
import { switchNotice } from '@openstudio/core/chart-types/switch-notice';
import { applyOperation } from '@openstudio/core/operations/apply';
import type { UploadMapType } from '@openstudio/core/operations/map-upload';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import type { StudioProject } from '@openstudio/core/project';
import { useState } from 'react';
import { OPERATION_CONTEXT } from '../../../editor/commands/run-operation';
import { useEditor } from '../../../editor/EditorProvider';
import { Button, Dialog } from '../../../ui';
import type { useCommitFailure } from './useCommitFailure';

type Choice = Extract<TypedOperationCall, { name: 'chartType.choose' }>;
interface Pending {
  project: StudioProject;
  name: string;
  notice: string;
  accept: () => void;
}

/**
 * Suggestions and gallery tiles share the same candidate check. Map tiles open a picker
 * before there is a set to build on, but no map can carry Cartesian notes or sorting.
 */
export function useTypeChange(
  commit: ReturnType<typeof useCommitFailure>,
  openMap: (type: UploadMapType, notice?: string) => void,
) {
  const { state, commandDeps, applyInDialog } = useEditor();
  const project = state.history.present;
  const [pending, setPending] = useState<Pending>();
  if (pending && pending.project !== project) setPending(undefined);
  function propose(call: Choice, grid?: string) {
    const type = call.input.type;
    const def = chartTypeDef(type);
    if (!def) return;
    const map = type === 'choropleth' || type === 'symbolMap';
    let notice = switchNotice(project.spec, null);
    if (notice && !map) {
      const candidate = applyOperation(project, call, OPERATION_CONTEXT);
      notice = candidate.ok ? candidate.notice : undefined;
    }
    const accept = () => {
      if (map) openMap(type, notice);
      else
        commit.attempt(
          () => applyInDialog(call, notice),
          call,
          grid ? { grid, type: def.id } : undefined,
        );
    };
    if (!notice) return accept();
    setPending({ project, name: def.name, notice, accept });
  }
  function confirm() {
    setPending(undefined);
    if (pending && commandDeps.getState().history.present === pending.project) pending.accept();
  }
  const dialog = pending && pending.project === project && (
    <Dialog
      title={`Switch to ${pending.name}?`}
      isOpen
      onOpenChange={() => setPending(undefined)}
      actions={
        <>
          <Button variant="secondary" onPress={() => setPending(undefined)}>
            Keep current
          </Button>
          <Button onPress={confirm}>Use {pending.name}</Button>
        </>
      }
    >
      <p className="wrap-anywhere">{pending.notice}</p>
    </Dialog>
  );
  return { propose, dialog };
}
