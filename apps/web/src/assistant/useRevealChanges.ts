/** Shows each change of a running reply in the visible inspector without taking focus. */

import type { TranscriptEntry } from '@openstudio/core/assistant/transcript';
import { useEffect, useRef } from 'react';
import type { VisualizeTab } from '../app/routes';
import { useEditor } from '../editor/EditorProvider';
import type { ChangeReveal } from '../editor/state/state';
import { changeSection } from '../steps/visualize/change-section';

/** What this hook remembers about the reply it follows. */
interface FollowedReply {
  replyId: string;
  /** How many of the reply's changes have been handled. */
  count: number;
  /** The tab this reply switched to, or null before its one switch. */
  switchedTo: VisualizeTab | null;
  /** A reveal waiting for its tab to show, so its section can scroll into view. */
  pending: { reveal: ChangeReveal; from: VisualizeTab } | null;
}

/**
 * While a reply runs and the inspector shows, each new change opens its section on the Visualize
 * tab that holds it, scrolls it into view and flashes it. The tab switches at most once per reply,
 * replacing the history entry, and the reveal waits until that tab shows. A reply is followed once
 * it has been seen running, so a change that lands as it settles still shows; a reply never seen
 * running (a restored transcript) shows nothing. Nothing happens while focus is inside the
 * inspector, or for changes whose control is not on a Visualize tab.
 * @throws Never.
 */
export function useRevealChanges(entries: readonly TranscriptEntry[], inspectorShown: boolean) {
  const { spec, route, navigate, dispatch } = useEditor();
  const last = entries.at(-1);
  const reply = last?.role === 'assistant' ? last : undefined;
  const count = reply?.changes.length ?? 0;
  const followed = useRef<FollowedReply | null>(null);

  useEffect(() => {
    if (!reply) return;
    if (reply.status === 'running' && followed.current?.replyId !== reply.id)
      followed.current = { replyId: reply.id, count: 0, switchedTo: null, pending: null };
    const current = followed.current;
    if (current?.replyId !== reply.id || count <= current.count) return;
    current.count = count;
    const change = reply.changes[count - 1];
    if (!inspectorShown || route.name !== 'visualize') return;
    if (document.getElementById('inspector')?.contains(document.activeElement)) return;
    const target = changeSection(change.operation, spec)?.route;
    if (target?.name !== 'visualize') return;
    const reveal: ChangeReveal = {
      operation: change.operation,
      key: crypto.randomUUID(),
      tab: target.tab,
      ...(change.ref ? { ref: change.ref } : {}),
    };
    if (target.tab === route.tab) {
      current.pending = null;
      dispatch({ type: 'changeRevealed', reveal });
      return;
    }
    if (current.switchedTo !== null && current.switchedTo !== target.tab) return;
    if (current.switchedTo === null) {
      current.switchedTo = target.tab;
      navigate(target, { replace: true });
    }
    current.pending = { reveal, from: route.tab };
  }, [reply, count, inspectorShown, route, spec, navigate, dispatch]);

  // A pending reveal shows once its tab does; going anywhere but there drops it.
  useEffect(() => {
    const current = followed.current;
    const pending = current?.pending;
    if (!current || !pending) return;
    const tab = route.name === 'visualize' ? route.tab : null;
    if (tab === pending.from) return;
    current.pending = null;
    if (tab === pending.reveal.tab) dispatch({ type: 'changeRevealed', reveal: pending.reveal });
  }, [route, dispatch]);
}
