/**
 * The accounts library's publishing notices: a failed read of the live list, and the delete
 * guard's wait, failure or dialog. An unpublish here re-reads the live list so the rows update.
 */
import type { AccountsApi } from '../../accounts/api';
import { Button, Notice } from '../../ui';
import { DeleteGuardView } from './DeleteGuardView';
import { usePublicationContext } from './PublicationContext';
import type { Viewer } from './publication-state';
import type { DeleteGuard } from './useDeleteGuard';

/** Must sit inside a PublicationProvider; renders nothing outside one. */
export function PublicationNotices({
  api,
  viewer,
  guard,
}: {
  api: AccountsApi;
  viewer: Viewer | null;
  guard: DeleteGuard;
}) {
  const publications = usePublicationContext();
  if (!publications) return null;
  const { listing, reload } = publications;
  return (
    <>
      {listing.kind === 'failed' && (
        <Notice
          tone="danger"
          title="Could not check which charts are published"
          actions={<Button onPress={() => void reload()}>Try again</Button>}
        >
          {listing.message}
        </Notice>
      )}
      <DeleteGuardView
        api={api}
        viewer={viewer}
        guard={guard}
        onUnpublished={() => void reload()}
      />
    </>
  );
}
