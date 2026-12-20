/** Asks before a published chart is taken down, since every page that embeds it changes. */
import type { JSX } from 'react';
import { Button, Dialog } from '../../ui';

/** The confirmation for Unpublish; `onConfirm` runs only from its own button. */
export function UnpublishDialog({
  isOpen,
  version,
  onCancel,
  onConfirm,
}: {
  isOpen: boolean;
  version: number;
  onCancel(): void;
  onConfirm(): void;
}): JSX.Element {
  return (
    <Dialog
      isOpen={isOpen}
      title="Unpublish this chart?"
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      actions={
        <>
          <Button autoFocus onPress={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" onPress={onConfirm}>
            Unpublish
          </Button>
        </>
      }
    >
      Readers stop seeing version {version}. Pages that embed it show that the chart is no longer
      available, at its last height. You can publish it again under the same link.
    </Dialog>
  );
}
