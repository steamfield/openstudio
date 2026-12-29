/** The open chart's way back to public data while it still has no rows. */
import { isPendingData } from '@openstudio/core/pending-data';
import { formatAppRoute } from '../app/routes';
import { useEditor } from './EditorProvider';

/**
 * The find screen for this draft, null when this tab can't edit it, or undefined once the chart has
 * data or a request. @throws {Error} Outside EditorProvider.
 */
export function useDraftLink(): string | null | undefined {
  const { state, chartId } = useEditor();
  if (state.findDataRequest || !isPendingData(state.history.present)) return undefined;
  if (state.access !== 'owner' || state.signedOut) return null;
  return formatAppRoute({ name: 'new', view: 'find', chartId });
}
