import { useLayoutEffect, useRef } from 'react';
import { Button, Dialog } from '../ui';
export function DeleteThemeDialog({
  name,
  count,
  isOpen,
  busy,
  onOpenChange,
  onDelete,
}: {
  name: string;
  count: number;
  isOpen: boolean;
  busy: boolean;
  onOpenChange(open: boolean): void;
  onDelete(): void;
}) {
  return (
    <Dialog
      title="Delete theme"
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!busy) onOpenChange(open);
      }}
      actions={
        <>
          <Button aria-label="Cancel" onPress={() => onOpenChange(false)} isDisabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onPress={onDelete} isDisabled={busy}>
            Delete theme
          </Button>
        </>
      }
    >
      <DeleteExplanation name={name} count={count} />
    </Dialog>
  );
}

/** Mounted inside the portal, so the initial focus also works when the overlay mounts later. */
function DeleteExplanation({ name, count }: { name: string; count: number }) {
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    body.current
      ?.closest('[role="dialog"]')
      ?.querySelector<HTMLButtonElement>('button[aria-label="Cancel"]')
      ?.focus();
  }, []);
  return (
    <div ref={body} className="grid gap-3">
      <p>
        {name} is used by {count} {count === 1 ? 'chart' : 'charts'} in this browser. They keep
        their current look, and their Theme section says the theme is gone.
      </p>
      <p>This cannot be undone. Export the theme first if you may want it back.</p>
    </div>
  );
}
