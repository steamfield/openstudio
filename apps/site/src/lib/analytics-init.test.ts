/**
 * Analytics initialization against the installed posthog-js: the init options, remote config requests, the posthog-js
 * contract the site stamp works around, the call queue and the BaseLayout wiring.
 * @vitest-environment happy-dom
 */

import posthog from 'posthog-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPostHogPipeline, TEST_DOM_OVERRIDES } from '../../tests/helpers/posthog-pipeline';
import { fakeSdk } from './analytics.test-support';
import {
  analytics,
  consentStore,
  firstPageview,
  installAnalyticsHarness,
  key,
  pipeline,
  start,
  testEvent,
} from './analytics-pipeline.test-support';

// The layout's text, read through Vite; empty (and failing below) if the file is missing.
const entry = import.meta.glob<string>('../layouts/BaseLayout.astro', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const entrySource = Object.values(entry)[0] ?? '';

installAnalyticsHarness();

describe('init', () => {
  it("initializes with the module's options", async () => {
    await start({ host: 'http://127.0.0.1:9' });
    const expected = {
      api_host: 'http://127.0.0.1:9',
      defaults: '2026-08-30',
      cookieless_mode: 'on_reject',
      opt_out_capturing_by_default: true,
      persistence: 'localStorage+cookie',
      capture_pageview: 'history_change',
      disable_capture_url_hashes: true,
      disable_session_recording: true,
      capture_dead_clicks: false,
      capture_heatmaps: false,
      capture_exceptions: false,
      disable_surveys: true,
      disable_conversations: true,
      disable_product_tours: true,
      opt_out_capturing_persistence_type: 'cookie',
      autocapture: true,
      capture_performance: {
        web_vitals: true,
        web_vitals_attribution: false,
        network_timing: false,
      },
      advanced_disable_feature_flags: true,
      advanced_disable_feature_flags_on_first_load: true,
    };
    expect(pipeline.initConfig()).toMatchObject(expected);
    expect(pipeline.initConfig()).not.toHaveProperty('advanced_disable_flags');
    expect(pipeline.initConfig().__extensionClasses).toEqual({
      logs: undefined,
    });
  });

  it('never starts session recording: it is disabled and given no recorder options', async () => {
    await start();
    const config = pipeline.initConfig();
    expect(config).toMatchObject({ disable_session_recording: true });
    expect(config).not.toHaveProperty('session_recording');
    expect(config).not.toHaveProperty('enable_recording_console_log');
  });

  it("loads nothing from PostHog's CDN and keeps its cookie on this host", async () => {
    await start();
    expect(pipeline.initConfig()).toMatchObject({
      disable_external_dependency_loading: true,
      cross_subdomain_cookie: false,
    });
  });

  it("leaves only the test DOM's settings to the harness", async () => {
    await start();
    for (const name of Object.keys(TEST_DOM_OVERRIDES)) {
      expect(pipeline.initConfig()).not.toHaveProperty(name);
    }
  });

  it('requests remote config and never /flags', async () => {
    await start({ consent: consentStore('granted') });
    await firstPageview();
    expect(pipeline.requests().some((url) => url.includes(`/array/${key}/config`))).toBe(true);
    expect(pipeline.requests().filter((url) => url.includes('/flags'))).toEqual([]);
  });

  it('never requests /flags when remote config says the project has flags', async () => {
    const live = createPostHogPipeline(posthog, {
      remoteConfig: { hasFeatureFlags: true },
    });
    await analytics.initAnalytics({ key, site: 'openstudio', consent: consentStore() }, live.load);
    await firstPageview(live);
    expect(live.requests().some((url) => url.includes(`/array/${key}/config`))).toBe(true);
    expect(live.requests().filter((url) => url.includes('/flags'))).toEqual([]);
    live.shutdown();
  });

  it('initializes once across repeated calls', async () => {
    const load = vi.fn(pipeline.load);
    const initialized = await Promise.all([
      analytics.initAnalytics({ key, site: 'openstudio' }, load),
      analytics.initAnalytics({ key, site: 'openstudio' }, load),
    ]);
    expect(initialized).toEqual([true, false]);
    expect(load).toHaveBeenCalledTimes(1);
  });
});

// A click posthog-js's heatmaps and autocapture both accept: a real element, coordinates.

describe("posthog-js contract that beforeSend's site stamp works around", () => {
  // These pin the SDK behavior that makes analytics.ts stamp site in before_send.
  beforeEach(async () => {
    const { default: sdk } = await pipeline.load();
    sdk.init(key, {
      cookieless_mode: 'on_reject',
      opt_out_capturing_by_default: true,
      persistence: 'localStorage+cookie',
      opt_out_capturing_persistence_type: 'cookie',
    });
  });

  it('loses properties registered before opt_in_capturing', () => {
    pipeline.posthog().register({ site: 'openstudio' });
    pipeline.posthog().opt_in_capturing();

    pipeline.posthog().capture('example_viewed');

    expect(pipeline.only('example_viewed').properties.site).toBeUndefined();
  });

  it('keeps properties registered after opt_in_capturing', () => {
    pipeline.posthog().opt_in_capturing();
    pipeline.posthog().register({ site: 'openstudio' });

    pipeline.posthog().capture('example_viewed');

    expect(pipeline.only('example_viewed').properties.site).toBe('openstudio');
  });
});

describe('the queue', () => {
  it('keeps the first 50 calls made before init, drops the rest and warns once', async () => {
    const sdk = fakeSdk();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const init = analytics.initAnalytics({ key, site: 'openstudio' }, sdk.load);
    for (let i = 0; i < 60; i++) analytics.track(testEvent, { i });
    await init;
    sdk.fireLoaded();
    expect(sdk.calls).toHaveLength(50);
    expect(sdk.calls.at(-1)).toEqual(['capture', testEvent, { i: 49 }]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('turns analytics off when the SDK fails to load', async () => {
    const blocked = vi.fn(() => Promise.reject(new Error('blocked')));
    const init = analytics.initAnalytics({ key, site: 'openstudio' }, blocked);
    analytics.track(testEvent, { position: 1 });
    await expect(init).resolves.toBe(false);
    analytics.track(testEvent, { position: 2 });
    // A later init starts clean: nothing queued before the failure is replayed.
    const sdk = fakeSdk();
    await analytics.initAnalytics({ key, site: 'openstudio' }, sdk.load);
    sdk.fireLoaded();
    expect(sdk.calls).toEqual([]);
  });
});

// The module sends nothing until the layout calls it, so check that wiring.
describe('wiring', () => {
  it('BaseLayout.astro calls initAnalytics for the openstudio site with the consent store', () => {
    const imported =
      /import\s*\{[^}]*\binitAnalytics\b[^}]*\}\s*from\s*["'][^"']*lib\/analytics["']/;
    expect(entrySource).toMatch(imported);
    expect(entrySource).toMatch(/\binitAnalytics\(\{[^}]*site:\s*"openstudio"[^}]*consent/s);
  });
});
