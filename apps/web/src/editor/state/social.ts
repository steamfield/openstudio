/** Per-chart selection, separate from persistent layout edits and personal preferences. */

import type { SocialLayout } from '@openstudio/core/social-layout';
import { SOCIAL_TARGETS, type SocialTarget } from '@openstudio/core/social-sizes';
import { tableOf } from '@openstudio/core/spec-kind';
import type { EditorState } from './state';

/** A null checklist has never been opened. An empty list deliberately downloads nothing. */
export interface SocialSelection {
  enabled: boolean;
  activeId: string;
  checkedIds: string[] | null;
  scope: 'size' | 'global';
  proof: boolean;
  historyChange?: { label: string; id: string };
}

/** Fresh session on chart open and import. */
export function initialSocial(): SocialSelection {
  return {
    enabled: false,
    activeId: SOCIAL_TARGETS[0].id,
    checkedIds: null,
    scope: 'size',
    proof: false,
  };
}

/** Transition away from device editing, dropping stale placement and selection. */
export function changeSocial(state: EditorState, change: Partial<SocialSelection>): EditorState {
  const social = { ...state.social, ...change };
  const changed =
    social.enabled !== state.social.enabled ||
    social.activeId !== state.social.activeId ||
    social.scope !== state.social.scope;
  if (!changed) return { ...state, social };
  return {
    ...state,
    social,
    selectedPart: null,
    requestTarget: null,
    selectedMark: null,
    placementTool: null,
    selectionResets: state.selectionResets + 1,
    focusRequest: null,
  };
}

/** Announce undo and redo without changing anyone's active proof or checked files. */
function historyChange(before: EditorState, next: EditorState, action: string) {
  if (before.history.present === next.history.present) return next.social.historyChange;
  if (action !== 'undone' && action !== 'redone') return;
  const previous = before.history.present.socialLayouts ?? [];
  const current = next.history.present.socialLayouts ?? [];
  const targets = new Map([...previous, ...current].map(({ target }) => [target.id, target]));
  const affected = [...targets.values()].filter(({ id }) => {
    if (id === next.social.activeId && next.social.scope === 'size') return false;
    const was = previous.find((l) => l.target.id === id);
    const now = current.find((l) => l.target.id === id);
    return was !== now && JSON.stringify(was) !== JSON.stringify(now);
  });
  if (!affected.length) return;
  return {
    label: `${action === 'undone' ? 'Undid' : 'Redid'} changes to ${affected.map((t) => t.name).join(', ')}.`,
    id: affected[0].id,
  };
}

/** Seed once, even on direct route changes. Every new size starts in local scope. */
export function reconcileSocial(
  before: EditorState,
  next: EditorState,
  action: string,
): EditorState {
  const social = next.social;
  if (!social.enabled) return next;
  const spec = next.history.present.spec;
  if (tableOf(spec) || !spec.data.length)
    return { ...next, social: initialSocial(), requestTarget: null };
  const switched =
    next.routeStep !== before.routeStep ||
    social.activeId !== before.social.activeId ||
    !before.social.enabled;
  const seed = next.routeStep === 'publish' && social.checkedIds === null;
  if (!switched && !seed) {
    const changed = historyChange(before, next, action);
    return changed === social.historyChange
      ? next
      : { ...next, social: { ...social, historyChange: changed } };
  }
  return {
    ...next,
    requestTarget: social.scope === 'global' ? null : next.requestTarget,
    social: {
      ...social,
      historyChange: undefined,
      scope: 'size',
      proof: false,
      checkedIds: seed ? [social.activeId] : social.checkedIds,
    },
  };
}

/** Project snapshots take priority, even if the browser has renamed or removed the template. */
export function socialCatalog(
  personal: readonly SocialTarget[],
  layouts: readonly SocialLayout[] = [],
) {
  const entries = new Map([...SOCIAL_TARGETS, ...personal].map((target) => [target.id, target]));
  for (const { target } of layouts) entries.set(target.id, target);
  return [...entries.values()];
}

/** A deleted choice can never implicitly add another file to the batch. */
export function survivingSelection(social: SocialSelection, targets: readonly SocialTarget[]) {
  const ids = new Set(targets.map((target) => target.id));
  const checkedIds = social.checkedIds?.filter((id) => ids.has(id)) ?? null;
  const active =
    targets.find((t) => t.id === social.activeId) ??
    targets.find((t) => checkedIds?.includes(t.id)) ??
    targets[0];
  return { active, checkedIds };
}
