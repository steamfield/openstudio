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
          <Button autoFocus onPress={() => onOpenChange(false)} isDisabled={busy}>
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

function DeleteExplanation({ name, count }: { name: string; count: number }) {
  return (
    <div className="grid gap-3">
      <p>
        {count === 0
          ? `No charts in this browser use ${name}.`
          : `${name} is used by ${count} ${count === 1 ? 'chart' : 'charts'} in this browser. They keep their current look, and their Theme section says the theme is gone.`}
      </p>
      <p>This cannot be undone. Export the theme first if you may want it back.</p>
    </div>
  );
}
