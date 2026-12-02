/** Shows each change of a running reply in the visible inspector without taking focus. */

import type { TranscriptEntry } from '@openstudio/core/assistant/transcript';
import { useEffect, useRef } from 'react';
import { useEditor } from '../editor/EditorProvider';
import { changeSection } from '../steps/visualize/change-section';

/**
 * While a reply runs and the inspector shows, each new change opens its section on the Visualize
 * tab that holds it, scrolls it into view and flashes it. The tab switches at most once per reply,
 * replacing the history entry. Nothing happens while focus is inside the inspector, or for changes
 * whose control is not on a Visualize tab.
 * @throws Never.
 */
export function useRevealChanges(entries: readonly TranscriptEntry[], inspectorShown: boolean) {
  const { spec, route, navigate, dispatch } = useEditor();
  const last = entries.at(-1);
  const reply = last?.role === 'assistant' && last.status === 'running' ? last : undefined;
  const count = reply?.changes.length ?? 0;
  const seen = useRef<{ replyId: string; count: number; switched: boolean } | null>(null);
  useEffect(() => {
    if (!reply) return;
    if (seen.current?.replyId !== reply.id)
      seen.current = { replyId: reply.id, count: 0, switched: false };
    const current = seen.current;
    if (count <= current.count) return;
    current.count = count;
    const change = reply.changes[count - 1];
    if (!inspectorShown || route.name !== 'visualize') return;
    if (document.getElementById('inspector')?.contains(document.activeElement)) return;
    const target = changeSection(change.operation, spec)?.route;
    if (target?.name !== 'visualize') return;
    if (target.tab !== route.tab) {
      if (current.switched) return;
      current.switched = true;
      navigate(target, { replace: true });
    }
    dispatch({
      type: 'changeRevealed',
      reveal: { operation: change.operation, key: crypto.randomUUID() },
    });
  }, [reply, count, inspectorShown, route, spec, navigate, dispatch]);
}
