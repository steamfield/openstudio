/** Keeps unsent author text in this tab, isolated by chart and library session. */
import { isPlainObject } from '@openstudio/core/project-format/fields';
import { CONTINUATION_CHARACTERS } from '@openstudio/library/assistant-record';
import { useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { guardUnload } from '../app/unload';
import { onFolderChanged, onLibraryChange } from '../charts/library-events';
import type { SessionOwner } from '../opendata/pending-owner';
import {
  DRAFT_PREFIX,
  forgetAssistantDrafts,
  onForgetAssistantDrafts,
  type PendingScope,
} from '../opendata/pending-request';
import type { FindDataRequest, FixedCohort } from '../opendata/request';
import type { FindDataView } from './assistant-session';

const SAVE_DELAY = 200;
const MAX_ENTRY = 256_000;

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

interface TextEdit {
  id: string;
  text: string;
}
interface Drafts extends PendingScope {
  ordinary: string;
  suggestion?: string;
  sizeReview?: string;
  review?: TextEdit;
  continuation?: TextEdit & { changeData?: boolean };
}

function bounded(value: unknown): value is string {
  return typeof value === 'string' && value.length <= CONTINUATION_CHARACTERS;
}

function edit(value: unknown): value is TextEdit {
  return isPlainObject(value) && bounded(value.id) && bounded(value.text);
}

/** Projects only the named text fields, even when a caller passes a larger object. */
export function storedDraft(draft: Drafts) {
  const { library, owner, chartId, ordinary, suggestion, sizeReview, review, continuation } = draft;
  return JSON.stringify({
    version: 1,
    library,
    owner,
    chartId,
    ordinary,
    suggestion,
    sizeReview,
    review: review && { id: review.id, text: review.text },
    continuation: continuation && {
      id: continuation.id,
      text: continuation.text,
      changeData: continuation.changeData,
    },
  });
}

/** Refuses unreadable and foreign entries without logging their contents. */
export function parseDraft(raw: string, scope: PendingScope, reviewId?: string) {
  if (raw.length > MAX_ENTRY) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch (cause) {
    if (cause instanceof SyntaxError) return null;
    throw cause;
  }
  if (
    !isPlainObject(value) ||
    value.version !== 1 ||
    value.owner !== scope.owner ||
    value.library !== scope.library ||
    value.chartId !== scope.chartId
  )
    return null;
  const { ordinary, suggestion, sizeReview, review, continuation } = value;
  if (
    !bounded(ordinary) ||
    (suggestion !== undefined && !bounded(suggestion)) ||
    (sizeReview !== undefined && !bounded(sizeReview)) ||
    (review !== undefined && !edit(review)) ||
    (continuation !== undefined &&
      (!edit(continuation) ||
        ('changeData' in continuation && typeof continuation.changeData !== 'boolean')))
  )
    return null;
  return {
    version: 1,
    ...scope,
    ordinary,
    suggestion,
    sizeReview,
    review: review && review.id === reviewId ? { id: review.id, text: review.text } : undefined,
    continuation: continuation && {
      id: continuation.id,
      text: continuation.text,
      changeData: 'changeData' in continuation && continuation.changeData === true,
    },
  };
}

const memory = new Map<string, Drafts>();
const mounted = new Set<(id?: string) => void>();

function remove(chartId: string) {
  memory.delete(chartId);
  try {
    sessionStorage.removeItem(DRAFT_PREFIX + chartId);
  } catch (cause) {
    if (!(cause instanceof DOMException)) throw cause;
  }
}

function restore(scope: PendingScope, reviewId?: string): Drafts | undefined {
  for (const [id, draft] of memory)
    if (draft.owner !== scope.owner || draft.library !== scope.library) memory.delete(id);
  const fallback = memory.get(scope.chartId);
  try {
    let found: Drafts | undefined;
    for (const key of Object.keys(sessionStorage)) {
      if (!key.startsWith(DRAFT_PREFIX)) continue;
      const chartId = key.slice(DRAFT_PREFIX.length);
      const saved = parseDraft(sessionStorage.getItem(key) ?? '', { ...scope, chartId }, reviewId);
      if (!saved || !scope.owner) sessionStorage.removeItem(key);
      else if (chartId === scope.chartId) found = saved;
    }
    return fallback ?? found;
  } catch (cause) {
    if (!(cause instanceof DOMException)) throw cause;
    return fallback;
  }
}

function write(draft: Drafts) {
  const { chartId, ordinary, suggestion, sizeReview, review, continuation } = draft;
  if (!ordinary && !suggestion && sizeReview === undefined && !review && !continuation) {
    remove(chartId);
    return true;
  }
  const raw = storedDraft(draft);
  try {
    if (draft.owner && parseDraft(raw, draft, review?.id)) {
      sessionStorage.setItem(DRAFT_PREFIX + chartId, raw);
      memory.delete(chartId);
      return true;
    }
  } catch (cause) {
    if (!(cause instanceof DOMException)) throw cause;
  }
  remove(chartId);
  memory.set(chartId, draft);
  return false;
}

// A chart may be deleted from the library after its editor has unmounted.
let watching = false;
function watchLibrary() {
  if (watching) return;
  watching = true;
  onForgetAssistantDrafts(() => {
    for (const clear of mounted) clear();
    memory.clear();
  });
  onLibraryChange((id, revision) => {
    if (revision !== null) return;
    for (const clear of mounted) clear(id);
    remove(id);
  });
  onFolderChanged(forgetAssistantDrafts);
  guardUnload(() => memory.size > 0);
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
      return memory.has(draft.chartId);
    });
    window.addEventListener('pagehide', flush);
    return () => {
      flush();
      stop();
      window.removeEventListener('pagehide', flush);
    };
  }, [draft.chartId]);
  useLayoutEffect(() => {
    if (blocked) return;
    const timer = setTimeout(() => save(draft), SAVE_DELAY);
    return () => clearTimeout(timer);
  }, [draft, blocked]);
  return !blocked && warning;
}

function useInvalidation(chartId: string, expired: boolean) {
  const [removed, setRemoved] = useState(false);
  const invalidated = useRef(false);
  useLayoutEffect(() => {
    const clear = (id?: string) => {
      if (id && id !== chartId) return;
      invalidated.current = true;
      setRemoved(true);
    };
    mounted.add(clear);
    if (expired) forgetAssistantDrafts();
    return () => {
      mounted.delete(clear);
    };
  }, [chartId, expired]);
  return { blocked: expired || removed, invalidated };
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
  const invalidation = useInvalidation(chartId, signedOut || owner?.access() === 'changed');
  const { blocked } = invalidation;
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
  const [ordinary, setOrdinary] = useState<AssistantDraft>({ text: initial?.ordinary ?? '' });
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
    if (blocked) {
      setOrdinary({ text: '' });
      setBrief({ text: undefined, persist: false });
      setSizeReview(undefined);
      setContinuation(undefined);
      setSavedReview(undefined);
    }
  }, [blocked, opening, search?.running, search?.draft, edit]);
  const draft = useMemo(
    () => ({
      ...scope,
      ordinary: ordinary.text,
      suggestion,
      sizeReview,
      review,
      continuation: edit,
    }),
    [scope, ordinary.text, suggestion, sizeReview, review, edit],
  );
  const warning = useDraftStorage(owner, draft, invalidation);
  return {
    ordinary,
    setOrdinary,
    suggestion: brief.text,
    setSuggestion(text?: string, persist = true) {
      setBrief({ text, persist });
    },
    sizeReview,
    setSizeReview,
    continuation: edit,
    setContinuation,
    review: review?.text,
    warning,
    blocked,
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
