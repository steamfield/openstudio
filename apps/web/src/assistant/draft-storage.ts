/** Reads and writes private, chart-scoped tab drafts, falling back to memory when storage fails. */
import { isPlainObject } from '@openstudio/core/project-format/fields';
import {
  CONTINUATION_CHARACTERS,
  CONTINUATION_MESSAGES,
} from '@openstudio/library/assistant-record';
import { DRAFT_PREFIX, type PendingScope } from '../opendata/pending-request';
import type { FixedCohort } from '../opendata/request';

const MAX_ENTRY = 256_000;

/** An unsent edit bound to a particular request or review. */
export interface TextEdit {
  id: string;
  text: string;
}

/** The author’s text and the constraints that go with the ordinary draft. */
export interface Drafts extends PendingScope {
  ordinary: string;
  cohort?: FixedCohort;
  trend?: true;
  checks?: readonly string[];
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

function textList(value: unknown): string[] | undefined {
  if (!Array.isArray(value) || !value.length || value.length > CONTINUATION_MESSAGES) return;
  if (value.every((item) => bounded(item) && item.trim()) && bounded(value.join(''))) return value;
}

function readCohort(value: unknown): FixedCohort | undefined {
  if (!isPlainObject(value) || !bounded(value.field) || !value.field.trim()) return;
  const names = textList(value.names);
  if (!names || names.length < 2 || new Set(names.map((name) => name.trim())).size !== names.length)
    return;
  return { field: value.field, names };
}

/** Projects only draft fields, even when a caller passes a larger object. */
export function storedDraft(draft: Drafts) {
  const { library, owner, chartId, ordinary, suggestion, sizeReview, review, continuation } = draft;
  return JSON.stringify({
    version: 1,
    library,
    owner,
    chartId,
    ordinary,
    cohort: readCohort(draft.cohort),
    trend: draft.trend,
    checks: textList(draft.checks),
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

/**
 * Refuses unreadable and foreign entries without logging their contents. `reviewId` keeps the
 * draft of that review only, or of whichever was saved when it is `true`.
 */
export function parseDraft(raw: string, scope: PendingScope, reviewId?: string | true) {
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
    library: scope.library,
    owner: scope.owner,
    chartId: scope.chartId,
    ordinary,
    cohort: readCohort(value.cohort),
    trend: value.trend === true || undefined,
    checks: textList(value.checks),
    suggestion,
    sizeReview,
    review:
      review && (reviewId === true || review.id === reviewId)
        ? { id: review.id, text: review.text }
        : undefined,
    continuation: continuation && {
      id: continuation.id,
      text: continuation.text,
      changeData: 'changeData' in continuation && continuation.changeData === true,
    },
  };
}

const memory = new Map<string, Drafts>();

/** Drops every in-memory copy at sign-out. */
export function clearMemoryDrafts() {
  memory.clear();
}

/** Whether closing this page would lose a draft. */
export function hasMemoryDraft(chartId?: string) {
  return chartId === undefined ? memory.size > 0 : memory.has(chartId);
}

/** Removes both copies when the chart or draft is discarded. */
export function remove(chartId: string) {
  memory.delete(chartId);
  try {
    sessionStorage.removeItem(DRAFT_PREFIX + chartId);
  } catch (cause) {
    if (!(cause instanceof DOMException)) throw cause;
  }
}

/** Restores this chart’s draft and removes entries from other owners. */
export function restore(scope: PendingScope, reviewId?: string): Drafts | undefined {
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

/**
 * Takes every draft out of tab storage when the session expires, so only this page can offer it
 * back, and only to the same member. `current` may be newer than its stored copy.
 */
export function holdDrafts(current: Drafts) {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (!key.startsWith(DRAFT_PREFIX)) continue;
      const chartId = key.slice(DRAFT_PREFIX.length);
      const saved = parseDraft(sessionStorage.getItem(key) ?? '', { ...current, chartId }, true);
      sessionStorage.removeItem(key);
      if (saved) memory.set(chartId, saved);
    }
  } catch (cause) {
    if (!(cause instanceof DOMException)) throw cause;
  }
  if (isEmpty(current)) memory.delete(current.chartId);
  else memory.set(current.chartId, current);
}

function isEmpty({ ordinary, suggestion, sizeReview, review, continuation }: Drafts) {
  return !ordinary && !suggestion && sizeReview === undefined && !review && !continuation;
}

/** Returns false if only the in-memory copy could be kept. */
export function write(draft: Drafts) {
  const { chartId, review } = draft;
  if (isEmpty(draft)) {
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
