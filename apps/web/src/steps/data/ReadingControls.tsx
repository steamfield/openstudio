/**
 * The table bar's reading controls: the switch "First row is header" (`data.setHeaderRow`) and
 * the button "Swap rows and columns" (`data.transpose`), both reading `sourceReading` through
 * `useEditor()`. Refusals and the fields-chosen-again notice show in the notice row.
 */

import { lostHighlights } from '@openstudio/core/chart-types/switch-notice';
import type { StudioProject } from '@openstudio/core/project';
import { chartOf } from '@openstudio/core/spec-kind';
import { type JSX, useState } from 'react';
import { withSocialResets } from '../../editor/commands/run-operation';
import { useEditor } from '../../editor/EditorProvider';
import { Button, Dialog, DialogPresence, Switch } from '../../ui';

/**
 * The header switch, on unless the open project records `headerRow: false`, and the swap button.
 * @throws Never: a refusal shows in the notice row and leaves the switch as it was.
 */
export function ReadingControls(): JSX.Element {
  const { state, apply, commandDeps } = useEditor();
  const project = state.history.present;
  const [review, setReview] = useState<{ project: StudioProject; notice: string }>();
  const swap = { name: 'data.transpose', input: {} } as const;
  function propose() {
    const chart = chartOf(project.spec);
    if (chart && lostHighlights(chart, null)) {
      const { result } = withSocialResets(project, [swap]);
      if (result.ok && result.notice && lostHighlights(chart, chartOf(result.project.spec))) {
        setReview({ project, notice: result.notice });
        return;
      }
    }
    apply(swap);
  }
  function confirm() {
    setReview(undefined);
    if (review?.project === commandDeps.getState().history.present) apply(swap);
  }

  const headerRow = state.history.present.sourceReading?.headerRow ?? true;
  return (
    <>
      <Switch
        label="First row is header"
        value={headerRow}
        onChange={(on) => apply({ name: 'data.setHeaderRow', input: { on } })}
      />
      <Button variant="ghost" onPress={propose}>
        Swap rows and columns
      </Button>
      <DialogPresence>
        {review?.project === project && (
          <Dialog
            title="Swap rows and columns?"
            isOpen
            onOpenChange={() => setReview(undefined)}
            actions={
              <>
                <Button variant="secondary" onPress={() => setReview(undefined)}>
                  Cancel
                </Button>
                <Button onPress={confirm}>Swap rows and columns</Button>
              </>
            }
          >
            <p className="wrap-anywhere">{review.notice}</p>
          </Dialog>
        )}
      </DialogPresence>
    </>
  );
}
