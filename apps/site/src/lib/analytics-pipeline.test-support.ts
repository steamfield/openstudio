/**
 * Shared harness for the analytics tests against the installed posthog-js: a fresh SDK pipeline per case, storage
 * readers, and helpers that start analytics, follow pages and fake a consent store. `installAnalyticsHarness` registers
 * the per-case setup and cleanup in the file that calls it.
 * @vitest-environment happy-dom
 */

import posthog from 'posthog-js';
import { afterEach, beforeEach, vi } from 'vitest';
import { createPostHogPipeline, type PostHogPipeline } from '../../tests/helpers/posthog-pipeline';
import type * as AnalyticsModule from './analytics';
import type { Consent, ConsentStore } from './analytics';
import type { EventName } from './events';

export const testEvent = 'test_event_captured' as EventName;

// Persistence and stored consent are keyed by the token, so each test gets its own.
export let keyCounter = 0;
export let key = '';
export let analytics: typeof AnalyticsModule;
export let pipeline: PostHogPipeline;
let storedBefore: Set<string>;

export function storageNames(): string[] {
  const cookies = document.cookie
    .split(';')
    .map((c) => c.split('=')[0]?.trim() ?? '')
    .filter((name) => name !== '')
    .map((name) => `cookie:${name}`);
  const local = Object.keys(localStorage).map((name) => `localStorage:${name}`);
  const session = Object.keys(sessionStorage).map((name) => `sessionStorage:${name}`);
  return [...cookies, ...local, ...session];
}

// Cookie, localStorage and sessionStorage names that appeared since the test started,
// after PostHog's debounced persistence save has been forced through.
export function newStorage(live: PostHogPipeline = pipeline): string[] {
  live.posthog().persistence?.flush();
  live.posthog().sessionPersistence?.flush();
  return storageNames()
    .filter((name) => !storedBefore.has(name))
    .sort();
}

export function installAnalyticsHarness() {
  beforeEach(async () => {
    vi.resetModules();
    analytics = await import('./analytics');
    key = `phc_test_${++keyCounter}`;
    pipeline = createPostHogPipeline(posthog);
    storedBefore = new Set(storageNames());
  });

  afterEach(() => {
    vi.useRealTimers();
    pipeline.shutdown();
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });
}

export function start(config: Omit<AnalyticsModule.AnalyticsConfig, 'key' | 'site'> = {}) {
  return analytics.initAnalytics({ key, site: 'openstudio', ...config }, pipeline.load);
}

// posthog-js captures the initial $pageview on a timer after loaded.
export function firstPageview(live: PostHogPipeline = pipeline) {
  return vi.waitFor(() => live.only('$pageview'), { timeout: 10_000 });
}

// The next page in the same tab: the first page unloads (keeping its storage), then a
// fresh module loads with the same key. On a sibling *.steamfield.io site the
// .steamfield.io cookies come along, but the other origin's web storage doesn't.
export async function nextPage(consent: ConsentStore | undefined, { siblingSite = false } = {}) {
  pipeline.leavePage();
  if (siblingSite) {
    localStorage.clear();
    sessionStorage.clear();
  }
  vi.resetModules();
  analytics = await import('./analytics');
  const next = createPostHogPipeline(posthog);
  await analytics.initAnalytics({ key, site: 'openstudio', consent }, next.load);
  return next;
}

// A minimal store with the shape @steamfield/ui/consent's createConsentStore returns.
export function consentStore(initial: Consent = null) {
  let state = initial;
  const listeners = new Set<() => void>();
  const store: ConsentStore & { set(next: Consent): void } = {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set: (next) => {
      state = next;
      for (const listener of listeners) listener();
    },
  };
  return store;
}
