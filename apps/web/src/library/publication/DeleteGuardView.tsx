/**
 * Shows the delete guard's state on the library screen: the wait for the live check, a failed
 * check with Try again, or the unpublish-first dialog.
 */
import type { AccountsApi } from '../../accounts/api';
import { Button, Notice, Working } from '../../ui';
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
  if (state.kind === 'checking') return <Working label="Checking which charts are published" />;
  if (state.kind === 'failed')
    return (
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
    );
  if (state.kind === 'blocked')
    return (
      <UnpublishFirstDialog
        api={api}
        viewer={viewer}
        live={state.live}
        total={state.total}
        onClose={dismiss}
        onDelete={state.proceed}
        onUnpublished={onUnpublished}
      />
    );
  return null;
}
