/** Confirms theme deletion with usage in the active chart library. */
import { useChartStore } from '../app/StoreProvider';
import { themeWords } from '../themes/theme-words';
import { Button, Dialog } from '../ui';
/** Shows the consequences before deleting a theme. */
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
  const { location } = useChartStore();
  return (
    <div className="grid gap-3">
      <p>{themeWords(location).usage(name, count)}</p>
      <p>This cannot be undone. Export the theme first if you may want it back.</p>
    </div>
  );
}
