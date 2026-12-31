/**
 * Shows the delete guard's state on the library screen: the wait for the live check, a failed
 * check with Try again, or the unpublish-first dialog.
 */
import type { AccountsApi } from '../../accounts/api';
import { Button, DialogPresence, Notice, Working } from '../../ui';
import type { Viewer } from './publication-state';
import { UnpublishFirstDialog } from './UnpublishFirstDialog';
import type { DeleteGuard } from './useDeleteGuard';

/** Renders nothing while no deletion is waiting. */
export function DeleteGuardView({
  api,
  viewer,
  guard,
  onUnpublished,
}: {
  api: AccountsApi;
  viewer: Viewer | null;
  guard: DeleteGuard;
  onUnpublished: () => void;
}) {
  const { state, dismiss } = guard;
  return (
    <>
      {state.kind === 'checking' && <Working label="Checking which charts are published" />}
      {state.kind === 'failed' && (
        <Notice
          tone="danger"
          title="Could not check which charts are published"
          actions={
            <>
              <Button onPress={state.retry}>Try again</Button>
              <Button variant="ghost" onPress={dismiss}>
                Dismiss
              </Button>
            </>
          }
        >
          {state.message}
        </Notice>
      )}
      <DialogPresence>
        {state.kind === 'blocked' && (
          <UnpublishFirstDialog
            api={api}
            viewer={viewer}
            live={state.live}
            total={state.total}
            onClose={dismiss}
            onDelete={state.proceed}
            onUnpublished={onUnpublished}
          />
        )}
      </DialogPresence>
    </>
  );
}
