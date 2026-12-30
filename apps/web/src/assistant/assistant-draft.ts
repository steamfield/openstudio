/** Keeps unsent author text in this tab, isolated by chart and library session. */
import { useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { guardUnload } from '../app/unload';
import { onFolderChanged, onLibraryChange } from '../charts/library-events';
import type { SessionOwner } from '../opendata/pending-owner';
import { forgetAssistantDrafts, onForgetAssistantDrafts } from '../opendata/pending-request';
import type { FindDataRequest, FixedCohort } from '../opendata/request';
import type { FindDataView } from './assistant-session';
import {
  clearMemoryDrafts,
  type Drafts,
  hasMemoryDraft,
  holdDrafts,
  remove,
  restore,
  type TextEdit,
  write,
} from './draft-storage';

const SAVE_DELAY = 200;

/** Unsent text with the groups and checks it was filled with. */
export interface AssistantDraft {
  text: string;
  cohort?: FixedCohort;
  trend?: true;
  checks?: readonly string[];
}

/** Emptying a request releases its scope before the next question. */
export function changeDraft(current: AssistantDraft, text: string): AssistantDraft {
  return text.trim() ? { ...current, text } : { text };
}

const mounted = new Set<(id?: string) => void>();

// A chart may be deleted from the library after its editor has unmounted.
let watching = false;
function watchLibrary() {
  if (watching) return;
  watching = true;
  onForgetAssistantDrafts(() => {
    for (const clear of mounted) clear();
    clearMemoryDrafts();
  });
  onLibraryChange((id, revision) => {
    if (revision !== null) return;
    for (const clear of mounted) clear(id);
    remove(id);
  });
  onFolderChanged(forgetAssistantDrafts);
  guardUnload(() => hasMemoryDraft());
  if (
    window.opener &&
    (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)
      ?.type === 'navigate'
  )
    forgetAssistantDrafts();
}

function useDraftStorage(
  owner: SessionOwner | null,
  draft: Drafts,
  { blocked, invalidated }: ReturnType<typeof useInvalidation>,
  signedOut: boolean,
) {
  const [warning, setWarning] = useState(false);
  const save = useEffectEvent((current = draft) => {
    // A sign-out redirect can fire before React commits the cleared field.
    if (blocked || invalidated.current) return;
    if (owner?.access() === 'changed') return forgetAssistantDrafts();
    setWarning(!write(current));
  });
  useLayoutEffect(() => {
    const flush = () => save();
    const stop = guardUnload(() => {
      flush();
      return hasMemoryDraft(draft.chartId);
    });
    window.addEventListener('pagehide', flush);
    return () => {
      flush();
      stop();
      window.removeEventListener('pagehide', flush);
    };
  }, [draft.chartId]);
  useLayoutEffect(() => {
    // An expired session may leave this screen to someone else. Sign-out forgets drafts itself.
    if (signedOut && !invalidated.current) holdDrafts(draft);
    if (blocked) return;
    const timer = setTimeout(() => save(draft), SAVE_DELAY);
    return () => clearTimeout(timer);
  }, [draft, blocked, signedOut, invalidated]);
  return !blocked && warning;
}

function useInvalidation(chartId: string, signedOut: boolean, changed: boolean) {
  const [removed, setRemoved] = useState(false);
  const invalidated = useRef(false);
  useLayoutEffect(() => {
    const clear = (id?: string) => {
      if (id && id !== chartId) return;
      invalidated.current = true;
      setRemoved(true);
    };
    mounted.add(clear);
    if (changed) forgetAssistantDrafts();
    return () => {
      mounted.delete(clear);
    };
  }, [chartId, changed]);
  return { blocked: signedOut || changed || removed, discard: changed || removed, invalidated };
}

function searchId(request?: FindDataRequest | null) {
  if (request && !request.revision) return JSON.stringify([request.dataset, request.question]);
}

/** Keeps the live result's draft separate from the opening search, which can be resumed. */
export function useAssistantDraft(
  owner: SessionOwner | null,
  chartId: string,
  signedOut: boolean,
  search: FindDataView | undefined,
  pending: FindDataRequest | null | undefined,
  source?: string,
) {
  const access = owner?.access();
  const invalidation = useInvalidation(chartId, signedOut, access === 'changed');
  const { blocked, discard } = invalidation;
  const scope = useMemo(
    () => ({ chartId, owner: owner?.owner ?? '', library: owner?.library ?? '' }),
    [chartId, owner],
  );
  const opening = searchId(pending);
  const [initial] = useState(() => {
    watchLibrary();
    if (blocked) return;
    return restore(scope, opening);
  });
  const [ordinary, setOrdinary] = useState<AssistantDraft>({
    text: initial?.ordinary ?? '',
    cohort: initial?.cohort,
    trend: initial?.trend,
    checks: initial?.checks,
  });
  const [brief, setBrief] = useState({ text: initial?.suggestion, persist: true });
  const suggestion = brief.persist ? brief.text : undefined;
  const [sizeReview, setSizeReview] = useState(initial?.sizeReview);
  const [continuation, setContinuation] = useState(initial?.continuation);
  const [savedReview, setSavedReview] = useState(initial?.review);
  const review = useReviewDraft(search, opening, savedReview);
  const edit = continuation?.id === source ? continuation : undefined;
  useLayoutEffect(() => {
    if (!opening || search?.running || search?.draft !== undefined) setSavedReview(undefined);
    if (!edit) setContinuation(undefined);
    if (discard) {
      setOrdinary({ text: '' });
      setBrief({ text: undefined, persist: false });
      setSizeReview(undefined);
      setContinuation(undefined);
      setSavedReview(undefined);
    }
  }, [discard, opening, search?.running, search?.draft, edit]);
  const draft = useMemo(
    () => ({
      ...scope,
      ordinary: ordinary.text,
      cohort: ordinary.cohort,
      trend: ordinary.trend,
      checks: ordinary.checks,
      suggestion,
      sizeReview,
      review,
      continuation: edit,
    }),
    [scope, ordinary, suggestion, sizeReview, review, edit],
  );
  const warning = useDraftStorage(owner, draft, invalidation, signedOut);
  return {
    ordinary: blocked ? { text: '' } : ordinary,
    setOrdinary,
    suggestion: blocked ? undefined : brief.text,
    setSuggestion(text?: string, persist = true) {
      setBrief({ text, persist });
    },
    sizeReview: blocked ? undefined : sizeReview,
    setSizeReview,
    continuation: blocked ? undefined : edit,
    setContinuation,
    review: blocked ? undefined : review?.text,
    warning,
    blocked,
    /** The session could not be checked. Keep the draft, but accept no input until it can be. */
    paused: access === 'unverified',
  };
}

function useReviewDraft(
  search: FindDataView | undefined,
  opening: string | undefined,
  savedReview: TextEdit | undefined,
) {
  const live = search?.proposal ?? search?.request;
  const id = useMemo(() => (live ? crypto.randomUUID() : undefined), [live]);
  const reviewId =
    search && !search.proposal && search.needs ? (searchId(search.request) ?? id) : (id ?? opening);
  const text =
    search?.needs === 'send' && search.draft === search.request.question
      ? undefined
      : search?.draft;
  const review = useMemo(
    () =>
      reviewId && text !== undefined
        ? { id: reviewId, text }
        : savedReview?.id === reviewId
          ? savedReview
          : undefined,
    [reviewId, text, savedReview],
  );
  return review;
}
