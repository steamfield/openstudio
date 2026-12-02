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
  /**
   * The switch still in flight: the tab it goes to, the tab it left and the reveal to show once it
   * lands, null for a change with no section to reveal.
   */
  pending: { tab: VisualizeTab; from: VisualizeTab; reveal: ChangeReveal | null } | null;
}

/** Whether focus is inside the inspector, where a reveal would move what the author is using. */
function focusInInspector(): boolean {
  return document.getElementById('inspector')?.contains(document.activeElement) ?? false;
}

/**
 * While a reply runs and the inspector shows, each new change opens its section on the Visualize
 * tab that holds it, scrolls it into view and flashes it. The tab switches at most once per reply,
 * replacing the history entry, and the reveal waits until that tab shows; once that switch has
 * landed, a change on a tab the author is not on shows nothing. A change with no section (a chart
 * type or field pick) only switches the tab. A reply is followed once it has been seen running, so
 * a change that lands as it settles still shows; a reply never seen running (a restored transcript)
 * shows nothing. Nothing happens while focus is inside the inspector, or for changes whose control
 * is not on a Visualize tab.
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
    if (!inspectorShown || route.name !== 'visualize' || focusInInspector()) return;
    const place = changeSection(change.operation, spec);
    const target = place?.route;
    if (target?.name !== 'visualize') return;
    const reveal: ChangeReveal | null = place?.section
      ? {
          operation: change.operation,
          key: crypto.randomUUID(),
          tab: target.tab,
          ...(change.ref ? { ref: change.ref } : {}),
        }
      : null;
    if (target.tab === route.tab) {
      current.pending = null;
      if (reveal) dispatch({ type: 'changeRevealed', reveal });
      return;
    }
    if (current.switchedTo === null) {
      current.switchedTo = target.tab;
      current.pending = { tab: target.tab, from: route.tab, reveal };
      navigate(target, { replace: true });
      return;
    }
    // A later change for the tab the switch is still going to replaces what it will reveal.
    if (current.pending?.tab === target.tab && reveal) current.pending.reveal = reveal;
  }, [reply, count, inspectorShown, route, spec, navigate, dispatch]);

  // A pending reveal shows once its tab does; going anywhere else or hiding the inspector drops it.
  useEffect(() => {
    const current = followed.current;
    const pending = current?.pending;
    if (!current || !pending) return;
    const tab = route.name === 'visualize' ? route.tab : null;
    if (tab === pending.from && inspectorShown) return;
    current.pending = null;
    if (tab !== pending.tab || !pending.reveal || !inspectorShown || focusInInspector()) return;
    dispatch({ type: 'changeRevealed', reveal: pending.reveal });
  }, [route, inspectorShown, dispatch]);
}
