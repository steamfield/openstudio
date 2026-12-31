/** Asks before a shared-chart change drops saved size adjustments, then runs it with their resets. */

import type { SocialLayout } from '@openstudio/core/social-layout';
import type { JSX } from 'react';
import { Button, Dialog, DialogPresence } from '../ui';
import { useEditor } from './EditorProvider';

/** How many saved adjustments one lost layout holds: one per note position, one for the legend. */
function adjustments({ noteOffsets, legendPosition }: SocialLayout): number {
  return (noteOffsets?.length ?? 0) + (legendPosition === undefined ? 0 : 1);
}

/** What one size loses, in words: “1 note position and the legend position”. */
function lostWords({ noteOffsets, legendPosition }: SocialLayout): string {
  const notes = noteOffsets?.length ?? 0;
  return [
    notes > 0 && `${notes} note ${notes === 1 ? 'position' : 'positions'}`,
    legendPosition !== undefined && 'the legend position',
  ]
    .filter(Boolean)
    .join(' and ');
}

/**
 * Shown while the notice row holds a change refused for losing size adjustments and the chart is
 * still the one it was refused on. Names every affected size and what it loses. Cancel, Escape
 * and the backdrop dismiss the refusal; confirming runs the resets and the change as one undo step.
 */
export function SocialLossDialog(): JSX.Element | null {
  const { state, dispatch, confirmSocialLoss } = useEditor();
  const loss = state.notice?.socialLoss;
  if (!loss || loss.project !== state.history.present) return <DialogPresence />;
  const total = loss.losses.reduce((sum, layout) => sum + adjustments(layout), 0);
  const cancel = () => dispatch({ type: 'noticeDismissed' });
  return (
    <DialogPresence>
      <Dialog
        isOpen
        title={`Remove ${total} size ${total === 1 ? 'adjustment' : 'adjustments'}?`}
        onOpenChange={(open) => {
          if (!open) cancel();
        }}
        actions={
          <>
            <Button autoFocus onPress={cancel}>
              Cancel
            </Button>
            <Button variant="primary" onPress={confirmSocialLoss}>
              Remove and continue
            </Button>
          </>
        }
      >
        <p>This change to the shared chart also removes saved adjustments on these sizes:</p>
        <LostAdjustments losses={loss.losses} />
      </Dialog>
    </DialogPresence>
  );
}

/** Each size `losses` names with what it loses, then how to bring them back. */
export function LostAdjustments({ losses }: { losses: readonly SocialLayout[] }): JSX.Element {
  return (
    <>
      <ul aria-label="Adjustments removed" className="grid gap-1">
        {losses.map((layout) => (
          <li key={layout.target.id}>
            {layout.target.name}: {lostWords(layout)}
          </li>
        ))}
      </ul>
      <p>Undo brings them back with the change.</p>
    </>
  );
}
