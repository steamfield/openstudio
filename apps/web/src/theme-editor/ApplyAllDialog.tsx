import type { ApplyAllProgress } from '../themes/apply-all';
import { Button, Dialog } from '../ui';

export function ApplyAllDialog({
  name,
  count,
  progress,
  onClose,
  onApply,
}: {
  name: string;
  count: number;
  progress: ApplyAllProgress | null;
  onClose(): void;
  onApply(): void;
}) {
  return (
    <Dialog
      title={`Apply ${name} to ${count} ${count === 1 ? 'chart' : 'charts'}?`}
      isOpen
      onOpenChange={(open) => {
        if (!open && !progress) onClose();
      }}
      actions={
        <>
          <Button autoFocus onPress={onClose} isDisabled={Boolean(progress)}>
            Cancel
          </Button>
          <Button variant="primary" onPress={onApply} isDisabled={Boolean(progress)}>
            Apply to charts
          </Button>
        </>
      }
    >
      <p>
        The theme replaces custom chart colors. Charts open in another tab are skipped. This can’t
        be undone from the chart.
      </p>
      {progress && (
        <output>
          Applying… {progress.completed} of {count}
        </output>
      )}
    </Dialog>
  );
}
