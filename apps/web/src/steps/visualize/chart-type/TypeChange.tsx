/** A tile press that would discard authored edits waits for confirmation on the same draft. */
import { chartTypeDef } from '@openstudio/core/chart-types/registry';
import { switchLoss } from '@openstudio/core/chart-types/switch-notice';
import type { UploadMapType } from '@openstudio/core/operations/map-upload';
import type { TypedOperationCall } from '@openstudio/core/operations/registry';
import type { StudioProject } from '@openstudio/core/project';
import type { SocialLayout } from '@openstudio/core/social-layout';
import { useState } from 'react';
import { withSocialResets } from '../../../editor/commands/run-operation';
import { useEditor } from '../../../editor/EditorProvider';
import { LostAdjustments } from '../../../editor/SocialLossDialog';
import { Button, Dialog, DialogPresence } from '../../../ui';
import type { useCommitFailure } from './useCommitFailure';

type Choice = Extract<TypedOperationCall, { name: 'chartType.choose' }>;
interface Pending {
  project: StudioProject;
  name: string;
  notice?: string;
  losses: readonly SocialLayout[];
  accept: () => void;
}

/**
 * Suggestions and gallery tiles share the same candidate check. Map tiles open a picker
 * before there is a set to build on, but no map can carry Cartesian notes or sorting; the
 * picker's own change refuses a loss of size adjustments and names the resets it needs.
 * A switch that would drop size adjustments lists them in the same dialog, and confirming
 * runs their resets and the switch as one undo step.
 */
export function useTypeChange(
  commit: ReturnType<typeof useCommitFailure>,
  openMap: (type: UploadMapType, notice?: string) => void,
) {
  const { state, commandDeps, applyInDialog, applySocialLossConfirmed } = useEditor();
  const project = state.history.present;
  const [pending, setPending] = useState<Pending>();
  if (pending && pending.project !== project) setPending(undefined);
  function propose(call: Choice, grid?: string) {
    const type = call.input.type;
    const def = chartTypeDef(type);
    if (!def) return;
    const map = type === 'choropleth' || type === 'symbolMap';
    let notice = switchLoss(project, null, map)?.notice;
    let losses: readonly SocialLayout[] = [];
    let refused = false;
    if (!map && (notice || project.socialLayouts?.length)) {
      const candidate = withSocialResets(project, [call]);
      losses = candidate.losses;
      refused = !candidate.result.ok;
      notice = notice && candidate.result.ok ? candidate.result.notice : undefined;
      // Losing only line styles or end labels goes ahead, and the notice row says so with Undo.
      const { result } = candidate;
      if (
        notice &&
        !losses.length &&
        result.ok &&
        !switchLoss(project, result.project.spec, false, result.project.recipe)?.asksFirst
      )
        notice = undefined;
    } else if (map && !switchLoss(project, null, true)?.asksFirst) notice = undefined;
    const tile = grid ? { grid, type: def.id } : undefined;
    const accept = () => {
      if (map) openMap(type, notice);
      else if (losses.length)
        commit.attempt(
          () =>
            applySocialLossConfirmed({
              calls: [call],
              losses,
              project,
              ...(notice !== undefined && { acknowledgedNotice: notice }),
            }),
          call,
          tile,
        );
      else commit.attempt(() => applyInDialog(call, notice), call, tile);
    };
    // A switch refused even after the resets shows that refusal at once and changes nothing.
    if ((!notice && !losses.length) || refused) return accept();
    setPending({ project, name: def.name, notice, losses, accept });
  }
  function confirm() {
    setPending(undefined);
    if (pending && commandDeps.getState().history.present === pending.project) pending.accept();
  }
  const dialog = (
    <DialogPresence>
      {pending && pending.project === project && (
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
          {pending.notice && <p className="wrap-anywhere">{pending.notice}</p>}
          {pending.losses.length > 0 && (
            <>
              <p>Switching also removes saved adjustments on these sizes:</p>
              <LostAdjustments losses={pending.losses} />
            </>
          )}
        </Dialog>
      )}
    </DialogPresence>
  );
  return { propose, dialog };
}
